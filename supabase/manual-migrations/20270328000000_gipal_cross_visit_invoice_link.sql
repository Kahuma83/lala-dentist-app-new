BEGIN;

CREATE OR REPLACE FUNCTION public.is_gipal_package_insertion_invoice_link(
  p_invoice_id UUID,
  p_invoice_item_id UUID,
  p_treatment_job_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gipal_cases gipal_case
    JOIN public.invoices invoice
      ON invoice.id = gipal_case.invoice_id
    JOIN public.invoice_items insertion_item
      ON insertion_item.id = gipal_case.insertion_invoice_item_id
     AND insertion_item.invoice_id = gipal_case.invoice_id
    JOIN public.invoice_items print_item
      ON print_item.id = gipal_case.print_invoice_item_id
     AND print_item.invoice_id = gipal_case.invoice_id
    JOIN public.treatment_jobs print_job
      ON print_job.id = gipal_case.print_treatment_job_id
    JOIN public.treatment_jobs insertion_job
      ON insertion_job.id = p_treatment_job_id
    JOIN public.master_services print_service
      ON print_service.id = print_job.service_id
    JOIN public.master_services insertion_service
      ON insertion_service.id = insertion_item.service_id
    WHERE gipal_case.invoice_id = p_invoice_id
      AND gipal_case.insertion_invoice_item_id = p_invoice_item_id
      AND (
        gipal_case.insertion_treatment_job_id IS NULL
        OR gipal_case.insertion_treatment_job_id = insertion_job.id
      )
      AND invoice.status <> 'CANCELLED'
      AND invoice.visit_id = print_job.visit_id
      AND invoice.patient_id = gipal_case.patient_id
      AND invoice.branch_id = gipal_case.branch_id
      AND print_job.patient_id = gipal_case.patient_id
      AND print_job.branch_id = gipal_case.branch_id
      AND insertion_job.patient_id = gipal_case.patient_id
      AND insertion_job.branch_id = gipal_case.branch_id
      AND insertion_item.service_id = insertion_job.service_id
      AND (
        insertion_item.treatment_job_id IS NULL
        OR insertion_item.treatment_job_id = insertion_job.id
      )
      AND insertion_job.id <> print_job.id
      AND insertion_job.visit_id <> print_job.visit_id
      AND insertion_job.status <> 'DIBATALKAN'
      AND print_item.treatment_job_id = print_job.id
      AND print_service.name ~* '(^|[^a-z0-9])cetak([^a-z0-9]|$)'
      AND print_service.name ~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
      AND insertion_service.name ~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
      AND insertion_service.name ~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
      AND NOT EXISTS (
        SELECT 1
        FROM public.gipal_cases other_case
        WHERE other_case.id <> gipal_case.id
          AND (
            other_case.print_treatment_job_id = insertion_job.id
            OR other_case.insertion_treatment_job_id = insertion_job.id
          )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_gipal_package_insertion_invoice_link(UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_unique_active_invoice_treatment_link()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invoice_visit_id UUID;
  v_invoice_status TEXT;
  v_job_visit_id UUID;
BEGIN
  IF NEW.treatment_job_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT invoice.visit_id, invoice.status
  INTO v_invoice_visit_id, v_invoice_status
  FROM public.invoices invoice
  WHERE invoice.id = NEW.invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice untuk baris tindakan tidak ditemukan.';
  END IF;

  SELECT job.visit_id
  INTO v_job_visit_id
  FROM public.treatment_jobs job
  WHERE job.id = NEW.treatment_job_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan untuk baris invoice tidak ditemukan.';
  END IF;

  IF v_invoice_visit_id IS DISTINCT FROM v_job_visit_id
     AND NOT public.is_gipal_package_insertion_invoice_link(
       NEW.invoice_id,
       NEW.id,
       NEW.treatment_job_id
     ) THEN
    RAISE EXCEPTION 'Tindakan dan invoice harus berasal dari kunjungan yang sama.';
  END IF;

  IF v_invoice_status = 'CANCELLED' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.invoice_items existing_item
    JOIN public.invoices existing_invoice ON existing_invoice.id = existing_item.invoice_id
    WHERE existing_item.treatment_job_id = NEW.treatment_job_id
      AND existing_item.id IS DISTINCT FROM NEW.id
      AND existing_invoice.status <> 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'Tindakan sudah tertaut ke baris invoice aktif.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_duplicate_active_treatment_invoice_item()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invoice_visit_id UUID;
  v_treatment_visit_id UUID;
BEGIN
  IF NEW.treatment_job_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT invoice.visit_id
  INTO v_invoice_visit_id
  FROM public.invoices invoice
  WHERE invoice.id = NEW.invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice untuk rincian tindakan tidak ditemukan.';
  END IF;

  SELECT treatment.visit_id
  INTO v_treatment_visit_id
  FROM public.treatment_jobs treatment
  WHERE treatment.id = NEW.treatment_job_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan untuk rincian invoice tidak ditemukan.';
  END IF;

  IF v_invoice_visit_id IS DISTINCT FROM v_treatment_visit_id
     AND NOT public.is_gipal_package_insertion_invoice_link(
       NEW.invoice_id,
       NEW.id,
       NEW.treatment_job_id
     ) THEN
    RAISE EXCEPTION 'Tindakan dan invoice harus berasal dari kunjungan yang sama.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.invoice_items existing_item
    JOIN public.invoices existing_invoice ON existing_invoice.id = existing_item.invoice_id
    WHERE existing_item.treatment_job_id = NEW.treatment_job_id
      AND existing_item.invoice_id <> NEW.invoice_id
      AND existing_invoice.status <> 'CANCELLED'
  ) THEN
    RAISE EXCEPTION 'Tindakan ini sudah tercantum pada invoice aktif.';
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
