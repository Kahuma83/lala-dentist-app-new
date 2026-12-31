-- Apply manually after backing up the production database.
BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_attendance_schedule_end_correction_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES public.attendances(id) ON DELETE RESTRICT,
  overtime_record_id UUID,
  previous_scheduled_end_at VARCHAR(10) NOT NULL,
  corrected_scheduled_end_at VARCHAR(10) NOT NULL,
  previous_overtime_minutes INTEGER,
  corrected_overtime_minutes INTEGER,
  correction_reason TEXT NOT NULL,
  corrected_by UUID NOT NULL,
  corrected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_schedule_end_correction_audit_attendance
  ON public.staff_attendance_schedule_end_correction_audit(attendance_id, corrected_at DESC);

ALTER TABLE public.staff_attendance_schedule_end_correction_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_attendance_schedule_end_correction_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_attendance_schedule_end_correction_audit TO authenticated;
DROP POLICY IF EXISTS "Super Admin reads attendance schedule correction audit"
  ON public.staff_attendance_schedule_end_correction_audit;
CREATE POLICY "Super Admin reads attendance schedule correction audit"
  ON public.staff_attendance_schedule_end_correction_audit
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.correct_staff_attendance_scheduled_end(
  p_attendance_id UUID,
  p_scheduled_end_at TEXT,
  p_reason TEXT
)
RETURNS public.attendances
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_record public.attendances;
  v_overtime public.overtime_records;
  v_overtime_found BOOLEAN := FALSE;
  v_new_end_time TIME;
  v_new_scheduled_end_at VARCHAR(10);
  v_previous_scheduled_end_at VARCHAR(10);
  v_previous_overtime_minutes INTEGER;
  v_corrected_overtime_id UUID;
  v_corrected_overtime_minutes INTEGER;
  v_early_checkout_minutes INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengoreksi snapshot jadwal absensi.';
  END IF;

  IF p_attendance_id IS NULL
     OR p_scheduled_end_at IS NULL
     OR BTRIM(p_scheduled_end_at) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR NULLIF(BTRIM(p_reason), '') IS NULL
     OR LENGTH(BTRIM(p_reason)) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Catatan absensi, jam jadwal HH:MM, dan alasan 5 sampai 500 karakter wajib diisi.';
  END IF;

  v_new_end_time := BTRIM(p_scheduled_end_at)::TIME;
  v_new_scheduled_end_at := TO_CHAR(v_new_end_time, 'HH24:MI');

  SELECT *
  INTO v_record
  FROM public.attendances
  WHERE id = p_attendance_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_record.actual_check_out_at IS NULL
     OR v_record.attendance_status NOT IN ('PRESENT', 'LATE') THEN
    RAISE EXCEPTION 'Catatan absensi selesai yang valid tidak ditemukan.';
  END IF;

  IF v_record.check_out_correction_status = 'PENDING' THEN
    RAISE EXCEPTION 'Selesaikan permintaan koreksi jam pulang yang masih menunggu terlebih dahulu.';
  END IF;

  IF LEFT(v_record.scheduled_end_at, 5) = v_new_scheduled_end_at THEN
    RAISE EXCEPTION 'Jam selesai jadwal sudah sama dengan nilai yang diminta.';
  END IF;
  v_previous_scheduled_end_at := v_record.scheduled_end_at;

  SELECT *
  INTO v_overtime
  FROM public.overtime_records
  WHERE attendance_id = v_record.id
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;
  v_overtime_found := FOUND;

  IF v_overtime_found AND v_overtime.status <> 'DETECTED' THEN
    RAISE EXCEPTION 'Jadwal tidak dapat dikoreksi setelah lembur diajukan atau diproses.';
  END IF;

  IF v_overtime_found THEN
    v_previous_overtime_minutes := v_overtime.overtime_minutes;
    v_corrected_overtime_minutes := GREATEST(
      0,
      FLOOR(EXTRACT(EPOCH FROM (
        v_record.actual_check_out_at -
        ((v_record.date + v_new_end_time) AT TIME ZONE 'Asia/Jakarta')
      )) / 60)::INTEGER
    );
  ELSE
    v_previous_overtime_minutes := NULL;
    v_corrected_overtime_minutes := NULL;
  END IF;

  v_early_checkout_minutes := GREATEST(
    0,
    FLOOR(EXTRACT(EPOCH FROM (
      ((v_record.date + v_new_end_time) AT TIME ZONE 'Asia/Jakarta') -
      v_record.actual_check_out_at
    )) / 60)::INTEGER
  );

  UPDATE public.attendances
  SET scheduled_end_at = v_new_scheduled_end_at,
      early_checkout_minutes = v_early_checkout_minutes,
      updated_by = auth.uid()::TEXT,
      updated_at = NOW()
  WHERE id = v_record.id
  RETURNING * INTO v_record;

  IF v_overtime_found THEN
    IF v_corrected_overtime_minutes = 0 THEN
      DELETE FROM public.overtime_records
      WHERE id = v_overtime.id
        AND status = 'DETECTED';
    ELSE
      UPDATE public.overtime_records
      SET scheduled_end_at = v_new_scheduled_end_at,
          overtime_minutes = v_corrected_overtime_minutes,
          overtime_hours = ROUND(v_corrected_overtime_minutes::NUMERIC / 60, 2),
          updated_by = auth.uid()::TEXT,
          updated_at = NOW()
      WHERE id = v_overtime.id
        AND status = 'DETECTED';
    END IF;
  ELSE
    PERFORM 1 FROM public.detect_overtime_from_attendance(v_record.id);
    SELECT id, overtime_minutes
    INTO v_corrected_overtime_id, v_corrected_overtime_minutes
    FROM public.overtime_records
    WHERE attendance_id = v_record.id
    ORDER BY created_at DESC
    LIMIT 1;
    IF FOUND THEN
      v_overtime_found := TRUE;
    END IF;
  END IF;

  INSERT INTO public.staff_attendance_schedule_end_correction_audit (
    attendance_id,
    overtime_record_id,
    previous_scheduled_end_at,
    corrected_scheduled_end_at,
    previous_overtime_minutes,
    corrected_overtime_minutes,
    correction_reason,
    corrected_by
  ) VALUES (
    v_record.id,
    CASE WHEN v_overtime_found THEN COALESCE(v_overtime.id, v_corrected_overtime_id) ELSE NULL END,
    v_previous_scheduled_end_at,
    v_new_scheduled_end_at,
    v_previous_overtime_minutes,
    v_corrected_overtime_minutes,
    BTRIM(p_reason),
    auth.uid()
  );

  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.correct_staff_attendance_scheduled_end(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_staff_attendance_scheduled_end(UUID, TEXT, TEXT) TO authenticated;

COMMIT;
