BEGIN;

CREATE OR REPLACE FUNCTION public.complete_treatment_job_with_final_price_secure(
  p_treatment_id UUID,
  p_notes TEXT,
  p_final_price_snapshot BIGINT,
  p_patient_approval_confirmed BOOLEAN
)
RETURNS SETOF public.treatment_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user public.user_accounts%ROWTYPE;
  v_treatment public.treatment_jobs%ROWTYPE;
  v_previous_price BIGINT;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: user not authenticated';
  END IF;

  SELECT *
  INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = auth.uid()
    AND active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengguna aktif tidak ditemukan';
  END IF;

  IF p_patient_approval_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Konfirmasi bahwa pasien menyetujui harga final sebelum tindakan wajib dicatat';
  END IF;

  IF p_final_price_snapshot IS NULL
     OR p_final_price_snapshot < 0
     OR p_final_price_snapshot > 9007199254740991 THEN
    RAISE EXCEPTION 'Harga final harus berupa angka Rupiah bulat dan tidak boleh negatif';
  END IF;

  SELECT *
  INTO v_treatment
  FROM public.treatment_jobs
  WHERE id = p_treatment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TreatmentJob tidak ditemukan';
  END IF;

  IF v_treatment.status <> 'DALAM_PROSES' THEN
    RAISE EXCEPTION 'Harga final hanya dapat dicatat saat penyelesaian tindakan biasa, bukan setelah Menunggu Lab';
  END IF;

  IF v_treatment.external_doctor_id IS NOT NULL THEN
    IF v_user.role IN ('SUPER_ADMIN', 'DOCTOR_ASSISTANT') THEN
      IF v_user.role = 'DOCTOR_ASSISTANT'
         AND NOT public.user_can_manage_treatment_branch(v_treatment.branch_id) THEN
        RAISE EXCEPTION 'Pengguna tidak memiliki izin tindakan di cabang ini';
      END IF;
    ELSIF v_user.role = 'DOCTOR' THEN
      IF public.get_authenticated_doctor_id() IS NULL
         OR public.get_authenticated_doctor_id()
            IS DISTINCT FROM COALESCE(v_treatment.assigned_doctor_id, v_treatment.doctor_id) THEN
        RAISE EXCEPTION 'Dokter tidak ditugaskan pada tindakan ini';
      END IF;

      IF NOT public.user_can_manage_treatment_branch(v_treatment.branch_id) THEN
        RAISE EXCEPTION 'Pengguna tidak memiliki izin tindakan di cabang ini';
      END IF;
    ELSE
      RAISE EXCEPTION 'Role tidak memiliki izin mencatat harga final tindakan dokter eksternal';
    END IF;
  ELSE
    IF v_user.role <> 'DOCTOR' THEN
      RAISE EXCEPTION 'Hanya Dokter yang dapat mencatat harga final tindakan internal';
    END IF;

    IF public.get_authenticated_doctor_id() IS NULL
       OR public.get_authenticated_doctor_id()
          IS DISTINCT FROM COALESCE(v_treatment.assigned_doctor_id, v_treatment.doctor_id) THEN
      RAISE EXCEPTION 'Dokter tidak ditugaskan pada tindakan ini';
    END IF;

    IF NOT public.user_can_manage_treatment_branch(v_treatment.branch_id) THEN
      RAISE EXCEPTION 'Dokter tidak memiliki izin tindakan di cabang ini';
    END IF;
  END IF;

  v_previous_price := v_treatment.price_snapshot;

  PERFORM 1
  FROM public.complete_treatment_job_secure(
    p_treatment_id,
    COALESCE(p_notes, 'Penyelesaian tindakan medis')
  );

  UPDATE public.treatment_jobs
  SET price_snapshot = p_final_price_snapshot,
      updated_at = v_now
  WHERE id = p_treatment_id;

  INSERT INTO public.treatment_activities (
    treatment_id,
    actor_id,
    actor_role,
    actor_name_snapshot,
    activity_type,
    activity_at,
    branch_id,
    notes
  ) VALUES (
    p_treatment_id,
    v_user.id,
    v_user.role,
    v_user.name,
    'OTHER',
    v_now,
    v_treatment.branch_id,
    format(
      'Harga final Rp %s dicatat setelah tindakan. Nominal dijelaskan dan disetujui pasien sebelum tindakan%s%s.',
      p_final_price_snapshot,
      CASE
        WHEN v_treatment.external_doctor_id IS NOT NULL THEN ' sesuai arahan dokter eksternal'
        ELSE ' oleh dokter penanggung jawab'
      END,
      CASE
        WHEN v_previous_price IS NULL THEN ''
        ELSE format(' (estimasi sebelumnya Rp %s)', v_previous_price)
      END
    )
  );

  RETURN QUERY
  SELECT *
  FROM public.treatment_jobs
  WHERE id = p_treatment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_treatment_waiting_lab_with_final_price_secure(
  p_treatment_id UUID,
  p_notes TEXT,
  p_final_price_snapshot BIGINT,
  p_patient_approval_confirmed BOOLEAN
)
RETURNS SETOF public.treatment_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user RECORD;
  v_treatment public.treatment_jobs%ROWTYPE;
  v_previous_price BIGINT;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: user not authenticated';
  END IF;

  SELECT * INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = auth.uid()
    AND active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: user account not found or inactive';
  END IF;

  IF p_patient_approval_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Konfirmasi bahwa pasien menyetujui harga final sebelum tindakan wajib dicatat';
  END IF;

  IF p_final_price_snapshot IS NULL
     OR p_final_price_snapshot < 0
     OR p_final_price_snapshot > 9007199254740991 THEN
    RAISE EXCEPTION 'Harga final harus berupa angka Rupiah bulat dan tidak boleh negatif';
  END IF;

  SELECT * INTO v_treatment
  FROM public.treatment_jobs
  WHERE id = p_treatment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TreatmentJob tidak ditemukan';
  END IF;

  IF v_treatment.status <> 'DALAM_PROSES' THEN
    RAISE EXCEPTION 'Hanya tindakan dalam proses yang dapat ditandai menunggu lab';
  END IF;

  IF v_user.role = 'DOCTOR' THEN
    IF public.get_authenticated_doctor_id() IS NULL
       OR public.get_authenticated_doctor_id()
          IS DISTINCT FROM COALESCE(v_treatment.assigned_doctor_id, v_treatment.doctor_id) THEN
      RAISE EXCEPTION 'Dokter tidak ditugaskan pada tindakan ini';
    END IF;
  ELSIF v_treatment.external_doctor_id IS NOT NULL
        AND v_user.role IN ('SUPER_ADMIN', 'DOCTOR_ASSISTANT') THEN
    IF v_user.role <> 'SUPER_ADMIN'
       AND NOT public.user_can_manage_treatment_branch(v_treatment.branch_id) THEN
      RAISE EXCEPTION 'Pengguna tidak memiliki izin tindakan di cabang ini';
    END IF;
  ELSE
    RAISE EXCEPTION 'Role tidak memiliki izin menandai tindakan menunggu lab';
  END IF;

  IF v_user.role = 'DOCTOR'
     AND NOT public.user_can_manage_treatment_branch(v_treatment.branch_id) THEN
    RAISE EXCEPTION 'Pengguna tidak memiliki izin tindakan di cabang ini';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.master_services AS service
    WHERE service.id = v_treatment.service_id
      AND (
        COALESCE(service.requires_lab, false)
        OR COALESCE(service.clinical_category = 'PROSTHODONTIC', false)
        OR COALESCE(service.category ILIKE '%PROSTHODONTIC%', false)
        OR regexp_replace(upper(COALESCE(service.category, '')), '[^A-Z0-9]', '', 'g') = 'GIGIPALSU'
        OR service.name ~* '(gigi[[:space:]]+(palsu|tiruan)|denture)'
      )
  ) THEN
    RAISE EXCEPTION 'Tindakan ini tidak terdaftar sebagai layanan yang memerlukan laboratorium';
  END IF;

  IF v_treatment.lab_requested_at IS NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.lab_orders
       WHERE treatment_job_id = p_treatment_id
         AND status <> 'CANCELLED'
     ) THEN
    RAISE EXCEPTION 'Dokter harus mengajukan permintaan order laboratorium terlebih dahulu';
  END IF;

  v_previous_price := v_treatment.price_snapshot;

  UPDATE public.treatment_jobs
  SET price_snapshot = p_final_price_snapshot,
      status = 'MENUNGGU_LAB',
      updated_at = v_now
  WHERE id = p_treatment_id;

  INSERT INTO public.treatment_activities (
    treatment_id,
    actor_id,
    actor_role,
    actor_name_snapshot,
    activity_type,
    activity_at,
    branch_id,
    notes
  ) VALUES (
    p_treatment_id,
    v_user.id,
    v_user.role,
    v_user.name,
    'OTHER',
    v_now,
    v_treatment.branch_id,
    format(
      'Harga final Rp %s disepakati pasien sebelum tindakan menunggu lab%s.',
      p_final_price_snapshot,
      CASE
        WHEN v_previous_price IS NULL THEN ''
        ELSE format(' (estimasi sebelumnya Rp %s)', v_previous_price)
      END
    )
  );

  INSERT INTO public.treatment_activities (
    treatment_id,
    actor_id,
    actor_role,
    actor_name_snapshot,
    activity_type,
    activity_at,
    branch_id,
    notes
  ) VALUES (
    p_treatment_id,
    v_user.id,
    v_user.role,
    v_user.name,
    'WAITING_FOR_LAB',
    v_now,
    v_treatment.branch_id,
    COALESCE(p_notes, 'Kunjungan ditutup sementara; tindakan menunggu hasil laboratorium.')
  );

  RETURN QUERY
  SELECT * FROM public.treatment_jobs WHERE id = p_treatment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_treatment_waiting_lab_with_final_price_secure(UUID, TEXT, BIGINT, BOOLEAN)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_treatment_waiting_lab_with_final_price_secure(UUID, TEXT, BIGINT, BOOLEAN)
  TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.mark_treatment_waiting_lab_secure(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_treatment_waiting_lab_secure(UUID, TEXT)
  TO service_role;
REVOKE ALL ON FUNCTION public.complete_treatment_job_with_final_price_secure(UUID, TEXT, BIGINT, BOOLEAN)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_treatment_job_with_final_price_secure(UUID, TEXT, BIGINT, BOOLEAN)
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
