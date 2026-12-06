import { describe, expect, it } from "vitest";
import { getDraftPayrollsForInactiveBranches, isPayrollBranchActive } from "../utils/payrollBranchEligibility";
import { DentalBranch, PayrollStatus } from "../types/domain";

const branches = [
  { id: "active-branch", isActive: true },
  { id: "inactive-branch", isActive: false }
] satisfies Pick<DentalBranch, "id" | "isActive" | "active">[];

const payroll = (id: string, branchId: string | null, status: PayrollStatus) => ({
  id,
  branchId,
  status
});

describe("payroll branch eligibility", () => {
  it("allows payroll only for active branches or global payrolls", () => {
    expect(isPayrollBranchActive("active-branch", branches)).toBe(true);
    expect(isPayrollBranchActive("inactive-branch", branches)).toBe(false);
    expect(isPayrollBranchActive("unknown-branch", branches)).toBe(false);
    expect(isPayrollBranchActive(null, branches)).toBe(true);
  });

  it("selects only DRAFT payrolls belonging to inactive branches for cleanup", () => {
    const drafts = [
      payroll("inactive-draft", "inactive-branch", PayrollStatus.DRAFT),
      payroll("active-draft", "active-branch", PayrollStatus.DRAFT),
      payroll("inactive-approved", "inactive-branch", PayrollStatus.APPROVED),
      payroll("global-draft", null, PayrollStatus.DRAFT)
    ];

    expect(getDraftPayrollsForInactiveBranches(drafts, branches).map(({ id }) => id))
      .toEqual(["inactive-draft"]);
  });
});
