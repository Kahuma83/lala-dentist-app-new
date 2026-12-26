BEGIN;

CREATE OR REPLACE FUNCTION public.prevent_treatment_creation_after_active_invoice()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_correction_case_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.invoices invoice
    WHERE invoice.visit_id = NEW.visit_id
      AND invoice.status <> 'CANCELLED'
  ) THEN
    v_correction_case_id := NULLIF(
      current_setting('app.gipal_insertion_correction_case_id', true),
      ''
    )::UUID;

    IF public.is_super_admin()
       AND v_correction_case_id IS NOT NULL
       AND NEW.status = 'SELESAI'
       AND NEW.notes LIKE 'Koreksi retrospektif GIPAL:%'
       AND EXISTS (
         SELECT 1
         FROM public.gipal_cases gipal_case
         JOIN public.bookings booking
           ON booking.id = gipal_case.insertion_booking_id
         JOIN public.patient_visits visit
           ON visit.booking_id = booking.id
         JOIN public.invoice_items insertion_item
           ON insertion_item.id = gipal_case.insertion_invoice_item_id
          AND insertion_item.invoice_id = gipal_case.invoice_id
         JOIN public.master_services service
           ON service.id = insertion_item.service_id
         WHERE gipal_case.id = v_correction_case_id
           AND gipal_case.insertion_treatment_job_id IS NULL
           AND booking.gipal_case_id = gipal_case.id
           AND booking.status = 'COMPLETED'
           AND visit.id = NEW.visit_id
           AND visit.visit_status = 'COMPLETED'
           AND visit.external_doctor_id IS NULL
           AND visit.doctor_id = NEW.doctor_id
           AND visit.patient_id = NEW.patient_id
           AND visit.branch_id = NEW.branch_id
           AND insertion_item.treatment_job_id IS NULL
           AND insertion_item.service_id = NEW.service_id
           AND service.is_active
           AND service.name ~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
           AND service.name ~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
       ) THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Kunjungan ini sudah memiliki invoice aktif. Buat tindakan pada kunjungan baru.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_completed_gipal_insertion_correction(
  p_case_id UUID,
  p_doctor_id UUID,
  p_completed_at TIMESTAMPTZ,
  p_reason TEXT,
  p_patient_approval_confirmed BOOLEAN
)
RETURNS public.gipal_cases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user public.user_accounts%ROWTYPE;
  v_case public.gipal_cases%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_print_job public.treatment_jobs%ROWTYPE;
  v_insertion_item public.invoice_items%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_visit public.patient_visits%ROWTYPE;
  v_service public.master_services%ROWTYPE;
  v_doctor public.dental_doctors%ROWTYPE;
  v_treatment public.treatment_jobs%ROWTYPE;
  v_completed_booking_count INTEGER;
  v_visit_count INTEGER;
  v_reason TEXT;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk mengoreksi catatan Insersi GIPAL.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = auth.uid()
    AND active = true;

  IF NOT FOUND OR v_user.role <> 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengoreksi catatan Insersi GIPAL.'
      USING ERRCODE = '42501';
  END IF;

  v_reason := trim(COALESCE(p_reason, ''));
  IF length(v_reason) < 10 OR length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi 10 sampai 1000 karakter.';
  END IF;
  IF p_patient_approval_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Konfirmasi bahwa tindakan telah dilakukan dan pasien menyetujuinya wajib dicatat.';
  END IF;
  IF p_doctor_id IS NULL OR p_completed_at IS NULL OR p_completed_at > v_now THEN
    RAISE EXCEPTION 'Dokter dan tanggal tindakan yang valid wajib diisi.';
  END IF;

  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE id = p_case_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kasus GIPAL tidak ditemukan.';
  END IF;
  IF v_case.insertion_treatment_job_id IS NOT NULL THEN
    RAISE EXCEPTION 'Kasus GIPAL ini sudah memiliki tindakan Insersi.';
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = v_case.invoice_id
  FOR SHARE;
  SELECT * INTO v_print_job
  FROM public.treatment_jobs
  WHERE id = v_case.print_treatment_job_id
  FOR SHARE;
  SELECT * INTO v_insertion_item
  FROM public.invoice_items
  WHERE id = v_case.insertion_invoice_item_id
    AND invoice_id = v_case.invoice_id
  FOR UPDATE;
  SELECT * INTO v_service
  FROM public.master_services
  WHERE id = v_insertion_item.service_id
  FOR SHARE;

  IF v_invoice.id IS NULL
     OR v_invoice.status = 'CANCELLED'
     OR v_print_job.id IS NULL
     OR v_insertion_item.id IS NULL
     OR v_service.id IS NULL
     OR v_case.patient_id <> v_invoice.patient_id
     OR v_case.branch_id <> v_invoice.branch_id
     OR v_print_job.patient_id <> v_case.patient_id
     OR v_print_job.branch_id <> v_case.branch_id
     OR v_insertion_item.treatment_job_id IS NOT NULL
     OR v_insertion_item.service_id IS NULL
     OR NOT v_service.is_active
     OR v_service.name !~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
     OR v_service.name !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)' THEN
    RAISE EXCEPTION 'Invoice, item paket, atau layanan Insersi GIPAL tidak valid untuk koreksi.';
  END IF;

  IF v_case.insertion_booking_id IS NULL THEN
    SELECT COUNT(*) INTO v_completed_booking_count
    FROM public.bookings
    WHERE gipal_case_id = v_case.id
      AND status = 'COMPLETED';

    IF v_completed_booking_count <> 1 THEN
      RAISE EXCEPTION 'Kasus harus memiliki tepat satu booking Insersi selesai yang tertaut.';
    END IF;

    SELECT * INTO v_booking
    FROM public.bookings
    WHERE gipal_case_id = v_case.id
      AND status = 'COMPLETED'
    FOR UPDATE;

    UPDATE public.gipal_cases
    SET insertion_booking_id = v_booking.id,
        updated_at = v_now
    WHERE id = v_case.id;
    v_case.insertion_booking_id := v_booking.id;
  ELSE
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = v_case.insertion_booking_id
    FOR UPDATE;
  END IF;

  IF v_booking.id IS NULL
     OR v_booking.status <> 'COMPLETED'
     OR v_booking.patient_id <> v_case.patient_id
     OR v_booking.branch_id <> v_case.branch_id
     OR (v_booking.gipal_case_id IS NOT NULL AND v_booking.gipal_case_id <> v_case.id)
     OR NOT (
       jsonb_typeof(COALESCE(v_booking.planned_treatments, '[]'::JSONB)) = 'array'
       AND EXISTS (
         SELECT 1
         FROM jsonb_array_elements(COALESCE(v_booking.planned_treatments, '[]'::JSONB)) planned
         WHERE COALESCE(planned->>'serviceId', planned->>'service_id')
           = v_insertion_item.service_id::TEXT
       )
     ) THEN
    RAISE EXCEPTION 'Booking Insersi harus selesai, milik pasien/cabang yang sama, dan memuat layanan paket yang tepat.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.bookings active_booking
    WHERE active_booking.gipal_case_id = v_case.id
      AND active_booking.status IN ('PENDING', 'CONFIRMED')
  ) THEN
    RAISE EXCEPTION 'Kasus GIPAL masih memiliki booking Insersi aktif.';
  END IF;

  SELECT COUNT(*) INTO v_visit_count
  FROM public.patient_visits
  WHERE booking_id = v_booking.id;
  IF v_visit_count <> 1 THEN
    RAISE EXCEPTION 'Booking Insersi harus tertaut tepat ke satu kunjungan.';
  END IF;

  SELECT * INTO v_visit
  FROM public.patient_visits
  WHERE booking_id = v_booking.id
  FOR SHARE;
  SELECT * INTO v_doctor
  FROM public.dental_doctors
  WHERE id = v_visit.doctor_id
  FOR SHARE;

  IF v_visit.visit_status <> 'COMPLETED'
     OR v_visit.patient_id <> v_case.patient_id
     OR v_visit.branch_id <> v_case.branch_id
     OR v_visit.external_doctor_id IS NOT NULL
     OR v_visit.doctor_id IS DISTINCT FROM p_doctor_id
     OR v_doctor.id IS NULL
     OR (p_completed_at AT TIME ZONE 'Asia/Jakarta')::DATE
       IS DISTINCT FROM (v_visit.visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE THEN
    RAISE EXCEPTION 'Dokter, status, atau tanggal tindakan tidak sesuai dengan kunjungan Insersi yang selesai.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.treatment_jobs existing
    WHERE existing.visit_id = v_visit.id
      AND existing.service_id = v_insertion_item.service_id
  ) THEN
    RAISE EXCEPTION 'Kunjungan ini sudah memiliki catatan untuk layanan Insersi GIPAL.';
  END IF;

  UPDATE public.bookings
  SET gipal_case_id = v_case.id,
      updated_at = v_now
  WHERE id = v_booking.id
    AND (gipal_case_id IS NULL OR gipal_case_id = v_case.id);

  PERFORM set_config(
    'app.gipal_insertion_correction_case_id',
    v_case.id::TEXT,
    true
  );

  INSERT INTO public.treatment_jobs (
    visit_id,
    patient_id,
    branch_id,
    doctor_id,
    service_id,
    status,
    service_name_snapshot,
    doctor_name_snapshot,
    estimated_duration_minutes,
    notes,
    assigned_doctor_id,
    completed_at,
    created_at,
    updated_at,
    patient_approval_method,
    patient_approved_at,
    patient_approved_by
  )
  VALUES (
    v_visit.id,
    v_case.patient_id,
    v_case.branch_id,
    v_visit.doctor_id,
    v_insertion_item.service_id,
    'SELESAI',
    v_service.name,
    v_doctor.name,
    v_service.estimated_duration_minutes,
    'Koreksi retrospektif GIPAL: ' || v_reason,
    v_visit.doctor_id,
    p_completed_at,
    v_now,
    v_now,
    'VERBAL',
    p_completed_at,
    v_user.id
  )
  RETURNING * INTO v_treatment;

  PERFORM set_config('app.gipal_insertion_correction_case_id', '', true);

  INSERT INTO public.treatment_activities (
    treatment_id,
    actor_id,
    actor_role,
    actor_name_snapshot,
    activity_type,
    activity_at,
    branch_id,
    notes
  )
  VALUES (
    v_treatment.id,
    v_user.id,
    v_user.role,
    v_user.name,
    'COMPLETED',
    v_now,
    v_case.branch_id,
    format(
      'Koreksi retrospektif GIPAL oleh Super Admin. Tanggal tindakan: %s. Alasan: %s',
      to_char(p_completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI'),
      v_reason
    )
  );

  v_case := public.link_gipal_insertion(v_case.id, v_treatment.id);
  RETURN v_case;
END;
$$;

REVOKE ALL ON FUNCTION public.record_completed_gipal_insertion_correction(UUID, UUID, TIMESTAMPTZ, TEXT, BOOLEAN)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_completed_gipal_insertion_correction(UUID, UUID, TIMESTAMPTZ, TEXT, BOOLEAN)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
