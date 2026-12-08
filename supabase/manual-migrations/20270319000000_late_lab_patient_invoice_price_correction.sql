BEGIN;

ALTER TABLE public.lab_orders
  ADD COLUMN IF NOT EXISTS patient_invoice_price_adjusted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS patient_invoice_new_treatment_price BIGINT
    CHECK (patient_invoice_new_treatment_price IS NULL OR patient_invoice_new_treatment_price >= 0),
  ADD COLUMN IF NOT EXISTS patient_invoice_price_adjusted_by UUID
    REFERENCES public.user_accounts(id) ON DELETE RESTRICT;

ALTER TABLE public.lab_order_late_correction_audit
  ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS invoice_item_id UUID REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS previous_treatment_price BIGINT,
  ADD COLUMN IF NOT EXISTS new_treatment_price BIGINT,
  ADD COLUMN IF NOT EXISTS previous_invoice_net BIGINT,
  ADD COLUMN IF NOT EXISTS new_invoice_net BIGINT,
  ADD COLUMN IF NOT EXISTS paid_amount_at_correction BIGINT,
  ADD COLUMN IF NOT EXISTS outstanding_after_correction BIGINT,
  ADD COLUMN IF NOT EXISTS invoice_price_correction_reason TEXT,
  ADD COLUMN IF NOT EXISTS invoice_adjustment_journal_id UUID
    REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS invalidated_doctor_accruals JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS invalidated_treatment_accruals JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS invoice_price_adjusted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invoice_price_adjusted_by UUID
    REFERENCES public.user_accounts(id) ON DELETE RESTRICT;

UPDATE public.lab_order_late_correction_audit
SET invalidated_treatment_accruals = invalidated_doctor_accruals
WHERE invalidated_treatment_accruals = '[]'::JSONB
  AND invalidated_doctor_accruals <> '[]'::JSONB;

CREATE OR REPLACE FUNCTION public.apply_late_lab_invoice_price_correction(
  p_lab_order_id UUID,
  p_new_treatment_price BIGINT,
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
  v_order public.lab_orders%ROWTYPE;
  v_audit public.lab_order_late_correction_audit%ROWTYPE;
  v_treatment public.treatment_jobs%ROWTYPE;
  v_item public.invoice_items%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_invoice_journal public.journal_entries%ROWTYPE;
  v_accrual public.compensation_accruals%ROWTYPE;
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_payment_total BIGINT;
  v_posted_invoice_journal_count INTEGER;
  v_treatment_invoice_item_count INTEGER;
  v_new_total BIGINT;
  v_new_net BIGINT;
  v_delta BIGINT;
  v_ar_account_id UUID;
  v_revenue_account_id UUID;
  v_adjustment_journal_id UUID;
  v_journal_number TEXT;
  v_existing_invoice_number TEXT;
  v_invalidated_treatment_accruals JSONB := '[]'::JSONB;
  v_expected_invoice_status TEXT;
BEGIN
  IF v_auth_user_id IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengoreksi harga invoice dari koreksi order lab.'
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

  IF p_lab_order_id IS NULL OR p_new_treatment_price IS NULL OR p_new_treatment_price <= 0 THEN
    RAISE EXCEPTION 'Order lab dan harga baru tindakan wajib diisi; harga harus lebih besar dari nol.';
  END IF;
  IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Alasan koreksi harga wajib diisi 5 sampai 500 karakter.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.lab_orders
  WHERE id = p_lab_order_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_order.late_correction_reason IS NULL
     OR v_order.status <> 'RECEIVED'
     OR v_order.received_at IS NULL
     OR COALESCE(v_order.late_correction_type, 'RESULT_RECEIVED') <> 'RESULT_RECEIVED' THEN
    RAISE EXCEPTION 'Koreksi harga hanya tersedia untuk hasil lab yang diterima melalui koreksi terlambat, bukan order susulan yang masih diproses.';
  END IF;

  SELECT *
  INTO v_audit
  FROM public.lab_order_late_correction_audit
  WHERE lab_order_id = v_order.id
    AND treatment_job_id = v_order.treatment_job_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Audit koreksi order lab tidak ditemukan.';
  END IF;

  IF v_audit.invoice_price_adjusted_at IS NOT NULL THEN
    IF v_audit.new_treatment_price = p_new_treatment_price
       AND v_audit.invoice_price_correction_reason = v_reason THEN
      SELECT invoice.invoice_number
      INTO v_existing_invoice_number
      FROM public.invoices invoice
      WHERE invoice.id = v_audit.invoice_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice dari koreksi harga sebelumnya tidak ditemukan.';
      END IF;
      RETURN jsonb_build_object(
        'invoice_id', v_audit.invoice_id,
        'invoice_number', v_existing_invoice_number,
        'invoice_item_id', v_audit.invoice_item_id,
        'previous_treatment_price', v_audit.previous_treatment_price,
        'new_treatment_price', v_audit.new_treatment_price,
        'paid_amount', v_audit.paid_amount_at_correction,
        'outstanding_amount', v_audit.outstanding_after_correction,
        'status', CASE
          WHEN v_audit.outstanding_after_correction = 0 THEN 'PAID'
          WHEN v_audit.paid_amount_at_correction > 0 THEN 'PARTIALLY_PAID'
          ELSE 'OPEN'
        END,
        'idempotent', true
      );
    END IF;
    RAISE EXCEPTION 'Koreksi harga invoice untuk order lab ini sudah pernah dicatat dan tidak dapat diulang dengan nilai berbeda.';
  END IF;

  SELECT *
  INTO v_treatment
  FROM public.treatment_jobs
  WHERE id = v_order.treatment_job_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tindakan terkait order lab tidak ditemukan.';
  END IF;

  PERFORM 1
  FROM public.invoice_items item
  WHERE item.treatment_job_id = v_treatment.id
  FOR UPDATE;
  GET DIAGNOSTICS v_treatment_invoice_item_count = ROW_COUNT;
  IF v_treatment_invoice_item_count <> 1 THEN
    RAISE EXCEPTION 'Koreksi harga otomatis hanya dapat dilakukan jika tindakan tertaut tepat ke satu item invoice.';
  END IF;

  SELECT item.*
  INTO v_item
  FROM public.invoice_items item
  WHERE item.treatment_job_id = v_treatment.id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice belum memiliki item yang tertaut ke tindakan ini.';
  END IF;
  IF v_item.quantity <> 1 THEN
    RAISE EXCEPTION 'Koreksi harga otomatis hanya dapat dilakukan untuk item tindakan dengan kuantitas satu.';
  END IF;

  SELECT *
  INTO v_invoice
  FROM public.invoices
  WHERE id = v_item.invoice_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tindakan tidak ditemukan.';
  END IF;
  IF v_invoice.visit_id IS DISTINCT FROM v_treatment.visit_id
     OR v_invoice.patient_id IS DISTINCT FROM v_treatment.patient_id
     OR v_invoice.branch_id IS DISTINCT FROM v_treatment.branch_id THEN
    RAISE EXCEPTION 'Invoice tindakan tidak sesuai dengan pasien, kunjungan, atau cabang tindakan.';
  END IF;
  IF v_invoice.status NOT IN ('OPEN', 'PAID', 'PARTIALLY_PAID') THEN
    RAISE EXCEPTION 'Koreksi harga hanya tersedia untuk invoice aktif yang belum dibatalkan.';
  END IF;

  SELECT COALESCE(SUM(payment.amount), 0)
  INTO v_payment_total
  FROM public.payment_transactions payment
  WHERE payment.invoice_id = v_invoice.id
    AND payment.status = 'SUCCESS';
  IF v_payment_total <> v_invoice.paid_amount THEN
    RAISE EXCEPTION 'Total transaksi pembayaran sukses tidak sama dengan nilai pembayaran invoice; koreksi dibatalkan.';
  END IF;
  v_expected_invoice_status := CASE
    WHEN v_invoice.net_amount = v_invoice.paid_amount THEN 'PAID'
    WHEN v_invoice.paid_amount > 0 THEN 'PARTIALLY_PAID'
    ELSE 'OPEN'
  END;
  IF v_invoice.net_amount <> GREATEST(
    0,
    v_invoice.total_amount - v_invoice.discount_amount + v_invoice.tax_amount
  ) OR v_invoice.outstanding_amount <> v_invoice.net_amount - v_invoice.paid_amount
    OR v_invoice.status <> v_expected_invoice_status THEN
    RAISE EXCEPTION 'Status atau saldo invoice tidak konsisten dengan nilai tagihan dan pembayaran; koreksi dibatalkan.';
  END IF;

  IF v_invoice.total_amount <> (
    SELECT COALESCE(SUM(item.amount), 0)
    FROM public.invoice_items item
    WHERE item.invoice_id = v_invoice.id
  ) THEN
    RAISE EXCEPTION 'Total item invoice tidak cocok dengan total invoice; koreksi dibatalkan.';
  END IF;

  v_new_total := v_invoice.total_amount - v_item.amount + p_new_treatment_price;
  v_new_net := GREATEST(0, v_new_total - v_invoice.discount_amount + v_invoice.tax_amount);
  IF v_new_net < v_invoice.paid_amount THEN
    RAISE EXCEPTION 'Harga baru membuat pembayaran melebihi tagihan. Proses pengembalian dana harus diselesaikan terpisah.';
  END IF;
  v_delta := v_new_net - v_invoice.net_amount;

  IF EXISTS (
    SELECT 1
    FROM public.journal_entries journal
    WHERE journal.source_type = 'INVOICE'
      AND journal.source_id = v_invoice.id::TEXT
      AND journal.status = 'DRAFT'
  ) THEN
    RAISE EXCEPTION 'Invoice memiliki jurnal DRAFT. Selesaikan atau hapus jurnal DRAFT sebelum mengoreksi harga.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.journal_entries journal
    WHERE journal.source_type = 'INVOICE'
      AND journal.source_id = v_invoice.id::TEXT
      AND journal.status = 'VOID'
  ) THEN
    RAISE EXCEPTION 'Jurnal invoice pernah dibatalkan. Minta pemeriksaan akuntansi sebelum mengoreksi harga.';
  END IF;

  SELECT COUNT(*)
  INTO v_posted_invoice_journal_count
  FROM public.journal_entries journal
  WHERE journal.source_type = 'INVOICE'
    AND journal.source_id = v_invoice.id::TEXT
    AND journal.status = 'POSTED';
  IF v_posted_invoice_journal_count > 1 THEN
    RAISE EXCEPTION 'Invoice memiliki lebih dari satu jurnal POSTED; koreksi membutuhkan pemeriksaan akuntansi.';
  END IF;

  SELECT *
  INTO v_invoice_journal
  FROM public.journal_entries journal
  WHERE journal.source_type = 'INVOICE'
    AND journal.source_id = v_invoice.id::TEXT
    AND journal.status = 'POSTED'
  FOR UPDATE;

  IF FOUND AND v_delta <> 0 THEN
    IF v_invoice_journal.total_debit <> v_invoice.net_amount
       OR v_invoice_journal.total_credit <> v_invoice.net_amount THEN
      RAISE EXCEPTION 'Nilai jurnal invoice POSTED tidak cocok dengan invoice; koreksi dibatalkan.';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.journal_lines line
      JOIN public.chart_of_accounts account ON account.id = line.account_id
      WHERE line.journal_entry_id = v_invoice_journal.id
        AND account.code = '1100'
        AND line.debit = v_invoice.net_amount
        AND line.credit = 0
    ) OR NOT EXISTS (
      SELECT 1
      FROM public.journal_lines line
      JOIN public.chart_of_accounts account ON account.id = line.account_id
      WHERE line.journal_entry_id = v_invoice_journal.id
        AND account.code = '4000'
        AND line.debit = 0
        AND line.credit = v_invoice.net_amount
    ) THEN
      RAISE EXCEPTION 'Akun jurnal invoice POSTED tidak sesuai Piutang Pasien dan Pendapatan Tindakan Medis.';
    END IF;

    SELECT account.id
    INTO v_ar_account_id
    FROM public.chart_of_accounts account
    WHERE account.code = '1100'
      AND account.is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Akun Piutang Pasien 1100 tidak ditemukan atau tidak aktif.';
    END IF;

    SELECT account.id
    INTO v_revenue_account_id
    FROM public.chart_of_accounts account
    WHERE account.code = '4000'
      AND account.is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Akun Pendapatan Tindakan Medis 4000 tidak ditemukan atau tidak aktif.';
    END IF;

    v_adjustment_journal_id := gen_random_uuid();
    v_journal_number := 'LLA-'
      || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDDHH24MISSMS')
      || '-'
      || upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8));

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
      v_adjustment_journal_id,
      v_journal_number,
      (now() AT TIME ZONE 'Asia/Jakarta')::DATE,
      v_invoice.branch_id,
      'Penyesuaian harga invoice dari koreksi order lab: ' || v_invoice.invoice_number,
      'ADJUSTMENT',
      v_audit.id::TEXT,
      'DRAFT',
      abs(v_delta),
      abs(v_delta),
      v_auth_user_id::TEXT
    );

    IF v_delta > 0 THEN
      INSERT INTO public.journal_lines (
        journal_entry_id, account_id, branch_id, debit, credit, description
      ) VALUES
        (
          v_adjustment_journal_id, v_ar_account_id, v_invoice.branch_id,
          v_delta, 0, 'Penambahan piutang pasien atas invoice ' || v_invoice.invoice_number
        ),
        (
          v_adjustment_journal_id, v_revenue_account_id, v_invoice.branch_id,
          0, v_delta, 'Penambahan pendapatan tindakan atas invoice ' || v_invoice.invoice_number
        );
    ELSE
      INSERT INTO public.journal_lines (
        journal_entry_id, account_id, branch_id, debit, credit, description
      ) VALUES
        (
          v_adjustment_journal_id, v_revenue_account_id, v_invoice.branch_id,
          abs(v_delta), 0, 'Pengurangan pendapatan tindakan atas invoice ' || v_invoice.invoice_number
        ),
        (
          v_adjustment_journal_id, v_ar_account_id, v_invoice.branch_id,
          0, abs(v_delta), 'Pengurangan piutang pasien atas invoice ' || v_invoice.invoice_number
        );
    END IF;

    UPDATE public.journal_entries
    SET status = 'POSTED',
          posted_at = now(),
          posted_by = v_auth_user_id::TEXT,
          updated_at = now()
    WHERE id = v_adjustment_journal_id;
  END IF;

  IF p_new_treatment_price <> v_item.amount THEN
    FOR v_accrual IN
      SELECT accrual.*
      FROM public.compensation_accruals accrual
      WHERE accrual.source_id = v_treatment.id::TEXT
      FOR UPDATE
    LOOP
      IF EXISTS (
        SELECT 1
        FROM public.payroll_items item
        WHERE item.source_id = v_accrual.id::TEXT
      ) OR EXISTS (
        SELECT 1
        FROM public.journal_entries journal
        WHERE journal.source_type = 'COMPENSATION'
          AND journal.source_id = v_accrual.id::TEXT
      ) THEN
        RAISE EXCEPTION 'Akrual kompensasi tindakan sudah terhubung ke payroll atau jurnal. Koreksi harga dihentikan agar riwayat finansial tidak berubah.';
      END IF;

      v_invalidated_treatment_accruals := v_invalidated_treatment_accruals || jsonb_build_array(to_jsonb(v_accrual));
      DELETE FROM public.compensation_accruals
      WHERE id = v_accrual.id;
    END LOOP;
  END IF;

  UPDATE public.invoice_items
  SET unit_price_snapshot = p_new_treatment_price,
      amount = p_new_treatment_price
  WHERE id = v_item.id;

  UPDATE public.invoices
  SET total_amount = v_new_total,
      net_amount = v_new_net,
      outstanding_amount = v_new_net - paid_amount,
      status = CASE
        WHEN v_new_net = paid_amount THEN 'PAID'
        WHEN paid_amount > 0 THEN 'PARTIALLY_PAID'
        ELSE 'OPEN'
      END,
      updated_at = now()
  WHERE id = v_invoice.id;

  UPDATE public.lab_order_late_correction_audit
  SET invoice_id = v_invoice.id,
      invoice_item_id = v_item.id,
      previous_treatment_price = v_item.amount,
      new_treatment_price = p_new_treatment_price,
      previous_invoice_net = v_invoice.net_amount,
      new_invoice_net = v_new_net,
      paid_amount_at_correction = v_invoice.paid_amount,
      outstanding_after_correction = v_new_net - v_invoice.paid_amount,
      invoice_price_correction_reason = v_reason,
      invoice_adjustment_journal_id = v_adjustment_journal_id,
      invalidated_treatment_accruals = v_invalidated_treatment_accruals,
      invoice_price_adjusted_at = now(),
      invoice_price_adjusted_by = v_user.id
  WHERE id = v_audit.id;

  UPDATE public.lab_orders
  SET patient_invoice_price_adjusted_at = now(),
      patient_invoice_new_treatment_price = p_new_treatment_price,
      patient_invoice_price_adjusted_by = v_user.id,
      updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'invoice_id', v_invoice.id,
    'invoice_number', v_invoice.invoice_number,
    'previous_treatment_price', v_item.amount,
    'new_treatment_price', p_new_treatment_price,
    'paid_amount', v_invoice.paid_amount,
    'outstanding_amount', v_new_net - v_invoice.paid_amount,
    'status', CASE
      WHEN v_new_net = v_invoice.paid_amount THEN 'PAID'
      WHEN v_invoice.paid_amount > 0 THEN 'PARTIALLY_PAID'
      ELSE 'OPEN'
    END,
    'idempotent', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_late_lab_order_with_invoice_price_correction(
  p_treatment_id UUID,
  p_lab_name TEXT,
  p_received_date DATE,
  p_invoice_number TEXT,
  p_invoice_date DATE,
  p_invoice_amount BIGINT,
  p_reason TEXT,
  p_new_treatment_price BIGINT DEFAULT NULL,
  p_price_correction_reason TEXT DEFAULT NULL
)
RETURNS SETOF public.lab_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.lab_orders%ROWTYPE;
BEGIN
  SELECT *
  INTO v_order
  FROM public.record_late_lab_order_for_completed_treatment(
    p_treatment_id,
    p_lab_name,
    p_received_date,
    p_invoice_number,
    p_invoice_date,
    p_invoice_amount,
    p_reason
  );

  IF p_new_treatment_price IS NOT NULL THEN
    PERFORM public.apply_late_lab_invoice_price_correction(
      v_order.id,
      p_new_treatment_price,
      p_price_correction_reason
    );
    SELECT *
    INTO v_order
    FROM public.lab_orders
    WHERE id = v_order.id;
  ELSIF p_price_correction_reason IS NOT NULL THEN
    RAISE EXCEPTION 'Alasan koreksi harga tidak dapat dikirim tanpa harga baru.';
  END IF;

  RETURN NEXT v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_late_lab_invoice_price_correction(UUID, BIGINT, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_late_lab_invoice_price_correction(UUID, BIGINT, TEXT)
  TO authenticated;

REVOKE ALL ON FUNCTION public.record_late_lab_order_with_invoice_price_correction(
  UUID, TEXT, DATE, TEXT, DATE, BIGINT, TEXT, BIGINT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_late_lab_order_with_invoice_price_correction(
  UUID, TEXT, DATE, TEXT, DATE, BIGINT, TEXT, BIGINT, TEXT
) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
