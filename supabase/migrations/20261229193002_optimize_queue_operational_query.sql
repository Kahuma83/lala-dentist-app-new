CREATE INDEX IF NOT EXISTS idx_queue_items_operational_lookup
  ON public.queue_items (arrival_at DESC, status)
  INCLUDE (branch_id, doctor_id, visit_id, booking_id, patient_id);

CREATE INDEX IF NOT EXISTS idx_queue_items_branch_doctor_arrival
  ON public.queue_items (branch_id, doctor_id, arrival_at DESC);
