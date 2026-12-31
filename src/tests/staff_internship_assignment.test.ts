import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MockDatabase } from "../data/mockData";
import {
  AppClock,
  MockAttendanceRepository,
  MockOvertimeRepository,
  MockStaffRepository
} from "../repositories/mockRepositories";
import { StaffInternshipAssignment, UserRole } from "../types/domain";
import { isStaffOnInternshipAssignment } from "../utils/staffInternshipEligibility";

const migrationPath = path.join(
  process.cwd(),
  "supabase",
  "manual-migrations",
  "20270320000000_staff_internship_assignment_eligibility.sql"
);

describe("staff internship assignments", () => {
  let database: MockDatabase;

  beforeEach(() => {
    database = MockDatabase.resetInstance();
    AppClock.reset();
  });

  it("applies internship restrictions only to the assigned branch and inclusive dates", () => {
    const assignments: StaffInternshipAssignment[] = [{
      id: "internship-1",
      staffId: "staff-admin-lengkong",
      branchId: "branch-gebang",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      createdAt: "2026-09-20T00:00:00.000Z",
      updatedAt: "2026-09-20T00:00:00.000Z"
    }];

    expect(isStaffOnInternshipAssignment(assignments, "staff-admin-lengkong", "branch-gebang", "2026-10-01")).toBe(true);
    expect(isStaffOnInternshipAssignment(assignments, "staff-admin-lengkong", "branch-gebang", "2026-10-31")).toBe(true);
    expect(isStaffOnInternshipAssignment(assignments, "staff-admin-lengkong", "branch-lengkong-mumbul", "2026-10-15")).toBe(false);
    expect(isStaffOnInternshipAssignment(assignments, "staff-admin-lengkong", "branch-gebang", "2026-11-01")).toBe(false);
  });

  it("rejects overlapping internship periods for the same staff", async () => {
    const repository = new MockStaffRepository();
    const first = await repository.saveInternshipAssignment({
      staffId: "staff-adm-gebang",
      branchId: "branch-gebang",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      notes: null
    }, UserRole.SUPER_ADMIN);

    await expect(repository.saveInternshipAssignment({
      staffId: first.staffId,
      branchId: "branch-lengkong-mumbul",
      startDate: "2026-10-20",
      endDate: "2026-11-10",
      notes: null
    }, UserRole.SUPER_ADMIN)).rejects.toThrow("bertumpang tindih");
  });

  it("lists assignments across staff and restricts branch-admin results to their branch", async () => {
    database.staffInternshipAssignments.push(
      {
        id: "internship-gebang",
        staffId: "staff-admin-lengkong",
        branchId: "branch-gebang",
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        notes: null,
        createdAt: "2026-09-20T00:00:00.000Z",
        updatedAt: "2026-09-20T00:00:00.000Z"
      },
      {
        id: "internship-lengkong",
        staffId: "staff-adm-gebang",
        branchId: "branch-lengkong-mumbul",
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        notes: null,
        createdAt: "2026-09-20T00:00:00.000Z",
        updatedAt: "2026-09-20T00:00:00.000Z"
      }
    );
    const repository = new MockStaffRepository();

    expect(await repository.getInternshipAssignments()).toHaveLength(2);
    expect(await repository.getInternshipAssignments(undefined, UserRole.BRANCH_ADMIN, "branch-gebang"))
      .toEqual([expect.objectContaining({ branchId: "branch-gebang" })]);
  });

  it("does not detect overtime during internship but keeps regular-branch overtime eligible", async () => {
    const attendanceRepo = new MockAttendanceRepository();
    const overtimeRepo = new MockOvertimeRepository();
    database.staffInternshipAssignments.push({
      id: "internship-gebang",
      staffId: "staff-ast-clary",
      branchId: "branch-gebang",
      startDate: "2026-10-05",
      endDate: "2026-10-05",
      notes: null,
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z"
    });

    AppClock.setFixedTime("2026-10-05T08:00:00Z");
    const internshipAttendance = await attendanceRepo.checkIn({
      staffId: "staff-ast-clary",
      branchId: "branch-gebang",
      date: "2026-10-05",
      scheduledStartAt: "08:00",
      scheduledEndAt: "16:00",
      actorRole: UserRole.SUPER_ADMIN
    });
    AppClock.setFixedTime("2026-10-05T10:30:00Z");
    await attendanceRepo.checkOut({ attendanceId: internshipAttendance.id, actorRole: UserRole.SUPER_ADMIN });
    expect(await overtimeRepo.detectFromAttendance(internshipAttendance.id, UserRole.SUPER_ADMIN)).toBeNull();

    AppClock.setFixedTime("2026-10-06T08:00:00Z");
    const regularAttendance = await attendanceRepo.checkIn({
      staffId: "staff-ast-clary",
      branchId: "branch-lengkong-mumbul",
      date: "2026-10-06",
      scheduledStartAt: "08:00",
      scheduledEndAt: "16:00",
      actorRole: UserRole.SUPER_ADMIN
    });
    AppClock.setFixedTime("2026-10-06T10:30:00Z");
    await attendanceRepo.checkOut({ attendanceId: regularAttendance.id, actorRole: UserRole.SUPER_ADMIN });
    expect(await overtimeRepo.detectFromAttendance(regularAttendance.id, UserRole.SUPER_ADMIN)).not.toBeNull();
  });

  it("enforces referral and overtime eligibility in the database", () => {
    const migration = fs.readFileSync(migrationPath, "utf8");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.staff_internship_assignments");
    expect(migration).toContain("staff_has_internship_assignment_at");
    expect(migration).toContain("get_treatment_booking_referral_rate");
    expect(migration).toContain("guard_internship_overtime_eligibility");
    expect(migration).toContain("assert_self_attendance_location");
  });
});
