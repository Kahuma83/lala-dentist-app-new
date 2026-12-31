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
    OR v_record.actual_check_in_at IS NULL
    OR v_record.actual_check_out_at IS NOT NULL
    OR (
      v_record.check_out_correction_status IS NOT NULL
      AND v_record.check_out_correction_status IS DISTINCT FROM 'PENDING'
    ) THEN
    RAISE EXCEPTION 'Permintaan koreksi check-out tidak ditemukan atau sudah diproses.';
  END IF;

  IF p_check_out_at < v_record.actual_check_in_at THEN
    RAISE EXCEPTION 'Waktu checkout tidak boleh sebelum waktu check-in.';
  END IF;
  IF (p_check_out_at AT TIME ZONE 'Asia/Jakarta')::DATE <> v_record.date
    OR p_check_out_at > NOW() THEN
    RAISE EXCEPTION 'Waktu pulang koreksi harus pada tanggal absensi dan tidak boleh di masa depan.';
  END IF;

  UPDATE public.attendances
  SET actual_check_out_at = p_check_out_at,
      early_checkout_minutes = GREATEST(
        0,
        FLOOR(EXTRACT(EPOCH FROM (
          (date + scheduled_end_at::TIME) AT TIME ZONE 'Asia/Jakarta' - p_check_out_at
        )) / 60)::INTEGER
      ),
      check_out_method = 'WEB',
      check_out_correction_status = 'APPROVED',
      check_out_correction_approved_at = NOW(),
      check_out_correction_approved_by = auth.uid(),
      check_out_correction_reason = CASE
        WHEN NULLIF(BTRIM(p_notes), '') IS NULL THEN
          COALESCE(check_out_correction_reason, 'Koreksi check-out oleh Super Admin.')
        WHEN NULLIF(BTRIM(check_out_correction_reason), '') IS NULL THEN
          BTRIM(p_notes)
        ELSE
          check_out_correction_reason || ' Catatan Super Admin: ' || BTRIM(p_notes)
      END,
      updated_at = NOW(),
      updated_by = auth.uid()::TEXT
  WHERE id = p_attendance_id
  RETURNING * INTO v_record;

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_staff_attendance_checkout_correction(UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_staff_attendance_checkout_correction(UUID, TIMESTAMPTZ, TEXT) TO authenticated;
