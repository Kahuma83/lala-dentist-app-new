BEGIN;

ALTER TABLE public.lab_orders
  ADD COLUMN IF NOT EXISTS late_correction_type TEXT;

UPDATE public.lab_orders
SET late_correction_type = 'RESULT_RECEIVED'
WHERE late_correction_reason IS NOT NULL
  AND late_correction_type IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.lab_orders'::regclass
      AND conname = 'lab_orders_late_correction_type_check'
  ) THEN
    ALTER TABLE public.lab_orders
      ADD CONSTRAINT lab_orders_late_correction_type_check
      CHECK (late_correction_type IS NULL OR late_correction_type IN ('PENDING_ORDER', 'RESULT_RECEIVED'));
  END IF;
END;
$$;

ALTER TABLE public.lab_order_late_correction_audit
  ALTER COLUMN result_received_at DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS correction_type TEXT NOT NULL DEFAULT 'RESULT_RECEIVED';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.lab_order_late_correction_audit'::regclass
      AND conname = 'lab_order_late_correction_audit_type_check'
  ) THEN
    ALTER TABLE public.lab_order_late_correction_audit
      ADD CONSTRAINT lab_order_late_correction_audit_type_check
      CHECK (correction_type IN ('PENDING_ORDER', 'RESULT_RECEIVED'));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_lab_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  treatment_branch UUID;
  treatment_status TEXT;
  treatment_allows_lab BOOLEAN;
  existing_payment_count INTEGER;
  has_late_correction_audit BOOLEAN := false;
BEGIN
  SELECT treatment.branch_id,
         treatment.status,
         COALESCE(service.requires_lab, false)
         OR COALESCE(service.clinical_category = 'PROSTHODONTIC', false)
         OR COALESCE(service.category ILIKE '%PROSTHODONTIC%', false)
         OR regexp_replace(upper(COALESCE(service.category, '')), '[^A-Z0-9]', '', 'g') = 'GIGIPALSU'
         OR service.name ~* '(gigi[[:space:]]+(palsu|tiruan)|denture)'
  INTO treatment_branch, treatment_status, treatment_allows_lab
  FROM public.treatment_jobs AS treatment
  JOIN public.master_services AS service ON service.id = treatment.service_id
  WHERE treatment.id = NEW.treatment_job_id;

  IF treatment_branch IS NULL OR treatment_branch <> NEW.branch_id THEN
    RAISE EXCEPTION 'Order lab harus terhubung ke tindakan pada cabang yang sama.';
  END IF;

  IF NOT COALESCE(treatment_allows_lab, false) THEN
    RAISE EXCEPTION 'Order lab hanya dapat dibuat untuk layanan gigi palsu/prostodontik.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.late_correction_reason IS NOT NULL THEN
      IF NEW.late_correction_type = 'PENDING_ORDER' THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.lab_order_late_correction_audit audit
          WHERE audit.lab_order_id = NEW.id
            AND audit.treatment_job_id = NEW.treatment_job_id
            AND audit.branch_id = NEW.branch_id
            AND audit.auth_user_id = auth.uid()
            AND audit.corrected_by = NEW.late_correction_by
            AND audit.reason = NEW.late_correction_reason
            AND audit.correction_type = 'PENDING_ORDER'
            AND audit.result_received_at IS NULL
        )
        INTO has_late_correction_audit;

        IF treatment_status NOT IN ('SELESAI', 'DISERAHKAN')
           OR NEW.status <> 'ORDERED'
           OR NEW.created_by IS DISTINCT FROM NEW.late_correction_by
           OR NEW.received_at IS NOT NULL
           OR NEW.invoice_received_at IS NOT NULL
           OR NEW.invoice_number IS NOT NULL
           OR NEW.invoice_date IS NOT NULL
           OR NEW.invoice_amount IS NOT NULL
           OR NOT has_late_correction_audit THEN
          RAISE EXCEPTION 'Order lab susulan harus dibuat melalui fungsi Super Admin yang ter-audit.';
        END IF;
      ELSE
        SELECT EXISTS (
          SELECT 1
          FROM public.lab_order_late_correction_audit audit
          WHERE audit.lab_order_id = NEW.id
            AND audit.treatment_job_id = NEW.treatment_job_id
            AND audit.branch_id = NEW.branch_id
            AND audit.auth_user_id = auth.uid()
            AND audit.corrected_by = NEW.late_correction_by
            AND audit.reason = NEW.late_correction_reason
            AND audit.correction_type = 'RESULT_RECEIVED'
            AND audit.result_received_at = NEW.received_at
        )
        INTO has_late_correction_audit;

        IF treatment_status NOT IN ('SELESAI', 'DISERAHKAN')
           OR NEW.status <> 'RECEIVED'
           OR NEW.created_by IS DISTINCT FROM NEW.late_correction_by
           OR NEW.received_at IS NULL
           OR NEW.invoice_received_at IS NULL
           OR NEW.invoice_number IS NULL
           OR NEW.invoice_date IS NULL
           OR NEW.invoice_amount IS NULL
           OR NOT has_late_correction_audit THEN
          RAISE EXCEPTION 'Koreksi order lab terlambat harus dibuat melalui fungsi Super Admin yang ter-audit.';
        END IF;
      END IF;
    ELSE
      IF NEW.late_correction_type IS NOT NULL THEN
        RAISE EXCEPTION 'Jenis koreksi hanya dapat diisi melalui fungsi Super Admin.';
      END IF;
      IF treatment_status <> 'MENUNGGU_LAB' THEN
        RAISE EXCEPTION 'Dokter harus menandai tindakan Menunggu Lab sebelum order dibuat.';
      END IF;
      IF NEW.status <> 'ORDERED' OR NEW.late_correction_by IS NOT NULL THEN
        RAISE EXCEPTION 'Order lab biasa harus dimulai dengan status Order dibuat.';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.late_correction_reason IS DISTINCT FROM OLD.late_correction_reason
       OR NEW.late_correction_by IS DISTINCT FROM OLD.late_correction_by
       OR NEW.late_correction_type IS DISTINCT FROM OLD.late_correction_type THEN
      RAISE EXCEPTION 'Catatan koreksi order lab terlambat tidak dapat diubah.';
    END IF;

    IF NEW.treatment_job_id IS DISTINCT FROM OLD.treatment_job_id
      AND NOT COALESCE(treatment_allows_lab, false) THEN
      RAISE EXCEPTION 'Order lab hanya dapat dihubungkan ke layanan gigi palsu/prostodontik.';
    END IF;

    IF OLD.status = 'RECEIVED' AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'Status order yang sudah diterima tidak dapat diubah.';
    END IF;

    IF NEW.status <> OLD.status AND NOT (
      (OLD.status = 'ORDERED' AND NEW.status IN ('SENT', 'CANCELLED'))
      OR (OLD.status = 'SENT' AND NEW.status = 'IN_PROGRESS')
      OR (OLD.status = 'IN_PROGRESS' AND NEW.status = 'RECEIVED')
    ) THEN
      RAISE EXCEPTION 'Perubahan status order lab tidak valid.';
    END IF;

    IF NEW.status = 'RECEIVED'
       AND OLD.status <> 'RECEIVED'
       AND NEW.received_at IS NULL THEN
      RAISE EXCEPTION 'Tanggal hasil diterima wajib dicatat.';
    END IF;

    IF OLD.late_correction_type = 'PENDING_ORDER'
       AND OLD.status <> 'RECEIVED'
       AND (
         NEW.invoice_received_at IS NOT NULL
         OR NEW.invoice_number IS NOT NULL
         OR NEW.invoice_date IS NOT NULL
         OR NEW.invoice_amount IS NOT NULL
       ) THEN
      RAISE EXCEPTION 'Nota dan biaya lab hanya dapat dicatat setelah hasil diterima.';
    END IF;

    IF OLD.invoice_received_at IS NOT NULL AND (
      NEW.invoice_received_at IS DISTINCT FROM OLD.invoice_received_at
      OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
      OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date
      OR NEW.invoice_amount IS DISTINCT FROM OLD.invoice_amount
    ) THEN
      RAISE EXCEPTION 'Nota lab yang sudah dicatat tidak dapat diubah.';
    END IF;

    IF NEW.status = 'CANCELLED' AND OLD.status <> 'CANCELLED' THEN
      SELECT COUNT(*) INTO existing_payment_count
      FROM public.lab_order_payments AS payment
      WHERE payment.lab_order_id = OLD.id;

      IF existing_payment_count > 0 OR OLD.invoice_received_at IS NOT NULL THEN
        RAISE EXCEPTION 'Order lab yang sudah memiliki nota atau riwayat pembayaran tidak dapat dibatalkan.';
      END IF;
    END IF;
  END IF;

  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.require_doctor_lab_request_for_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_treatment_branch_id UUID;
  v_lab_requested_at TIMESTAMPTZ;
  v_treatment_status TEXT;
  v_has_late_correction_audit BOOLEAN := false;
BEGIN
  SELECT branch_id, lab_requested_at, status
  INTO v_treatment_branch_id, v_lab_requested_at, v_treatment_status
  FROM public.treatment_jobs
  WHERE id = NEW.treatment_job_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan untuk order laboratorium tidak ditemukan.';
  END IF;

  IF v_treatment_branch_id IS DISTINCT FROM NEW.branch_id THEN
    RAISE EXCEPTION 'Cabang order laboratorium harus sama dengan cabang tindakan.';
  END IF;

  IF NEW.late_correction_reason IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.lab_order_late_correction_audit audit
      WHERE audit.lab_order_id = NEW.id
        AND audit.treatment_job_id = NEW.treatment_job_id
        AND audit.branch_id = NEW.branch_id
        AND audit.auth_user_id = auth.uid()
        AND audit.corrected_by = NEW.late_correction_by
        AND audit.reason = NEW.late_correction_reason
        AND audit.correction_type = COALESCE(NEW.late_correction_type, 'RESULT_RECEIVED')
        AND audit.result_received_at IS NOT DISTINCT FROM NEW.received_at
    )
    INTO v_has_late_correction_audit;

    IF v_treatment_status NOT IN ('SELESAI', 'DISERAHKAN')
       OR NEW.created_by IS DISTINCT FROM NEW.late_correction_by
       OR NOT v_has_late_correction_audit THEN
      RAISE EXCEPTION 'Order lab susulan harus berasal dari RPC Super Admin dan audit yang cocok.';
    END IF;

    IF NEW.late_correction_type = 'PENDING_ORDER' THEN
      IF NEW.status <> 'ORDERED'
         OR NEW.received_at IS NOT NULL
         OR NEW.invoice_received_at IS NOT NULL
         OR NEW.invoice_number IS NOT NULL
         OR NEW.invoice_date IS NOT NULL
         OR NEW.invoice_amount IS NOT NULL THEN
        RAISE EXCEPTION 'Order susulan harus dimulai tanpa hasil atau nota lab.';
      END IF;
    ELSIF NEW.status <> 'RECEIVED' OR NEW.received_at IS NULL THEN
      RAISE EXCEPTION 'Koreksi hasil lab terlambat harus mencatat hasil yang sudah diterima.';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.late_correction_type IS NOT NULL THEN
    RAISE EXCEPTION 'Jenis koreksi hanya dapat diisi melalui fungsi Super Admin.';
  END IF;
  IF v_lab_requested_at IS NULL THEN
    RAISE EXCEPTION 'Order laboratorium hanya dapat dibuat setelah Dokter mengajukan permintaan.';
  END IF;

  IF v_treatment_status NOT IN ('DALAM_PROSES', 'MENUNGGU_LAB') THEN
    RAISE EXCEPTION 'Order laboratorium tidak dapat dibuat untuk tindakan yang sudah ditutup.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_pending_late_lab_order_for_completed_treatment(
  p_treatment_id UUID,
  p_lab_name TEXT,
  p_expected_at DATE,
  p_reason TEXT
)
RETURNS SETOF public.lab_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_user_id UUID := auth.uid();
  v_user public.user_accounts%ROWTYPE;
  v_treatment public.treatment_jobs%ROWTYPE;
  v_lab_order_id UUID := gen_random_uuid();
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_lab_name TEXT := btrim(COALESCE(p_lab_name, ''));
  v_order public.lab_orders%ROWTYPE;
BEGIN
  IF v_auth_user_id IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat membuat order lab susulan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = v_auth_user_id
    AND active = true
    AND role = 'SUPER_ADMIN';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun Super Admin aktif tidak ditemukan.'
      USING ERRCODE = '42501';
  END IF;

  IF p_treatment_id IS NULL THEN
    RAISE EXCEPTION 'Tindakan wajib dipilih.';
  END IF;
  IF char_length(v_lab_name) < 1 OR char_length(v_lab_name) > 150 THEN
    RAISE EXCEPTION 'Nama laboratorium wajib diisi maksimal 150 karakter.';
  END IF;
  IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Alasan order susulan wajib diisi 5 sampai 500 karakter.';
  END IF;

  SELECT *
  INTO v_treatment
  FROM public.treatment_jobs
  WHERE id = p_treatment_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan tidak ditemukan.';
  END IF;
  IF v_treatment.status NOT IN ('SELESAI', 'DISERAHKAN') THEN
    RAISE EXCEPTION 'Order susulan hanya tersedia untuk tindakan yang sudah selesai atau diserahkan.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.master_services service
    WHERE service.id = v_treatment.service_id
      AND (
        COALESCE(service.requires_lab, false)
        OR COALESCE(service.clinical_category = 'PROSTHODONTIC', false)
        OR COALESCE(service.category ILIKE '%PROSTHODONTIC%', false)
        OR regexp_replace(upper(COALESCE(service.category, '')), '[^A-Z0-9]', '', 'g') = 'GIGIPALSU'
        OR service.name ~* '(gigi[[:space:]]+(palsu|tiruan)|denture)'
      )
  ) THEN
    RAISE EXCEPTION 'Order susulan hanya dapat dibuat untuk layanan yang memerlukan laboratorium.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.lab_orders
    WHERE treatment_job_id = p_treatment_id
  ) THEN
    RAISE EXCEPTION 'Tindakan ini sudah memiliki order laboratorium.';
  END IF;

  INSERT INTO public.lab_order_late_correction_audit (
    lab_order_id,
    treatment_job_id,
    branch_id,
    original_treatment_status,
    original_completed_at,
    result_received_at,
    correction_type,
    corrected_by,
    auth_user_id,
    reason
  ) VALUES (
    v_lab_order_id,
    v_treatment.id,
    v_treatment.branch_id,
    v_treatment.status,
    v_treatment.completed_at,
    NULL,
    'PENDING_ORDER',
    v_user.id,
    v_auth_user_id,
    v_reason
  );

  INSERT INTO public.lab_orders (
    id,
    treatment_job_id,
    branch_id,
    lab_name,
    status,
    expected_at,
    late_correction_reason,
    late_correction_by,
    late_correction_type,
    created_by
  ) VALUES (
    v_lab_order_id,
    v_treatment.id,
    v_treatment.branch_id,
    v_lab_name,
    'ORDERED',
    p_expected_at,
    v_reason,
    v_user.id,
    'PENDING_ORDER',
    v_user.id
  )
  RETURNING * INTO v_order;

  RETURN NEXT v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_late_lab_order_result_received()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'RECEIVED'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.late_correction_type = 'PENDING_ORDER' THEN
    UPDATE public.lab_order_late_correction_audit
    SET result_received_at = NEW.received_at
    WHERE lab_order_id = NEW.id
      AND correction_type = 'PENDING_ORDER'
      AND result_received_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Audit order lab susulan tidak ditemukan saat menerima hasil.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lab_orders_record_late_result_received ON public.lab_orders;
CREATE TRIGGER lab_orders_record_late_result_received
  AFTER UPDATE OF status ON public.lab_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.record_late_lab_order_result_received();

REVOKE ALL ON FUNCTION public.validate_lab_order() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_lab_order() TO authenticated;
REVOKE ALL ON FUNCTION public.require_doctor_lab_request_for_order() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.require_doctor_lab_request_for_order() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_pending_late_lab_order_for_completed_treatment(UUID, TEXT, DATE, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_pending_late_lab_order_for_completed_treatment(UUID, TEXT, DATE, TEXT)
  TO authenticated;
REVOKE ALL ON FUNCTION public.record_late_lab_order_result_received() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_late_lab_order_result_received() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
