import { beforeEach, describe, expect, it } from "vitest";
import { MockDatabase } from "../data/mockData";
import {
  AppClock,
  MockAttendanceRepository,
  MockOvertimeRepository
} from "../repositories/mockRepositories";
import { OvertimeStatus, UserRole } from "../types/domain";

describe("attendance check-out correction", () => {
  let attendanceRepo: MockAttendanceRepository;
  let overtimeRepo: MockOvertimeRepository;

  beforeEach(() => {
    MockDatabase.resetInstance();
    AppClock.reset();
    attendanceRepo = new MockAttendanceRepository();
    overtimeRepo = new MockOvertimeRepository();
  });

  async function createAttendanceWithDetectedOvertime() {
    AppClock.setFixedTime("2026-10-10T14:00:00.000Z");
    const attendance = await attendanceRepo.checkIn({
      staffId: "staff-adm-gebang",
      branchId: "branch-gebang",
      date: "2026-10-10",
      scheduledStartAt: "08:00",
      scheduledEndAt: "14:00",
      checkInTime: "2026-10-10T01:00:00.000Z"
    }, UserRole.BRANCH_ADMIN, "branch-gebang");
    await attendanceRepo.checkOut({
      attendanceId: attendance.id,
      checkOutTime: "2026-10-10T09:00:00.000Z",
      actorRole: UserRole.BRANCH_ADMIN,
      actorBranchId: "branch-gebang",
      actorId: "admin-user"
    }, UserRole.BRANCH_ADMIN, "branch-gebang");
    const overtime = await overtimeRepo.detectFromAttendance(
      attendance.id,
      UserRole.BRANCH_ADMIN,
      "branch-gebang"
    );
    if (!overtime) throw new Error("Test setup did not create an overtime record.");
    return { attendance, overtime };
  }

  it("requests and approves a corrected checkout, then recalculates detected overtime", async () => {
    const { attendance, overtime } = await createAttendanceWithDetectedOvertime();
    expect(overtime.overtimeMinutes).toBe(120);

    const request = await attendanceRepo.requestCheckOutCorrection({
      attendanceId: attendance.id,
      checkOutAt: "2026-10-10T13:11:00.000Z",
      reason: "Pulang tercatat terlalu awal karena tugas mendesak"
    }, UserRole.BRANCH_ADMIN, "staff-adm-gebang");
    expect(request.checkOutCorrectionStatus).toBe("PENDING");
    expect(request.checkOutCorrectionRequestedCheckOutAt).toBe("2026-10-10T13:11:00.000Z");

    await expect(
      overtimeRepo.submit(overtime.id, UserRole.BRANCH_ADMIN, "branch-gebang")
    ).rejects.toThrow("koreksi jam pulang masih menunggu persetujuan");

    const approved = await attendanceRepo.approveCheckOutCorrection({
      attendanceId: attendance.id,
      checkOutAt: "2026-10-10T13:11:00.000Z",
      notes: "Dikonfirmasi oleh Super Admin",
      actorRole: UserRole.SUPER_ADMIN,
      actorId: "super-admin-user"
    });
    const updatedOvertime = await overtimeRepo.getByAttendanceId(attendance.id);

    expect(approved.actualCheckOutAt).toBe("2026-10-10T13:11:00.000Z");
    expect(approved.checkOutCorrectionPreviousAt).toBe("2026-10-10T09:00:00.000Z");
    expect(updatedOvertime?.status).toBe(OvertimeStatus.DETECTED);
    expect(updatedOvertime?.actualEndAt).toBe("20:11");
    expect(updatedOvertime?.overtimeMinutes).toBe(371);
  });

  it("blocks correction after overtime has been submitted", async () => {
    const { attendance, overtime } = await createAttendanceWithDetectedOvertime();
    await overtimeRepo.submit(overtime.id, UserRole.BRANCH_ADMIN, "branch-gebang");

    await expect(attendanceRepo.requestCheckOutCorrection({
      attendanceId: attendance.id,
      checkOutAt: "2026-10-10T13:11:00.000Z",
      reason: "Pulang tercatat terlalu awal karena tugas mendesak"
    }, UserRole.BRANCH_ADMIN, "staff-adm-gebang")).rejects.toThrow(
      "setelah lembur diajukan atau diproses"
    );
  });

  it("removes a detected overtime record when the approved checkout no longer exceeds the shift", async () => {
    const { attendance } = await createAttendanceWithDetectedOvertime();
    await attendanceRepo.requestCheckOutCorrection({
      attendanceId: attendance.id,
      checkOutAt: "2026-10-10T06:55:00.000Z",
      reason: "Jam pulang sebenarnya sebelum jadwal berakhir"
    }, UserRole.BRANCH_ADMIN, "staff-adm-gebang");
    await attendanceRepo.approveCheckOutCorrection({
      attendanceId: attendance.id,
      checkOutAt: "2026-10-10T06:55:00.000Z",
      actorRole: UserRole.SUPER_ADMIN,
      actorId: "super-admin-user"
    });

    expect(await overtimeRepo.getByAttendanceId(attendance.id)).toBeNull();
  });
});
