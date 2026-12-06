import { describe, expect, it } from "vitest";
import {
  getRecapMonthRange,
  rankReferralPatients,
  ReferralRecapStaff,
  ReferralRecapBooking
} from "../utils/superAdminRecaps";
import { PatientVisitAnalyticsRecord, StaffPosition, VisitStatus } from "../types/domain";

describe("Super Admin recap helpers", () => {
  it("builds an inclusive Jakarta month range", () => {
    expect(getRecapMonthRange("2026-02", "2026-03")).toEqual({
      startInclusive: "2026-01-31T17:00:00.000Z",
      endExclusive: "2026-03-31T17:00:00.000Z"
    });
    expect(getRecapMonthRange("2026-04", "2026-03")).toBeNull();
  });

  it("ranks unique referred patients and filters new versus returning patients", () => {
    const staff: ReferralRecapStaff[] = [
      { id: "admin-1", name: "Rani", position: StaffPosition.BRANCH_ADMIN },
      { id: "assistant-1", name: "Khalisa", position: StaffPosition.ASSISTANT },
      { id: "doctor-1", name: "Dr. Dewi", position: StaffPosition.DOCTOR }
    ];
    const bookings: ReferralRecapBooking[] = [
      { patientId: "new-1", referringStaffId: "admin-1", createdAt: "2026-03-10T02:00:00.000Z" },
      { patientId: "new-1", referringStaffId: "admin-1", createdAt: "2026-03-11T02:00:00.000Z" },
      { patientId: "returning-1", referringStaffId: "admin-1", createdAt: "2026-03-12T02:00:00.000Z" },
      { patientId: "new-2", referringStaffId: "assistant-1", createdAt: "2026-03-13T02:00:00.000Z" },
      { patientId: "unassigned", referringStaffId: null, createdAt: "2026-03-14T02:00:00.000Z" },
      { patientId: "doctor-patient", referringStaffId: "doctor-1", createdAt: "2026-03-15T02:00:00.000Z" }
    ];
    const visits: PatientVisitAnalyticsRecord[] = [
      { patientId: "returning-1", branchId: "branch-1", visitDateTime: "2026-02-01T04:00:00.000Z", visitStatus: VisitStatus.COMPLETED },
      { patientId: "new-1", branchId: "branch-1", visitDateTime: "2026-03-20T04:00:00.000Z", visitStatus: VisitStatus.COMPLETED }
    ];

    expect(rankReferralPatients(bookings, staff, visits, "ALL")).toEqual([
      { key: "admin-1", staffId: "admin-1", name: "Rani", position: StaffPosition.BRANCH_ADMIN, patientCount: 2 },
      { key: "assistant-1", staffId: "assistant-1", name: "Khalisa", position: StaffPosition.ASSISTANT, patientCount: 1 }
    ]);
    expect(rankReferralPatients(bookings, staff, visits, "NEW").map(({ name, patientCount }) => [name, patientCount]))
      .toEqual([["Khalisa", 1], ["Rani", 1]]);
    expect(rankReferralPatients(bookings, staff, visits, "RETURNING").map(({ name, patientCount }) => [name, patientCount]))
      .toEqual([["Rani", 1]]);
  });
});
