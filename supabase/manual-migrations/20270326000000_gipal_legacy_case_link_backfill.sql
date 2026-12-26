BEGIN;

CREATE TEMP TABLE gipal_legacy_insertion_links ON COMMIT DROP AS
WITH potential_matches AS (
  SELECT
    gipal_case.id AS case_id,
    booking.id AS booking_id,
    insertion_job.id AS treatment_job_id,
    gipal_case.insertion_invoice_item_id
  FROM public.gipal_cases gipal_case
  JOIN public.invoices invoice
    ON invoice.id = gipal_case.invoice_id
  JOIN public.treatment_jobs print_job
    ON print_job.id = gipal_case.print_treatment_job_id
  JOIN public.patient_visits print_visit
    ON print_visit.id = print_job.visit_id
  JOIN public.invoice_items insertion_item
    ON insertion_item.id = gipal_case.insertion_invoice_item_id
   AND insertion_item.invoice_id = gipal_case.invoice_id
  JOIN public.master_services insertion_service
    ON insertion_service.id = insertion_item.service_id
  JOIN public.bookings booking
    ON booking.patient_id = gipal_case.patient_id
   AND booking.branch_id = gipal_case.branch_id
   AND (gipal_case.insertion_booking_id IS NULL OR gipal_case.insertion_booking_id = booking.id)
   AND (booking.gipal_case_id IS NULL OR booking.gipal_case_id = gipal_case.id)
   AND booking.status = 'COMPLETED'
   AND (
     gipal_case.insertion_booking_id = booking.id
     OR booking.booking_date_time > print_visit.visit_date_time
   )
   AND EXISTS (
     SELECT 1
     FROM jsonb_array_elements(COALESCE(booking.planned_treatments, '[]'::jsonb)) planned
     WHERE COALESCE(planned->>'serviceId', planned->>'service_id') = insertion_item.service_id::TEXT
   )
  JOIN public.patient_visits insertion_visit
    ON insertion_visit.booking_id = booking.id
   AND insertion_visit.patient_id = gipal_case.patient_id
   AND insertion_visit.branch_id = gipal_case.branch_id
   AND insertion_visit.id <> print_job.visit_id
  JOIN public.treatment_jobs insertion_job
    ON insertion_job.visit_id = insertion_visit.id
   AND insertion_job.patient_id = gipal_case.patient_id
   AND insertion_job.branch_id = gipal_case.branch_id
   AND insertion_job.service_id = insertion_item.service_id
   AND insertion_job.status IN ('SELESAI', 'DISERAHKAN')
  WHERE gipal_case.insertion_treatment_job_id IS NULL
    AND invoice.status <> 'CANCELLED'
    AND insertion_item.quantity = 1
    AND insertion_item.amount = 0
    AND insertion_item.unit_price_snapshot = 0
    AND insertion_service.name ~* '(^|[^a-z0-9])insersi([^a-z0-9]|$)'
    AND insertion_service.name ~* '(^|[^a-z0-9])gipal([^a-z0-9]|$)'
    AND (insertion_item.treatment_job_id IS NULL OR insertion_item.treatment_job_id = insertion_job.id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.gipal_cases other_case
      WHERE other_case.id <> gipal_case.id
        AND (
          other_case.insertion_booking_id = booking.id
          OR other_case.insertion_treatment_job_id = insertion_job.id
          OR other_case.print_treatment_job_id = insertion_job.id
        )
    )
),
ranked_matches AS (
  SELECT
    potential_matches.*,
    COUNT(*) OVER (PARTITION BY case_id) AS case_match_count,
    COUNT(*) OVER (PARTITION BY booking_id) AS booking_match_count,
    COUNT(*) OVER (PARTITION BY treatment_job_id) AS treatment_match_count
  FROM potential_matches
)
SELECT
  case_id,
  booking_id,
  treatment_job_id,
  insertion_invoice_item_id
FROM ranked_matches
WHERE case_match_count = 1
  AND booking_match_count = 1
  AND treatment_match_count = 1;

CREATE UNIQUE INDEX ON gipal_legacy_insertion_links (case_id);
CREATE UNIQUE INDEX ON gipal_legacy_insertion_links (booking_id);
CREATE UNIQUE INDEX ON gipal_legacy_insertion_links (treatment_job_id);

UPDATE public.bookings booking
SET gipal_case_id = link.case_id
FROM pg_temp.gipal_legacy_insertion_links link
WHERE booking.id = link.booking_id
  AND booking.gipal_case_id IS NULL;

UPDATE public.invoice_items insertion_item
SET treatment_job_id = link.treatment_job_id
FROM pg_temp.gipal_legacy_insertion_links link
WHERE insertion_item.id = link.insertion_invoice_item_id
  AND (insertion_item.treatment_job_id IS NULL OR insertion_item.treatment_job_id = link.treatment_job_id);

UPDATE public.gipal_cases gipal_case
SET insertion_booking_id = link.booking_id,
    insertion_treatment_job_id = link.treatment_job_id,
    updated_at = timezone('utc'::TEXT, now())
FROM pg_temp.gipal_legacy_insertion_links link
JOIN public.bookings booking
  ON booking.id = link.booking_id
 AND booking.gipal_case_id = link.case_id
JOIN public.invoice_items insertion_item
  ON insertion_item.id = link.insertion_invoice_item_id
 AND insertion_item.treatment_job_id = link.treatment_job_id
WHERE gipal_case.id = link.case_id
  AND gipal_case.insertion_treatment_job_id IS NULL
  AND (gipal_case.insertion_booking_id IS NULL OR gipal_case.insertion_booking_id = link.booking_id);

DO $$
DECLARE
  linked_case_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO linked_case_count
  FROM pg_temp.gipal_legacy_insertion_links;

  RAISE NOTICE 'Unambiguously linked completed legacy GIPAL cases: %', linked_case_count;
END;
$$;

COMMIT;
