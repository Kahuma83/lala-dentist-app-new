BEGIN;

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
  treatment_visit_id UUID;
  treatment_status TEXT;
  referral_visit_id UUID;
  referral_source_parts TEXT[];
  active_invoice_count INTEGER;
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

  IF accrual_row.rule_id_snapshot = 'STAFF_VISIT_REFERRAL_RP3000_V1' THEN
    referral_source_parts := regexp_match(
      accrual_row.source_id,
      '^referral:visit:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?::treatment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$',
      'i'
    );
    IF referral_source_parts IS NULL THEN
      RAISE EXCEPTION 'Sumber akrual referral tidak valid untuk koreksi tanggal.';
    END IF;
    referral_visit_id := referral_source_parts[1]::UUID;
    IF referral_source_parts[2] IS NOT NULL THEN
      treatment_id := referral_source_parts[2]::UUID;
      SELECT status, visit_id
      INTO treatment_status, treatment_visit_id
      FROM public.treatment_jobs
      WHERE id = treatment_id;
      IF treatment_status IS NULL
         OR treatment_status NOT IN ('SELESAI', 'DISERAHKAN')
         OR treatment_visit_id IS DISTINCT FROM referral_visit_id THEN
        RAISE EXCEPTION 'Tindakan referral tidak selesai atau tidak cocok dengan kunjungannya.';
      END IF;
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO active_invoice_count
    FROM public.invoices
    WHERE visit_id = referral_visit_id
      AND status <> 'CANCELLED';
    IF active_invoice_count = 0 OR EXISTS (
      SELECT 1
      FROM public.invoices
      WHERE visit_id = referral_visit_id
        AND status <> 'CANCELLED'
        AND status <> 'PAID'
    ) THEN
      RAISE EXCEPTION 'Semua invoice aktif pada kunjungan referral harus lunas.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.treatment_jobs job
      WHERE job.visit_id = referral_visit_id
        AND job.status <> 'DIBATALKAN'
        AND (
          job.status NOT IN ('SELESAI', 'DISERAHKAN')
          OR (
            SELECT COUNT(*)
            FROM public.invoices invoice
            JOIN public.invoice_items item ON item.invoice_id = invoice.id
            WHERE invoice.visit_id = referral_visit_id
              AND invoice.status <> 'CANCELLED'
              AND item.treatment_job_id = job.id
          ) <> 1
        )
    ) THEN
      RAISE EXCEPTION 'Semua tindakan aktif pada kunjungan referral harus selesai dan tertaut ke satu item invoice.';
    END IF;

    SELECT COUNT(DISTINCT invoice.id)::INTEGER, MAX(payment.payment_date)
    INTO paid_invoice_count, latest_payment_date
    FROM public.invoices invoice
    JOIN public.payment_transactions payment
      ON payment.invoice_id = invoice.id
     AND payment.status = 'SUCCESS'
    WHERE invoice.visit_id = referral_visit_id
      AND invoice.status = 'PAID';

    IF paid_invoice_count <> active_invoice_count OR latest_payment_date IS NULL THEN
      RAISE EXCEPTION 'Invoice aktif kunjungan referral tidak seluruhnya memiliki pembayaran sukses.';
    END IF;
  ELSE
    IF accrual_row.source_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Koreksi periode hanya tersedia untuk akrual tindakan atau referral yang didukung.';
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
  END IF;

  IF p_accrued_date <> latest_payment_date THEN
    RAISE EXCEPTION 'Tanggal koreksi harus sama dengan tanggal pembayaran sukses terakhir invoice/kunjungan (%).',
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
