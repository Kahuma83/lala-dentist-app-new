-- Apply manually after backing up the production database.
BEGIN;

ALTER TABLE public.attendances
  ADD COLUMN IF NOT EXISTS check_out_correction_requested_check_out_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS check_out_correction_previous_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.staff_attendance_checkout_correction_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES public.attendances(id) ON DELETE RESTRICT,
  previous_check_out_at TIMESTAMPTZ NOT NULL,
  corrected_check_out_at TIMESTAMPTZ NOT NULL,
  correction_reason TEXT NOT NULL,
  requested_by UUID NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL,
  approved_by UUID NOT NULL,
  approved_at TIMESTAMPTZ NOT NULL,
  approval_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_attendance_checkout_correction_audit_attendance
  ON public.staff_attendance_checkout_correction_audit(attendance_id, approved_at DESC);

ALTER TABLE public.staff_attendance_checkout_correction_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_attendance_checkout_correction_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_attendance_checkout_correction_audit TO authenticated;
DROP POLICY IF EXISTS "Super Admin reads attendance checkout correction audit"
  ON public.staff_attendance_checkout_correction_audit;
CREATE POLICY "Super Admin reads attendance checkout correction audit"
  ON public.staff_attendance_checkout_correction_audit
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.request_staff_attendance_checkout_correction(
  p_attendance_id UUID,
  p_requested_check_out_at TIMESTAMPTZ,
  p_reason TEXT
)
RETURNS public.attendances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_record public.attendances;
  v_role TEXT;
  v_staff_id UUID;
  v_overtime_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid.';
  END IF;

  v_role := public.get_user_role();
  IF v_role IS NULL OR v_role NOT IN ('BRANCH_ADMIN', 'DOCTOR', 'DOCTOR_ASSISTANT', 'OB') THEN
    RAISE EXCEPTION 'Role akun ini tidak diizinkan mengajukan koreksi check-out.';
  END IF;

  v_staff_id := public.get_user_staff_id();
  IF v_staff_id IS NULL THEN
    RAISE EXCEPTION 'Akun belum terhubung ke data staf. Hubungi Super Admin.';
  END IF;
  IF p_requested_check_out_at IS NULL OR NULLIF(BTRIM(p_reason), '') IS NULL
     OR LENGTH(BTRIM(p_reason)) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Waktu pulang dan alasan 5 sampai 500 karakter wajib diisi.';
  END IF;

  SELECT *
  INTO v_record
  FROM public.attendances
  WHERE id = p_attendance_id
    AND staff_id = v_staff_id
  FOR UPDATE;

  IF NOT FOUND OR v_record.actual_check_in_at IS NULL
     OR v_record.actual_check_out_at IS NULL
     OR v_record.attendance_status NOT IN ('PRESENT', 'LATE') THEN
    RAISE EXCEPTION 'Catatan check-out milik akun ini tidak ditemukan.';
  END IF;
  IF v_record.check_out_correction_status = 'PENDING' THEN
    RAISE EXCEPTION 'Permintaan koreksi check-out ini masih menunggu persetujuan.';
  END IF;
  IF p_requested_check_out_at < v_record.actual_check_in_at THEN
    RAISE EXCEPTION 'Waktu checkout tidak boleh sebelum waktu check-in.';
  END IF;
  IF (p_requested_check_out_at AT TIME ZONE 'Asia/Jakarta')::DATE <> v_record.date
     OR p_requested_check_out_at > NOW() THEN
    RAISE EXCEPTION 'Waktu pulang koreksi harus pada tanggal absensi dan tidak boleh di masa depan.';
  END IF;
  IF p_requested_check_out_at IS NOT DISTINCT FROM v_record.actual_check_out_at THEN
    RAISE EXCEPTION 'Jam pulang yang diajukan sama dengan waktu yang sudah tercatat.';
  END IF;

  SELECT status
  INTO v_overtime_status
  FROM public.overtime_records
  WHERE attendance_id = v_record.id
  LIMIT 1
  FOR UPDATE;
  IF v_overtime_status IS NOT NULL AND v_overtime_status <> 'DETECTED' THEN
    RAISE EXCEPTION 'Jam pulang tidak dapat dikoreksi setelah lembur diajukan atau diproses.';
  END IF;

  UPDATE public.attendances
  SET check_out_correction_status = 'PENDING',
      check_out_correction_requested_at = NOW(),
      check_out_correction_requested_by = auth.uid(),
      check_out_correction_requested_check_out_at = p_requested_check_out_at,
      check_out_correction_reason = BTRIM(p_reason),
      updated_by = auth.uid()::TEXT,
      updated_at = NOW()
  WHERE id = v_record.id
  RETURNING * INTO v_record;

  RETURN v_record;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_staff_attendance_checkout_correction(
  p_attendance_id UUID,
  p_check_out_at TIMESTAMPTZ,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.attendances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_record public.attendances;
  v_is_recorded_checkout_correction BOOLEAN;
  v_overtime public.overtime_records;
  v_overtime_found BOOLEAN := false;
  v_scheduled_end TIMESTAMPTZ;
  v_overtime_minutes INTEGER;
BEGIN
  IF public.get_user_role() IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat menyetujui koreksi check-out.';
  END IF;

  IF p_check_out_at IS NULL THEN
    RAISE EXCEPTION 'Waktu pulang koreksi wajib diisi.';
  END IF;

  SELECT *
  INTO v_record
  FROM public.attendances
  WHERE id = p_attendance_id
  FOR UPDATE;

  IF NOT FOUND
    OR v_record.check_out_correction_status IS DISTINCT FROM 'PENDING'
    OR v_record.actual_check_in_at IS NULL THEN
    RAISE EXCEPTION 'Permintaan koreksi check-out tidak ditemukan atau sudah diproses.';
  END IF;

  v_is_recorded_checkout_correction :=
    v_record.actual_check_out_at IS NOT NULL
    AND v_record.check_out_correction_requested_check_out_at IS NOT NULL;
  IF v_record.actual_check_out_at IS NOT NULL AND NOT v_is_recorded_checkout_correction THEN
    RAISE EXCEPTION 'Check-out sudah tercatat tanpa permintaan koreksi yang valid.';
  END IF;
  IF v_record.actual_check_out_at IS NULL
     AND v_record.check_out_correction_requested_check_out_at IS NOT NULL THEN
    RAISE EXCEPTION 'Permintaan koreksi check-out tidak konsisten dengan catatan absensi.';
  END IF;
  IF p_check_out_at < v_record.actual_check_in_at THEN
    RAISE EXCEPTION 'Waktu checkout tidak boleh sebelum waktu check-in.';
  END IF;
  IF (p_check_out_at AT TIME ZONE 'Asia/Jakarta')::DATE <> v_record.date
     OR p_check_out_at > NOW() THEN
    RAISE EXCEPTION 'Waktu pulang koreksi harus pada tanggal absensi dan tidak boleh di masa depan.';
  END IF;
  IF v_is_recorded_checkout_correction
     AND p_check_out_at IS DISTINCT FROM v_record.check_out_correction_requested_check_out_at THEN
    RAISE EXCEPTION 'Waktu yang disetujui harus sama dengan waktu pada permintaan koreksi.';
  END IF;

  IF v_is_recorded_checkout_correction THEN
    SELECT *
    INTO v_overtime
    FROM public.overtime_records
    WHERE attendance_id = v_record.id
    LIMIT 1
    FOR UPDATE;
    v_overtime_found := FOUND;
    IF FOUND AND v_overtime.status <> 'DETECTED' THEN
      RAISE EXCEPTION 'Jam pulang tidak dapat dikoreksi setelah lembur diajukan atau diproses.';
    END IF;

    INSERT INTO public.staff_attendance_checkout_correction_audit (
      attendance_id,
      previous_check_out_at,
      corrected_check_out_at,
      correction_reason,
      requested_by,
      requested_at,
      approved_by,
      approved_at,
      approval_note
    )
    VALUES (
      v_record.id,
      v_record.actual_check_out_at,
      p_check_out_at,
      v_record.check_out_correction_reason,
      v_record.check_out_correction_requested_by,
      v_record.check_out_correction_requested_at,
      auth.uid(),
      NOW(),
      NULLIF(BTRIM(p_notes), '')
    );
  END IF;

  UPDATE public.attendances
  SET actual_check_out_at = p_check_out_at,
      early_checkout_minutes = GREATEST(
        0,
        FLOOR(EXTRACT(EPOCH FROM (
          (date + LEFT(scheduled_end_at, 5)::TIME) AT TIME ZONE 'Asia/Jakarta' - p_check_out_at
        )) / 60)::INTEGER
      ),
      check_out_method = 'WEB',
      check_out_correction_previous_at = CASE
        WHEN v_is_recorded_checkout_correction THEN actual_check_out_at
        ELSE NULL
      END,
      check_out_correction_status = 'APPROVED',
      check_out_correction_approved_at = NOW(),
      check_out_correction_approved_by = auth.uid(),
      check_out_correction_reason = CASE
        WHEN NULLIF(BTRIM(p_notes), '') IS NULL THEN check_out_correction_reason
        WHEN NULLIF(BTRIM(check_out_correction_reason), '') IS NULL THEN BTRIM(p_notes)
        ELSE check_out_correction_reason || ' Catatan Super Admin: ' || BTRIM(p_notes)
      END,
      updated_at = NOW(),
      updated_by = auth.uid()::TEXT
  WHERE id = p_attendance_id
  RETURNING * INTO v_record;

  IF v_is_recorded_checkout_correction THEN
    v_scheduled_end := (v_record.date + LEFT(v_record.scheduled_end_at, 5)::TIME)
      AT TIME ZONE 'Asia/Jakarta';
    v_overtime_minutes := GREATEST(
      0,
      FLOOR(EXTRACT(EPOCH FROM (p_check_out_at - v_scheduled_end)) / 60)::INTEGER
    );

    IF v_overtime_found THEN
      IF v_overtime_minutes = 0 THEN
        DELETE FROM public.overtime_records
        WHERE id = v_overtime.id AND status = 'DETECTED';
      ELSE
        UPDATE public.overtime_records
        SET actual_end_at = TO_CHAR(p_check_out_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI'),
            overtime_minutes = v_overtime_minutes,
            overtime_hours = ROUND(v_overtime_minutes::NUMERIC / 60, 2),
            updated_by = auth.uid()::TEXT,
            updated_at = NOW()
        WHERE id = v_overtime.id AND status = 'DETECTED';
      END IF;
    ELSE
      PERFORM 1 FROM public.detect_overtime_from_attendance(v_record.id);
    END IF;
  END IF;

  RETURN v_record;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_overtime_submission_during_checkout_correction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'DETECTED'
    AND NEW.status = 'SUBMITTED'
    AND EXISTS (
      SELECT 1
      FROM public.attendances
      WHERE id = NEW.attendance_id
        AND check_out_correction_status = 'PENDING'
    ) THEN
    RAISE EXCEPTION 'Lembur belum dapat diajukan karena koreksi jam pulang masih menunggu persetujuan.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.request_staff_attendance_checkout_correction(UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_staff_attendance_checkout_correction(UUID, TIMESTAMPTZ, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.approve_staff_attendance_checkout_correction(UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_staff_attendance_checkout_correction(UUID, TIMESTAMPTZ, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.prevent_overtime_submission_during_checkout_correction() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS prevent_overtime_submission_during_checkout_correction ON public.overtime_records;
CREATE TRIGGER prevent_overtime_submission_during_checkout_correction
  BEFORE UPDATE OF status ON public.overtime_records
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_overtime_submission_during_checkout_correction();

NOTIFY pgrst, 'reload schema';
COMMIT;
