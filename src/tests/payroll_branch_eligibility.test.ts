import { describe, expect, it } from "vitest";
import {
  ALL_PAYROLL_BRANCHES,
  filterPayrollsByBranch,
  getDoctorPayrollBranchIds,
  getDraftPayrollsForInactiveBranches,
  isPayrollBranchActive,
  PAYROLL_WITHOUT_BRANCH
} from "../utils/payrollBranchEligibility";
import {
  DentalBranch,
  DoctorBranchAssignment,
  DoctorSchedule,
  PayrollStatus,
  ScheduleStatus
} from "../types/domain";

const branches = [
  { id: "active-branch", isActive: true },
  { id: "inactive-branch", isActive: false }
] satisfies Pick<DentalBranch, "id" | "isActive" | "active">[];

const payroll = (id: string, branchId: string | null, status: PayrollStatus) => ({
  id,
  branchId,
  status
});

const schedule = (doctorId: string, branchId: string, date: string, status = ScheduleStatus.ACTIVE) => ({
  doctorId,
  branchId,
  date,
  status
}) satisfies Pick<DoctorSchedule, "doctorId" | "branchId" | "date" | "status">;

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
      [schedule("doctor-1", "active-branch", "2026-09-15")],
      9,
      2026,
      branches,
      "active-branch"
    )).toEqual([]);
    expect(getDoctorPayrollBranchIds(
      { id: "doctor-2" },
      [],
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
      [schedule("doctor-1", "active-branch", "2026-09-15")],
      9,
      2026,
      branches
    )).toEqual(["active-branch"]);
  });

  it("uses the default branch only for legacy doctors without assignment history", () => {
    expect(getDoctorPayrollBranchIds(
      { id: "legacy-doctor", assignedBranchId: "active-branch" },
      [],
      [schedule("legacy-doctor", "active-branch", "2026-09-15")],
      9,
      2026,
      branches
    )).toEqual(["active-branch"]);
    expect(getDoctorPayrollBranchIds(
      { id: "legacy-doctor" },
      [],
      [schedule("legacy-doctor", "active-branch", "2026-09-15")],
      9,
      2026,
      branches,
      "active-branch"
    )).toEqual(["active-branch"]);
  });

  it("does not generate doctor payroll for an assigned branch without a schedule in that period", () => {
    const assignments = [{
      id: "active-assignment",
      doctorId: "doctor-1",
      branchId: "active-branch",
      startDate: "2026-01-01",
      endDate: null,
      active: true,
      createdAt: "",
      updatedAt: ""
    }] satisfies DoctorBranchAssignment[];

    expect(getDoctorPayrollBranchIds(
      { id: "doctor-1" },
      assignments,
      [schedule("doctor-1", "active-branch", "2026-09-15", ScheduleStatus.CANCELLED)],
      9,
      2026,
      branches
    )).toEqual([]);
  });

  it("filters payrolls by branch, including payrolls without a branch", () => {
    const payrolls = [
      payroll("gebang", "active-branch", PayrollStatus.DRAFT),
      payroll("kampus", "inactive-branch", PayrollStatus.DRAFT),
      payroll("global", null, PayrollStatus.DRAFT)
    ];

    expect(filterPayrollsByBranch(payrolls, ALL_PAYROLL_BRANCHES)).toEqual(payrolls);
    expect(filterPayrollsByBranch(payrolls, "active-branch").map(({ id }) => id)).toEqual(["gebang"]);
    expect(filterPayrollsByBranch(payrolls, PAYROLL_WITHOUT_BRANCH).map(({ id }) => id)).toEqual(["global"]);
  });
});
