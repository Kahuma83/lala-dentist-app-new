import {
  DentalBranch,
  DentalDoctor,
  DoctorBranchAssignment,
  DoctorSchedule,
  MonthlyPayroll,
  PayrollStatus,
  ScheduleStatus
} from "../types/domain";

type PayrollBranchStatus = Pick<DentalBranch, "id" | "isActive" | "active">;
type PayrollDoctorSchedule = Pick<DoctorSchedule, "doctorId" | "branchId" | "date" | "status">;

export const ALL_PAYROLL_BRANCHES = "all";
export const PAYROLL_WITHOUT_BRANCH = "no-branch";

export function isPayrollBranchActive(
  branchId: string | null | undefined,
  branches: PayrollBranchStatus[]
): boolean {
  if (!branchId) return true;
  const branch = branches.find((candidate) => candidate.id === branchId);
  return Boolean(branch && branch.isActive !== false && branch.active !== false);
}

export function getDoctorPayrollBranchIds(
  doctor: Pick<DentalDoctor, "id" | "staffId" | "assignedBranchId">,
  assignments: DoctorBranchAssignment[],
  schedules: PayrollDoctorSchedule[],
  month: number,
  year: number,
  branches: PayrollBranchStatus[],
  linkedStaffBranchId?: string | null
): string[] {
  const doctorAssignments = assignments.filter((assignment) => assignment.doctorId === doctor.id);
  const periodStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const fallbackBranchId = doctor.assignedBranchId || linkedStaffBranchId;
  const scheduledBranchIds = new Set(
    schedules
      .filter((schedule) =>
        (schedule.doctorId === doctor.id || schedule.doctorId === doctor.staffId) &&
        schedule.status === ScheduleStatus.ACTIVE &&
        schedule.date >= periodStart &&
        schedule.date <= periodEnd
      )
      .map((schedule) => schedule.branchId)
  );
  const branchIds = doctorAssignments.length > 0
    ? doctorAssignments
      .filter((assignment) => {
        return assignment.active &&
          assignment.startDate <= periodEnd &&
          (!assignment.endDate || assignment.endDate >= periodStart);
      })
      .map((assignment) => assignment.branchId)
    : fallbackBranchId
      ? [fallbackBranchId]
      : [];

  return [...new Set(branchIds)].filter((branchId) =>
    scheduledBranchIds.has(branchId) && isPayrollBranchActive(branchId, branches)
  );
}

export function filterPayrollsByBranch<T extends Pick<MonthlyPayroll, "branchId">>(
  payrolls: T[],
  branchFilter: string
): T[] {
  if (branchFilter === ALL_PAYROLL_BRANCHES) return payrolls;
  if (branchFilter === PAYROLL_WITHOUT_BRANCH) {
    return payrolls.filter((payroll) => !payroll.branchId);
  }
  return payrolls.filter((payroll) => payroll.branchId === branchFilter);
}

export function getDraftPayrollsForInactiveBranches<T extends Pick<MonthlyPayroll, "branchId" | "status">>(
  payrolls: T[],
  branches: PayrollBranchStatus[]
): T[] {
  const inactiveBranchIds = new Set(
    branches
      .filter((branch) => branch.isActive === false || branch.active === false)
      .map((branch) => branch.id)
  );
  return payrolls.filter((payroll) =>
    payroll.status === PayrollStatus.DRAFT &&
    Boolean(payroll.branchId) &&
    inactiveBranchIds.has(payroll.branchId || "")
  );
}
