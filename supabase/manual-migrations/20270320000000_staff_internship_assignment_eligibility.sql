CREATE TABLE IF NOT EXISTS public.staff_internship_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.dental_branches(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now()),
  CONSTRAINT staff_internship_assignments_date_check CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_internship_assignments_lookup
  ON public.staff_internship_assignments(staff_id, branch_id, start_date, end_date);

CREATE OR REPLACE FUNCTION public.guard_staff_internship_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM 1
  FROM public.staff
  WHERE id = NEW.staff_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff untuk penugasan magang tidak ditemukan.';
  END IF;

  IF NOT public.is_super_admin() AND NOT EXISTS (
    SELECT 1
    FROM public.staff employee
    WHERE employee.id = NEW.staff_id
      AND employee.branch_id = NEW.branch_id
  ) THEN
    RAISE EXCEPTION 'Penugasan lintas cabang hanya dapat diatur oleh Super Admin.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.staff_internship_assignments assignment
    WHERE assignment.staff_id = NEW.staff_id
      AND assignment.id IS DISTINCT FROM NEW.id
      AND daterange(assignment.start_date, assignment.end_date, '[]')
        && daterange(NEW.start_date, NEW.end_date, '[]')
  ) THEN
    RAISE EXCEPTION 'Periode magang staff ini bertumpang tindih dengan penugasan magang lain.';
  END IF;

  NEW.updated_at := timezone('utc'::TEXT, now());
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_staff_internship_assignment() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_staff_internship_assignment ON public.staff_internship_assignments;
CREATE TRIGGER guard_staff_internship_assignment
  BEFORE INSERT OR UPDATE ON public.staff_internship_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_staff_internship_assignment();

CREATE OR REPLACE FUNCTION public.staff_has_internship_assignment_at(
  p_staff_id UUID,
  p_branch_id UUID,
  p_work_date DATE
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_internship_assignments assignment
    WHERE assignment.staff_id = p_staff_id
      AND assignment.branch_id = p_branch_id
      AND assignment.start_date <= p_work_date
      AND assignment.end_date >= p_work_date
  );
$$;

REVOKE ALL ON FUNCTION public.staff_has_internship_assignment_at(UUID, UUID, DATE)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_has_internship_assignment_at(UUID, UUID, DATE)
  TO authenticated, service_role;

DROP POLICY IF EXISTS "Attendance users read assigned branch" ON public.dental_branches;
CREATE POLICY "Attendance users read assigned branch"
  ON public.dental_branches
  FOR SELECT
  TO authenticated
  USING (
    public.get_user_role() IN ('BRANCH_ADMIN', 'DOCTOR', 'DOCTOR_ASSISTANT', 'OB')
    AND (
      dental_branches.id::TEXT = public.get_user_branch_id()::TEXT
      OR EXISTS (
        SELECT 1
        FROM public.staff_shift_assignments assignment
        WHERE assignment.staff_id = public.get_user_staff_id()
          AND assignment.branch_id = dental_branches.id
          AND assignment.date = (NOW() AT TIME ZONE 'Asia/Jakarta')::DATE
          AND assignment.active = true
      )
      OR (
        public.get_user_role() = 'DOCTOR'
        AND EXISTS (
          SELECT 1
          FROM public.dental_doctors doctor
          JOIN public.doctor_schedules schedule ON schedule.doctor_id = doctor.id
          WHERE doctor.staff_id = public.get_user_staff_id()
            AND schedule.branch_id = dental_branches.id
            AND schedule.date = (NOW() AT TIME ZONE 'Asia/Jakarta')::DATE
            AND schedule.status = 'ACTIVE'
        )
      )
    )
  );

ALTER TABLE public.staff_internship_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_internship_assignments FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_internship_assignments TO authenticated, service_role;

DROP POLICY IF EXISTS "Staff internship assignments read" ON public.staff_internship_assignments;
CREATE POLICY "Staff internship assignments read"
  ON public.staff_internship_assignments
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.employee_portal_can_manage_branch(branch_id)
  );

DROP POLICY IF EXISTS "Staff internship assignments manage" ON public.staff_internship_assignments;
CREATE POLICY "Staff internship assignments manage"
  ON public.staff_internship_assignments
  FOR ALL
  TO authenticated
  USING (public.employee_portal_can_manage_branch(branch_id))
  WITH CHECK (public.employee_portal_can_manage_branch(branch_id));

CREATE OR REPLACE FUNCTION public.validate_booking_referring_staff()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.referring_staff_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.staff AS referral_staff
    WHERE referral_staff.id = NEW.referring_staff_id
      AND referral_staff.position IN ('BRANCH_ADMIN', 'ASSISTANT')
      AND referral_staff.employment_status = 'ACTIVE'
      AND referral_staff.active = true
  ) THEN
    RAISE EXCEPTION 'Staf referral harus admin atau asisten aktif.'
      USING ERRCODE = '23514';
  END IF;

  IF public.staff_has_internship_assignment_at(
    NEW.referring_staff_id,
    NEW.branch_id,
    COALESCE((NEW.created_at AT TIME ZONE 'Asia/Jakarta')::DATE, CURRENT_DATE)
  ) THEN
    RAISE EXCEPTION 'Staff yang sedang magang di cabang ini tidak berhak menerima insentif referral.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_treatment_booking_referral_staff(p_treatment_job_id UUID)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  staff_position TEXT,
  branch_id UUID,
  referral_rate_amount NUMERIC
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_treatment_branch_id UUID;
BEGIN
  SELECT job.branch_id INTO v_treatment_branch_id
  FROM public.treatment_jobs job
  WHERE job.id = p_treatment_job_id;

  IF v_treatment_branch_id IS NULL THEN
    RAISE EXCEPTION 'Tindakan tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (
    public.is_super_admin()
    OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_treatment_branch_id))
    OR public.user_can_manage_treatment_branch(v_treatment_branch_id)
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke tindakan ini.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    referral_staff.id,
    referral_staff.full_name::TEXT,
    referral_staff.position::TEXT,
    referral_staff.branch_id,
    (
      SELECT rate.amount
      FROM public.staff_referral_incentive_rates rate
      WHERE rate.staff_position = referral_staff.position
        AND rate.is_active
        AND (
          rate.service_name IS NULL
          OR lower(regexp_replace(trim(rate.service_name), '[^a-zA-Z0-9]', '', 'g'))
            = lower(regexp_replace(trim(job.service_name_snapshot), '[^a-zA-Z0-9]', '', 'g'))
        )
      ORDER BY (rate.service_name IS NOT NULL) DESC
      LIMIT 1
    ) AS referral_rate_amount
  FROM public.treatment_jobs job
  JOIN public.patient_visits visit ON visit.id = job.visit_id
  JOIN public.bookings booking ON booking.id = visit.booking_id
  JOIN public.staff referral_staff ON referral_staff.id = booking.referring_staff_id
  WHERE job.id = p_treatment_job_id
    AND referral_staff.position IN ('BRANCH_ADMIN', 'ASSISTANT')
    AND referral_staff.employment_status = 'ACTIVE'
    AND referral_staff.active = true
    AND NOT public.staff_has_internship_assignment_at(
      referral_staff.id,
      job.branch_id,
      (booking.created_at AT TIME ZONE 'Asia/Jakarta')::DATE
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_treatment_booking_referral_staff(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_treatment_booking_referral_staff(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_treatment_booking_referral_rate(
  p_treatment_job_id UUID,
  p_staff_id UUID
)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_branch_id UUID;
  v_service_name TEXT;
  v_staff_position TEXT;
  v_referral_date DATE;
BEGIN
  SELECT job.branch_id, job.service_name_snapshot, referral_staff.position,
         (booking.created_at AT TIME ZONE 'Asia/Jakarta')::DATE
  INTO v_branch_id, v_service_name, v_staff_position, v_referral_date
  FROM public.treatment_jobs job
  JOIN public.patient_visits visit ON visit.id = job.visit_id
  JOIN public.bookings booking ON booking.id = visit.booking_id
  JOIN public.staff referral_staff ON referral_staff.id = booking.referring_staff_id
  WHERE job.id = p_treatment_job_id
    AND referral_staff.id = p_staff_id
    AND referral_staff.position IN ('BRANCH_ADMIN', 'ASSISTANT')
    AND referral_staff.employment_status = 'ACTIVE'
    AND referral_staff.active = true;

  IF v_branch_id IS NULL
    OR NOT (
      public.is_super_admin()
      OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_branch_id))
      OR public.user_can_manage_treatment_branch(v_branch_id)
    )
    OR public.staff_has_internship_assignment_at(p_staff_id, v_branch_id, v_referral_date) THEN
    RETURN NULL;
  END IF;

  RETURN (
    SELECT rate.amount
    FROM public.staff_referral_incentive_rates rate
    WHERE rate.staff_position = v_staff_position
      AND rate.is_active
      AND (
        rate.service_name IS NULL
        OR lower(regexp_replace(trim(rate.service_name), '[^a-zA-Z0-9]', '', 'g'))
          = lower(regexp_replace(trim(v_service_name), '[^a-zA-Z0-9]', '', 'g'))
      )
    ORDER BY (rate.service_name IS NOT NULL) DESC
    LIMIT 1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_treatment_booking_referral_rate(UUID, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_treatment_booking_referral_rate(UUID, UUID)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_internship_overtime_eligibility()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.staff_has_internship_assignment_at(NEW.staff_id, NEW.branch_id, NEW.date) THEN
    IF TG_OP = 'INSERT' THEN
      RETURN NULL;
    END IF;
    IF NEW.status IN ('SUBMITTED', 'APPROVED', 'PAID') THEN
      RAISE EXCEPTION 'Staff yang sedang magang di cabang ini tidak berhak menerima atau mengajukan lembur.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_internship_overtime_eligibility()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_internship_overtime_eligibility ON public.overtime_records;
CREATE TRIGGER guard_internship_overtime_eligibility
  BEFORE INSERT OR UPDATE ON public.overtime_records
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_internship_overtime_eligibility();

CREATE OR REPLACE FUNCTION public.assert_self_attendance_location(
  p_branch_id UUID,
  p_latitude DOUBLE PRECISION,
  p_longitude DOUBLE PRECISION,
  p_accuracy_meters DOUBLE PRECISION,
  p_photo_path TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $$
DECLARE
  v_staff_id UUID;
  v_role TEXT;
  v_branch RECORD;
  v_distance DOUBLE PRECISION;
  v_path_prefix TEXT;
  v_date DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::DATE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid.';
  END IF;

  v_role := public.get_user_role();
  IF v_role IS NULL OR v_role NOT IN ('BRANCH_ADMIN', 'DOCTOR', 'DOCTOR_ASSISTANT', 'OB') THEN
    RAISE EXCEPTION 'Role akun ini tidak diizinkan melakukan absensi mandiri.';
  END IF;

  v_staff_id := public.get_user_staff_id();
  IF v_staff_id IS NULL THEN
    RAISE EXCEPTION 'Akun belum terhubung ke data staf. Hubungi Super Admin.';
  END IF;

  IF p_branch_id IS NULL THEN
    RAISE EXCEPTION 'Cabang absensi wajib dipilih.';
  END IF;
  IF v_role <> 'DOCTOR' AND (
    public.get_user_branch_id() IS NULL
    OR (
      p_branch_id::TEXT <> public.get_user_branch_id()::TEXT
      AND NOT public.staff_has_internship_assignment_at(v_staff_id, p_branch_id, v_date)
    )
  ) THEN
    RAISE EXCEPTION 'Absensi lintas cabang hanya dapat dilakukan saat penugasan magang aktif.';
  END IF;
  IF v_role = 'DOCTOR' AND NOT EXISTS (
    SELECT 1
    FROM public.dental_doctors dd
    JOIN public.doctor_schedules ds ON ds.doctor_id = dd.id
    WHERE dd.staff_id = v_staff_id
      AND dd.active = true
      AND ds.branch_id = p_branch_id
      AND ds.date = v_date
      AND ds.status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Tidak ada jadwal praktik aktif Anda di cabang ini hari ini.';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude NOT BETWEEN -180 AND 180
     OR p_accuracy_meters IS NULL OR p_accuracy_meters <= 0 THEN
    RAISE EXCEPTION 'Data GPS tidak valid. Aktifkan lokasi dan coba lagi.';
  END IF;

  SELECT id, is_active, geofence_latitude, geofence_longitude, geofence_radius_meters
  INTO v_branch
  FROM public.dental_branches
  WHERE id = p_branch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cabang tidak ditemukan.';
  END IF;
  IF NOT v_branch.is_active THEN
    RAISE EXCEPTION 'Cabang tidak aktif.';
  END IF;
  IF v_branch.geofence_latitude IS NULL
     OR v_branch.geofence_longitude IS NULL
     OR v_branch.geofence_radius_meters IS NULL THEN
    RAISE EXCEPTION 'Geofence cabang ini belum dikonfigurasi. Check-in mandiri belum tersedia.';
  END IF;
  IF p_accuracy_meters > v_branch.geofence_radius_meters THEN
    RAISE EXCEPTION 'Akurasi GPS terlalu rendah (% m). Tunggu lokasi lebih akurat lalu coba lagi.', ROUND(p_accuracy_meters::NUMERIC);
  END IF;

  v_distance := 2 * 6371000 * ASIN(SQRT(LEAST(1, GREATEST(0,
    POWER(SIN(RADIANS(p_latitude - v_branch.geofence_latitude) / 2), 2)
    + COS(RADIANS(v_branch.geofence_latitude)) * COS(RADIANS(p_latitude))
    * POWER(SIN(RADIANS(p_longitude - v_branch.geofence_longitude) / 2), 2)
  ))));

  IF v_distance > v_branch.geofence_radius_meters THEN
    RAISE EXCEPTION 'Anda berada di luar area absensi cabang (jarak sekitar % m; batas % m).',
      ROUND(v_distance::NUMERIC), v_branch.geofence_radius_meters;
  END IF;

  v_path_prefix := p_branch_id::TEXT || '/' || v_staff_id::TEXT || '/';
  IF p_photo_path IS NULL OR LEFT(p_photo_path, LENGTH(v_path_prefix)) <> v_path_prefix THEN
    RAISE EXCEPTION 'Path foto absensi tidak sesuai dengan akun dan cabang.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'attendance-evidence' AND name = p_photo_path
  ) THEN
    RAISE EXCEPTION 'Foto bukti absensi belum berhasil diunggah.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.staff
    WHERE id = v_staff_id
      AND active = true
      AND employment_status = 'ACTIVE'
      AND (
        (v_role = 'BRANCH_ADMIN' AND position = 'BRANCH_ADMIN')
        OR (v_role = 'DOCTOR' AND position = 'DOCTOR')
        OR (v_role = 'DOCTOR_ASSISTANT' AND position = 'ASSISTANT')
        OR (v_role = 'OB' AND position = 'OB')
      )
  ) THEN
    RAISE EXCEPTION 'Data staf tidak aktif atau tidak sesuai dengan role akun.';
  END IF;

  RETURN v_staff_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_self_attendance_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_self_attendance_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
