import { beforeEach, describe, expect, it } from "vitest";
import { MockDatabase } from "../data/mockData";
import { MockLabRepository, MockTreatmentRepository, MockVisitRepository } from "../repositories/mockRepositories";
import { TreatmentJobStatus, UserRole, VisitType } from "../types/domain";
import { AppClock } from "../utils/clock";

describe("Doctor lab order requests", () => {
  beforeEach(() => {
    MockDatabase.resetInstance();
    AppClock.reset();
    AppClock.setFixedTime("2027-03-14T09:00:00.000Z");
  });

  async function createInProgressTreatment(serviceId: string) {
    const visit = await new MockVisitRepository().createVisit({
      patientId: "patient-1",
      branchId: "branch-gebang",
      visitType: VisitType.WALK_IN,
      bookingId: null,
      doctorId: "doc-syafira"
    });
    const treatmentRepo = new MockTreatmentRepository();
    const treatment = await treatmentRepo.createTreatmentJob({
      visitId: visit.id,
      serviceId,
      doctorId: "doc-syafira"
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    await treatmentRepo.startTreatmentJob(
      treatment.id,
      UserRole.DOCTOR,
      visit.branchId,
      "doc-syafira"
    );
    return { treatmentRepo, treatment };
  }

  it("records the request only for an assigned doctor and an eligible in-progress treatment", async () => {
    const { treatmentRepo, treatment } = await createInProgressTreatment("service-gipal-insertion");

    const requested = await treatmentRepo.requestTreatmentLabOrder(
      treatment.id,
      UserRole.DOCTOR,
      "branch-gebang",
      "doc-syafira"
    );

    expect(requested.status).toBe(TreatmentJobStatus.DALAM_PROSES);
    expect(requested.labRequestedAt).toBe("2027-03-14T09:00:00.000Z");
    expect(requested.labRequestedBy).toBe("doc-syafira");
  });

  it("lets a Doctor mark a treatment waiting before an Admin creates the lab order", async () => {
    const { treatmentRepo, treatment } = await createInProgressTreatment("service-gipal-insertion");
    const labRepo = new MockLabRepository();

    await expect(labRepo.createLabOrder({
      treatmentJobId: treatment.id,
      branchId: treatment.branchId,
      labName: "Lab Gigi"
    })).rejects.toThrow("setelah Dokter mengajukan");

    const requested = await treatmentRepo.requestTreatmentLabOrder(
      treatment.id,
      UserRole.DOCTOR,
      treatment.branchId,
      "doc-syafira"
    );
    const waiting = await treatmentRepo.markTreatmentWaitingForLab(
      requested.id,
      { finalPriceSnapshot: requested.priceSnapshot ?? 0, patientApprovalConfirmed: true },
      UserRole.DOCTOR,
      treatment.branchId,
      "doc-syafira"
    );
    expect(waiting.status).toBe(TreatmentJobStatus.MENUNGGU_LAB);

    const order = await labRepo.createLabOrder({
      treatmentJobId: treatment.id,
      branchId: treatment.branchId,
      labName: "Lab Gigi"
    });

    expect(order.treatmentJobId).toBe(treatment.id);
  });

  it("rejects requests from another doctor or for a service that is not lab-eligible", async () => {
    const assignedTreatment = await createInProgressTreatment("service-gipal-insertion");
    await expect(assignedTreatment.treatmentRepo.requestTreatmentLabOrder(
      assignedTreatment.treatment.id,
      UserRole.DOCTOR,
      "branch-gebang",
      "doc-other"
    )).rejects.toThrow("Dokter tidak ditugaskan");

    const unrelatedTreatment = await createInProgressTreatment("service-scaling");
    await expect(unrelatedTreatment.treatmentRepo.requestTreatmentLabOrder(
      unrelatedTreatment.treatment.id,
      UserRole.DOCTOR,
      "branch-gebang",
      "doc-syafira"
    )).rejects.toThrow("tidak memenuhi syarat");
  });
});
