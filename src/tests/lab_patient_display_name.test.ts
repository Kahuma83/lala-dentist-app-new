import { describe, expect, it } from "vitest";
import { getLabPatientDisplayName } from "../utils/labPatientDisplayName";

describe("getLabPatientDisplayName", () => {
  const treatment = { patientId: "patient-12345678", visitId: "visit-1" };

  it("uses the patient name when fullName is missing", () => {
    expect(getLabPatientDisplayName(treatment, {
      patients: [{ id: treatment.patientId, name: "Siti Aminah", fullName: "", medicalRecordNumber: "RM-1" }],
      visits: [{ id: treatment.visitId, patientId: treatment.patientId, bookingId: null }],
      bookings: [],
      queueItems: []
    })).toBe("Siti Aminah");
  });

  it("falls back to the booking or queue snapshot when the patient record is unavailable", () => {
    expect(getLabPatientDisplayName(treatment, {
      patients: [],
      visits: [{ id: treatment.visitId, patientId: treatment.patientId, bookingId: "booking-1" }],
      bookings: [{ id: "booking-1", patientNameSnapshot: "Siti dari booking" }],
      queueItems: [{ visitId: treatment.visitId, patientId: treatment.patientId, patientNameSnapshot: "Siti dari antrean" }]
    })).toBe("Siti dari booking");
  });

  it("uses the queue snapshot when there is no booking snapshot", () => {
    expect(getLabPatientDisplayName(treatment, {
      patients: [],
      visits: [{ id: treatment.visitId, patientId: treatment.patientId, bookingId: null }],
      bookings: [],
      queueItems: [{ visitId: treatment.visitId, patientId: treatment.patientId, patientNameSnapshot: "Siti dari antrean" }]
    })).toBe("Siti dari antrean");
  });

  it("uses a patient identifier instead of a generic placeholder when no name is available", () => {
    expect(getLabPatientDisplayName(treatment, {
      patients: [],
      visits: [],
      bookings: [],
      queueItems: []
    })).toBe("Nama belum tersedia (ID 12345678)");
  });
});
