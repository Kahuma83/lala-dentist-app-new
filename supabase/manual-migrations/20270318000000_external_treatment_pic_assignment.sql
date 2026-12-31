BEGIN;

CREATE OR REPLACE FUNCTION public.assign_treatment_visit_assistant(
  p_visit_id UUID,
  p_assistant_staff_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_visit public.patient_visits%ROWTYPE;
  v_user public.user_accounts%ROWTYPE;
  v_assignment public.treatment_visit_assistant_assignments%ROWTYPE;
  v_has_started_treatment BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk menetapkan PIC kunjungan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = auth.uid()
    AND active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna aktif tidak ditemukan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_visit
  FROM public.patient_visits
  WHERE id = p_visit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kunjungan tidak ditemukan.';
  END IF;

  IF v_user.role = 'DOCTOR' THEN
    IF NOT public.user_can_manage_treatment_branch(v_visit.branch_id) THEN
      RAISE EXCEPTION 'Dokter tidak memiliki akses ke cabang kunjungan ini.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_visit.external_doctor_id IS NOT NULL
        AND v_user.role IN ('SUPER_ADMIN', 'DOCTOR_ASSISTANT') THEN
    IF v_user.role = 'DOCTOR_ASSISTANT'
       AND NOT public.user_can_manage_treatment_branch(v_visit.branch_id) THEN
      RAISE EXCEPTION 'Asisten tidak memiliki akses ke cabang kunjungan ini.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Hanya Dokter atau petugas berwenang pada kunjungan dokter eksternal yang dapat menetapkan PIC.'
      USING ERRCODE = '42501';
  END IF;

  IF p_assistant_staff_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.staff assistant
    WHERE assistant.id = p_assistant_staff_id
      AND assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')
      AND assistant.employment_status = 'ACTIVE'
      AND assistant.active = true
      AND (
        assistant.branch_id = v_visit.branch_id
        OR EXISTS (
          SELECT 1
          FROM public.staff_shift_assignments assignment
          WHERE assignment.staff_id = assistant.id
            AND assignment.branch_id = v_visit.branch_id
            AND assignment.date = (v_visit.visit_date_time AT TIME ZONE 'Asia/Jakarta')::DATE
            AND assignment.active = true
        )
      )
  ) THEN
    RAISE EXCEPTION 'PIC yang dipilih harus Asisten atau Admin Cabang aktif yang ditugaskan di cabang kunjungan.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_assignment
  FROM public.treatment_visit_assistant_assignments
  WHERE visit_id = p_visit_id
  FOR UPDATE;

  SELECT EXISTS (
    SELECT 1 FROM public.treatment_jobs job
    WHERE job.visit_id = p_visit_id
      AND (
        job.started_at IS NOT NULL
        OR job.status NOT IN ('BELUM_DIMULAI', 'DIBATALKAN')
      )
  ) INTO v_has_started_treatment;

  IF v_has_started_treatment AND EXISTS (
    SELECT 1 FROM public.treatment_jobs job
    WHERE job.visit_id = p_visit_id
      AND (
        job.started_at IS NOT NULL
        OR job.status NOT IN ('BELUM_DIMULAI', 'DIBATALKAN')
      )
      AND job.pic_assistant_id IS DISTINCT FROM p_assistant_staff_id
  ) THEN
    RAISE EXCEPTION 'PIC kunjungan sudah terkunci saat tindakan dimulai.';
  END IF;
  IF v_has_started_treatment
     AND v_assignment.visit_id IS NOT NULL
     AND v_assignment.assistant_staff_id IS DISTINCT FROM p_assistant_staff_id THEN
    RAISE EXCEPTION 'PIC kunjungan sudah terkunci saat tindakan dimulai.';
  END IF;

  INSERT INTO public.treatment_visit_assistant_assignments (
    visit_id, branch_id, assistant_staff_id, confirmed_by, confirmed_at, updated_at
  ) VALUES (
    p_visit_id, v_visit.branch_id, p_assistant_staff_id, v_user.id, now(), now()
  )
  ON CONFLICT (visit_id) DO UPDATE SET
    assistant_staff_id = EXCLUDED.assistant_staff_id,
    confirmed_by = EXCLUDED.confirmed_by,
    confirmed_at = EXCLUDED.confirmed_at,
    updated_at = EXCLUDED.updated_at;

  UPDATE public.treatment_jobs
  SET pic_assistant_id = p_assistant_staff_id,
      updated_at = now()
  WHERE visit_id = p_visit_id
    AND status <> 'DIBATALKAN';
END;
$$;

REVOKE ALL ON FUNCTION public.assign_treatment_visit_assistant(UUID, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_treatment_visit_assistant(UUID, UUID)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
