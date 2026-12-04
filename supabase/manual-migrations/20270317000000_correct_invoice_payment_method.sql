-- Apply manually after reviewing the production schema and backing up the database.
BEGIN;

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS method_corrected_from VARCHAR(30),
  ADD COLUMN IF NOT EXISTS previous_reference_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS method_correction_reason TEXT,
  ADD COLUMN IF NOT EXISTS method_corrected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS method_corrected_by UUID;

ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_method_correction_metadata_check;
ALTER TABLE public.payment_transactions
  ADD CONSTRAINT payment_transactions_method_correction_metadata_check
  CHECK (
    (
      method_corrected_from IS NULL
      AND previous_reference_number IS NULL
      AND method_correction_reason IS NULL
      AND method_corrected_at IS NULL
      AND method_corrected_by IS NULL
    )
    OR (
      method_corrected_from IN ('CASH', 'TRANSFER', 'QRIS', 'OTHER')
      AND method_corrected_from <> payment_method
      AND method_correction_reason IS NOT NULL
      AND char_length(btrim(method_correction_reason)) BETWEEN 5 AND 500
      AND method_corrected_at IS NOT NULL
      AND method_corrected_by IS NOT NULL
    )
  );

ALTER TABLE public.journal_entries
  ADD COLUMN IF NOT EXISTS corrects_journal_id UUID
    REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS correction_reason TEXT,
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20);

ALTER TABLE public.journal_entries
  DROP CONSTRAINT IF EXISTS journal_entries_correction_metadata_check;
ALTER TABLE public.journal_entries
  ADD CONSTRAINT journal_entries_correction_metadata_check
  CHECK (
    (corrects_journal_id IS NULL AND correction_reason IS NULL)
    OR (
      source_type IN ('EXPENSE', 'ADJUSTMENT')
      AND corrects_journal_id IS NOT NULL
      AND correction_reason IS NOT NULL
      AND char_length(btrim(correction_reason)) BETWEEN 5 AND 500
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_journal_entries_single_correction
  ON public.journal_entries(corrects_journal_id)
  WHERE corrects_journal_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.correct_invoice_payment_method_atomic(
  p_payment_id UUID,
  p_new_payment_method TEXT,
  p_new_reference_number TEXT,
  p_reason TEXT
)
RETURNS public.payment_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment public.payment_transactions%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_journal public.journal_entries%ROWTYPE;
  v_invoice_id UUID;
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_reference_number TEXT := NULLIF(btrim(COALESCE(p_new_reference_number, '')), '');
  v_account_codes TEXT[];
  v_old_account_id UUID;
  v_new_account_id UUID;
  v_correction_journal_id UUID;
  v_line_count INTEGER;
  v_asset_line_count INTEGER;
  v_ar_line_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi login diperlukan untuk mengoreksi metode pembayaran.';
  END IF;
  IF NOT (public.is_super_admin() OR public.get_user_role() = 'BRANCH_ADMIN') THEN
    RAISE EXCEPTION 'Hanya Super Admin atau Admin Cabang yang dapat mengoreksi metode pembayaran.';
  END IF;
  IF p_payment_id IS NULL THEN
    RAISE EXCEPTION 'ID pembayaran tidak valid.';
  END IF;
  IF p_new_payment_method IS NULL
    OR p_new_payment_method NOT IN ('CASH', 'TRANSFER', 'QRIS', 'OTHER') THEN
    RAISE EXCEPTION 'Metode pembayaran baru tidak valid.';
  END IF;
  IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Alasan koreksi wajib diisi 5 sampai 500 karakter.';
  END IF;
  IF char_length(COALESCE(v_reference_number, '')) > 100 THEN
    RAISE EXCEPTION 'Nomor referensi maksimal 100 karakter.';
  END IF;

  SELECT invoice_id
  INTO v_invoice_id
  FROM public.payment_transactions
  WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi pembayaran tidak ditemukan.';
  END IF;

  SELECT *
  INTO v_invoice
  FROM public.invoices
  WHERE id = v_invoice_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice pembayaran tidak ditemukan.';
  END IF;

  SELECT *
  INTO v_payment
  FROM public.payment_transactions
  WHERE id = p_payment_id
  FOR UPDATE;
  IF NOT FOUND OR v_payment.invoice_id <> v_invoice.id THEN
    RAISE EXCEPTION 'Pembayaran berubah saat proses koreksi. Muat ulang data dan coba lagi.';
  END IF;
  IF v_payment.branch_id <> v_invoice.branch_id THEN
    RAISE EXCEPTION 'Cabang pembayaran tidak cocok dengan cabang invoice.';
  END IF;
  IF NOT public.is_super_admin() AND NOT public.user_can_access_branch(v_payment.branch_id) THEN
    RAISE EXCEPTION 'Akses ditolak: pembayaran berada di luar cabang yang dapat diakses.';
  END IF;
  IF v_payment.status <> 'SUCCESS' THEN
    RAISE EXCEPTION 'Hanya pembayaran berstatus SUCCESS yang dapat dikoreksi.';
  END IF;

  IF v_payment.method_corrected_from IS NOT NULL THEN
    IF v_payment.payment_method = p_new_payment_method
      AND v_payment.reference_number IS NOT DISTINCT FROM v_reference_number
      AND v_payment.method_correction_reason = v_reason THEN
      RETURN v_payment;
    END IF;
    RAISE EXCEPTION 'Metode pembayaran transaksi ini sudah pernah dikoreksi.';
  END IF;
  IF v_payment.payment_method = p_new_payment_method THEN
    RAISE EXCEPTION 'Metode pembayaran baru sama dengan metode saat ini.';
  END IF;

  IF p_new_payment_method = 'CASH' THEN
    v_account_codes := ARRAY['1000'];
  ELSIF p_new_payment_method = 'QRIS' THEN
    v_account_codes := ARRAY['1010', '1015'];
  ELSE
    v_account_codes := ARRAY['1010', '1020'];
  END IF;

  SELECT *
  INTO v_journal
  FROM public.journal_entries
  WHERE source_type = 'PAYMENT'
    AND source_id = v_payment.id::TEXT
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_journal.branch_id <> v_payment.branch_id THEN
    RAISE EXCEPTION 'Cabang jurnal pembayaran tidak cocok dengan cabang transaksi.';
  END IF;

  IF FOUND AND v_journal.status = 'POSTED' THEN
    IF EXISTS (
      SELECT 1
      FROM public.journal_entries
      WHERE reversal_of_journal_id = v_journal.id
         OR corrects_journal_id = v_journal.id
    ) THEN
      RAISE EXCEPTION 'Jurnal pembayaran sudah pernah dibalik atau dikoreksi.';
    END IF;

    SELECT
      count(*),
      count(*) FILTER (
        WHERE account.account_type = 'ASSET'
          AND account.account_category IN ('CASH', 'BANK')
          AND line.debit = v_payment.amount
          AND line.credit = 0
      ),
      count(*) FILTER (
        WHERE account.account_category = 'ACCOUNTS_RECEIVABLE'
          AND line.debit = 0
          AND line.credit = v_payment.amount
      )
    INTO v_line_count, v_asset_line_count, v_ar_line_count
    FROM public.journal_lines line
    JOIN public.chart_of_accounts account ON account.id = line.account_id
    WHERE line.journal_entry_id = v_journal.id;

    IF v_line_count <> 2 OR v_asset_line_count <> 1 OR v_ar_line_count <> 1 THEN
      RAISE EXCEPTION 'Jurnal pembayaran bukan jurnal kas/bank standar; koreksi otomatis tidak dapat dilanjutkan.';
    END IF;

    SELECT line.account_id
    INTO v_old_account_id
    FROM public.journal_lines line
    JOIN public.chart_of_accounts account ON account.id = line.account_id
    WHERE line.journal_entry_id = v_journal.id
      AND account.account_type = 'ASSET'
      AND account.account_category IN ('CASH', 'BANK')
      AND line.debit = v_payment.amount
      AND line.credit = 0;

    SELECT account.id
    INTO v_new_account_id
    FROM public.chart_of_accounts account
    WHERE account.is_active
      AND account.account_type = 'ASSET'
      AND account.account_category = CASE
        WHEN p_new_payment_method = 'CASH' THEN 'CASH'
        ELSE 'BANK'
      END
      AND account.code = ANY(v_account_codes)
    ORDER BY array_position(v_account_codes, account.code)
    LIMIT 1;
    IF v_new_account_id IS NULL THEN
      RAISE EXCEPTION 'Akun kas/bank tujuan metode pembayaran tidak ditemukan atau tidak aktif.';
    END IF;

    IF v_new_account_id <> v_old_account_id THEN
      v_correction_journal_id := gen_random_uuid();

      INSERT INTO public.journal_entries (
        id, journal_number, journal_date, branch_id, description, source_type,
        source_id, status, total_debit, total_credit, created_by, payment_method,
        corrects_journal_id, correction_reason
      )
      VALUES (
        v_correction_journal_id,
        'JRN-PAY-COR-' || replace(v_correction_journal_id::TEXT, '-', ''),
        v_journal.journal_date,
        v_journal.branch_id,
        format(
          'Koreksi metode pembayaran %s ke %s - Kwitansi #%s - Invoice #%s: %s',
          v_payment.payment_method,
          p_new_payment_method,
          COALESCE(v_payment.receipt_number, 'tanpa nomor'),
          COALESCE(v_invoice.invoice_number, 'tanpa nomor'),
          v_reason
        ),
        'ADJUSTMENT',
        'PAYMENT-METHOD-CORRECTION:' || v_payment.id::TEXT || ':' || v_correction_journal_id::TEXT,
        'DRAFT',
        v_payment.amount,
        v_payment.amount,
        auth.uid()::TEXT,
        p_new_payment_method,
        v_journal.id,
        v_reason
      );

      INSERT INTO public.journal_lines (
        journal_entry_id, account_id, branch_id, debit, credit, description
      )
      VALUES
        (
          v_correction_journal_id,
          v_new_account_id,
          v_journal.branch_id,
          v_payment.amount,
          0,
          'Pemindahan saldo ke akun metode pembayaran yang benar'
        ),
        (
          v_correction_journal_id,
          v_old_account_id,
          v_journal.branch_id,
          0,
          v_payment.amount,
          'Pemindahan saldo dari akun metode pembayaran yang salah'
        );

      UPDATE public.journal_entries
      SET status = 'POSTED',
          posted_at = timezone('utc'::TEXT, now()),
          posted_by = auth.uid()::TEXT,
          updated_at = timezone('utc'::TEXT, now())
      WHERE id = v_correction_journal_id;
    END IF;
  ELSIF FOUND AND v_journal.status = 'DRAFT' THEN
    SELECT account.id
    INTO v_new_account_id
    FROM public.chart_of_accounts account
    WHERE account.is_active
      AND account.account_type = 'ASSET'
      AND account.account_category = CASE
        WHEN p_new_payment_method = 'CASH' THEN 'CASH'
        ELSE 'BANK'
      END
      AND account.code = ANY(v_account_codes)
    ORDER BY array_position(v_account_codes, account.code)
    LIMIT 1;
    IF v_new_account_id IS NULL THEN
      RAISE EXCEPTION 'Akun kas/bank tujuan metode pembayaran tidak ditemukan atau tidak aktif.';
    END IF;

    SELECT line.account_id
    INTO v_old_account_id
    FROM public.journal_lines line
    JOIN public.chart_of_accounts account ON account.id = line.account_id
    WHERE line.journal_entry_id = v_journal.id
      AND account.account_type = 'ASSET'
      AND account.account_category IN ('CASH', 'BANK')
      AND line.debit = v_payment.amount
      AND line.credit = 0
    LIMIT 1;
    IF v_old_account_id IS NULL THEN
      RAISE EXCEPTION 'Baris akun kas/bank pada draft jurnal tidak ditemukan.';
    END IF;

    UPDATE public.journal_lines
    SET account_id = v_new_account_id,
        description = 'Penerimaan dengan metode ' || p_new_payment_method
    WHERE journal_entry_id = v_journal.id
      AND account_id = v_old_account_id
      AND debit = v_payment.amount
      AND credit = 0;
    UPDATE public.journal_entries
    SET payment_method = p_new_payment_method,
        description = format(
          'Penerimaan Pembayaran %s - Kwitansi #%s - Invoice #%s (Rp %s)',
          p_new_payment_method,
          COALESCE(v_payment.receipt_number, 'tanpa nomor'),
          COALESCE(v_invoice.invoice_number, 'tanpa nomor'),
          v_payment.amount
        ),
        updated_at = timezone('utc'::TEXT, now())
    WHERE id = v_journal.id;
  END IF;

  UPDATE public.payment_transactions
  SET payment_method = p_new_payment_method,
      reference_number = v_reference_number,
      method_corrected_from = v_payment.payment_method,
      previous_reference_number = v_payment.reference_number,
      method_correction_reason = v_reason,
      method_corrected_at = timezone('utc'::TEXT, now()),
      method_corrected_by = auth.uid(),
      updated_at = timezone('utc'::TEXT, now())
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  RETURN v_payment;
END;
$$;

REVOKE ALL ON FUNCTION public.correct_invoice_payment_method_atomic(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_invoice_payment_method_atomic(UUID, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.reverse_invoice_payment_with_correction_atomic(
  p_payment_id UUID,
  p_reason TEXT
)
RETURNS public.payment_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment public.payment_transactions%ROWTYPE;
  v_payment_journal_id UUID;
  v_correction_journal_id UUID;
  v_correction_journal public.journal_entries%ROWTYPE;
BEGIN
  SELECT *
  INTO v_payment
  FROM public.reverse_invoice_payment_atomic(p_payment_id, p_reason);

  SELECT id
  INTO v_payment_journal_id
  FROM public.journal_entries
  WHERE source_type = 'PAYMENT'
    AND source_id = p_payment_id::TEXT
    AND status <> 'VOID'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_payment_journal_id IS NOT NULL THEN
    SELECT *
    INTO v_correction_journal
    FROM public.journal_entries
    WHERE corrects_journal_id = v_payment_journal_id
      AND status = 'POSTED'
    FOR UPDATE;
    IF FOUND THEN
      v_correction_journal_id := v_correction_journal.id;
    END IF;
  END IF;

  IF v_correction_journal_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.journal_entries
      WHERE reversal_of_journal_id = v_correction_journal_id
    ) THEN
    PERFORM public.reverse_posted_journal(
      v_correction_journal_id,
      p_reason,
      GREATEST(CURRENT_DATE, v_correction_journal.journal_date),
      auth.uid()::TEXT
    );
  END IF;

  RETURN v_payment;
END;
$$;

REVOKE ALL ON FUNCTION public.reverse_invoice_payment_atomic(UUID, TEXT) FROM authenticated;
REVOKE ALL ON FUNCTION public.reverse_invoice_payment_with_correction_atomic(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_invoice_payment_with_correction_atomic(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
