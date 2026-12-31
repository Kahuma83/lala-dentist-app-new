BEGIN;

CREATE TABLE IF NOT EXISTS public.gipal_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patient_profiles(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.dental_branches(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  print_treatment_job_id UUID NOT NULL UNIQUE REFERENCES public.treatment_jobs(id) ON DELETE RESTRICT,
  print_invoice_item_id UUID NOT NULL UNIQUE REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  insertion_invoice_item_id UUID NOT NULL UNIQUE REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  insertion_treatment_job_id UUID UNIQUE REFERENCES public.treatment_jobs(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  CONSTRAINT gipal_cases_distinct_invoice_items
    CHECK (print_invoice_item_id <> insertion_invoice_item_id),
  CONSTRAINT gipal_cases_distinct_treatment_stages
    CHECK (insertion_treatment_job_id IS NULL OR insertion_treatment_job_id <> print_treatment_job_id)
);

CREATE INDEX IF NOT EXISTS idx_gipal_cases_branch ON public.gipal_cases(branch_id);
CREATE INDEX IF NOT EXISTS idx_gipal_cases_invoice ON public.gipal_cases(invoice_id);
CREATE INDEX IF NOT EXISTS idx_gipal_cases_patient ON public.gipal_cases(patient_id);

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS gipal_case_id UUID
  REFERENCES public.gipal_cases(id) ON DELETE RESTRICT;

ALTER TABLE public.gipal_cases
  ADD COLUMN IF NOT EXISTS insertion_booking_id UUID
  REFERENCES public.bookings(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_bookings_gipal_case
  ON public.bookings(gipal_case_id)
  WHERE gipal_case_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_one_active_gipal_case
  ON public.bookings(gipal_case_id)
  WHERE gipal_case_id IS NOT NULL
    AND status IN ('PENDING', 'CONFIRMED');

CREATE INDEX IF NOT EXISTS idx_gipal_cases_insertion_booking
  ON public.gipal_cases(insertion_booking_id);

ALTER TABLE public.gipal_cases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gipal_cases_branch_read ON public.gipal_cases;
CREATE POLICY gipal_cases_branch_read
  ON public.gipal_cases
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.user_can_access_branch(branch_id)
    OR public.user_can_manage_treatment_branch(branch_id)
  );

REVOKE ALL ON TABLE public.gipal_cases FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.gipal_cases FROM authenticated;
GRANT SELECT ON public.gipal_cases TO authenticated;

CREATE OR REPLACE FUNCTION public.create_gipal_case(
  p_invoice_id UUID,
  p_print_treatment_job_id UUID,
  p_print_invoice_item_id UUID,
  p_insertion_invoice_item_id UUID
)
RETURNS public.gipal_cases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases;
  v_invoice public.invoices;
  v_print_job public.treatment_jobs;
  v_print_item public.invoice_items;
  v_insertion_item public.invoice_items;
  v_print_service_name TEXT;
  v_insertion_service_name TEXT;
  v_print_service_price BIGINT;
  v_insertion_service_price BIGINT;
  v_insertion_service_active BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk mendaftarkan kasus GIPAL.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;
  SELECT * INTO v_print_job
  FROM public.treatment_jobs
  WHERE id = p_print_treatment_job_id;
  SELECT * INTO v_print_item
  FROM public.invoice_items
  WHERE id = p_print_invoice_item_id;
  SELECT * INTO v_insertion_item
  FROM public.invoice_items
  WHERE id = p_insertion_invoice_item_id;

  IF v_invoice.id IS NULL OR v_print_job.id IS NULL
    OR v_print_item.id IS NULL OR v_insertion_item.id IS NULL THEN
    RAISE EXCEPTION 'Invoice atau item tindakan GIPAL tidak ditemukan.';
  END IF;
  IF NOT (
    public.is_super_admin()
    OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_invoice.branch_id))
    OR public.user_can_manage_treatment_branch(v_invoice.branch_id)
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke kasus GIPAL ini.'
      USING ERRCODE = '42501';
  END IF;

  SELECT name, base_price INTO v_print_service_name, v_print_service_price
  FROM public.master_services
  WHERE id = v_print_job.service_id;
  SELECT service.name, service.base_price, service.is_active
  INTO v_insertion_service_name, v_insertion_service_price, v_insertion_service_active
  FROM public.master_services service
  WHERE service.id = v_insertion_item.service_id;

  IF v_invoice.status = 'CANCELLED'
    OR v_invoice.visit_id <> v_print_job.visit_id
    OR v_invoice.patient_id <> v_print_job.patient_id
    OR v_invoice.branch_id <> v_print_job.branch_id
    OR v_print_job.status NOT IN ('SELESAI', 'DISERAHKAN', 'MENUNGGU_LAB')
    OR v_print_item.invoice_id <> v_invoice.id
    OR v_print_item.treatment_job_id IS DISTINCT FROM v_print_job.id
    OR v_print_item.service_id IS DISTINCT FROM v_print_job.service_id
    OR v_print_item.quantity <> 1
    OR v_print_item.unit_price_snapshot <> v_print_service_price
    OR v_print_item.amount <> v_print_service_price
    OR v_insertion_item.invoice_id <> v_invoice.id
    OR v_insertion_item.treatment_job_id IS NOT NULL
    OR v_insertion_item.quantity <> 1
    OR v_insertion_item.unit_price_snapshot <> v_insertion_service_price
    OR v_insertion_item.amount <> v_insertion_service_price
    OR COALESCE(v_print_service_name, '') !~* '(^|[^a-z0-9])cetak([^a-z0-9]|$)'
    OR COALESCE(v_print_service_name, '') !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
    OR COALESCE(v_insertion_service_name, '') !~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
    OR COALESCE(v_insertion_service_name, '') !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
    OR NOT COALESCE(v_insertion_service_active, false) THEN
    RAISE EXCEPTION 'Data invoice harus memuat satu tindakan Cetak GIPAL dan satu item Insersi GIPAL untuk pasien, cabang, dan kunjungan yang sama.';
  END IF;

  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE print_treatment_job_id = v_print_job.id;
  IF FOUND THEN
    IF v_case.invoice_id <> v_invoice.id
      OR v_case.print_invoice_item_id <> v_print_item.id
      OR v_case.insertion_invoice_item_id <> v_insertion_item.id THEN
      RAISE EXCEPTION 'Tindakan Cetak GIPAL sudah terhubung ke invoice paket lain.';
    END IF;
    RETURN v_case;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.gipal_cases existing
    WHERE existing.insertion_treatment_job_id = v_print_job.id
  ) THEN
    RAISE EXCEPTION 'Tindakan ini sudah dipakai sebagai tahap Insersi pada kasus GIPAL lain.';
  END IF;

  INSERT INTO public.gipal_cases (
    patient_id,
    branch_id,
    invoice_id,
    print_treatment_job_id,
    print_invoice_item_id,
    insertion_invoice_item_id
  )
  VALUES (
    v_invoice.patient_id,
    v_invoice.branch_id,
    v_invoice.id,
    v_print_job.id,
    v_print_item.id,
    v_insertion_item.id
  )
  RETURNING * INTO v_case;

  RETURN v_case;
END;
$$;

CREATE OR REPLACE FUNCTION public.link_gipal_insertion(
  p_case_id UUID,
  p_treatment_job_id UUID
)
RETURNS public.gipal_cases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases;
  v_job public.treatment_jobs;
  v_item public.invoice_items;
  v_service_name TEXT;
  v_invoice_status TEXT;
  v_print_visit_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk menghubungkan Insersi GIPAL.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE id = p_case_id
  FOR UPDATE;
  SELECT * INTO v_job
  FROM public.treatment_jobs
  WHERE id = p_treatment_job_id;
  SELECT * INTO v_item
  FROM public.invoice_items
  WHERE id = v_case.insertion_invoice_item_id
    AND invoice_id = v_case.invoice_id;
  SELECT service.name INTO v_service_name
  FROM public.master_services service
  WHERE service.id = v_job.service_id;
  SELECT status INTO v_invoice_status
  FROM public.invoices
  WHERE id = v_case.invoice_id;
  SELECT visit_id INTO v_print_visit_id
  FROM public.treatment_jobs
  WHERE id = v_case.print_treatment_job_id;

  IF v_case.id IS NULL OR v_job.id IS NULL OR v_item.id IS NULL THEN
    RAISE EXCEPTION 'Kasus GIPAL, item paket, atau tindakan Insersi tidak ditemukan.';
  END IF;
  IF NOT (
    public.is_super_admin()
    OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_case.branch_id))
    OR public.user_can_manage_treatment_branch(v_case.branch_id)
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke kasus GIPAL ini.'
      USING ERRCODE = '42501';
  END IF;
  IF v_invoice_status = 'CANCELLED'
    OR v_job.patient_id <> v_case.patient_id
    OR v_job.branch_id <> v_case.branch_id
    OR v_job.id = v_case.print_treatment_job_id
    OR v_job.visit_id = v_print_visit_id
    OR v_job.status = 'DIBATALKAN'
    OR EXISTS (
      SELECT 1
      FROM public.gipal_cases existing
      WHERE existing.print_treatment_job_id = v_job.id
        AND existing.id <> v_case.id
    )
    OR v_item.service_id IS DISTINCT FROM v_job.service_id
    OR COALESCE(v_service_name, '') !~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
    OR COALESCE(v_service_name, '') !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)' THEN
    RAISE EXCEPTION 'Tindakan harus berupa Insersi GIPAL aktif untuk pasien dan cabang kasus ini.';
  END IF;
  IF v_case.insertion_treatment_job_id IS NOT NULL
    AND v_case.insertion_treatment_job_id <> v_job.id THEN
    RAISE EXCEPTION 'Kasus GIPAL ini sudah ditautkan ke tindakan Insersi lain.';
  END IF;
  IF v_item.treatment_job_id IS NOT NULL AND v_item.treatment_job_id <> v_job.id THEN
    RAISE EXCEPTION 'Item invoice paket Insersi sudah ditautkan ke tindakan lain.';
  END IF;

  UPDATE public.invoice_items
  SET treatment_job_id = v_job.id
  WHERE id = v_item.id
    AND (treatment_job_id IS NULL OR treatment_job_id = v_job.id);

  UPDATE public.gipal_cases
  SET insertion_treatment_job_id = v_job.id,
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = v_case.id
  RETURNING * INTO v_case;

  RETURN v_case;
END;
$$;

CREATE OR REPLACE FUNCTION public.accrue_gipal_stage_incentives(p_treatment_job_id UUID)
RETURNS SETOF public.compensation_accruals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases;
  v_job public.treatment_jobs;
  v_print_visit_id UUID;
  v_referrer_id UUID;
  v_referrer_position TEXT;
  v_referral_amount BIGINT;
  v_assistant_amount BIGINT;
  v_item_id UUID;
  v_invoice_paid BOOLEAN;
  v_accrued_at TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk mencatat insentif GIPAL.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE print_treatment_job_id = p_treatment_job_id
     OR insertion_treatment_job_id = p_treatment_job_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF NOT (
    public.is_super_admin()
    OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_case.branch_id))
    OR public.user_can_manage_treatment_branch(v_case.branch_id)
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke kasus GIPAL ini.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_job
  FROM public.treatment_jobs
  WHERE id = p_treatment_job_id;
  IF v_job.id IS NULL OR v_job.status NOT IN ('SELESAI', 'DISERAHKAN') THEN
    RETURN;
  END IF;

  v_item_id := CASE
    WHEN v_job.id = v_case.print_treatment_job_id THEN v_case.print_invoice_item_id
    ELSE v_case.insertion_invoice_item_id
  END;
  SELECT EXISTS (
    SELECT 1
    FROM public.invoices invoice
    JOIN public.invoice_items item ON item.invoice_id = invoice.id
    WHERE invoice.id = v_case.invoice_id
      AND invoice.status = 'PAID'
      AND item.id = v_item_id
      AND item.treatment_job_id = v_job.id
  ) INTO v_invoice_paid;
  IF NOT v_invoice_paid THEN
    RETURN;
  END IF;

  SELECT visit.id
  INTO v_print_visit_id
  FROM public.treatment_jobs print_job
  JOIN public.patient_visits visit ON visit.id = print_job.visit_id
  WHERE print_job.id = v_case.print_treatment_job_id;
  IF v_print_visit_id IS NULL THEN
    RAISE EXCEPTION 'Kunjungan awal kasus GIPAL tidak ditemukan.';
  END IF;

  v_accrued_at := COALESCE(v_job.completed_at, timezone('utc'::TEXT, now()));

  SELECT booking.referring_staff_id, staff.position
  INTO v_referrer_id, v_referrer_position
  FROM public.patient_visits visit
  JOIN public.bookings booking ON booking.id = visit.booking_id
  JOIN public.staff staff ON staff.id = booking.referring_staff_id
  WHERE visit.id = v_print_visit_id
    AND staff.position IN ('BRANCH_ADMIN', 'ASSISTANT')
    AND staff.active
    AND staff.employment_status = 'ACTIVE';

  IF v_referrer_id IS NOT NULL THEN
    SELECT rate.amount INTO v_referral_amount
    FROM public.staff_referral_incentive_rates rate
    WHERE rate.staff_position = v_referrer_position
      AND rate.is_active
      AND (
        rate.service_name IS NULL
        OR lower(regexp_replace(trim(rate.service_name), '[^a-zA-Z0-9]', '', 'g'))
          = lower(regexp_replace(trim(v_job.service_name_snapshot), '[^a-zA-Z0-9]', '', 'g'))
      )
    ORDER BY (rate.service_name IS NOT NULL) DESC
    LIMIT 1;

    IF COALESCE(v_referral_amount, 0) > 0 THEN
      RETURN QUERY
      INSERT INTO public.compensation_accruals (
        staff_id, branch_id, rule_id_snapshot, rule_type_snapshot,
        value_snapshot, base_amount_snapshot, amount, source_id, accrued_at
      )
      SELECT
        v_referrer_id, v_job.branch_id, 'STAFF_VISIT_REFERRAL_RP3000_V1',
        'STAFF_VISIT_REFERRAL', v_referral_amount, 0, v_referral_amount,
        'referral:visit:' || v_print_visit_id::TEXT || ':treatment:' || v_job.id::TEXT,
        v_accrued_at
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.compensation_accruals existing
        WHERE existing.staff_id = v_referrer_id
          AND existing.rule_id_snapshot = 'STAFF_VISIT_REFERRAL_RP3000_V1'
          AND existing.source_id =
            'referral:visit:' || v_print_visit_id::TEXT || ':treatment:' || v_job.id::TEXT
      )
      ON CONFLICT DO NOTHING
      RETURNING *;
    END IF;
  END IF;

  SELECT rate.amount INTO v_assistant_amount
  FROM public.staff assistant
  JOIN public.assistant_treatment_incentive_rates rate
    ON rate.service_id = v_job.service_id
   AND rate.is_active
  JOIN public.patient_visits visit ON visit.id = v_job.visit_id
  WHERE assistant.id = v_job.pic_assistant_id
    AND assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')
    AND assistant.active
    AND assistant.employment_status = 'ACTIVE'
    AND (
      assistant.position <> 'BRANCH_ADMIN'
      OR assistant.branch_id = v_job.branch_id
      OR EXISTS (
        SELECT 1
        FROM public.staff_shift_assignments assignment
        WHERE assignment.staff_id = assistant.id
          AND assignment.branch_id = v_job.branch_id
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
        AND (individual_rule.service_id IS NULL OR individual_rule.service_id = v_job.service_id)
        AND (individual_rule.branch_id IS NULL OR individual_rule.branch_id = v_job.branch_id)
        AND (
          individual_rule.effective_start_date IS NULL
          OR individual_rule.effective_start_date <= COALESCE(
            (v_job.completed_at AT TIME ZONE 'UTC')::DATE, CURRENT_DATE
          )
        )
        AND (
          individual_rule.effective_end_date IS NULL
          OR individual_rule.effective_end_date >= COALESCE(
            (v_job.completed_at AT TIME ZONE 'UTC')::DATE, CURRENT_DATE
          )
        )
    );

  IF COALESCE(v_assistant_amount, 0) > 0 AND v_job.pic_assistant_id IS NOT NULL THEN
    RETURN QUERY
    INSERT INTO public.compensation_accruals (
      staff_id, branch_id, rule_id_snapshot, rule_type_snapshot,
      value_snapshot, base_amount_snapshot, amount, source_id, accrued_at
    )
    VALUES (
      v_job.pic_assistant_id, v_job.branch_id, 'ASSISTANT_TREATMENT_BASE_V1',
      'ASSISTANT_TREATMENT', v_assistant_amount, 0, v_assistant_amount,
      v_job.id::TEXT, v_accrued_at
    )
    ON CONFLICT DO NOTHING
    RETURNING *;
  END IF;

  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_gipal_package_item_price_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    NEW.amount IS DISTINCT FROM OLD.amount
    OR NEW.unit_price_snapshot IS DISTINCT FROM OLD.unit_price_snapshot
  ) AND EXISTS (
    SELECT 1
    FROM public.gipal_cases gipal_case
    WHERE gipal_case.print_invoice_item_id = OLD.id
       OR gipal_case.insertion_invoice_item_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Harga item invoice paket GIPAL terkunci setelah kasus dibuat; koreksi harus meninjau ulang seluruh paket.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.attach_gipal_booking_to_case()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases;
  v_invoice_status TEXT;
  v_service_id UUID;
BEGIN
  IF NEW.gipal_case_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE id = NEW.gipal_case_id
  FOR UPDATE;
  SELECT status INTO v_invoice_status
  FROM public.invoices
  WHERE id = v_case.invoice_id;
  SELECT service_id INTO v_service_id
  FROM public.invoice_items
  WHERE id = v_case.insertion_invoice_item_id
    AND invoice_id = v_case.invoice_id;

  IF v_case.id IS NULL
    OR NEW.patient_id <> v_case.patient_id
    OR NEW.branch_id <> v_case.branch_id
    OR v_invoice_status = 'CANCELLED'
    OR v_case.insertion_treatment_job_id IS NOT NULL
    OR v_service_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(NEW.planned_treatments, '[]'::jsonb)) planned
      WHERE COALESCE(planned->>'serviceId', planned->>'service_id') = v_service_id::TEXT
    ) THEN
    RAISE EXCEPTION 'Booking Insersi harus memakai pasien, cabang, dan tindakan Insersi pada kasus GIPAL yang dipilih.';
  END IF;

  IF v_case.insertion_booking_id IS NOT NULL
    AND v_case.insertion_booking_id <> NEW.id
    AND NOT EXISTS (
      SELECT 1
      FROM public.bookings previous
      WHERE previous.id = v_case.insertion_booking_id
        AND previous.status IN ('CANCELLED', 'RESCHEDULED', 'NO_SHOW')
    )
    AND NEW.rescheduled_from_booking_id IS DISTINCT FROM v_case.insertion_booking_id THEN
    RAISE EXCEPTION 'Kasus GIPAL sudah memiliki booking Insersi aktif.';
  END IF;

  UPDATE public.gipal_cases
  SET insertion_booking_id = NEW.id,
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = v_case.id;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.attach_gipal_treatment_to_case()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases;
  v_booking_id UUID;
  v_service_name TEXT;
  v_print_visit_id UUID;
BEGIN
  SELECT visit.booking_id INTO v_booking_id
  FROM public.patient_visits visit
  WHERE visit.id = NEW.visit_id;
  IF v_booking_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT gipal_case.* INTO v_case
  FROM public.bookings booking
  JOIN public.gipal_cases gipal_case ON gipal_case.id = booking.gipal_case_id
  WHERE booking.id = v_booking_id
  FOR UPDATE OF gipal_case;
  IF v_case.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT service.name INTO v_service_name
  FROM public.master_services service
  WHERE service.id = NEW.service_id;
  IF COALESCE(v_service_name, '') !~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
    OR COALESCE(v_service_name, '') !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)' THEN
    RETURN NEW;
  END IF;

  SELECT visit_id INTO v_print_visit_id
  FROM public.treatment_jobs
  WHERE id = v_case.print_treatment_job_id;
  IF NEW.patient_id <> v_case.patient_id
    OR NEW.branch_id <> v_case.branch_id
    OR NEW.visit_id = v_print_visit_id
    OR NEW.service_id IS DISTINCT FROM (
      SELECT service_id
      FROM public.invoice_items
      WHERE id = v_case.insertion_invoice_item_id
        AND invoice_id = v_case.invoice_id
    )
    OR v_case.insertion_treatment_job_id IS NOT NULL THEN
    RAISE EXCEPTION 'Tindakan Insersi tidak cocok dengan kasus GIPAL yang tertaut pada booking.';
  END IF;

  UPDATE public.invoice_items
  SET treatment_job_id = NEW.id
  WHERE id = v_case.insertion_invoice_item_id
    AND invoice_id = v_case.invoice_id
    AND treatment_job_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item Insersi pada invoice paket sudah ditautkan ke tindakan lain.';
  END IF;

  UPDATE public.gipal_cases
  SET insertion_treatment_job_id = NEW.id,
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = v_case.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_gipal_package_item_price_change ON public.invoice_items;
CREATE TRIGGER prevent_gipal_package_item_price_change
  BEFORE UPDATE OF amount, unit_price_snapshot
  ON public.invoice_items
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_gipal_package_item_price_change();

DROP TRIGGER IF EXISTS attach_gipal_booking_to_case ON public.bookings;
CREATE TRIGGER attach_gipal_booking_to_case
  AFTER INSERT OR UPDATE OF gipal_case_id
  ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.attach_gipal_booking_to_case();

DROP TRIGGER IF EXISTS attach_gipal_treatment_to_case ON public.treatment_jobs;
CREATE TRIGGER attach_gipal_treatment_to_case
  AFTER INSERT
  ON public.treatment_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.attach_gipal_treatment_to_case();

REVOKE ALL ON FUNCTION public.create_gipal_case(UUID, UUID, UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_gipal_insertion(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accrue_gipal_stage_incentives(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prevent_gipal_package_item_price_change() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.attach_gipal_booking_to_case() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.attach_gipal_treatment_to_case() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_gipal_case(UUID, UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_gipal_insertion(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accrue_gipal_stage_incentives(UUID) TO authenticated;

COMMENT ON TABLE public.gipal_cases IS
  'Links a GIPAL print treatment, its package invoice and the later insertion treatment.';

COMMIT;

NOTIFY pgrst, 'reload schema';
