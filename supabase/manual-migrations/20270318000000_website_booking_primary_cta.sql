-- Apply manually through Supabase SQL Editor; do not use supabase db push until production history is reconciled.
ALTER TABLE public.website_settings
  ALTER COLUMN hero_title SET DEFAULT 'Booking gigi, langsung dari browser.',
  ALTER COLUMN hero_button_text SET DEFAULT 'Booking online',
  ALTER COLUMN hero_button_url SET DEFAULT 'https://pasien.laladentist.id/patient/login?booking=1';

CREATE OR REPLACE FUNCTION public.get_active_booking_referral_staff_id(p_staff_id UUID)
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT staff.id
  FROM public.staff
  WHERE staff.id = p_staff_id
    AND staff.position IN ('BRANCH_ADMIN', 'ASSISTANT')
    AND staff.employment_status = 'ACTIVE'
    AND staff.active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_active_booking_referral_staff_id(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_booking_referral_staff_id(UUID) TO authenticated;

COMMENT ON FUNCTION public.get_active_booking_referral_staff_id(UUID) IS
  'Resolves a public staff referral link to an active, incentive-eligible branch admin or assistant without exposing staff details.';

NOTIFY pgrst, 'reload schema';

UPDATE public.website_settings
SET
  hero_title = 'Booking gigi, langsung dari browser.',
  hero_description = 'Pilih cabang, dokter, dan jadwal kunjungan secara online melalui Portal Pasien Lala Dentist. Tidak perlu memasang aplikasi untuk membuat janji temu.',
  hero_button_text = 'Booking online',
  hero_button_url = 'https://pasien.laladentist.id/patient/login?booking=1',
  updated_at = now()
WHERE id = 'main'
  AND hero_title = 'Urus kunjungan, lebih mudah dari HP.';
