BEGIN;

UPDATE public.assistant_treatment_incentive_rates rate
SET is_active = false,
    updated_at = timezone('utc'::TEXT, now())
FROM public.master_services service
WHERE service.id = rate.service_id
  AND service.code = 'CONSULTATION'
  AND rate.is_active;

UPDATE public.staff_referral_incentive_rates rate
SET is_active = false,
    updated_at = timezone('utc'::TEXT, now())
WHERE rate.service_name IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.master_services service
    WHERE service.code = 'CONSULTATION'
      AND lower(regexp_replace(trim(service.name), '[^a-zA-Z0-9]', '', 'g'))
        = lower(regexp_replace(trim(rate.service_name), '[^a-zA-Z0-9]', '', 'g'))
  )
  AND rate.is_active;

UPDATE public.staff_compensation_rules rule
SET is_active = false,
    updated_at = timezone('utc'::TEXT, now())
FROM public.staff assistant, public.master_services service
WHERE assistant.id = rule.staff_id
  AND assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')
  AND service.id = rule.service_id
  AND service.code = 'CONSULTATION'
  AND rule.rule_type_snapshot IN ('PERCENTAGE', 'FIXED_PER_TREATMENT')
  AND rule.is_active;

CREATE OR REPLACE FUNCTION public.prevent_consultation_staff_incentives()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.is_active
    AND NEW.rule_type_snapshot IN ('PERCENTAGE', 'FIXED_PER_TREATMENT')
    AND NEW.service_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.master_services service
      JOIN public.staff assistant ON assistant.id = NEW.staff_id
      WHERE service.id = NEW.service_id
        AND service.code = 'CONSULTATION'
        AND assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')
    )
  THEN
    RAISE EXCEPTION 'Aturan insentif asisten/admin tidak dapat ditetapkan untuk konsultasi.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_consultation_staff_incentive_rules
  ON public.staff_compensation_rules;
CREATE TRIGGER prevent_consultation_staff_incentive_rules
  BEFORE INSERT OR UPDATE OF staff_id, service_id, rule_type_snapshot, is_active
  ON public.staff_compensation_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_consultation_staff_incentives();

CREATE OR REPLACE FUNCTION public.prevent_consultation_shared_incentive_rates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.is_active AND EXISTS (
    SELECT 1
    FROM public.master_services service
    WHERE service.id = NEW.service_id
      AND service.code = 'CONSULTATION'
  ) THEN
    RAISE EXCEPTION 'Konsultasi tidak dapat diatur sebagai tindakan insentif asisten.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_consultation_assistant_shared_rate
  ON public.assistant_treatment_incentive_rates;
CREATE TRIGGER prevent_consultation_assistant_shared_rate
  BEFORE INSERT OR UPDATE OF service_id, is_active
  ON public.assistant_treatment_incentive_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_consultation_shared_incentive_rates();

CREATE OR REPLACE FUNCTION public.prevent_consultation_referral_rates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.is_active
    AND NEW.service_name IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.master_services service
      WHERE service.code = 'CONSULTATION'
        AND lower(regexp_replace(trim(service.name), '[^a-zA-Z0-9]', '', 'g'))
          = lower(regexp_replace(trim(NEW.service_name), '[^a-zA-Z0-9]', '', 'g'))
    )
  THEN
    RAISE EXCEPTION 'Konsultasi tidak dapat diatur sebagai tindakan insentif referral.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_consultation_referral_rate
  ON public.staff_referral_incentive_rates;
CREATE TRIGGER prevent_consultation_referral_rate
  BEFORE INSERT OR UPDATE OF service_name, is_active
  ON public.staff_referral_incentive_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_consultation_referral_rates();

CREATE OR REPLACE FUNCTION public.prevent_consultation_staff_accruals()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.treatment_jobs job
    JOIN public.master_services service ON service.id = job.service_id
    WHERE service.code = 'CONSULTATION'
      AND (
        (
          NEW.rule_id_snapshot = 'STAFF_VISIT_REFERRAL_RP3000_V1'
          AND NEW.source_id =
            'referral:visit:' || job.visit_id::TEXT || ':treatment:' || job.id::TEXT
        )
        OR (
          NEW.source_id = job.id::TEXT
          AND NEW.staff_id = job.pic_assistant_id
          AND (
            NEW.rule_id_snapshot = 'ASSISTANT_TREATMENT_BASE_V1'
            OR EXISTS (
              SELECT 1
              FROM public.staff_compensation_rules rule
              JOIN public.staff assistant ON assistant.id = rule.staff_id
              WHERE rule.id::TEXT = NEW.rule_id_snapshot
                AND rule.staff_id = NEW.staff_id
                AND assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')
            )
          )
        )
      )
  ) THEN
    RAISE EXCEPTION 'Konsultasi tidak menghasilkan insentif asisten/admin atau referral.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_consultation_staff_accrual
  ON public.compensation_accruals;
CREATE TRIGGER prevent_consultation_staff_accrual
  BEFORE INSERT ON public.compensation_accruals
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_consultation_staff_accruals();

CREATE OR REPLACE FUNCTION public.accrue_visit_staff_incentives(p_treatment_job_id UUID)
RETURNS SETOF public.compensation_accruals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_visit_id UUID;
  v_branch_id UUID;
  v_referrer_id UUID;
  v_referrer_position TEXT;
  v_referral_job_id UUID;
  v_referral_amount BIGINT;
  v_assistant_id UUID;
  v_assistant_job_id UUID;
  v_assistant_amount BIGINT;
  v_accrued_at TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk mencatat insentif kunjungan.'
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
    SELECT 1 FROM public.invoices invoice
    WHERE invoice.visit_id = v_visit_id
      AND invoice.status <> 'CANCELLED'
  ) OR EXISTS (
    SELECT 1 FROM public.invoices invoice
    WHERE invoice.visit_id = v_visit_id
      AND invoice.status <> 'CANCELLED'
      AND invoice.status <> 'PAID'
  ) THEN
    RETURN;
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
    RETURN;
  END IF;

  SELECT booking.referring_staff_id, staff.position
  INTO v_referrer_id, v_referrer_position
  FROM public.patient_visits visit
  JOIN public.bookings booking ON booking.id = visit.booking_id
  JOIN public.staff staff ON staff.id = booking.referring_staff_id
  WHERE visit.id = v_visit_id
    AND staff.position IN ('BRANCH_ADMIN', 'ASSISTANT')
    AND staff.active
    AND staff.employment_status = 'ACTIVE';

  SELECT candidate.job_id, candidate.amount
  INTO v_referral_job_id, v_referral_amount
  FROM (
    SELECT
      job.id AS job_id,
      rate.amount,
      ROW_NUMBER() OVER (ORDER BY rate.amount DESC, job.id) AS rate_rank
    FROM public.treatment_jobs job
    JOIN LATERAL (
      SELECT configured_rate.amount
      FROM public.staff_referral_incentive_rates configured_rate
      WHERE configured_rate.staff_position = v_referrer_position
        AND configured_rate.is_active
        AND (
          configured_rate.service_name IS NULL
          OR lower(regexp_replace(trim(configured_rate.service_name), '[^a-zA-Z0-9]', '', 'g'))
            = lower(regexp_replace(trim(job.service_name_snapshot), '[^a-zA-Z0-9]', '', 'g'))
        )
      ORDER BY (configured_rate.service_name IS NOT NULL) DESC
      LIMIT 1
    ) rate ON true
    WHERE job.visit_id = v_visit_id
      AND job.status IN ('SELESAI', 'DISERAHKAN')
      AND NOT EXISTS (
        SELECT 1
        FROM public.master_services service
        WHERE service.id = job.service_id
          AND service.code = 'CONSULTATION'
      )
  ) candidate
  WHERE candidate.rate_rank = 1;

  v_accrued_at := timezone('utc'::TEXT, now());

  IF v_referrer_id IS NOT NULL
    AND v_referral_job_id IS NOT NULL
    AND v_referral_amount > 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.compensation_accruals accrual
      WHERE accrual.rule_id_snapshot = 'STAFF_VISIT_REFERRAL_RP3000_V1'
        AND (
          accrual.source_id = 'referral:visit:' || v_visit_id::TEXT
          OR accrual.source_id LIKE 'referral:visit:' || v_visit_id::TEXT || ':treatment:%'
        )
    )
  THEN
    RETURN QUERY
    INSERT INTO public.compensation_accruals (
      staff_id, branch_id, rule_id_snapshot, rule_type_snapshot,
      value_snapshot, base_amount_snapshot, amount, source_id, accrued_at
    )
    VALUES (
      v_referrer_id, v_branch_id, 'STAFF_VISIT_REFERRAL_RP3000_V1',
      'STAFF_VISIT_REFERRAL', v_referral_amount, 0, v_referral_amount,
      'referral:visit:' || v_visit_id::TEXT || ':treatment:' || v_referral_job_id::TEXT,
      v_accrued_at
    )
    ON CONFLICT DO NOTHING
    RETURNING *;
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

  IF v_assistant_id IS NOT NULL
    AND v_assistant_job_id IS NOT NULL
    AND v_assistant_amount > 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.compensation_accruals accrual
      JOIN public.treatment_jobs job ON job.id::TEXT = accrual.source_id
      WHERE job.visit_id = v_visit_id
        AND accrual.staff_id = v_assistant_id
        AND accrual.rule_id_snapshot = 'ASSISTANT_TREATMENT_BASE_V1'
    )
  THEN
    RETURN QUERY
    INSERT INTO public.compensation_accruals (
      staff_id, branch_id, rule_id_snapshot, rule_type_snapshot,
      value_snapshot, base_amount_snapshot, amount, source_id, accrued_at
    )
    VALUES (
      v_assistant_id, v_branch_id, 'ASSISTANT_TREATMENT_BASE_V1',
      'FIXED_PER_TREATMENT', v_assistant_amount, 0, v_assistant_amount,
      v_assistant_job_id::TEXT, v_accrued_at
    )
    ON CONFLICT DO NOTHING
    RETURNING *;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.accrue_visit_staff_incentives(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accrue_visit_staff_incentives(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
