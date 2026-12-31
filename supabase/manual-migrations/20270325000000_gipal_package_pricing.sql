BEGIN;

CREATE OR REPLACE FUNCTION public.create_gipal_case(
  p_invoice_id UUID,
  p_print_treatment_job_id UUID,
  p_print_invoice_item_id UUID,
  p_insertion_invoice_item_id UUID
)
RETURNS public.gipal_cases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases;
  v_invoice public.invoices;
  v_print_job public.treatment_jobs;
  v_print_item public.invoice_items;
  v_insertion_item public.invoice_items;
  v_print_service_name TEXT;
  v_insertion_service_name TEXT;
  v_print_service_price BIGINT;
  v_insertion_service_price BIGINT;
  v_print_package_price BIGINT;
  v_insertion_service_active BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna diperlukan untuk mendaftarkan kasus GIPAL.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;
  SELECT * INTO v_print_job
  FROM public.treatment_jobs
  WHERE id = p_print_treatment_job_id;
  SELECT * INTO v_print_item
  FROM public.invoice_items
  WHERE id = p_print_invoice_item_id;
  SELECT * INTO v_insertion_item
  FROM public.invoice_items
  WHERE id = p_insertion_invoice_item_id;

  IF v_invoice.id IS NULL OR v_print_job.id IS NULL
    OR v_print_item.id IS NULL OR v_insertion_item.id IS NULL THEN
    RAISE EXCEPTION 'Invoice atau item tindakan GIPAL tidak ditemukan.';
  END IF;
  IF NOT (
    public.is_super_admin()
    OR (public.get_user_role() = 'BRANCH_ADMIN' AND public.user_can_access_branch(v_invoice.branch_id))
    OR public.user_can_manage_treatment_branch(v_invoice.branch_id)
  ) THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses ke kasus GIPAL ini.'
      USING ERRCODE = '42501';
  END IF;

  SELECT name, base_price INTO v_print_service_name, v_print_service_price
  FROM public.master_services
  WHERE id = v_print_job.service_id;
  SELECT service.name, service.base_price, service.is_active
  INTO v_insertion_service_name, v_insertion_service_price, v_insertion_service_active
  FROM public.master_services service
  WHERE service.id = v_insertion_item.service_id;

  v_print_package_price := COALESCE(
    v_print_job.price_snapshot,
    v_print_service_price + v_insertion_service_price
  );

  IF v_invoice.status = 'CANCELLED'
    OR v_invoice.visit_id <> v_print_job.visit_id
    OR v_invoice.patient_id <> v_print_job.patient_id
    OR v_invoice.branch_id <> v_print_job.branch_id
    OR v_print_job.status NOT IN ('SELESAI', 'DISERAHKAN', 'MENUNGGU_LAB')
    OR v_print_item.invoice_id <> v_invoice.id
    OR v_print_item.treatment_job_id IS DISTINCT FROM v_print_job.id
    OR v_print_item.service_id IS DISTINCT FROM v_print_job.service_id
    OR v_print_item.quantity <> 1
    OR v_print_package_price IS NULL
    OR v_print_package_price <= 0
    OR v_print_item.unit_price_snapshot <> v_print_package_price
    OR v_print_item.amount <> v_print_package_price
    OR v_insertion_item.invoice_id <> v_invoice.id
    OR v_insertion_item.treatment_job_id IS NOT NULL
    OR v_insertion_item.quantity <> 1
    OR v_insertion_item.unit_price_snapshot <> 0
    OR v_insertion_item.amount <> 0
    OR COALESCE(v_print_service_name, '') !~* '(^|[^a-z0-9])cetak([^a-z0-9]|$)'
    OR COALESCE(v_print_service_name, '') !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
    OR COALESCE(v_insertion_service_name, '') !~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
    OR COALESCE(v_insertion_service_name, '') !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
    OR NOT COALESCE(v_insertion_service_active, false) THEN
    RAISE EXCEPTION 'Invoice paket harus memakai harga final Cetak GIPAL dan menautkan Insersi GIPAL tanpa tagihan tambahan.';
  END IF;

  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE print_treatment_job_id = v_print_job.id;
  IF FOUND THEN
    IF v_case.invoice_id <> v_invoice.id
      OR v_case.print_invoice_item_id <> v_print_item.id
      OR v_case.insertion_invoice_item_id <> v_insertion_item.id THEN
      RAISE EXCEPTION 'Tindakan Cetak GIPAL sudah terhubung ke invoice paket lain.';
    END IF;
    RETURN v_case;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.gipal_cases existing
    WHERE existing.insertion_treatment_job_id = v_print_job.id
  ) THEN
    RAISE EXCEPTION 'Tindakan ini sudah dipakai sebagai tahap Insersi pada kasus GIPAL lain.';
  END IF;

  INSERT INTO public.gipal_cases (
    patient_id,
    branch_id,
    invoice_id,
    print_treatment_job_id,
    print_invoice_item_id,
    insertion_invoice_item_id
  )
  VALUES (
    v_invoice.patient_id,
    v_invoice.branch_id,
    v_invoice.id,
    v_print_job.id,
    v_print_item.id,
    v_insertion_item.id
  )
  RETURNING * INTO v_case;

  RETURN v_case;
END;
$$;

REVOKE ALL ON FUNCTION public.create_gipal_case(UUID, UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_gipal_case(UUID, UUID, UUID, UUID) TO authenticated;

COMMENT ON FUNCTION public.create_gipal_case(UUID, UUID, UUID, UUID) IS
  'Registers a GIPAL package using the doctor-set print-stage package price; insertion is linked at zero additional charge.';

COMMIT;

NOTIFY pgrst, 'reload schema';
