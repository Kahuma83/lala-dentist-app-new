import { describe, expect, it } from "vitest";
import {
  getPatientAfterLoginPath,
  getPatientConfirmationUrl,
  getPatientLoginPath,
  getReferralStaffId,
  isBookingRequested
} from "../utils/patientReferral";

const staffId = "9a7f2a40-927d-4c8f-baf6-a37a414ad024";

describe("patient booking referral links", () => {
  it("accepts only UUID referral identifiers", () => {
    expect(getReferralStaffId(`?ref=${staffId}`)).toBe(staffId);
    expect(getReferralStaffId("?ref=not-a-staff-id")).toBeNull();
  });

  it("carries a valid referral and booking intent through email confirmation and login", () => {
    const search = `?ref=${staffId}&booking=1&next=https%3A%2F%2Fevil.example`;
    expect(getPatientConfirmationUrl(search, "https://pasien.laladentist.id"))
      .toBe(`https://pasien.laladentist.id/patient/confirm?ref=${staffId}&booking=1`);
    expect(getPatientLoginPath(search)).toBe(`/patient/login?ref=${staffId}&booking=1`);
    expect(getPatientAfterLoginPath(search)).toBe("/patient/home?section=appointments");
  });

  it("opens the booking section for a direct appointment-section link", () => {
    expect(isBookingRequested("?section=appointments")).toBe(true);
    expect(getPatientAfterLoginPath("?section=appointments")).toBe("/patient/home?section=appointments");
    expect(getPatientAfterLoginPath("")).toBe("/patient/home");
  });
});
