import { StaffInternshipAssignment } from "../types/domain";

export function isStaffOnInternshipAssignment(
  assignments: StaffInternshipAssignment[],
  staffId: string,
  branchId: string,
  workDate: string
): boolean {
  return assignments.some((assignment) =>
    assignment.staffId === staffId &&
    assignment.branchId === branchId &&
    assignment.startDate <= workDate &&
    assignment.endDate >= workDate
  );
}
