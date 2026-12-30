BEGIN;

REVOKE ALL ON TABLE public.queue_items FROM anon, PUBLIC;
REVOKE ALL ON TABLE public.patient_visits FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.queue_items
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.patient_visits
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.queue_items, public.patient_visits
TO service_role;

COMMIT;
