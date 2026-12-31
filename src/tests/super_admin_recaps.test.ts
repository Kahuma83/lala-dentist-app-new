import { describe, expect, it } from "vitest";
import {
  aggregateRecipientCompensation,
  getRecapMonthRange,
  getRecapPageRows,
  rankReferralPatients,
  parseReferralAccrualSourceId,
  RECAP_ROWS_PER_PAGE,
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

  it("limits recap tables to 50 rows per page", () => {
    const rows = Array.from({ length: 123 }, (_, index) => index);
    expect(RECAP_ROWS_PER_PAGE).toBe(50);
    expect(getRecapPageRows(rows, 1)).toHaveLength(50);
    expect(getRecapPageRows(rows, 2)).toEqual(rows.slice(50, 100));
    expect(getRecapPageRows(rows, 3)).toEqual(rows.slice(100));
    expect(getRecapPageRows(rows, 4)).toEqual([]);
  });

  it("resolves legacy and treatment-specific referral accrual source IDs", () => {
    const visitId = "11111111-1111-4111-8111-111111111111";
    const treatmentId = "22222222-2222-4222-8222-222222222222";
    expect(parseReferralAccrualSourceId(`referral:visit:${visitId}`)).toEqual({
      visitId,
      treatmentId: null
    });
    expect(parseReferralAccrualSourceId(`referral:visit:${visitId}:treatment:${treatmentId}`)).toEqual({
      visitId,
      treatmentId
    });
    expect(parseReferralAccrualSourceId("referral:visit:invalid")).toBeNull();
  });

  it("aggregates incentive totals and detail counts per recipient", () => {
    expect(aggregateRecipientCompensation([
      { recipientId: "doctor-1", recipientName: "Dr. Rani", position: "Dokter", branchName: "Cabang A", amount: 14000 },
      { recipientId: "staff-1", recipientName: "Marsa", position: "Asisten", branchName: "Cabang A", amount: 3000 },
      { recipientId: "doctor-1", recipientName: "Dr. Rani", position: "Dokter", branchName: "Cabang B", amount: 28000 }
    ])).toEqual([
      {
        recipientId: "doctor-1",
        recipientName: "Dr. Rani",
        position: "Dokter",
        branchNames: ["Cabang A", "Cabang B"],
        itemCount: 2,
        totalAmount: 42000
      },
      {
        recipientId: "staff-1",
        recipientName: "Marsa",
        position: "Asisten",
        branchNames: ["Cabang A"],
        itemCount: 1,
        totalAmount: 3000
      }
    ]);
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
