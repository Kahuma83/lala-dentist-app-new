BEGIN;

CREATE OR REPLACE FUNCTION public.finalize_gipal_print_stage_after_insertion(
  p_case_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.gipal_cases%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_print_job public.treatment_jobs%ROWTYPE;
  v_insertion_job public.treatment_jobs%ROWTYPE;
  v_actor_id UUID;
  v_actor_role TEXT;
  v_actor_name TEXT;
  v_completed_at TIMESTAMPTZ;
  v_now TIMESTAMPTZ := timezone('utc'::TEXT, now());
BEGIN
  SELECT * INTO v_case
  FROM public.gipal_cases
  WHERE id = p_case_id;
  IF NOT FOUND OR v_case.insertion_treatment_job_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = v_case.invoice_id;
  SELECT * INTO v_print_job
  FROM public.treatment_jobs
  WHERE id = v_case.print_treatment_job_id
  FOR UPDATE;
  SELECT * INTO v_insertion_job
  FROM public.treatment_jobs
  WHERE id = v_case.insertion_treatment_job_id;
  v_completed_at := COALESCE(v_insertion_job.completed_at, v_insertion_job.handed_over_at);

  IF v_invoice.id IS NULL
     OR v_invoice.status = 'CANCELLED'
     OR v_print_job.id IS NULL
     OR v_insertion_job.id IS NULL
     OR v_print_job.status <> 'MENUNGGU_LAB'
     OR v_insertion_job.status NOT IN ('SELESAI', 'DISERAHKAN')
     OR v_completed_at IS NULL
     OR v_invoice.visit_id IS DISTINCT FROM v_print_job.visit_id
     OR v_invoice.patient_id IS DISTINCT FROM v_case.patient_id
     OR v_invoice.branch_id IS DISTINCT FROM v_case.branch_id
     OR v_print_job.patient_id IS DISTINCT FROM v_case.patient_id
     OR v_print_job.branch_id IS DISTINCT FROM v_case.branch_id
     OR v_insertion_job.patient_id IS DISTINCT FROM v_case.patient_id
     OR v_insertion_job.branch_id IS DISTINCT FROM v_case.branch_id
     OR v_insertion_job.visit_id = v_print_job.visit_id
     OR v_print_job.service_name_snapshot !~* '(^|[^a-z0-9])cetak([^a-z0-9]|$)'
     OR v_print_job.service_name_snapshot !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
     OR v_insertion_job.service_name_snapshot !~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
     OR v_insertion_job.service_name_snapshot !~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)' THEN
    RETURN FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.invoice_items print_item
    JOIN public.invoice_items insertion_item
      ON insertion_item.id = v_case.insertion_invoice_item_id
     AND insertion_item.invoice_id = v_case.invoice_id
    JOIN public.lab_orders lab_order
      ON lab_order.treatment_job_id = v_print_job.id
    WHERE print_item.id = v_case.print_invoice_item_id
      AND print_item.invoice_id = v_case.invoice_id
      AND print_item.treatment_job_id = v_print_job.id
      AND print_item.service_id = v_print_job.service_id
      AND insertion_item.treatment_job_id = v_insertion_job.id
      AND insertion_item.service_id = v_insertion_job.service_id
      AND lab_order.status = 'RECEIVED'
      AND lab_order.invoice_received_at IS NOT NULL
      AND lab_order.invoice_amount > 0
  ) THEN
    RETURN FALSE;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    SELECT account.id, account.role, account.name
    INTO v_actor_id, v_actor_role, v_actor_name
    FROM public.user_accounts account
    WHERE account.auth_user_id = auth.uid()
      AND account.active = TRUE;
  END IF;

  IF v_actor_id IS NULL AND v_insertion_job.patient_approved_by IS NOT NULL THEN
    SELECT account.id, account.role, account.name
    INTO v_actor_id, v_actor_role, v_actor_name
    FROM public.user_accounts account
    WHERE account.id = v_insertion_job.patient_approved_by;
  END IF;

  IF v_actor_id IS NULL THEN
    SELECT activity.actor_id, activity.actor_role, activity.actor_name_snapshot
    INTO v_actor_id, v_actor_role, v_actor_name
    FROM public.treatment_activities activity
    WHERE activity.treatment_id = v_insertion_job.id
      AND activity.activity_type IN ('COMPLETED', 'HANDED_OVER')
    ORDER BY activity.activity_at DESC, activity.created_at DESC
    LIMIT 1;
  END IF;

  IF v_actor_id IS NULL THEN
    v_actor_id := '00000000-0000-0000-0000-000000000000';
    v_actor_role := 'SYSTEM';
    v_actor_name := 'Otomatisasi Paket GIPAL';
  END IF;

  UPDATE public.treatment_jobs
  SET status = 'SELESAI',
      completed_at = v_completed_at,
      updated_at = v_now
  WHERE id = v_print_job.id
    AND status = 'MENUNGGU_LAB';
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.treatment_activities (
    treatment_id,
    actor_id,
    actor_role,
    actor_name_snapshot,
    activity_type,
    activity_at,
    branch_id,
    notes
  )
  VALUES (
    v_print_job.id,
    v_actor_id,
    COALESCE(v_actor_role, 'SYSTEM'),
    COALESCE(v_actor_name, 'Otomatisasi Paket GIPAL'),
    'COMPLETED',
    v_now,
    v_print_job.branch_id,
    format(
      'Cetak GIPAL otomatis diselesaikan setelah Insersi GIPAL selesai. Waktu selesai mengikuti Insersi: %s.',
      to_char(v_completed_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI')
    )
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_gipal_print_after_case_link()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalize_gipal_print_stage_after_insertion(NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_gipal_print_after_insertion_completion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case_id UUID;
BEGIN
  IF NEW.status NOT IN ('SELESAI', 'DISERAHKAN')
     OR OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT gipal_case.id INTO v_case_id
  FROM public.gipal_cases gipal_case
  WHERE gipal_case.insertion_treatment_job_id = NEW.id;

  IF v_case_id IS NOT NULL THEN
    PERFORM public.finalize_gipal_print_stage_after_insertion(v_case_id);
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_gipal_print_after_lab_order_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case_id UUID;
BEGIN
  SELECT gipal_case.id INTO v_case_id
  FROM public.gipal_cases gipal_case
  WHERE gipal_case.print_treatment_job_id = NEW.treatment_job_id;

  IF v_case_id IS NOT NULL THEN
    PERFORM public.finalize_gipal_print_stage_after_insertion(v_case_id);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_gipal_print_stage_after_insertion(UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_gipal_print_after_case_link()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_gipal_print_after_insertion_completion()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_gipal_print_after_lab_order_change()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS finalize_gipal_print_after_case_link ON public.gipal_cases;
CREATE TRIGGER finalize_gipal_print_after_case_link
  AFTER UPDATE OF insertion_treatment_job_id
  ON public.gipal_cases
  FOR EACH ROW
  WHEN (
    NEW.insertion_treatment_job_id IS NOT NULL
    AND NEW.insertion_treatment_job_id IS DISTINCT FROM OLD.insertion_treatment_job_id
  )
  EXECUTE FUNCTION public.finalize_gipal_print_after_case_link();

DROP TRIGGER IF EXISTS finalize_gipal_print_after_insertion_completion ON public.treatment_jobs;
CREATE TRIGGER finalize_gipal_print_after_insertion_completion
  AFTER UPDATE OF status
  ON public.treatment_jobs
  FOR EACH ROW
  WHEN (
    NEW.status IN ('SELESAI', 'DISERAHKAN')
    AND OLD.status IS DISTINCT FROM NEW.status
  )
  EXECUTE FUNCTION public.finalize_gipal_print_after_insertion_completion();

DROP TRIGGER IF EXISTS finalize_gipal_print_after_lab_order_change ON public.lab_orders;
CREATE TRIGGER finalize_gipal_print_after_lab_order_change
  AFTER INSERT OR UPDATE
  ON public.lab_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.finalize_gipal_print_after_lab_order_change();

DO $$
DECLARE
  v_case_id UUID;
BEGIN
  FOR v_case_id IN
    SELECT id
    FROM public.gipal_cases
    WHERE insertion_treatment_job_id IS NOT NULL
    ORDER BY created_at, id
  LOOP
    PERFORM public.finalize_gipal_print_stage_after_insertion(v_case_id);
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
