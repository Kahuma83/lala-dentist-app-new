import { DentalBranch, MonthlyPayroll, PayrollStatus } from "../types/domain";

type PayrollBranchStatus = Pick<DentalBranch, "id" | "isActive" | "active">;

export function isPayrollBranchActive(
  branchId: string | null | undefined,
  branches: PayrollBranchStatus[]
): boolean {
  if (!branchId) return true;
  const branch = branches.find((candidate) => candidate.id === branchId);
  return Boolean(branch && branch.isActive !== false && branch.active !== false);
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
