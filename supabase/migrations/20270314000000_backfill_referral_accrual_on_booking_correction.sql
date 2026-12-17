CREATE OR REPLACE FUNCTION public.update_booking_referral_and_accrue_missing(
  p_booking_id UUID,
  p_referring_staff_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
  v_treatment_job_id UUID;
  v_accrual public.compensation_accruals%ROWTYPE;
  v_created_referral_accrual_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat memperbarui referral booking.'
      USING ERRCODE = '42501';
  END IF;

  v_result := public.transfer_booking_referral_incentives(
    p_booking_id,
    p_referring_staff_id
  );

  IF NULLIF(v_result #>> '{booking_data,referring_staff_id}', '') IS NOT NULL THEN
    FOR v_treatment_job_id IN
      SELECT DISTINCT ON (visit.id) job.id
      FROM public.patient_visits visit
      JOIN public.treatment_jobs job ON job.visit_id = visit.id
      WHERE visit.booking_id = p_booking_id
      ORDER BY visit.id, job.id
    LOOP
      FOR v_accrual IN
        SELECT *
        FROM public.accrue_visit_staff_incentives(v_treatment_job_id)
      LOOP
        IF v_accrual.rule_id_snapshot = 'STAFF_VISIT_REFERRAL_RP3000_V1' THEN
          v_created_referral_accrual_count := v_created_referral_accrual_count + 1;
        END IF;
      END LOOP;
    END LOOP;
  END IF;

  RETURN v_result || jsonb_build_object(
    'created_referral_accrual_count',
    v_created_referral_accrual_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_booking_referral_and_accrue_missing(UUID, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_booking_referral_and_accrue_missing(UUID, UUID)
  TO authenticated;

COMMENT ON FUNCTION public.update_booking_referral_and_accrue_missing(UUID, UUID) IS
  'Super Admin only: updates a booking referrer, transfers existing referral accruals, and records missing eligible visit incentives at correction time.';

NOTIFY pgrst, 'reload schema';
