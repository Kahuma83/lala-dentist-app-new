CREATE OR REPLACE FUNCTION public.save_doctor_schedule(
  p_schedule_id UUID,
  p_doctor_id UUID,
  p_branch_id UUID,
  p_date DATE,
  p_start_time VARCHAR,
  p_end_time VARCHAR,
  p_status VARCHAR,
  p_notes TEXT,
  p_create_if_missing BOOLEAN DEFAULT FALSE
)
RETURNS public.doctor_schedules
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.doctor_schedules;
  v_saved public.doctor_schedules;
  v_schedule_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login diperlukan.';
  END IF;

  IF p_doctor_id IS NULL OR p_branch_id IS NULL OR p_date IS NULL
    OR p_start_time IS NULL OR p_end_time IS NULL
    OR p_status IS NULL OR p_status NOT IN ('ACTIVE', 'CANCELLED')
    OR p_start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_end_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR p_start_time::TIME >= p_end_time::TIME
  THEN
    RAISE EXCEPTION 'Data atau rentang waktu jadwal dokter tidak valid.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(p_doctor_id::TEXT),
    hashtext(p_branch_id::TEXT || ':' || p_date::TEXT)
  );

  IF p_schedule_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.doctor_schedules
    WHERE id = p_schedule_id
    FOR UPDATE;

    IF FOUND THEN
      IF COALESCE(v_existing.notes, '') LIKE 'Pengganti dokter berdasarkan pengajuan %'
        OR COALESCE(v_existing.notes, '') LIKE 'Jadwal diperpanjang untuk penugasan dokter pengganti%'
      THEN
        RAISE EXCEPTION 'Jadwal penugasan dokter pengganti tidak dapat diubah dari jadwal reguler.';
      END IF;
      v_schedule_id := p_schedule_id;
    ELSIF NOT p_create_if_missing THEN
      RAISE EXCEPTION 'Jadwal dokter tidak ditemukan atau tidak dapat diakses.';
    END IF;
  END IF;

  IF v_schedule_id IS NULL AND p_status = 'ACTIVE' THEN
    SELECT schedule.id INTO v_schedule_id
    FROM public.doctor_schedules schedule
    WHERE schedule.doctor_id = p_doctor_id
      AND schedule.branch_id = p_branch_id
      AND schedule.date = p_date
      AND schedule.status = 'ACTIVE'
      AND COALESCE(schedule.notes, '') NOT LIKE 'Pengganti dokter berdasarkan pengajuan %'
      AND COALESCE(schedule.notes, '') NOT LIKE 'Jadwal diperpanjang untuk penugasan dokter pengganti%'
    ORDER BY schedule.updated_at DESC, schedule.created_at DESC, schedule.id
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF p_status = 'ACTIVE' AND EXISTS (
    SELECT 1
    FROM public.doctor_schedules schedule
    WHERE schedule.doctor_id = p_doctor_id
      AND schedule.date = p_date
      AND schedule.status = 'ACTIVE'
      AND (v_schedule_id IS NULL OR schedule.id <> v_schedule_id)
      AND NOT (
        schedule.branch_id = p_branch_id
        AND COALESCE(schedule.notes, '') NOT LIKE 'Pengganti dokter berdasarkan pengajuan %'
        AND COALESCE(schedule.notes, '') NOT LIKE 'Jadwal diperpanjang untuk penugasan dokter pengganti%'
      )
      AND CASE
        WHEN schedule.start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          AND schedule.end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        THEN p_start_time::TIME < schedule.end_time::TIME
          AND schedule.start_time::TIME < p_end_time::TIME
        ELSE TRUE
      END
  ) THEN
    RAISE EXCEPTION 'Jadwal dokter bentrok dengan jadwal aktif pada tanggal tersebut.';
  END IF;

  IF v_schedule_id IS NULL THEN
    INSERT INTO public.doctor_schedules (
      id, doctor_id, branch_id, date, start_time, end_time, status, notes
    )
    VALUES (
      COALESCE(p_schedule_id, gen_random_uuid()), p_doctor_id, p_branch_id, p_date,
      p_start_time, p_end_time, p_status, p_notes
    )
    RETURNING * INTO v_saved;
  ELSE
    UPDATE public.doctor_schedules
    SET doctor_id = p_doctor_id,
        branch_id = p_branch_id,
        date = p_date,
        start_time = p_start_time,
        end_time = p_end_time,
        status = p_status,
        notes = p_notes,
        updated_at = now()
    WHERE id = v_schedule_id
    RETURNING * INTO v_saved;
  END IF;

  IF p_status = 'ACTIVE' THEN
    UPDATE public.doctor_schedules schedule
    SET status = 'CANCELLED',
        updated_at = now()
    WHERE schedule.doctor_id = p_doctor_id
      AND schedule.branch_id = p_branch_id
      AND schedule.date = p_date
      AND schedule.status = 'ACTIVE'
      AND schedule.id <> v_saved.id
      AND COALESCE(schedule.notes, '') NOT LIKE 'Pengganti dokter berdasarkan pengajuan %'
      AND COALESCE(schedule.notes, '') NOT LIKE 'Jadwal diperpanjang untuk penugasan dokter pengganti%';
  END IF;

  IF v_existing.id IS NOT NULL
    AND (
      v_existing.doctor_id <> p_doctor_id
      OR v_existing.branch_id <> p_branch_id
      OR v_existing.date <> p_date
    )
  THEN
    UPDATE public.doctor_schedules schedule
    SET status = 'CANCELLED',
        updated_at = now()
    WHERE schedule.doctor_id = v_existing.doctor_id
      AND schedule.branch_id = v_existing.branch_id
      AND schedule.date = v_existing.date
      AND schedule.status = 'ACTIVE'
      AND schedule.id <> v_saved.id
      AND COALESCE(schedule.notes, '') NOT LIKE 'Pengganti dokter berdasarkan pengajuan %'
      AND COALESCE(schedule.notes, '') NOT LIKE 'Jadwal diperpanjang untuk penugasan dokter pengganti%';
  END IF;

  RETURN v_saved;
END;
$$;

REVOKE ALL ON FUNCTION public.save_doctor_schedule(UUID, UUID, UUID, DATE, VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_doctor_schedule(UUID, UUID, UUID, DATE, VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN)
  TO authenticated;
