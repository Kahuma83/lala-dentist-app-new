BEGIN;

CREATE TABLE IF NOT EXISTS public.booking_referral_correction_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  previous_referring_staff_id UUID REFERENCES public.staff(id) ON DELETE RESTRICT,
  new_referring_staff_id UUID REFERENCES public.staff(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 5 AND 500),
  transferred_accrual_count INTEGER NOT NULL DEFAULT 0 CHECK (transferred_accrual_count >= 0),
  created_referral_accrual_count INTEGER NOT NULL DEFAULT 0 CHECK (created_referral_accrual_count >= 0),
  updated_draft_payroll_count INTEGER NOT NULL DEFAULT 0 CHECK (updated_draft_payroll_count >= 0),
  changed_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_booking_referral_correction_audit_booking_created
  ON public.booking_referral_correction_audit(booking_id, created_at DESC);

ALTER TABLE public.booking_referral_correction_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.booking_referral_correction_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.booking_referral_correction_audit TO authenticated;

DROP POLICY IF EXISTS "Super Admin reads booking referral correction audit"
  ON public.booking_referral_correction_audit;
CREATE POLICY "Super Admin reads booking referral correction audit"
  ON public.booking_referral_correction_audit
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.update_booking_referral_with_audit(
  p_booking_id UUID,
  p_referring_staff_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_previous_referring_staff_id UUID;
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_result JSONB;
  v_audit_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat memperbarui referral booking.'
      USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 5 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Alasan koreksi referral wajib diisi 5 sampai 500 karakter.';
  END IF;

  SELECT referring_staff_id
  INTO v_previous_referring_staff_id
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  v_result := public.update_booking_referral_and_accrue_missing(
    p_booking_id,
    p_referring_staff_id
  );

  IF v_previous_referring_staff_id IS NOT DISTINCT FROM p_referring_staff_id THEN
    RETURN v_result;
  END IF;

  v_audit_id := gen_random_uuid();
  INSERT INTO public.booking_referral_correction_audit (
    id,
    booking_id,
    previous_referring_staff_id,
    new_referring_staff_id,
    reason,
    transferred_accrual_count,
    created_referral_accrual_count,
    updated_draft_payroll_count,
    changed_by
  ) VALUES (
    v_audit_id,
    p_booking_id,
    v_previous_referring_staff_id,
    p_referring_staff_id,
    v_reason,
    COALESCE((v_result ->> 'transferred_accrual_count')::INTEGER, 0),
    COALESCE((v_result ->> 'created_referral_accrual_count')::INTEGER, 0),
    COALESCE((v_result ->> 'updated_draft_payroll_count')::INTEGER, 0),
    auth.uid()
  );

  RETURN v_result || jsonb_build_object('audit_id', v_audit_id);
END;
$$;

REVOKE ALL ON FUNCTION public.update_booking_referral_with_audit(UUID, UUID, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_booking_referral_with_audit(UUID, UUID, TEXT)
  TO authenticated;

COMMENT ON FUNCTION public.update_booking_referral_with_audit(UUID, UUID, TEXT) IS
  'Super Admin only: changes booking referral through the existing transfer workflow and records the reason and payroll impact.';

NOTIFY pgrst, 'reload schema';

COMMIT;
