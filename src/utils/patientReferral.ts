export const PATIENT_REFERRAL_SESSION_KEY = "patient-booking-referral-staff-id";

const REFERRAL_STAFF_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidReferralStaffId(value: string | null | undefined): value is string {
  return typeof value === "string" && REFERRAL_STAFF_ID_PATTERN.test(value);
}

export function getReferralStaffId(search: string): string | null {
  const referralStaffId = new URLSearchParams(search).get("ref");
  return isValidReferralStaffId(referralStaffId) ? referralStaffId : null;
}

export function isBookingRequested(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.get("booking") === "1" || params.get("section") === "appointments";
}

export function getPatientAfterLoginPath(search: string): string {
  return isBookingRequested(search)
    ? "/patient/home?section=appointments"
    : "/patient/home";
}

export function getPatientLoginPath(search: string): string {
  const params = new URLSearchParams();
  const referralStaffId = getReferralStaffId(search);
  if (referralStaffId) params.set("ref", referralStaffId);
  if (isBookingRequested(search)) params.set("booking", "1");
  const query = params.toString();
  return `/patient/login${query ? `?${query}` : ""}`;
}

export function getPatientConfirmationUrl(search: string, origin: string): string {
  const url = new URL("/patient/confirm", origin);
  const referralStaffId = getReferralStaffId(search);
  if (referralStaffId) url.searchParams.set("ref", referralStaffId);
  if (isBookingRequested(search)) url.searchParams.set("booking", "1");
  return url.toString();
}

export function storeReferralStaffId(search: string): void {
  const params = new URLSearchParams(search);
  if (!params.has("ref")) return;

  const referralStaffId = getReferralStaffId(search);
  if (referralStaffId) {
    window.sessionStorage.setItem(PATIENT_REFERRAL_SESSION_KEY, referralStaffId);
  } else {
    window.sessionStorage.removeItem(PATIENT_REFERRAL_SESSION_KEY);
  }
}

export function getStoredReferralStaffId(): string | null {
  const referralStaffId = window.sessionStorage.getItem(PATIENT_REFERRAL_SESSION_KEY);
  if (isValidReferralStaffId(referralStaffId)) return referralStaffId;
  if (referralStaffId) window.sessionStorage.removeItem(PATIENT_REFERRAL_SESSION_KEY);
  return null;
}

export function clearStoredReferralStaffId(): void {
  window.sessionStorage.removeItem(PATIENT_REFERRAL_SESSION_KEY);
}
