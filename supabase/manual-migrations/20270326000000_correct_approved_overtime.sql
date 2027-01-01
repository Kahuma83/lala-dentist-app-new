BEGIN;

CREATE TABLE IF NOT EXISTS public.overtime_approval_correction_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  overtime_record_id UUID NOT NULL REFERENCES public.overtime_records(id) ON DELETE RESTRICT,
  payroll_id UUID,
  previous_approved_minutes INTEGER NOT NULL,
  corrected_approved_minutes INTEGER NOT NULL,
  previous_is_national_holiday BOOLEAN NOT NULL,
  previous_amount_snapshot BIGINT NOT NULL,
  correction_reason TEXT NOT NULL CHECK (LENGTH(BTRIM(correction_reason)) BETWEEN 5 AND 500),
  corrected_by UUID NOT NULL,
  corrected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  final_approved_minutes INTEGER,
  reapproved_by TEXT,
  resolved_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_overtime_correction_audit_pending
  ON public.overtime_approval_correction_audit(overtime_record_id)
  WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_overtime_correction_audit_payroll
  ON public.overtime_approval_correction_audit(payroll_id, resolved_at);

ALTER TABLE public.overtime_approval_correction_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.overtime_approval_correction_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.overtime_approval_correction_audit TO authenticated;
DROP POLICY IF EXISTS "Super Admin reads overtime approval correction audit"
  ON public.overtime_approval_correction_audit;
CREATE POLICY "Super Admin reads overtime approval correction audit"
  ON public.overtime_approval_correction_audit
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.recalculate_draft_payroll_totals(p_payroll_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payroll public.monthly_payrolls%ROWTYPE;
  v_tax_count INTEGER;
  v_tax_item_id UUID;
  v_tax_description TEXT;
  v_tax_rate_text TEXT;
  v_tax_rate NUMERIC;
  v_gross BIGINT;
  v_total_deductions BIGINT;
BEGIN
  SELECT *
  INTO v_payroll
  FROM public.monthly_payrolls
  WHERE id = p_payroll_id
  FOR UPDATE;

  IF NOT FOUND OR v_payroll.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Hanya payroll DRAFT yang dapat disinkronkan dengan koreksi lembur.';
  END IF;

  SELECT COUNT(*)
  INTO v_tax_count
  FROM public.payroll_items
  WHERE payroll_id = p_payroll_id
    AND type = 'DEDUCTION'
    AND description_snapshot LIKE 'Potongan Pajak%';
  IF v_tax_count > 1 THEN
    RAISE EXCEPTION 'Draft payroll memiliki lebih dari satu rincian pajak; sinkronisasi lembur dibatalkan.';
  END IF;

  IF v_tax_count = 1 THEN
    SELECT id, description_snapshot
    INTO v_tax_item_id, v_tax_description
    FROM public.payroll_items
    WHERE payroll_id = p_payroll_id
      AND type = 'DEDUCTION'
      AND description_snapshot LIKE 'Potongan Pajak%'
    LIMIT 1;

    v_tax_rate_text := SUBSTRING(
      v_tax_description
      FROM 'Potongan Pajak [(]([0-9]+([.][0-9]+)?)% dari bruto[)]'
    );
    IF v_tax_rate_text IS NULL THEN
      RAISE EXCEPTION 'Persentase pajak pada draft payroll tidak dapat dibaca; sinkronisasi lembur dibatalkan.';
    END IF;
    v_tax_rate := v_tax_rate_text::NUMERIC;
    IF v_tax_rate < 0 OR v_tax_rate > 100 THEN
      RAISE EXCEPTION 'Persentase pajak pada draft payroll tidak valid.';
    END IF;

    SELECT COALESCE(SUM(amount_snapshot), 0)
    INTO v_gross
    FROM public.payroll_items
    WHERE payroll_id = p_payroll_id
      AND type = 'EARNING';

    UPDATE public.payroll_items
    SET amount_snapshot = ROUND(v_gross::NUMERIC * v_tax_rate / 100)::BIGINT
    WHERE id = v_tax_item_id;
  END IF;

  SELECT
    COALESCE(SUM(amount_snapshot) FILTER (WHERE type = 'DEDUCTION'), 0),
    COALESCE(SUM(amount_snapshot) FILTER (WHERE type = 'EARNING'), 0)
  INTO v_total_deductions, v_gross
  FROM public.payroll_items
  WHERE payroll_id = p_payroll_id;

  UPDATE public.monthly_payrolls
  SET total_deductions = v_total_deductions,
      net_salary = v_gross - v_total_deductions,
      updated_at = NOW()
  WHERE id = p_payroll_id;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_draft_payroll_totals(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_overtime_payroll_item_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_overtime_id UUID;
  v_overtime_status TEXT;
  v_overtime_amount BIGINT;
BEGIN
  IF NEW.type = 'EARNING' AND NEW.description_snapshot LIKE 'Lembur Disetujui%' THEN
    IF NEW.source_id IS NULL THEN
      RAISE EXCEPTION 'Rincian lembur payroll wajib terhubung ke catatan lembur.';
    END IF;
    BEGIN
      v_overtime_id := NEW.source_id::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Sumber rincian lembur payroll tidak valid.';
    END;

    SELECT status, overtime_amount_snapshot
    INTO v_overtime_status, v_overtime_amount
    FROM public.overtime_records
    WHERE id = v_overtime_id
    FOR KEY SHARE;

    IF NOT FOUND
       OR v_overtime_status <> 'APPROVED'
       OR v_overtime_amount IS DISTINCT FROM NEW.amount_snapshot THEN
      RAISE EXCEPTION 'Snapshot lembur payroll tidak sesuai dengan persetujuan lembur terbaru.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_overtime_payroll_item_snapshot() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_overtime_payroll_item_snapshot ON public.payroll_items;
CREATE TRIGGER guard_overtime_payroll_item_snapshot
  BEFORE INSERT OR UPDATE ON public.payroll_items
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_overtime_payroll_item_snapshot();

CREATE OR REPLACE FUNCTION public.save_draft_payroll_with_items(
  p_payroll_id UUID,
  p_payroll_payload JSONB,
  p_payroll_items JSONB
)
RETURNS public.monthly_payrolls
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  payroll_row public.monthly_payrolls%ROWTYPE;
  v_staff_id UUID;
  v_branch_id UUID;
  v_month INTEGER;
  v_year INTEGER;
BEGIN
  IF p_payroll_payload IS NULL OR jsonb_typeof(p_payroll_payload) <> 'object' THEN
    RAISE EXCEPTION 'Data payroll tidak valid.';
  END IF;
  IF p_payroll_items IS NULL OR jsonb_typeof(p_payroll_items) <> 'array' THEN
    RAISE EXCEPTION 'Rincian payroll tidak valid.';
  END IF;

  v_staff_id := (p_payroll_payload->>'staff_id')::UUID;
  v_branch_id := NULLIF(p_payroll_payload->>'branch_id', '')::UUID;
  v_month := (p_payroll_payload->>'month')::INTEGER;
  v_year := (p_payroll_payload->>'year')::INTEGER;

  PERFORM overtime.id
  FROM public.overtime_records overtime
  WHERE overtime.staff_id = v_staff_id
    AND overtime.date >= MAKE_DATE(v_year, v_month, 1)
    AND overtime.date < (MAKE_DATE(v_year, v_month, 1) + INTERVAL '1 month')::DATE
    AND (v_branch_id IS NULL OR overtime.branch_id = v_branch_id)
  ORDER BY overtime.id
  FOR KEY SHARE;

  IF EXISTS (
    SELECT 1
    FROM public.overtime_records overtime
    WHERE overtime.staff_id = v_staff_id
      AND overtime.date >= MAKE_DATE(v_year, v_month, 1)
      AND overtime.date < (MAKE_DATE(v_year, v_month, 1) + INTERVAL '1 month')::DATE
      AND (v_branch_id IS NULL OR overtime.branch_id = v_branch_id)
      AND overtime.status = 'APPROVED'
      AND COALESCE(overtime.overtime_amount_snapshot, 0) > 0
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payroll_items) AS item(
          description_snapshot VARCHAR(200),
          amount_snapshot BIGINT,
          type VARCHAR(30),
          source_id TEXT
        )
        WHERE item.source_id = overtime.id::TEXT
          AND item.type = 'EARNING'
          AND item.description_snapshot LIKE 'Lembur Disetujui%'
          AND item.amount_snapshot = overtime.overtime_amount_snapshot
      )
  ) THEN
    RAISE EXCEPTION 'Rincian payroll belum memuat seluruh lembur yang disetujui; hitung ulang payroll.';
  END IF;

  IF p_payroll_id IS NULL THEN
    INSERT INTO public.monthly_payrolls (
      staff_id,
      branch_id,
      month,
      year,
      base_salary,
      total_compensation,
      total_deductions,
      net_salary,
      status,
      created_at,
      updated_at
    )
    VALUES (
      v_staff_id,
      v_branch_id,
      v_month,
      v_year,
      (p_payroll_payload->>'base_salary')::BIGINT,
      (p_payroll_payload->>'total_compensation')::BIGINT,
      (p_payroll_payload->>'total_deductions')::BIGINT,
      (p_payroll_payload->>'net_salary')::BIGINT,
      'DRAFT',
      NOW(),
      COALESCE((p_payroll_payload->>'updated_at')::TIMESTAMPTZ, NOW())
    )
    RETURNING * INTO payroll_row;
  ELSE
    SELECT *
    INTO payroll_row
    FROM public.monthly_payrolls
    WHERE id = p_payroll_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payroll tidak ditemukan atau akses tidak diizinkan.';
    END IF;
    IF payroll_row.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Hanya payroll berstatus DRAFT yang dapat dihitung ulang.';
    END IF;

    UPDATE public.monthly_payrolls
    SET staff_id = v_staff_id,
        branch_id = v_branch_id,
        month = v_month,
        year = v_year,
        base_salary = (p_payroll_payload->>'base_salary')::BIGINT,
        total_compensation = (p_payroll_payload->>'total_compensation')::BIGINT,
        total_deductions = (p_payroll_payload->>'total_deductions')::BIGINT,
        net_salary = (p_payroll_payload->>'net_salary')::BIGINT,
        status = 'DRAFT',
        updated_at = COALESCE((p_payroll_payload->>'updated_at')::TIMESTAMPTZ, NOW())
    WHERE id = p_payroll_id
    RETURNING * INTO payroll_row;

    DELETE FROM public.payroll_items
    WHERE payroll_id = payroll_row.id;
  END IF;

  INSERT INTO public.payroll_items (
    payroll_id,
    description_snapshot,
    amount_snapshot,
    type,
    source_id
  )
  SELECT
    payroll_row.id,
    item.description_snapshot,
    item.amount_snapshot,
    item.type,
    item.source_id
  FROM jsonb_to_recordset(p_payroll_items) AS item(
    description_snapshot VARCHAR(200),
    amount_snapshot BIGINT,
    type VARCHAR(30),
    source_id TEXT
  );

  RETURN payroll_row;
END;
$$;

REVOKE ALL ON FUNCTION public.save_draft_payroll_with_items(UUID, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_draft_payroll_with_items(UUID, JSONB, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_pending_overtime_correction_payroll()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'DRAFT'
     AND NEW.status <> 'DRAFT'
     AND EXISTS (
       SELECT 1
       FROM public.overtime_approval_correction_audit audit
       JOIN public.overtime_records overtime
         ON overtime.id = audit.overtime_record_id
       WHERE audit.resolved_at IS NULL
         AND overtime.staff_id = NEW.staff_id
         AND overtime.date >= MAKE_DATE(NEW.year, NEW.month, 1)
         AND overtime.date < (MAKE_DATE(NEW.year, NEW.month, 1) + INTERVAL '1 month')::DATE
     ) THEN
    RAISE EXCEPTION 'Payroll tidak dapat dilanjutkan sebelum koreksi lembur disetujui ulang.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_pending_overtime_correction_payroll() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_pending_overtime_correction_payroll ON public.monthly_payrolls;
CREATE TRIGGER guard_pending_overtime_correction_payroll
  BEFORE UPDATE OF status ON public.monthly_payrolls
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_pending_overtime_correction_payroll();

CREATE OR REPLACE FUNCTION public.correct_approved_overtime(
  p_overtime_id UUID,
  p_approved_minutes INTEGER,
  p_reason TEXT
)
RETURNS public.overtime_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_overtime public.overtime_records%ROWTYPE;
  v_payroll_id UUID;
  v_payroll_status TEXT;
  v_has_payroll BOOLEAN;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengoreksi lembur disetujui.';
  END IF;
  IF p_overtime_id IS NULL
     OR p_approved_minutes IS NULL
     OR NULLIF(BTRIM(p_reason), '') IS NULL
     OR LENGTH(BTRIM(p_reason)) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Catatan lembur, durasi koreksi, dan alasan 5 sampai 500 karakter wajib diisi.';
  END IF;

  SELECT *
  INTO v_overtime
  FROM public.overtime_records
  WHERE id = p_overtime_id
  FOR UPDATE;
  IF NOT FOUND OR v_overtime.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Hanya lembur berstatus APPROVED yang dapat dikoreksi.';
  END IF;
  IF v_overtime.approved_overtime_minutes IS NULL
     OR v_overtime.overtime_amount_snapshot IS NULL
     OR p_approved_minutes <= 0
     OR p_approved_minutes > v_overtime.overtime_minutes
     OR p_approved_minutes = v_overtime.approved_overtime_minutes THEN
    RAISE EXCEPTION 'Durasi koreksi harus berbeda, berupa menit positif, dan tidak melebihi durasi aktual.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.overtime_approval_correction_audit
    WHERE overtime_record_id = p_overtime_id
      AND resolved_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Koreksi lembur sebelumnya masih menunggu persetujuan ulang.';
  END IF;

  SELECT id, status
  INTO v_payroll_id, v_payroll_status
  FROM public.monthly_payrolls
  WHERE staff_id = v_overtime.staff_id
    AND month = EXTRACT(MONTH FROM v_overtime.date)::INTEGER
    AND year = EXTRACT(YEAR FROM v_overtime.date)::INTEGER
  FOR UPDATE;
  v_has_payroll := FOUND;
  IF v_has_payroll AND v_payroll_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Lembur tidak dapat dikoreksi karena payroll periode ini sudah berstatus %.', v_payroll_status;
  END IF;

  INSERT INTO public.overtime_approval_correction_audit (
    overtime_record_id,
    payroll_id,
    previous_approved_minutes,
    corrected_approved_minutes,
    previous_is_national_holiday,
    previous_amount_snapshot,
    correction_reason,
    corrected_by
  ) VALUES (
    v_overtime.id,
    v_payroll_id,
    v_overtime.approved_overtime_minutes,
    p_approved_minutes,
    v_overtime.is_national_holiday,
    v_overtime.overtime_amount_snapshot,
    BTRIM(p_reason),
    auth.uid()
  );

  IF v_has_payroll THEN
    DELETE FROM public.payroll_items
    WHERE payroll_id = v_payroll_id
      AND source_id = v_overtime.id::TEXT
      AND type = 'EARNING'
      AND description_snapshot LIKE 'Lembur Disetujui%';
    PERFORM public.recalculate_draft_payroll_totals(v_payroll_id);
  END IF;

  UPDATE public.overtime_records
  SET status = 'SUBMITTED',
      approved_overtime_minutes = p_approved_minutes,
      calculation_method = NULL,
      hourly_rate_snapshot = NULL,
      overtime_amount_snapshot = NULL,
      approved_by = NULL,
      approved_at = NULL,
      rejected_by = NULL,
      rejected_at = NULL,
      rejection_reason = NULL,
      updated_by = auth.uid()::TEXT,
      updated_at = NOW()
  WHERE id = v_overtime.id
  RETURNING * INTO v_overtime;

  RETURN v_overtime;
END;
$$;

REVOKE ALL ON FUNCTION public.correct_approved_overtime(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_approved_overtime(UUID, INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_overtime_and_sync_draft_payroll(
  p_overtime_id UUID,
  p_approved_minutes INTEGER,
  p_is_national_holiday BOOLEAN,
  p_approver_name TEXT
)
RETURNS public.overtime_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_overtime public.overtime_records%ROWTYPE;
  v_staff_position TEXT;
  v_payroll_id UUID;
  v_payroll_status TEXT;
  v_has_payroll BOOLEAN;
  v_correction_holiday BOOLEAN;
  v_has_pending_correction BOOLEAN;
  v_hourly_rate BIGINT;
  v_amount BIGINT;
  v_hours NUMERIC(5,2);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat menyetujui lembur.';
  END IF;
  IF p_overtime_id IS NULL
     OR p_approved_minutes IS NULL
     OR p_is_national_holiday IS NULL
     OR NULLIF(BTRIM(p_approver_name), '') IS NULL THEN
    RAISE EXCEPTION 'Catatan lembur, durasi, status hari libur, dan nama penyetuju wajib diisi.';
  END IF;

  SELECT *
  INTO v_overtime
  FROM public.overtime_records
  WHERE id = p_overtime_id
  FOR UPDATE;
  IF NOT FOUND OR v_overtime.status <> 'SUBMITTED' THEN
    RAISE EXCEPTION 'Hanya catatan SUBMITTED yang dapat disetujui.';
  END IF;
  IF p_approved_minutes <= 0 OR p_approved_minutes > v_overtime.overtime_minutes THEN
    RAISE EXCEPTION 'Durasi lembur yang disetujui harus berupa menit positif dan tidak boleh melebihi durasi aktual.';
  END IF;

  SELECT previous_is_national_holiday
  INTO v_correction_holiday
  FROM public.overtime_approval_correction_audit
  WHERE overtime_record_id = v_overtime.id
    AND resolved_at IS NULL
  FOR UPDATE;
  v_has_pending_correction := FOUND;
  IF v_has_pending_correction
     AND p_is_national_holiday IS DISTINCT FROM v_correction_holiday THEN
    RAISE EXCEPTION 'Persetujuan ulang koreksi hanya dapat mengubah menit yang dibayar; status hari libur harus dipertahankan.';
  END IF;

  SELECT position::TEXT
  INTO v_staff_position
  FROM public.staff
  WHERE id = v_overtime.staff_id
  FOR SHARE;
  IF NOT FOUND OR v_staff_position NOT IN ('BRANCH_ADMIN', 'ASSISTANT') THEN
    RAISE EXCEPTION 'Lembur hanya dapat disetujui untuk Asisten Dokter dan Admin Cabang.';
  END IF;

  SELECT id, status
  INTO v_payroll_id, v_payroll_status
  FROM public.monthly_payrolls
  WHERE staff_id = v_overtime.staff_id
    AND month = EXTRACT(MONTH FROM v_overtime.date)::INTEGER
    AND year = EXTRACT(YEAR FROM v_overtime.date)::INTEGER
  FOR UPDATE;
  v_has_payroll := FOUND;
  IF v_has_payroll AND v_payroll_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Lembur tidak dapat disetujui karena payroll periode ini sudah berstatus %.', v_payroll_status;
  END IF;

  v_hourly_rate := CASE WHEN p_is_national_holiday THEN 30000 ELSE 15000 END;
  v_amount := ROUND(p_approved_minutes::NUMERIC * v_hourly_rate / 60)::BIGINT;
  v_hours := ROUND(p_approved_minutes::NUMERIC / 60, 2);

  UPDATE public.overtime_records
  SET status = 'APPROVED',
      approved_overtime_minutes = p_approved_minutes,
      overtime_hours = v_hours,
      is_national_holiday = p_is_national_holiday,
      calculation_method = 'APPROVED_MINUTES_PRORATED',
      hourly_rate_snapshot = v_hourly_rate,
      overtime_amount_snapshot = v_amount,
      approved_by = BTRIM(p_approver_name),
      approved_at = NOW(),
      rejected_by = NULL,
      rejected_at = NULL,
      rejection_reason = NULL,
      updated_by = BTRIM(p_approver_name),
      updated_at = NOW()
  WHERE id = v_overtime.id
  RETURNING * INTO v_overtime;

  IF v_has_payroll THEN
    DELETE FROM public.payroll_items
    WHERE payroll_id = v_payroll_id
      AND source_id = v_overtime.id::TEXT
      AND type = 'EARNING'
      AND description_snapshot LIKE 'Lembur Disetujui%';
    INSERT INTO public.payroll_items (
      payroll_id,
      description_snapshot,
      amount_snapshot,
      type,
      source_id
    ) VALUES (
      v_payroll_id,
      FORMAT('Lembur Disetujui (%s jam / %s)', v_hours, v_overtime.date),
      v_amount,
      'EARNING',
      v_overtime.id::TEXT
    );
    PERFORM public.recalculate_draft_payroll_totals(v_payroll_id);
  END IF;

  UPDATE public.overtime_approval_correction_audit
  SET final_approved_minutes = p_approved_minutes,
      reapproved_by = BTRIM(p_approver_name),
      resolved_at = NOW()
  WHERE overtime_record_id = v_overtime.id
    AND resolved_at IS NULL;

  RETURN v_overtime;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_overtime_and_sync_draft_payroll(UUID, INTEGER, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_overtime_and_sync_draft_payroll(UUID, INTEGER, BOOLEAN, TEXT) TO authenticated;

COMMIT;
