import { beforeEach, describe, expect, it } from "vitest";
import { MockDatabase } from "../data/mockData";
import {
  AppClock,
  MockAttendanceRepository,
  MockOvertimeRepository
} from "../repositories/mockRepositories";
import { OvertimeStatus, UserRole } from "../types/domain";

describe("attendance scheduled end correction", () => {
  let attendanceRepo: MockAttendanceRepository;
  let overtimeRepo: MockOvertimeRepository;

  beforeEach(() => {
    MockDatabase.resetInstance();
    AppClock.reset();
    attendanceRepo = new MockAttendanceRepository();
    overtimeRepo = new MockOvertimeRepository();
  });

  async function createAttendanceWithCheckout() {
    AppClock.setFixedTime("2026-10-10T14:00:00.000Z");
    const attendance = await attendanceRepo.checkIn({
      staffId: "staff-adm-gebang",
      branchId: "branch-gebang",
      date: "2026-10-10",
      scheduledStartAt: "08:00",
      scheduledEndAt: "17:00",
      checkInTime: "2026-10-10T01:00:00.000Z"
    }, UserRole.BRANCH_ADMIN, "branch-gebang");
    await attendanceRepo.checkOut({
      attendanceId: attendance.id,
      checkOutTime: "2026-10-10T12:15:00.000Z",
      actorRole: UserRole.BRANCH_ADMIN,
      actorBranchId: "branch-gebang",
      actorId: "admin-user"
    }, UserRole.BRANCH_ADMIN, "branch-gebang");
    return attendance;
  }

  async function createAttendanceWithDetectedOvertime() {
    const attendance = await createAttendanceWithCheckout();
    const overtime = await overtimeRepo.detectFromAttendance(
      attendance.id,
      UserRole.BRANCH_ADMIN,
      "branch-gebang"
    );
    if (!overtime) throw new Error("Test setup did not create an overtime record.");
    return { attendance, overtime };
  }

  it("corrects the historical schedule snapshot and recalculates detected overtime", async () => {
    const { attendance, overtime } = await createAttendanceWithDetectedOvertime();
    expect(overtime.overtimeMinutes).toBe(135);

    const corrected = await attendanceRepo.correctScheduledEndTime({
      attendanceId: attendance.id,
      scheduledEndAt: "19:00",
      reason: "Jadwal Lengkong seharusnya selesai pukul 19:00, bukan 17:00.",
      actorRole: UserRole.SUPER_ADMIN,
      actorId: "super-admin-user"
    });
    const updatedOvertime = await overtimeRepo.getByAttendanceId(attendance.id);

    expect(corrected.scheduledEndAt).toBe("19:00");
    expect(corrected.actualCheckOutAt).toBe("2026-10-10T12:15:00.000Z");
    expect(updatedOvertime?.scheduledEndAt).toBe("19:00");
    expect(updatedOvertime?.actualEndAt).toBe(overtime.actualEndAt);
    expect(updatedOvertime?.overtimeMinutes).toBe(15);
    expect(updatedOvertime?.status).toBe(OvertimeStatus.DETECTED);
  });

  it("detects overtime after correction when no record exists yet", async () => {
    const attendance = await createAttendanceWithCheckout();
    expect(await overtimeRepo.getByAttendanceId(attendance.id)).toBeNull();

    await attendanceRepo.correctScheduledEndTime({
      attendanceId: attendance.id,
      scheduledEndAt: "19:00",
      reason: "Jadwal Lengkong seharusnya selesai pukul 19:00, bukan 17:00.",
      actorRole: UserRole.SUPER_ADMIN,
      actorId: "super-admin-user"
    });

    const overtime = await overtimeRepo.getByAttendanceId(attendance.id);
    expect(overtime?.scheduledEndAt).toBe("19:00");
    expect(overtime?.overtimeMinutes).toBe(15);
    expect(overtime?.status).toBe(OvertimeStatus.DETECTED);
  });

  it("removes a detected overtime record when the corrected schedule ends after checkout", async () => {
    const { attendance } = await createAttendanceWithDetectedOvertime();

    await attendanceRepo.correctScheduledEndTime({
      attendanceId: attendance.id,
      scheduledEndAt: "20:00",
      reason: "Jadwal selesai yang benar adalah pukul 20:00.",
      actorRole: UserRole.SUPER_ADMIN
    });

    expect(await overtimeRepo.getByAttendanceId(attendance.id)).toBeNull();
  });

  it("rejects non-super-admin corrections and blocks submitted overtime", async () => {
    const { attendance, overtime } = await createAttendanceWithDetectedOvertime();

    await expect(attendanceRepo.correctScheduledEndTime({
      attendanceId: attendance.id,
      scheduledEndAt: "19:00",
      reason: "Jadwal selesai yang benar adalah pukul 19:00.",
      actorRole: UserRole.BRANCH_ADMIN
    })).rejects.toThrow("Hanya Super Admin");

    await overtimeRepo.submit(overtime.id, UserRole.BRANCH_ADMIN, "branch-gebang");
    await expect(attendanceRepo.correctScheduledEndTime({
      attendanceId: attendance.id,
      scheduledEndAt: "19:00",
      reason: "Jadwal selesai yang benar adalah pukul 19:00.",
      actorRole: UserRole.SUPER_ADMIN
    })).rejects.toThrow("setelah lembur diajukan atau diproses");
  });
});
