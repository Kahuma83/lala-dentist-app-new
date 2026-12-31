import { beforeEach, describe, expect, it } from "vitest";
import { MockDatabase } from "../data/mockData";
import { MockTreatmentRepository } from "../repositories/mockRepositories";
import { InvoiceStatus, TreatmentJobStatus } from "../types/domain";
import {
  getAccrualPeriodUtcRange,
  getOperationalMonthUtcRange
} from "../utils/accrualPeriodFilter";

describe("treatments with paid invoices in a selected period", () => {
  beforeEach(() => {
    MockDatabase.resetInstance();
  });

  it("returns only completed treatments linked to invoices paid within Jakarta month bounds", async () => {
    const database = MockDatabase.getInstance();
    database.treatmentJobs = [
      {
        id: "job-march",
        visitId: "visit-march",
        patientId: "patient-1",
        branchId: "branch-1",
        doctorId: "doctor-1",
        serviceId: "service-1",
        status: TreatmentJobStatus.SELESAI,
        serviceNameSnapshot: "Pemeriksaan",
        doctorNameSnapshot: "Dokter",
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z"
      },
      {
        id: "job-february",
        visitId: "visit-february",
        patientId: "patient-1",
        branchId: "branch-1",
        doctorId: "doctor-1",
        serviceId: "service-1",
        status: TreatmentJobStatus.SELESAI,
        serviceNameSnapshot: "Pemeriksaan",
        doctorNameSnapshot: "Dokter",
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-15T00:00:00.000Z"
      },
      {
        id: "job-open-invoice",
        visitId: "visit-open",
        patientId: "patient-1",
        branchId: "branch-1",
        doctorId: "doctor-1",
        serviceId: "service-1",
        status: TreatmentJobStatus.SELESAI,
        serviceNameSnapshot: "Pemeriksaan",
        doctorNameSnapshot: "Dokter",
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z"
      },
      {
        id: "job-not-completed",
        visitId: "visit-in-progress",
        patientId: "patient-1",
        branchId: "branch-1",
        doctorId: "doctor-1",
        serviceId: "service-1",
        status: TreatmentJobStatus.DALAM_PROSES,
        serviceNameSnapshot: "Pemeriksaan",
        doctorNameSnapshot: "Dokter",
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z"
      }
    ];
    database.invoices = [
      {
        id: "invoice-march",
        visitId: "visit-march",
        patientId: "patient-1",
        branchId: "branch-1",
        totalAmount: 100000,
        discountAmount: 0,
        taxAmount: 0,
        netAmount: 100000,
        paidAmount: 100000,
        outstandingAmount: 0,
        status: InvoiceStatus.PAID,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-28T17:00:00.000Z"
      },
      {
        id: "invoice-february",
        visitId: "visit-february",
        patientId: "patient-1",
        branchId: "branch-1",
        totalAmount: 100000,
        discountAmount: 0,
        taxAmount: 0,
        netAmount: 100000,
        paidAmount: 100000,
        outstandingAmount: 0,
        status: InvoiceStatus.PAID,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-02-28T16:59:59.999Z"
      },
      {
        id: "invoice-open",
        visitId: "visit-open",
        patientId: "patient-1",
        branchId: "branch-1",
        totalAmount: 100000,
        discountAmount: 0,
        taxAmount: 0,
        netAmount: 100000,
        paidAmount: 50000,
        outstandingAmount: 50000,
        status: InvoiceStatus.PARTIALLY_PAID,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z"
      },
      {
        id: "invoice-in-progress",
        visitId: "visit-in-progress",
        patientId: "patient-1",
        branchId: "branch-1",
        totalAmount: 100000,
        discountAmount: 0,
        taxAmount: 0,
        netAmount: 100000,
        paidAmount: 100000,
        outstandingAmount: 0,
        status: InvoiceStatus.PAID,
        createdAt: "2026-02-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z"
      }
    ];
    database.invoiceItems = [
      { id: "item-march", invoiceId: "invoice-march", treatmentJobId: "job-march", descriptionSnapshot: "Pemeriksaan", unitPriceSnapshot: 100000, quantity: 1, amount: 100000, createdAt: "2026-02-01T00:00:00.000Z" },
      { id: "item-february", invoiceId: "invoice-february", treatmentJobId: "job-february", descriptionSnapshot: "Pemeriksaan", unitPriceSnapshot: 100000, quantity: 1, amount: 100000, createdAt: "2026-02-01T00:00:00.000Z" },
      { id: "item-open", invoiceId: "invoice-open", treatmentJobId: "job-open-invoice", descriptionSnapshot: "Pemeriksaan", unitPriceSnapshot: 100000, quantity: 1, amount: 100000, createdAt: "2026-02-01T00:00:00.000Z" },
      { id: "item-in-progress", invoiceId: "invoice-in-progress", treatmentJobId: "job-not-completed", descriptionSnapshot: "Pemeriksaan", unitPriceSnapshot: 100000, quantity: 1, amount: 100000, createdAt: "2026-02-01T00:00:00.000Z" }
    ];
    const range = getOperationalMonthUtcRange("2026-03");
    if (!range) throw new Error("Expected valid month range.");

    const treatments = await new MockTreatmentRepository()
      .listTreatmentsWithPaidInvoicesInPeriod(range.startInclusive, range.endExclusive);

    expect(treatments.map((treatment) => treatment.id)).toEqual(["job-march"]);

    const dayRange = getAccrualPeriodUtcRange("DAY", "2026-03-01");
    if (!dayRange) throw new Error("Expected valid day range.");
    const dailyTreatments = await new MockTreatmentRepository()
      .listTreatmentsWithPaidInvoicesInPeriod(dayRange.startInclusive, dayRange.endExclusive);

    expect(dailyTreatments.map((treatment) => treatment.id)).toEqual(["job-march"]);
  });
});
