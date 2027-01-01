BEGIN;

CREATE TABLE IF NOT EXISTS public.assistant_treatment_incentive_correction_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id UUID NOT NULL REFERENCES public.patient_visits(id) ON DELETE RESTRICT,
  accrual_id UUID NOT NULL REFERENCES public.compensation_accruals(id) ON DELETE RESTRICT,
  previous_staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  new_staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  previous_treatment_job_id UUID NOT NULL REFERENCES public.treatment_jobs(id) ON DELETE RESTRICT,
  new_treatment_job_id UUID NOT NULL REFERENCES public.treatment_jobs(id) ON DELETE RESTRICT,
  previous_amount BIGINT NOT NULL,
  new_amount BIGINT NOT NULL,
  previous_rate_snapshot NUMERIC(12, 2) NOT NULL,
  new_rate_snapshot NUMERIC(12, 2) NOT NULL,
  refreshed_draft_payroll_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  correction_reason TEXT NOT NULL,
  corrected_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now())
);

ALTER TABLE public.assistant_treatment_incentive_correction_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.assistant_treatment_incentive_correction_audit FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.assistant_treatment_incentive_correction_audit TO authenticated;

DROP POLICY IF EXISTS "Super admins read assistant incentive correction audit"
  ON public.assistant_treatment_incentive_correction_audit;
CREATE POLICY "Super admins read assistant incentive correction audit"
  ON public.assistant_treatment_incentive_correction_audit
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

ALTER FUNCTION public.accrue_visit_staff_incentives(UUID)
  RENAME TO accrue_visit_staff_incentives_before_reconciliation;

REVOKE ALL ON FUNCTION public.accrue_visit_staff_incentives_before_reconciliation(UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_draft_payroll_after_assistant_incentive_change(
  p_payroll_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_gross_income BIGINT;
  v_total_compensation BIGINT;
  v_non_tax_deductions BIGINT;
  v_tax_item_id UUID;
  v_tax_item_count INTEGER;
  v_tax_rate NUMERIC;
  v_tax_amount BIGINT := 0;
  v_total_deductions BIGINT;
BEGIN
  SELECT
    COALESCE(SUM(item.amount_snapshot) FILTER (WHERE item.type = 'EARNING'), 0),
    COALESCE(SUM(item.amount_snapshot) FILTER (
      WHERE item.type = 'EARNING'
        AND item.description_snapshot !~* '^(gaji pokok|lembur disetujui)'
    ), 0),
    COALESCE(SUM(item.amount_snapshot) FILTER (
      WHERE item.type = 'DEDUCTION'
        AND item.description_snapshot NOT LIKE 'Potongan Pajak (%'
    ), 0),
    COUNT(*) FILTER (
      WHERE item.type = 'DEDUCTION'
        AND item.description_snapshot LIKE 'Potongan Pajak (%'
    ),
    (array_agg(item.id) FILTER (
      WHERE item.type = 'DEDUCTION'
        AND item.description_snapshot LIKE 'Potongan Pajak (%'
    ))[1]
  INTO
    v_gross_income,
    v_total_compensation,
    v_non_tax_deductions,
    v_tax_item_count,
    v_tax_item_id
  FROM public.payroll_items item
  WHERE item.payroll_id = p_payroll_id;

  IF v_tax_item_count > 1 THEN
    RAISE EXCEPTION 'Payroll DRAFT % memiliki lebih dari satu item pajak; koreksi insentif dibatalkan.', p_payroll_id;
  END IF;

  IF v_tax_item_id IS NOT NULL THEN
    SELECT substring(
      description_snapshot FROM '^Potongan Pajak \(([0-9]+([.][0-9]+)?)% dari bruto\)$'
    )::NUMERIC
    INTO v_tax_rate
    FROM public.payroll_items
    WHERE id = v_tax_item_id;

    IF v_tax_rate IS NULL OR v_tax_rate < 0 OR v_tax_rate > 100 THEN
      RAISE EXCEPTION 'Format tarif pajak payroll DRAFT % tidak valid; koreksi insentif dibatalkan.', p_payroll_id;
    END IF;

    v_tax_amount := ROUND(v_gross_income * v_tax_rate / 100)::BIGINT;
    UPDATE public.payroll_items
    SET amount_snapshot = v_tax_amount
    WHERE id = v_tax_item_id;
  END IF;

  v_total_deductions := v_non_tax_deductions + v_tax_amount;

  UPDATE public.monthly_payrolls
  SET total_compensation = v_total_compensation,
      total_deductions = v_total_deductions,
      net_salary = v_gross_income - v_total_deductions,
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = p_payroll_id
    AND status = 'DRAFT';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payroll % tidak lagi berstatus DRAFT; koreksi insentif dibatalkan.', p_payroll_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_draft_payroll_after_assistant_incentive_change(UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reconcile_visit_assistant_treatment_incentive(
  p_treatment_job_id UUID
)
RETURNS public.compensation_accruals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_visit_id UUID;
  v_branch_id UUID;
  v_assistant_id UUID;
  v_assistant_job_id UUID;
  v_assistant_amount BIGINT;
  v_treatment_date DATE;
  v_existing_count INTEGER;
  v_existing_accrual public.compensation_accruals%ROWTYPE;
  v_payroll_id UUID;
  v_payroll_ids UUID[] := ARRAY[]::UUID[];
  v_updated_accrual public.compensation_accruals%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk menghitung insentif asisten.'
      USING ERRCODE = '42501';
  END IF;

  SELECT job.visit_id, job.branch_id
  INTO v_visit_id, v_branch_id
  FROM public.treatment_jobs job
  WHERE job.id = p_treatment_job_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan tidak ditemukan.';
  END IF;

  IF NOT (
    public.is_super_admin()
    OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_branch_id))
    OR public.user_can_manage_treatment_branch(v_branch_id)
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke kunjungan ini.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.patient_visits visit
  WHERE visit.id = v_visit_id
  FOR UPDATE;

  IF NOT EXISTS (
    SELECT 1
    FROM public.invoices invoice
    WHERE invoice.visit_id = v_visit_id
      AND invoice.status <> 'CANCELLED'
  ) OR EXISTS (
    SELECT 1
    FROM public.invoices invoice
    WHERE invoice.visit_id = v_visit_id
      AND invoice.status NOT IN ('PAID', 'CANCELLED')
  ) THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.treatment_jobs job
    WHERE job.visit_id = v_visit_id
      AND job.status <> 'DIBATALKAN'
      AND (
        job.status NOT IN ('SELESAI', 'DISERAHKAN')
        OR (
          SELECT COUNT(*)
          FROM public.invoices invoice
          JOIN public.invoice_items item ON item.invoice_id = invoice.id
          WHERE invoice.visit_id = v_visit_id
            AND invoice.status <> 'CANCELLED'
            AND item.treatment_job_id = job.id
        ) <> 1
      )
  ) THEN
    RETURN NULL;
  END IF;

  SELECT candidate.staff_id, candidate.job_id, candidate.amount
  INTO v_assistant_id, v_assistant_job_id, v_assistant_amount
  FROM (
    SELECT
      assistant.id AS staff_id,
      job.id AS job_id,
      rate.amount,
      ROW_NUMBER() OVER (ORDER BY rate.amount DESC, job.id, assistant.id) AS rate_rank
    FROM public.treatment_jobs job
    JOIN public.staff assistant
      ON assistant.id = job.pic_assistant_id
     AND assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')
     AND assistant.active
     AND assistant.employment_status = 'ACTIVE'
    JOIN public.patient_visits visit ON visit.id = job.visit_id
    JOIN public.assistant_treatment_incentive_rates rate
      ON rate.service_id = job.service_id
     AND rate.is_active
    WHERE job.visit_id = v_visit_id
      AND job.status IN ('SELESAI', 'DISERAHKAN')
      AND NOT EXISTS (
        SELECT 1
        FROM public.master_services service
        WHERE service.id = job.service_id
          AND service.code = 'CONSULTATION'
      )
      AND (
        assistant.position <> 'BRANCH_ADMIN'
        OR assistant.branch_id = job.branch_id
        OR EXISTS (
          SELECT 1
          FROM public.staff_shift_assignments assignment
          WHERE assignment.staff_id = assistant.id
            AND assignment.branch_id = job.branch_id
            AND assignment.date = (visit.visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE
            AND assignment.active = true
        )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.staff_compensation_rules individual_rule
        WHERE individual_rule.staff_id = assistant.id
          AND individual_rule.is_active
          AND individual_rule.rule_type_snapshot IN ('PERCENTAGE', 'FIXED_PER_TREATMENT')
          AND individual_rule.value_snapshot > 0
          AND (individual_rule.service_id IS NULL OR individual_rule.service_id = job.service_id)
          AND (individual_rule.branch_id IS NULL OR individual_rule.branch_id = job.branch_id)
          AND (
            individual_rule.effective_start_date IS NULL
            OR individual_rule.effective_start_date <= COALESCE(
              (job.completed_at AT TIME ZONE 'UTC')::DATE, CURRENT_DATE
            )
          )
          AND (
            individual_rule.effective_end_date IS NULL
            OR individual_rule.effective_end_date >= COALESCE(
              (job.completed_at AT TIME ZONE 'UTC')::DATE, CURRENT_DATE
            )
          )
      )
  ) candidate
  WHERE candidate.rate_rank = 1;

  IF v_assistant_id IS NULL OR v_assistant_job_id IS NULL OR v_assistant_amount <= 0 THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*)
  INTO v_existing_count
  FROM public.compensation_accruals accrual
  JOIN public.treatment_jobs job ON job.id::TEXT = accrual.source_id
  WHERE job.visit_id = v_visit_id
    AND accrual.rule_id_snapshot = 'ASSISTANT_TREATMENT_BASE_V1';

  IF v_existing_count > 1 THEN
    RAISE EXCEPTION 'Ditemukan lebih dari satu akrual insentif asisten untuk kunjungan %. Koreksi otomatis dibatalkan.', v_visit_id;
  END IF;

  IF v_existing_count = 0 THEN
    INSERT INTO public.compensation_accruals (
      staff_id, branch_id, rule_id_snapshot, rule_type_snapshot,
      value_snapshot, base_amount_snapshot, amount, source_id, accrued_at
    )
    VALUES (
      v_assistant_id, v_branch_id, 'ASSISTANT_TREATMENT_BASE_V1',
      'FIXED_PER_TREATMENT', v_assistant_amount, 0, v_assistant_amount,
      v_assistant_job_id::TEXT, timezone('utc'::TEXT, now())
    )
    RETURNING * INTO v_updated_accrual;
    RETURN v_updated_accrual;
  END IF;

  SELECT accrual.*
  INTO v_existing_accrual
  FROM public.compensation_accruals accrual
  JOIN public.treatment_jobs job ON job.id::TEXT = accrual.source_id
  WHERE job.visit_id = v_visit_id
    AND accrual.rule_id_snapshot = 'ASSISTANT_TREATMENT_BASE_V1'
  FOR UPDATE OF accrual;

  IF v_existing_accrual.staff_id = v_assistant_id
    AND v_existing_accrual.source_id = v_assistant_job_id::TEXT
    AND v_existing_accrual.amount = v_assistant_amount
    AND v_existing_accrual.value_snapshot = v_assistant_amount THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.journal_entries journal
    WHERE journal.source_type = 'COMPENSATION'
      AND journal.source_id = v_existing_accrual.id::TEXT
  ) THEN
    RAISE EXCEPTION 'Akrual insentif asisten sudah memiliki jurnal; koreksi otomatis tidak diizinkan.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payroll_items item
    JOIN public.monthly_payrolls payroll ON payroll.id = item.payroll_id
    WHERE item.source_id = v_existing_accrual.id::TEXT
      AND payroll.status <> 'DRAFT'
  ) THEN
    RAISE EXCEPTION 'Akrual insentif asisten sudah terhubung ke payroll non-DRAFT; koreksi otomatis tidak diizinkan.';
  END IF;

  IF v_existing_accrual.staff_id <> v_assistant_id
    AND EXISTS (
      SELECT 1
      FROM public.payroll_items item
      WHERE item.source_id = v_existing_accrual.id::TEXT
    ) THEN
    RAISE EXCEPTION 'Penerima insentif berubah dan akrual sudah masuk payroll DRAFT; koreksi otomatis lintas staf tidak diizinkan.';
  END IF;

  FOR v_payroll_id IN
    SELECT DISTINCT payroll.id
    FROM public.payroll_items item
    JOIN public.monthly_payrolls payroll ON payroll.id = item.payroll_id
    WHERE item.source_id = v_existing_accrual.id::TEXT
      AND payroll.status = 'DRAFT'
    ORDER BY payroll.id
  LOOP
    PERFORM 1
    FROM public.monthly_payrolls payroll
    WHERE payroll.id = v_payroll_id
      AND payroll.status = 'DRAFT'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Status payroll berubah saat koreksi insentif; silakan hitung ulang setelah memeriksa payroll.';
    END IF;

    v_payroll_ids := array_append(v_payroll_ids, v_payroll_id);
  END LOOP;

  SELECT (job.completed_at AT TIME ZONE 'UTC')::DATE
  INTO v_treatment_date
  FROM public.treatment_jobs job
  WHERE job.id = v_assistant_job_id;

  UPDATE public.compensation_accruals
  SET staff_id = v_assistant_id,
      branch_id = v_branch_id,
      value_snapshot = v_assistant_amount,
      amount = v_assistant_amount,
      source_id = v_assistant_job_id::TEXT
  WHERE id = v_existing_accrual.id
  RETURNING * INTO v_updated_accrual;

  UPDATE public.payroll_items
  SET amount_snapshot = v_assistant_amount,
      description_snapshot = format('Total Insentif Portal (#%s)', v_assistant_job_id)
  WHERE source_id = v_existing_accrual.id::TEXT
    AND type = 'EARNING';

  FOREACH v_payroll_id IN ARRAY v_payroll_ids
  LOOP
    PERFORM public.refresh_draft_payroll_after_assistant_incentive_change(v_payroll_id);
  END LOOP;

  INSERT INTO public.assistant_treatment_incentive_correction_audit (
    visit_id,
    accrual_id,
    previous_staff_id,
    new_staff_id,
    previous_treatment_job_id,
    new_treatment_job_id,
    previous_amount,
    new_amount,
    previous_rate_snapshot,
    new_rate_snapshot,
    refreshed_draft_payroll_ids,
    correction_reason,
    corrected_by
  )
  VALUES (
    v_visit_id,
    v_existing_accrual.id,
    v_existing_accrual.staff_id,
    v_assistant_id,
    v_existing_accrual.source_id::UUID,
    v_assistant_job_id,
    v_existing_accrual.amount,
    v_assistant_amount,
    v_existing_accrual.value_snapshot,
    v_assistant_amount,
    v_payroll_ids,
    format(
      'Insentif dihitung ulang berdasarkan tarif tertinggi setelah perubahan tindakan kunjungan pada %s.',
      COALESCE(v_treatment_date::TEXT, 'tanggal tindakan tidak tersedia')
    ),
    auth.uid()
  );

  RETURN v_updated_accrual;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_visit_assistant_treatment_incentive(UUID)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.accrue_visit_staff_incentives(p_treatment_job_id UUID)
RETURNS SETOF public.compensation_accruals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated_accrual public.compensation_accruals%ROWTYPE;
BEGIN
  RETURN QUERY
  SELECT *
  FROM public.accrue_visit_staff_incentives_before_reconciliation(p_treatment_job_id);

  v_updated_accrual := public.reconcile_visit_assistant_treatment_incentive(p_treatment_job_id);
  IF v_updated_accrual.id IS NOT NULL THEN
    RETURN NEXT v_updated_accrual;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.accrue_visit_staff_incentives(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accrue_visit_staff_incentives(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
