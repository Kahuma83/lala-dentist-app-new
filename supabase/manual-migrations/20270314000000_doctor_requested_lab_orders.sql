BEGIN;

ALTER TABLE public.treatment_jobs
  ADD COLUMN IF NOT EXISTS lab_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lab_requested_by UUID
    REFERENCES public.user_accounts(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.request_treatment_lab_order_secure(
  p_treatment_id UUID
)
RETURNS SETOF public.treatment_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user RECORD;
  v_treatment public.treatment_jobs%ROWTYPE;
  v_service RECORD;
  v_normalized_name TEXT;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login diperlukan untuk meminta order laboratorium.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = auth.uid()
    AND active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hanya dokter aktif yang dapat meminta order laboratorium.'
      USING ERRCODE = '42501';
  END IF;

  IF v_user.role <> 'DOCTOR' THEN
    RAISE EXCEPTION 'Hanya dokter aktif yang dapat meminta order laboratorium.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_treatment
  FROM public.treatment_jobs
  WHERE id = p_treatment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan tidak ditemukan.';
  END IF;

  IF v_treatment.status <> 'DALAM_PROSES' THEN
    RAISE EXCEPTION 'Permintaan order laboratorium hanya dapat dibuat untuk tindakan dalam proses.';
  END IF;

  IF public.get_authenticated_doctor_id() IS NULL
     OR public.get_authenticated_doctor_id()
        IS DISTINCT FROM COALESCE(v_treatment.assigned_doctor_id, v_treatment.doctor_id) THEN
    RAISE EXCEPTION 'Dokter tidak ditugaskan pada tindakan ini.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.user_can_manage_treatment_branch(v_treatment.branch_id) THEN
    RAISE EXCEPTION 'Dokter tidak memiliki izin tindakan di cabang ini.'
      USING ERRCODE = '42501';
  END IF;

  SELECT name, category, clinical_category, requires_lab
  INTO v_service
  FROM public.master_services
  WHERE id = v_treatment.service_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jenis layanan tindakan tidak ditemukan.';
  END IF;

  v_normalized_name := regexp_replace(lower(coalesce(v_service.name, '')), '[^a-z0-9]', '', 'g');
  IF NOT (
    coalesce(v_service.requires_lab, FALSE)
    OR regexp_replace(upper(coalesce(v_service.category::TEXT, '')), '[^A-Z0-9]', '', 'g') LIKE '%PROSTHODONTIC%'
    OR regexp_replace(upper(coalesce(v_service.clinical_category::TEXT, '')), '[^A-Z0-9]', '', 'g') LIKE '%PROSTHODONTIC%'
    OR regexp_replace(upper(coalesce(v_service.category::TEXT, '')), '[^A-Z0-9]', '', 'g') = 'GIGIPALSU'
    OR regexp_replace(upper(coalesce(v_service.clinical_category::TEXT, '')), '[^A-Z0-9]', '', 'g') = 'GIGIPALSU'
    OR v_normalized_name LIKE '%gigipalsu%'
    OR v_normalized_name LIKE '%gigitiruan%'
    OR v_normalized_name LIKE '%denture%'
  ) THEN
    RAISE EXCEPTION 'Layanan tindakan ini tidak memenuhi syarat untuk order laboratorium.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.lab_orders
    WHERE treatment_job_id = p_treatment_id
      AND status <> 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'Order laboratorium aktif sudah dibuat untuk tindakan ini.';
  END IF;

  PERFORM set_config('app.allow_lab_request_update', 'true', TRUE);

  UPDATE public.treatment_jobs
  SET lab_requested_at = coalesce(lab_requested_at, v_now),
      lab_requested_by = coalesce(lab_requested_by, v_user.id),
      updated_at = v_now
  WHERE id = p_treatment_id;

  RETURN QUERY
  SELECT * FROM public.treatment_jobs WHERE id = p_treatment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_treatment_lab_request_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lab_requested_at IS NOT NULL OR NEW.lab_requested_by IS NOT NULL THEN
      RAISE EXCEPTION 'Permintaan order laboratorium hanya dapat dicatat oleh Dokter melalui alur resmi.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.lab_requested_at IS DISTINCT FROM OLD.lab_requested_at
     OR NEW.lab_requested_by IS DISTINCT FROM OLD.lab_requested_by THEN
    IF current_setting('app.allow_lab_request_update', TRUE) IS DISTINCT FROM 'true' THEN
      IF OLD.lab_requested_by IS NOT NULL
         AND NEW.lab_requested_by IS NULL
         AND NOT EXISTS (
           SELECT 1
           FROM public.user_accounts
           WHERE id = OLD.lab_requested_by
         ) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Permintaan order laboratorium hanya dapat diubah melalui alur resmi.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.require_doctor_lab_request_for_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_treatment_branch_id UUID;
  v_lab_requested_at TIMESTAMPTZ;
  v_treatment_status TEXT;
BEGIN
  SELECT branch_id, lab_requested_at, status
  INTO v_treatment_branch_id, v_lab_requested_at, v_treatment_status
  FROM public.treatment_jobs
  WHERE id = NEW.treatment_job_id;

  IF NOT FOUND OR v_lab_requested_at IS NULL THEN
    RAISE EXCEPTION 'Order laboratorium hanya dapat dibuat setelah Dokter mengajukan permintaan.';
  END IF;

  IF v_treatment_branch_id IS DISTINCT FROM NEW.branch_id THEN
    RAISE EXCEPTION 'Cabang order laboratorium harus sama dengan cabang tindakan.';
  END IF;

  IF v_treatment_status NOT IN ('DALAM_PROSES', 'MENUNGGU_LAB') THEN
    RAISE EXCEPTION 'Order laboratorium tidak dapat dibuat untuk tindakan yang sudah ditutup.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lab_orders_require_doctor_request ON public.lab_orders;
CREATE TRIGGER lab_orders_require_doctor_request
  BEFORE INSERT ON public.lab_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.require_doctor_lab_request_for_order();

DROP TRIGGER IF EXISTS treatment_jobs_protect_lab_request_insert ON public.treatment_jobs;
CREATE TRIGGER treatment_jobs_protect_lab_request_insert
  BEFORE INSERT ON public.treatment_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_treatment_lab_request_fields();

DROP TRIGGER IF EXISTS treatment_jobs_protect_lab_request_update ON public.treatment_jobs;
CREATE TRIGGER treatment_jobs_protect_lab_request_update
  BEFORE UPDATE OF lab_requested_at, lab_requested_by ON public.treatment_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_treatment_lab_request_fields();

REVOKE ALL ON FUNCTION public.request_treatment_lab_order_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_treatment_lab_order_secure(UUID) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.protect_treatment_lab_request_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_treatment_lab_request_fields() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.require_doctor_lab_request_for_order() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.require_doctor_lab_request_for_order() TO authenticated, service_role;

COMMIT;
