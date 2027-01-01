import { StaffPosition } from "../types/domain";

export const EMPLOYEE_PORTAL_INCENTIVE_RULE_TYPES = [
  "STAFF_VISIT_REFERRAL",
  "ASSISTANT_TREATMENT",
  "PERCENTAGE",
  "FIXED_PER_TREATMENT"
] as const;

const employeePortalIncentiveRuleTypes = new Set<string>(EMPLOYEE_PORTAL_INCENTIVE_RULE_TYPES);

export const isEmployeePortalIncentiveRuleType = (ruleType: string | null | undefined): boolean =>
  ruleType !== null && ruleType !== undefined && employeePortalIncentiveRuleTypes.has(ruleType);

export const supportsEmployeePortalIncentivePayroll = (position: string | null | undefined): boolean =>
  position === StaffPosition.BRANCH_ADMIN || position === StaffPosition.ASSISTANT;

export const isHomeBranchPayroll = (
  payrollBranchId: string | null | undefined,
  staffBranchId: string | null | undefined
): boolean => (payrollBranchId || null) === (staffBranchId || null);
