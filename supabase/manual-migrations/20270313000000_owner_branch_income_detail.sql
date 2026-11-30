CREATE OR REPLACE FUNCTION public.get_owner_branch_income_detail(
  p_branch_id UUID,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'Akses ditolak: rincian pemasukan hanya untuk akun Owner aktif.'
      USING ERRCODE = '42501';
  END IF;

  IF p_branch_id IS NULL
    OR p_start_date IS NULL
    OR p_end_date IS NULL
    OR p_end_date < p_start_date
    OR p_end_date - p_start_date > 365
    OR p_end_date > (now() AT TIME ZONE 'Asia/Jakarta')::DATE THEN
    RAISE EXCEPTION 'Rentang tanggal atau cabang rincian pemasukan tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.dental_branches branch
    WHERE branch.id = p_branch_id
      AND branch.is_active
  ) THEN
    RAISE EXCEPTION 'Cabang tidak aktif atau tidak ditemukan.'
      USING ERRCODE = '22023';
  END IF;

  WITH date_range AS (
    SELECT generate_series(p_start_date, p_end_date, INTERVAL '1 day')::DATE AS income_date
  ),
  payments_by_day AS (
    SELECT
      (payment.transaction_date_time AT TIME ZONE 'Asia/Jakarta')::DATE AS income_date,
      coalesce(sum(payment.amount), 0) AS total,
      coalesce(sum(payment.amount) FILTER (WHERE payment.payment_method = 'CASH'), 0) AS cash,
      coalesce(sum(payment.amount) FILTER (WHERE payment.payment_method = 'QRIS'), 0) AS qris,
      coalesce(sum(payment.amount) FILTER (WHERE payment.payment_method = 'OTHER'), 0) AS edc,
      coalesce(sum(payment.amount) FILTER (WHERE payment.payment_method = 'TRANSFER'), 0) AS transfer
    FROM public.payment_transactions payment
    WHERE payment.branch_id = p_branch_id
      AND payment.status = 'SUCCESS'
      AND payment.transaction_date_time >= (p_start_date::TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
      AND payment.transaction_date_time < ((p_end_date + 1)::TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
    GROUP BY (payment.transaction_date_time AT TIME ZONE 'Asia/Jakarta')::DATE
  ),
  daily_totals AS (
    SELECT
      dates.income_date,
      coalesce(payments.total, 0) AS total,
      coalesce(payments.cash, 0) AS cash,
      coalesce(payments.qris, 0) AS qris,
      coalesce(payments.edc, 0) AS edc,
      coalesce(payments.transfer, 0) AS transfer
    FROM date_range dates
    LEFT JOIN payments_by_day payments ON payments.income_date = dates.income_date
  )
  SELECT jsonb_build_object(
    'branchId', p_branch_id,
    'branchName', (SELECT branch.name FROM public.dental_branches branch WHERE branch.id = p_branch_id),
    'startDate', p_start_date,
    'endDate', p_end_date,
    'totals', jsonb_build_object(
      'total', coalesce(sum(daily.total), 0),
      'cash', coalesce(sum(daily.cash), 0),
      'qris', coalesce(sum(daily.qris), 0),
      'edc', coalesce(sum(daily.edc), 0),
      'transfer', coalesce(sum(daily.transfer), 0)
    ),
    'days', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'date', daily.income_date,
          'total', daily.total,
          'cash', daily.cash,
          'qris', daily.qris,
          'edc', daily.edc,
          'transfer', daily.transfer
        )
        ORDER BY daily.income_date
      ),
      '[]'::JSONB
    )
  )
  INTO v_result
  FROM daily_totals daily;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_owner_branch_income_detail(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_branch_income_detail(UUID, DATE, DATE) TO authenticated;
