import { describe, expect, it } from "vitest";
import {
  getDoctorPayrollBranchIds,
  getDraftPayrollsForInactiveBranches,
  isPayrollBranchActive
} from "../utils/payrollBranchEligibility";
import { DentalBranch, DoctorBranchAssignment, PayrollStatus } from "../types/domain";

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

  it("uses period assignments instead of a stale default branch and excludes unassigned doctors", () => {
    const assignments = [{
      id: "ended-assignment",
      doctorId: "doctor-1",
      branchId: "inactive-branch",
      startDate: "2026-01-01",
      endDate: "2026-08-31",
      active: true,
      createdAt: "",
      updatedAt: ""
    }] satisfies DoctorBranchAssignment[];

    expect(getDoctorPayrollBranchIds(
      { id: "doctor-1", assignedBranchId: "active-branch" },
      assignments,
      9,
      2026,
      branches,
      "active-branch"
    )).toEqual([]);
    expect(getDoctorPayrollBranchIds(
      { id: "doctor-2" },
      [],
      9,
      2026,
      branches
    )).toEqual([]);
  });

  it("uses active branch assignments for the selected payroll period", () => {
    const assignments = [{
      id: "active-assignment",
      doctorId: "doctor-1",
      branchId: "active-branch",
      startDate: "2026-09-10",
      endDate: "2026-09-30",
      active: true,
      createdAt: "",
      updatedAt: ""
    }] satisfies DoctorBranchAssignment[];

    expect(getDoctorPayrollBranchIds(
      { id: "doctor-1", assignedBranchId: "inactive-branch" },
      assignments,
      9,
      2026,
      branches
    )).toEqual(["active-branch"]);
  });

  it("uses the default branch only for legacy doctors without assignment history", () => {
    expect(getDoctorPayrollBranchIds(
      { id: "legacy-doctor", assignedBranchId: "active-branch" },
      [],
      9,
      2026,
      branches
    )).toEqual(["active-branch"]);
    expect(getDoctorPayrollBranchIds(
      { id: "legacy-doctor" },
      [],
      9,
      2026,
      branches,
      "active-branch"
    )).toEqual(["active-branch"]);
  });
});
