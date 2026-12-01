import { Booking, PatientProfile, PatientVisit, QueueItem, TreatmentJob } from "../types/domain";

type LabPatientNameSources = {
  patients: Array<Pick<PatientProfile, "id" | "name" | "fullName" | "medicalRecordNumber">>;
  visits: Array<Pick<PatientVisit, "id" | "patientId" | "bookingId">>;
  bookings: Array<Pick<Booking, "id" | "patientNameSnapshot">>;
  queueItems: Array<Pick<QueueItem, "visitId" | "patientId" | "patientNameSnapshot">>;
};

const firstAvailableName = (...values: Array<string | null | undefined>) =>
  values.find((value) => typeof value === "string" && value.trim().length > 0)?.trim();

export function getLabPatientDisplayName(
  treatment: Pick<TreatmentJob, "patientId" | "visitId">,
  sources: LabPatientNameSources
): string {
  const visit = sources.visits.find((item) => item.id === treatment.visitId);
  const patientId = treatment.patientId || visit?.patientId || "";
  const patient = sources.patients.find((item) => item.id === patientId);
  const booking = visit?.bookingId
    ? sources.bookings.find((item) => item.id === visit.bookingId)
    : undefined;
  const queueItem = sources.queueItems.find((item) =>
    item.visitId === treatment.visitId && item.patientId === patientId
  );

  const patientName = firstAvailableName(
    patient?.fullName,
    patient?.name,
    booking?.patientNameSnapshot,
    queueItem?.patientNameSnapshot
  );
  if (patientName) return patientName;

  const identifier = patient?.medicalRecordNumber?.trim()
    ? `RM ${patient.medicalRecordNumber.trim()}`
    : `ID ${patientId.slice(-8) || "tidak diketahui"}`;
  return `Nama belum tersedia (${identifier})`;
}
