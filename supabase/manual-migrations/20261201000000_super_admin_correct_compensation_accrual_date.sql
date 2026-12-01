BEGIN;

CREATE TABLE IF NOT EXISTS public.compensation_accrual_date_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  accrual_id UUID NOT NULL REFERENCES public.compensation_accruals(id) ON DELETE RESTRICT,
  auth_user_id UUID NOT NULL,
  previous_accrued_at TIMESTAMPTZ NOT NULL,
  new_accrued_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::TEXT, now())
);

ALTER TABLE public.compensation_accrual_date_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.compensation_accrual_date_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.compensation_accrual_date_audit TO authenticated;

DROP POLICY IF EXISTS "Super Admin reads compensation accrual date audit"
  ON public.compensation_accrual_date_audit;
CREATE POLICY "Super Admin reads compensation accrual date audit"
  ON public.compensation_accrual_date_audit
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.correct_compensation_accrual_date(
  p_accrual_id UUID,
  p_accrued_date DATE,
  p_reason TEXT
)
RETURNS public.compensation_accruals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  accrual_row public.compensation_accruals%ROWTYPE;
  corrected_row public.compensation_accruals%ROWTYPE;
  treatment_id UUID;
  treatment_status TEXT;
  paid_invoice_count INTEGER;
  latest_payment_date DATE;
  clean_reason TEXT := NULLIF(btrim(p_reason), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Super Admin yang dapat mengoreksi periode akrual.'
      USING ERRCODE = '42501';
  END IF;
  IF p_accrued_date IS NULL
     OR p_accrued_date > timezone('Asia/Jakarta', now())::DATE THEN
    RAISE EXCEPTION 'Tanggal akrual tidak valid atau berada di masa depan.';
  END IF;
  IF clean_reason IS NULL OR char_length(clean_reason) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi 5 sampai 500 karakter.';
  END IF;

  SELECT *
  INTO accrual_row
  FROM public.compensation_accruals
  WHERE id = p_accrual_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akrual kompensasi tidak ditemukan.';
  END IF;
  IF accrual_row.source_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Koreksi periode hanya tersedia untuk akrual tindakan yang memiliki invoice terkait.';
  END IF;
  treatment_id := accrual_row.source_id::UUID;

  SELECT status
  INTO treatment_status
  FROM public.treatment_jobs
  WHERE id = treatment_id;
  IF treatment_status IS NULL OR treatment_status NOT IN ('SELESAI', 'DISERAHKAN') THEN
    RAISE EXCEPTION 'Tindakan terkait belum selesai atau tidak ditemukan.';
  END IF;

  SELECT COUNT(DISTINCT invoice.id)::INTEGER, MAX(payment.payment_date)
  INTO paid_invoice_count, latest_payment_date
  FROM public.invoice_items item
  JOIN public.invoices invoice
    ON invoice.id = item.invoice_id
   AND invoice.status = 'PAID'
  JOIN public.payment_transactions payment
    ON payment.invoice_id = invoice.id
   AND payment.status = 'SUCCESS'
  WHERE item.treatment_job_id = treatment_id;

  IF paid_invoice_count <> 1 OR latest_payment_date IS NULL THEN
    RAISE EXCEPTION 'Invoice lunas terkait tidak tunggal atau tidak memiliki transaksi pembayaran sukses.';
  END IF;
  IF p_accrued_date <> latest_payment_date THEN
    RAISE EXCEPTION 'Tanggal koreksi harus sama dengan tanggal pembayaran sukses terakhir invoice (%).',
      latest_payment_date;
  END IF;
  IF accrual_row.accrued_at::DATE = p_accrued_date THEN
    RAISE EXCEPTION 'Akrual sudah berada pada tanggal tersebut.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payroll_items item
    WHERE item.source_id = accrual_row.id::TEXT
  ) THEN
    RAISE EXCEPTION 'Akrual sudah masuk payroll dan tidak dapat dikoreksi.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.journal_entries journal
    WHERE journal.source_type = 'COMPENSATION'
      AND journal.source_id = accrual_row.id::TEXT
  ) THEN
    RAISE EXCEPTION 'Akrual sudah memiliki jurnal dan tidak dapat dikoreksi.';
  END IF;

  UPDATE public.compensation_accruals
  SET accrued_at = p_accrued_date::TIMESTAMP AT TIME ZONE 'UTC'
  WHERE id = accrual_row.id
  RETURNING * INTO corrected_row;

  INSERT INTO public.compensation_accrual_date_audit (
    accrual_id,
    auth_user_id,
    previous_accrued_at,
    new_accrued_at,
    reason
  )
  VALUES (
    accrual_row.id,
    auth.uid(),
    accrual_row.accrued_at,
    corrected_row.accrued_at,
    clean_reason
  );

  RETURN corrected_row;
END;
$$;

REVOKE ALL ON FUNCTION public.correct_compensation_accrual_date(UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_compensation_accrual_date(UUID, DATE, TEXT) TO authenticated;

COMMIT;
