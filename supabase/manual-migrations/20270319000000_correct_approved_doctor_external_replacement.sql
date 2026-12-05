BEGIN;

CREATE TABLE IF NOT EXISTS public.approved_doctor_replacement_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  absence_request_id UUID NOT NULL REFERENCES public.staff_absence_requests(id) ON DELETE RESTRICT,
  covered_date DATE NOT NULL,
  branch_id UUID NOT NULL REFERENCES public.dental_branches(id) ON DELETE RESTRICT,
  absent_doctor_id UUID NOT NULL REFERENCES public.dental_doctors(id) ON DELETE RESTRICT,
  external_doctor_id UUID NOT NULL REFERENCES public.external_doctor_recipients(id) ON DELETE RESTRICT,
  correction_note TEXT NOT NULL CHECK (length(trim(correction_note)) >= 3),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (absence_request_id, covered_date, branch_id)
);

ALTER TABLE public.approved_doctor_replacement_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.approved_doctor_replacement_corrections FROM anon, PUBLIC;
GRANT SELECT ON TABLE public.approved_doctor_replacement_corrections TO authenticated;

DROP POLICY IF EXISTS "Super Admin reads approved doctor replacement corrections"
  ON public.approved_doctor_replacement_corrections;
CREATE POLICY "Super Admin reads approved doctor replacement corrections"
  ON public.approved_doctor_replacement_corrections FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.get_approved_doctor_replacement_correction_schedule(
  p_request_id UUID
)
RETURNS TABLE(
  covered_date DATE,
  branch_id UUID,
  branch_name TEXT,
  start_time TIME,
  end_time TIME
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.staff_absence_requests%ROWTYPE;
  v_absent_doctor_id UUID;
  v_schedule_count INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat melihat koreksi penugasan dokter.';
  END IF;

  SELECT * INTO v_request
  FROM public.staff_absence_requests
  WHERE id = p_request_id;
  IF NOT FOUND OR v_request.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Pengajuan dokter tidak ditemukan atau belum disetujui.';
  END IF;
  IF v_request.branch_id IS NULL THEN
    RAISE EXCEPTION 'Cabang pengajuan tidak diketahui; tetapkan cabang sebelum mengoreksi pengganti.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.staff
    WHERE id = v_request.staff_id
      AND position = 'DOCTOR'
  ) THEN
    RAISE EXCEPTION 'Pengajuan ini bukan pengajuan dokter.';
  END IF;

  SELECT doctor.id INTO v_absent_doctor_id
  FROM public.dental_doctors doctor
  WHERE doctor.staff_id = v_request.staff_id
    AND doctor.active = true
  ORDER BY doctor.created_at
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data dokter klinik yang mengajukan izin tidak ditemukan.';
  END IF;

  RETURN QUERY
  SELECT
    schedule.date,
    schedule.branch_id,
    branch.name::TEXT,
    MIN(schedule.start_time::TIME),
    MAX(schedule.end_time::TIME)
  FROM public.doctor_schedules schedule
  JOIN public.dental_branches branch ON branch.id = schedule.branch_id
  WHERE schedule.doctor_id = v_absent_doctor_id
    AND schedule.branch_id = v_request.branch_id
    AND schedule.date BETWEEN v_request.start_date AND v_request.end_date
    AND (
      schedule.status = 'ACTIVE'
      OR (
        schedule.status = 'CANCELLED'
        AND COALESCE(schedule.notes, '') LIKE
          '%' || format('Digantikan berdasarkan pengajuan %s', p_request_id) || '%'
      )
    )
  GROUP BY schedule.date, schedule.branch_id, branch.name
  ORDER BY schedule.date, branch.name;

  GET DIAGNOSTICS v_schedule_count = ROW_COUNT;
  IF v_schedule_count = 0 THEN
    RAISE EXCEPTION 'Tidak ditemukan jadwal praktik dokter yang dapat dikoreksi untuk pengajuan ini.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.correct_approved_doctor_external_replacement(
  p_request_id UUID,
  p_external_doctor_id UUID,
  p_correction_note TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.staff_absence_requests%ROWTYPE;
  v_absent_staff public.staff%ROWTYPE;
  v_absent_doctor public.dental_doctors%ROWTYPE;
  v_external_doctor public.external_doctor_recipients%ROWTYPE;
  v_schedule RECORD;
  v_attendance_status TEXT;
  v_existing_attendance_status TEXT;
  v_first_schedule RECORD;
  v_schedule_count INTEGER := 0;
  v_has_first_schedule BOOLEAN := false;
  v_audit_note TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengoreksi penugasan dokter.';
  END IF;
  IF length(trim(COALESCE(p_correction_note, ''))) < 3 THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi (minimal 3 karakter).';
  END IF;

  SELECT * INTO v_request
  FROM public.staff_absence_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Pengajuan tidak ditemukan atau belum disetujui.';
  END IF;
  IF v_request.branch_id IS NULL THEN
    RAISE EXCEPTION 'Cabang pengajuan tidak diketahui; tetapkan cabang sebelum mengoreksi pengganti.';
  END IF;

  SELECT * INTO v_absent_staff
  FROM public.staff
  WHERE id = v_request.staff_id
    AND position = 'DOCTOR';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengajuan ini bukan pengajuan dokter.';
  END IF;

  SELECT * INTO v_absent_doctor
  FROM public.dental_doctors
  WHERE staff_id = v_absent_staff.id
    AND active = true
  ORDER BY created_at
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data dokter klinik yang mengajukan izin tidak ditemukan.';
  END IF;

  SELECT * INTO v_external_doctor
  FROM public.external_doctor_recipients
  WHERE id = p_external_doctor_id
    AND active = true
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dokter eksternal tidak ditemukan atau sudah dinonaktifkan.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff_replacement_assignments
    WHERE absence_request_id = p_request_id
  ) OR EXISTS (
    SELECT 1 FROM public.external_doctor_replacement_assignments
    WHERE absence_request_id = p_request_id
  ) OR EXISTS (
    SELECT 1 FROM public.external_doctor_payroll_entries
    WHERE absence_request_id = p_request_id
  ) OR EXISTS (
    SELECT 1 FROM public.approved_doctor_replacement_corrections
    WHERE absence_request_id = p_request_id
  ) THEN
    RAISE EXCEPTION 'Pengajuan ini sudah memiliki penugasan atau proses honor; koreksi baru tidak dapat diterapkan.';
  END IF;

  v_attendance_status := CASE
    WHEN v_request.request_type = 'SICK' THEN 'SICK'
    ELSE 'LEAVE'
  END;

  UPDATE public.staff_absence_requests
  SET admin_external_doctor_id = p_external_doctor_id,
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = p_request_id;

  FOR v_schedule IN
    SELECT *
    FROM public.get_approved_doctor_replacement_correction_schedule(p_request_id)
    ORDER BY covered_date, branch_id
  LOOP
    PERFORM 1
    FROM public.doctor_schedules schedule
    WHERE schedule.doctor_id = v_absent_doctor.id
      AND schedule.date = v_schedule.covered_date
      AND schedule.branch_id = v_schedule.branch_id
      AND (
        schedule.status = 'ACTIVE'
        OR (
          schedule.status = 'CANCELLED'
          AND COALESCE(schedule.notes, '') LIKE
            '%' || format('Digantikan berdasarkan pengajuan %s', p_request_id) || '%'
        )
      )
    FOR UPDATE;

    IF EXISTS (
      SELECT 1 FROM public.monthly_payrolls
      WHERE staff_id = v_absent_staff.id
        AND month = EXTRACT(MONTH FROM v_schedule.covered_date)::INTEGER
        AND year = EXTRACT(YEAR FROM v_schedule.covered_date)::INTEGER
        AND status <> 'DRAFT'
    ) THEN
      RAISE EXCEPTION 'Payroll dokter yang izin untuk tanggal % sudah dikunci.', v_schedule.covered_date;
    END IF;

    SELECT attendance_status INTO v_existing_attendance_status
    FROM public.attendances
    WHERE staff_id = v_absent_staff.id
      AND branch_id = v_schedule.branch_id
      AND date = v_schedule.covered_date
    FOR UPDATE;
    IF FOUND THEN
      IF v_existing_attendance_status IS DISTINCT FROM v_attendance_status THEN
        RAISE EXCEPTION 'Absensi dokter pada tanggal % di cabang % memiliki status berbeda.', v_schedule.covered_date, v_schedule.branch_name;
      END IF;
    ELSE
      INSERT INTO public.attendances (
        staff_id, branch_id, date, attendance_status, scheduled_start_at,
        scheduled_end_at, notes, created_by, updated_by
      ) VALUES (
        v_absent_staff.id,
        v_schedule.branch_id,
        v_schedule.covered_date,
        v_attendance_status,
        COALESCE(v_schedule.start_time::TEXT, '-'),
        COALESCE(v_schedule.end_time::TEXT, '-'),
        format('Pengajuan %s disetujui (%s)', v_request.request_type, p_request_id),
        auth.uid()::TEXT,
        auth.uid()::TEXT
      );
    END IF;

    INSERT INTO public.approved_doctor_replacement_corrections (
      absence_request_id, covered_date, branch_id, absent_doctor_id,
      external_doctor_id, correction_note, created_by
    ) VALUES (
      p_request_id, v_schedule.covered_date, v_schedule.branch_id,
      v_absent_doctor.id, v_external_doctor.id, trim(p_correction_note), auth.uid()
    );

    INSERT INTO public.external_doctor_replacement_assignments (
      absence_request_id, covered_date, branch_id, external_doctor_id, daily_fee_snapshot
    ) VALUES (
      p_request_id, v_schedule.covered_date, v_schedule.branch_id, v_external_doctor.id, 100000
    );

    INSERT INTO public.doctor_replacement_visit_transfers (
      absence_request_id, covered_date, branch_id, booking_id, visit_id, queue_item_id,
      previous_doctor_id, replacement_doctor_id, external_doctor_id, created_by
    )
    SELECT
      p_request_id,
      v_schedule.covered_date,
      v_schedule.branch_id,
      visit.booking_id,
      visit.id,
      queue.id,
      v_absent_doctor.id,
      NULL,
      v_external_doctor.id,
      auth.uid()
    FROM public.patient_visits visit
    LEFT JOIN LATERAL (
      SELECT queue_item.id
      FROM public.queue_items queue_item
      WHERE queue_item.visit_id = visit.id
        AND queue_item.doctor_id = v_absent_doctor.id
        AND queue_item.status IN ('WAITING', 'CALLING', 'IN_PREPARATION')
      ORDER BY queue_item.created_at DESC
      LIMIT 1
    ) queue ON true
    WHERE visit.doctor_id = v_absent_doctor.id
      AND visit.branch_id = v_schedule.branch_id
      AND (visit.visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE = v_schedule.covered_date
      AND visit.visit_status IN ('WAITING', 'IN_TRIAGE');

    INSERT INTO public.doctor_replacement_visit_transfers (
      absence_request_id, covered_date, branch_id, booking_id,
      previous_doctor_id, replacement_doctor_id, external_doctor_id, created_by
    )
    SELECT
      p_request_id,
      v_schedule.covered_date,
      v_schedule.branch_id,
      booking.id,
      v_absent_doctor.id,
      NULL,
      v_external_doctor.id,
      auth.uid()
    FROM public.bookings booking
    WHERE booking.doctor_id = v_absent_doctor.id
      AND booking.branch_id = v_schedule.branch_id
      AND (booking.booking_date_time AT TIME ZONE 'Asia/Jakarta')::DATE = v_schedule.covered_date
      AND booking.status IN ('PENDING', 'CONFIRMED')
      AND NOT EXISTS (
        SELECT 1 FROM public.patient_visits visit
        WHERE visit.booking_id = booking.id
          AND visit.visit_status <> 'CANCELLED'
      );

    UPDATE public.bookings
    SET external_doctor_id = v_external_doctor.id,
        doctor_name_snapshot = v_external_doctor.full_name,
        updated_at = timezone('utc'::TEXT, now())
    WHERE doctor_id = v_absent_doctor.id
      AND branch_id = v_schedule.branch_id
      AND (booking_date_time AT TIME ZONE 'Asia/Jakarta')::DATE = v_schedule.covered_date
      AND status IN ('PENDING', 'CONFIRMED');

    UPDATE public.patient_visits
    SET external_doctor_id = v_external_doctor.id,
        updated_at = timezone('utc'::TEXT, now())
    WHERE doctor_id = v_absent_doctor.id
      AND branch_id = v_schedule.branch_id
      AND (visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE = v_schedule.covered_date
      AND visit_status IN ('WAITING', 'IN_TRIAGE');

    UPDATE public.queue_items queue
    SET external_doctor_id = v_external_doctor.id,
        doctor_name_snapshot = v_external_doctor.full_name,
        updated_at = timezone('utc'::TEXT, now())
    FROM public.patient_visits visit
    WHERE queue.visit_id = visit.id
      AND visit.external_doctor_id = v_external_doctor.id
      AND visit.branch_id = v_schedule.branch_id
      AND (visit.visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE = v_schedule.covered_date
      AND queue.status IN ('WAITING', 'CALLING', 'IN_PREPARATION');

    UPDATE public.treatment_jobs
    SET external_doctor_id = v_external_doctor.id,
        doctor_name_snapshot = v_external_doctor.full_name,
        updated_at = timezone('utc'::TEXT, now())
    WHERE doctor_id = v_absent_doctor.id
      AND branch_id = v_schedule.branch_id
      AND status = 'BELUM_DIMULAI'
      AND visit_id IN (
        SELECT visit.id
        FROM public.patient_visits visit
        WHERE visit.external_doctor_id = v_external_doctor.id
          AND visit.branch_id = v_schedule.branch_id
          AND (visit.visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE = v_schedule.covered_date
      );

    UPDATE public.doctor_schedules
    SET status = 'CANCELLED',
        notes = concat_ws(
          E'\n',
          NULLIF(notes, ''),
          format('Digantikan berdasarkan pengajuan %s', p_request_id)
        ),
        updated_at = timezone('utc'::TEXT, now())
    WHERE doctor_id = v_absent_doctor.id
      AND branch_id = v_schedule.branch_id
      AND date = v_schedule.covered_date
      AND status = 'ACTIVE';

    v_schedule_count := v_schedule_count + 1;
    IF NOT v_has_first_schedule THEN
      v_first_schedule := v_schedule;
      v_has_first_schedule := true;
    END IF;
  END LOOP;

  IF v_schedule_count = 0 THEN
    RAISE EXCEPTION 'Tidak ditemukan jadwal praktik yang dapat dikoreksi.';
  END IF;

  v_audit_note := format(
    'Koreksi penugasan dokter eksternal untuk pengajuan %s: %s diganti dokter eksternal %s. Catatan: %s',
    p_request_id,
    v_absent_staff.full_name,
    v_external_doctor.full_name,
    trim(p_correction_note)
  );
  UPDATE public.staff_absence_requests
  SET reviewer_note = concat_ws(E'\n', NULLIF(trim(reviewer_note), ''), v_audit_note),
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = p_request_id;

  INSERT INTO public.external_doctor_payroll_entries (
    absence_request_id, external_doctor_id, branch_id,
    payroll_month, payroll_year, covered_days,
    daily_fee_snapshot, action_fee_snapshot, amount_snapshot
  ) VALUES (
    p_request_id,
    v_external_doctor.id,
    v_first_schedule.branch_id,
    EXTRACT(MONTH FROM v_first_schedule.covered_date)::INTEGER,
    EXTRACT(YEAR FROM v_first_schedule.covered_date)::INTEGER,
    v_schedule_count,
    100000,
    10000,
    v_schedule_count * 100000
  );

  RETURN v_schedule_count;
END;
$$;

REVOKE ALL ON FUNCTION public.get_approved_doctor_replacement_correction_schedule(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_approved_doctor_replacement_correction_schedule(UUID)
  TO authenticated;

REVOKE ALL ON FUNCTION public.correct_approved_doctor_external_replacement(UUID, UUID, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_approved_doctor_external_replacement(UUID, UUID, TEXT)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
