import {
  DentalBranch,
  DentalDoctor,
  DoctorBranchAssignment,
  MonthlyPayroll,
  PayrollStatus
} from "../types/domain";

type PayrollBranchStatus = Pick<DentalBranch, "id" | "isActive" | "active">;

export function isPayrollBranchActive(
  branchId: string | null | undefined,
  branches: PayrollBranchStatus[]
): boolean {
  if (!branchId) return true;
  const branch = branches.find((candidate) => candidate.id === branchId);
  return Boolean(branch && branch.isActive !== false && branch.active !== false);
}

export function getDoctorPayrollBranchIds(
  doctor: Pick<DentalDoctor, "id" | "assignedBranchId">,
  assignments: DoctorBranchAssignment[],
  month: number,
  year: number,
  branches: PayrollBranchStatus[],
  linkedStaffBranchId?: string | null
): string[] {
  const doctorAssignments = assignments.filter((assignment) => assignment.doctorId === doctor.id);
  const periodStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const periodEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const fallbackBranchId = doctor.assignedBranchId || linkedStaffBranchId;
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

  return [...new Set(branchIds)].filter((branchId) => isPayrollBranchActive(branchId, branches));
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
