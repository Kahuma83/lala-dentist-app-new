BEGIN;

ALTER TABLE public.lab_order_late_correction_audit
  ADD COLUMN IF NOT EXISTS invoice_adjustment_replacement_journal_id UUID
    REFERENCES public.journal_entries(id) ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS public.late_lab_invoice_journal_redate_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_correction_audit_id UUID NOT NULL
    REFERENCES public.lab_order_late_correction_audit(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  original_journal_id UUID NOT NULL UNIQUE
    REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id UUID NOT NULL UNIQUE
    REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  replacement_journal_id UUID NOT NULL UNIQUE
    REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  original_journal_date DATE NOT NULL,
  invoice_date DATE NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 500),
  corrected_by UUID NOT NULL REFERENCES public.user_accounts(id) ON DELETE RESTRICT,
  auth_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.late_lab_invoice_journal_redate_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.late_lab_invoice_journal_redate_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.late_lab_invoice_journal_redate_audit TO authenticated;

DROP POLICY IF EXISTS "Super Admin reads late lab invoice journal redating audit"
  ON public.late_lab_invoice_journal_redate_audit;
CREATE POLICY "Super Admin reads late lab invoice journal redating audit"
  ON public.late_lab_invoice_journal_redate_audit
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.redate_late_lab_invoice_adjustment_internal(
  p_journal_id UUID,
  p_expected_invoice_date DATE,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_user_id UUID := auth.uid();
  v_user public.user_accounts%ROWTYPE;
  v_journal public.journal_entries%ROWTYPE;
  v_audit public.lab_order_late_correction_audit%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_existing public.late_lab_invoice_journal_redate_audit%ROWTYPE;
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_delta BIGINT;
  v_reversal_date DATE;
  v_reversal_id UUID;
  v_replacement_id UUID := gen_random_uuid();
  v_replacement_number TEXT;
  v_replacement_source_id TEXT;
BEGIN
  IF v_auth_user_id IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengoreksi tanggal jurnal penyesuaian invoice lab.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_user
  FROM public.user_accounts
  WHERE auth_user_id = v_auth_user_id
    AND active = true
    AND role = 'SUPER_ADMIN';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun Super Admin aktif tidak ditemukan.'
      USING ERRCODE = '42501';
  END IF;

  IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Alasan koreksi tanggal wajib diisi 5 sampai 500 karakter.';
  END IF;

  SELECT *
  INTO v_journal
  FROM public.journal_entries
  WHERE id = p_journal_id
  FOR UPDATE;
  IF NOT FOUND OR v_journal.source_type <> 'ADJUSTMENT' OR v_journal.status <> 'POSTED' THEN
    RAISE EXCEPTION 'Hanya jurnal penyesuaian POSTED yang dapat dikoreksi melalui alur ini.';
  END IF;

  SELECT *
  INTO v_audit
  FROM public.lab_order_late_correction_audit
  WHERE invoice_adjustment_journal_id = v_journal.id
  FOR UPDATE;
  IF NOT FOUND OR v_audit.invoice_id IS NULL THEN
    RAISE EXCEPTION 'Jurnal tidak terhubung ke audit koreksi harga invoice order lab.';
  END IF;

  SELECT *
  INTO v_invoice
  FROM public.invoices
  WHERE id = v_audit.invoice_id
  FOR UPDATE;
  IF NOT FOUND OR v_invoice.invoice_date IS NULL THEN
    RAISE EXCEPTION 'Invoice atau tanggal invoice tidak ditemukan.';
  END IF;
  IF p_expected_invoice_date IS DISTINCT FROM v_invoice.invoice_date THEN
    RAISE EXCEPTION 'Tanggal invoice berubah setelah preview. Muat ulang detail sebelum mengulang koreksi.';
  END IF;
  IF v_journal.branch_id <> v_invoice.branch_id OR v_audit.branch_id <> v_invoice.branch_id THEN
    RAISE EXCEPTION 'Cabang jurnal, audit, dan invoice tidak cocok.';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.late_lab_invoice_journal_redate_audit
  WHERE original_journal_id = v_journal.id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'original_journal_id', v_existing.original_journal_id,
      'reversal_journal_id', v_existing.reversal_journal_id,
      'replacement_journal_id', v_existing.replacement_journal_id,
      'original_journal_date', v_existing.original_journal_date,
      'invoice_date', v_existing.invoice_date,
      'already_redated', true
    );
  END IF;

  IF v_journal.journal_date = v_invoice.invoice_date THEN
    RAISE EXCEPTION 'Tanggal jurnal sudah sama dengan tanggal invoice.';
  END IF;
  IF v_audit.invoice_adjustment_replacement_journal_id IS NOT NULL THEN
    RAISE EXCEPTION 'Jurnal pengganti koreksi invoice sudah tercatat.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.journal_entries reversal
    WHERE reversal.reversal_of_journal_id = v_journal.id
  ) THEN
    RAISE EXCEPTION 'Jurnal asal sudah memiliki jurnal pembalik. Periksa audit sebelum melanjutkan.';
  END IF;

  IF v_audit.previous_invoice_net IS NULL OR v_audit.new_invoice_net IS NULL THEN
    RAISE EXCEPTION 'Nilai invoice pada audit koreksi tidak lengkap.';
  END IF;
  v_delta := v_audit.new_invoice_net - v_audit.previous_invoice_net;
  IF v_delta = 0
     OR v_journal.total_debit <> abs(v_delta)
     OR v_journal.total_credit <> abs(v_delta)
     OR (SELECT count(*) FROM public.journal_lines WHERE journal_entry_id = v_journal.id) <> 2 THEN
    RAISE EXCEPTION 'Nilai jurnal tidak cocok dengan perubahan bersih invoice pada audit.';
  END IF;

  IF v_delta > 0 THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.journal_lines line
      JOIN public.chart_of_accounts account ON account.id = line.account_id
      WHERE line.journal_entry_id = v_journal.id
        AND line.branch_id = v_invoice.branch_id
        AND account.code = '1100'
        AND line.debit = v_delta
        AND line.credit = 0
    ) OR NOT EXISTS (
      SELECT 1
      FROM public.journal_lines line
      JOIN public.chart_of_accounts account ON account.id = line.account_id
      WHERE line.journal_entry_id = v_journal.id
        AND line.branch_id = v_invoice.branch_id
        AND account.code = '4000'
        AND line.debit = 0
        AND line.credit = v_delta
    ) THEN
      RAISE EXCEPTION 'Baris jurnal tidak sesuai dengan akun Piutang Pasien dan Pendapatan Tindakan Medis.';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.journal_lines line
      JOIN public.chart_of_accounts account ON account.id = line.account_id
      WHERE line.journal_entry_id = v_journal.id
        AND line.branch_id = v_invoice.branch_id
        AND account.code = '4000'
        AND line.debit = abs(v_delta)
        AND line.credit = 0
    ) OR NOT EXISTS (
      SELECT 1
      FROM public.journal_lines line
      JOIN public.chart_of_accounts account ON account.id = line.account_id
      WHERE line.journal_entry_id = v_journal.id
        AND line.branch_id = v_invoice.branch_id
        AND account.code = '1100'
        AND line.debit = 0
        AND line.credit = abs(v_delta)
    ) THEN
      RAISE EXCEPTION 'Baris jurnal tidak sesuai dengan akun Pendapatan Tindakan Medis dan Piutang Pasien.';
    END IF;
  END IF;

  v_reversal_date := GREATEST(
    (now() AT TIME ZONE 'Asia/Jakarta')::DATE,
    v_journal.journal_date
  );
  PERFORM public.reverse_posted_journal(
    v_journal.id,
    left(
      format('Tanggal penyesuaian invoice %s dipindahkan ke %s: %s',
        v_invoice.invoice_number, v_invoice.invoice_date, v_reason),
      500
    ),
    v_reversal_date,
    v_auth_user_id::TEXT
  );

  SELECT id
  INTO v_reversal_id
  FROM public.journal_entries
  WHERE reversal_of_journal_id = v_journal.id;

  v_replacement_number := 'LLA-REDATE-' || upper(substr(replace(v_replacement_id::TEXT, '-', ''), 1, 16));
  v_replacement_source_id := v_audit.id::TEXT || ':REDATE:' || replace(v_replacement_id::TEXT, '-', '');

  INSERT INTO public.journal_entries (
    id,
    journal_number,
    journal_date,
    branch_id,
    description,
    source_type,
    source_id,
    status,
    total_debit,
    total_credit,
    created_by
  ) VALUES (
    v_replacement_id,
    v_replacement_number,
    v_invoice.invoice_date,
    v_invoice.branch_id,
    format('Pengganti tanggal invoice %s untuk jurnal %s',
      v_invoice.invoice_number, v_journal.journal_number),
    'ADJUSTMENT',
    v_replacement_source_id,
    'DRAFT',
    v_journal.total_debit,
    v_journal.total_credit,
    v_auth_user_id::TEXT
  );

  INSERT INTO public.journal_lines (
    journal_entry_id,
    account_id,
    branch_id,
    debit,
    credit,
    description
  )
  SELECT
    v_replacement_id,
    line.account_id,
    line.branch_id,
    line.debit,
    line.credit,
    line.description
  FROM public.journal_lines line
  WHERE line.journal_entry_id = v_journal.id;

  UPDATE public.journal_entries
  SET status = 'POSTED',
      posted_at = now(),
      posted_by = v_auth_user_id::TEXT,
      updated_at = now()
  WHERE id = v_replacement_id;

  INSERT INTO public.late_lab_invoice_journal_redate_audit (
    lab_correction_audit_id,
    invoice_id,
    original_journal_id,
    reversal_journal_id,
    replacement_journal_id,
    original_journal_date,
    invoice_date,
    reason,
    corrected_by,
    auth_user_id
  ) VALUES (
    v_audit.id,
    v_invoice.id,
    v_journal.id,
    v_reversal_id,
    v_replacement_id,
    v_journal.journal_date,
    v_invoice.invoice_date,
    v_reason,
    v_user.id,
    v_auth_user_id
  );

  UPDATE public.lab_order_late_correction_audit
  SET invoice_adjustment_replacement_journal_id = v_replacement_id
  WHERE id = v_audit.id;

  RETURN jsonb_build_object(
    'original_journal_id', v_journal.id,
    'reversal_journal_id', v_reversal_id,
    'replacement_journal_id', v_replacement_id,
    'original_journal_date', v_journal.journal_date,
    'invoice_date', v_invoice.invoice_date,
    'already_redated', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.preview_late_lab_invoice_adjustment_redate(
  p_journal_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_journal public.journal_entries%ROWTYPE;
  v_audit public.lab_order_late_correction_audit%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_has_reversal BOOLEAN;
  v_has_redate_audit BOOLEAN;
  v_can_redate BOOLEAN;
  v_message TEXT;
  v_lines JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat melihat preview koreksi tanggal jurnal invoice lab.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_journal
  FROM public.journal_entries
  WHERE id = p_journal_id;
  IF NOT FOUND OR v_journal.source_type <> 'ADJUSTMENT' THEN
    RAISE EXCEPTION 'Jurnal penyesuaian invoice lab tidak ditemukan.';
  END IF;

  SELECT *
  INTO v_audit
  FROM public.lab_order_late_correction_audit
  WHERE invoice_adjustment_journal_id = v_journal.id;
  IF NOT FOUND OR v_audit.invoice_id IS NULL THEN
    RAISE EXCEPTION 'Jurnal tidak terhubung ke audit koreksi harga invoice order lab.';
  END IF;

  SELECT *
  INTO v_invoice
  FROM public.invoices
  WHERE id = v_audit.invoice_id;
  IF NOT FOUND OR v_invoice.invoice_date IS NULL THEN
    RAISE EXCEPTION 'Invoice atau tanggal invoice tidak ditemukan.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.journal_entries reversal
    WHERE reversal.reversal_of_journal_id = v_journal.id
  ) INTO v_has_reversal;
  SELECT EXISTS (
    SELECT 1
    FROM public.late_lab_invoice_journal_redate_audit audit
    WHERE audit.original_journal_id = v_journal.id
  ) INTO v_has_redate_audit;

  v_can_redate := v_journal.status = 'POSTED'
    AND v_journal.journal_date <> v_invoice.invoice_date
    AND NOT v_has_reversal
    AND NOT v_has_redate_audit
    AND v_audit.invoice_adjustment_replacement_journal_id IS NULL;
  v_message := CASE
    WHEN v_journal.status <> 'POSTED' THEN 'Jurnal bukan berstatus POSTED.'
    WHEN v_journal.journal_date = v_invoice.invoice_date THEN 'Tanggal jurnal sudah sama dengan tanggal invoice.'
    WHEN v_has_reversal OR v_has_redate_audit
      OR v_audit.invoice_adjustment_replacement_journal_id IS NOT NULL
      THEN 'Jurnal sudah memiliki pembalik atau pengganti; tidak dapat dikoreksi ulang.'
    ELSE NULL
  END;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'account_code', account.code,
        'account_name', account.name,
        'debit', line.debit,
        'credit', line.credit
      ) ORDER BY account.code
    ),
    '[]'::JSONB
  )
  INTO v_lines
  FROM public.journal_lines line
  JOIN public.chart_of_accounts account ON account.id = line.account_id
  WHERE line.journal_entry_id = v_journal.id;

  RETURN jsonb_build_object(
    'can_redate', v_can_redate,
    'message', v_message,
    'journal_id', v_journal.id,
    'journal_number', v_journal.journal_number,
    'current_date', v_journal.journal_date,
    'invoice_id', v_invoice.id,
    'invoice_number', v_invoice.invoice_number,
    'invoice_date', v_invoice.invoice_date,
    'branch_id', v_invoice.branch_id,
    'amount', v_journal.total_debit,
    'lines', v_lines
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.redate_late_lab_invoice_adjustment(
  p_journal_id UUID,
  p_expected_invoice_date DATE,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN public.redate_late_lab_invoice_adjustment_internal(
    p_journal_id,
    p_expected_invoice_date,
    p_reason
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.redate_new_late_lab_invoice_adjustment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invoice_date DATE;
  v_journal_date DATE;
BEGIN
  IF OLD.invoice_adjustment_journal_id IS NULL
     AND NEW.invoice_adjustment_journal_id IS NOT NULL
     AND NEW.invoice_id IS NOT NULL
     AND NEW.invoice_price_adjusted_at IS NOT NULL THEN
    SELECT invoice.invoice_date
    INTO v_invoice_date
    FROM public.invoices invoice
    WHERE invoice.id = NEW.invoice_id;

    SELECT journal.journal_date
    INTO v_journal_date
    FROM public.journal_entries journal
    WHERE journal.id = NEW.invoice_adjustment_journal_id;

    IF v_invoice_date IS NULL OR v_journal_date IS NULL THEN
      RAISE EXCEPTION 'Tanggal invoice atau tanggal jurnal koreksi tidak ditemukan.';
    END IF;

    IF v_journal_date <> v_invoice_date THEN
      PERFORM public.redate_late_lab_invoice_adjustment_internal(
        NEW.invoice_adjustment_journal_id,
        v_invoice_date,
        'Tanggal pengakuan penyesuaian harga lab diselaraskan otomatis dengan tanggal invoice.'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lab_late_invoice_adjustment_redate ON public.lab_order_late_correction_audit;
CREATE TRIGGER lab_late_invoice_adjustment_redate
  AFTER UPDATE OF invoice_adjustment_journal_id, invoice_id, invoice_price_adjusted_at
  ON public.lab_order_late_correction_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.redate_new_late_lab_invoice_adjustment();

REVOKE ALL ON FUNCTION public.redate_late_lab_invoice_adjustment_internal(UUID, DATE, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.preview_late_lab_invoice_adjustment_redate(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_late_lab_invoice_adjustment_redate(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.redate_late_lab_invoice_adjustment(UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redate_late_lab_invoice_adjustment(UUID, DATE, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.redate_new_late_lab_invoice_adjustment() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
