import { describe, expect, it } from "vitest";
import { canCorrectAccrualDate } from "../utils/accrualDateCorrection";

describe("accrual date correction sources", () => {
  it("allows treatment UUID sources", () => {
    expect(canCorrectAccrualDate("b14c6c83-9702-4316-a5ce-af1410152002", "PERCENTAGE_RULE"))
      .toBe(true);
  });

  it("allows visit referral sources with or without a treatment ID", () => {
    expect(canCorrectAccrualDate(
      "referral:visit:0c4ed87a-45fe-43c2-ba88-e21be5514921:treatment:b14c6c83-9702-4316-a5ce-af1410152002",
      "STAFF_VISIT_REFERRAL_RP3000_V1"
    )).toBe(true);
    expect(canCorrectAccrualDate(
      "referral:visit:0c4ed87a-45fe-43c2-ba88-e21be5514921",
      "STAFF_VISIT_REFERRAL_RP3000_V1"
    )).toBe(true);
  });

  it("rejects malformed or non-referral sources", () => {
    expect(canCorrectAccrualDate("referral:visit:not-a-uuid", "STAFF_VISIT_REFERRAL_RP3000_V1"))
      .toBe(false);
    expect(canCorrectAccrualDate(
      "referral:visit:0c4ed87a-45fe-43c2-ba88-e21be5514921",
      "OTHER_RULE"
    )).toBe(false);
  });
});
