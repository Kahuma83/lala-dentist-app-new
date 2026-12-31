import { describe, expect, it } from "vitest";
import { TreatmentJobStatus } from "../types/domain";
import {
  isLabOrderCandidateService,
  isLateLabOrderCorrectionCandidate,
  isLabOrderResolved,
  isPendingLabOrderTreatment
} from "../utils/labOrderEligibility";

describe("isLabOrderCandidateService", () => {
  it("allows branch admins to select prosthodontic and denture treatments", () => {
    expect(isLabOrderCandidateService({
      name: "Insersi GIPAL / Crown PFM",
      category: "PROSTHODONTIC"
    })).toBe(true);
    expect(isLabOrderCandidateService({
      name: "Gigi Tiruan Lepasan",
      category: "TREATMENT"
    })).toBe(true);
  });

  it("always requires lab for Cetak GIPAL even when its service category is generic", () => {
    expect(isLabOrderCandidateService({
      name: "CETAK GIPAL",
      category: "TREATMENT"
    })).toBe(true);
  });

  it("keeps unrelated services out of the lab order picker unless explicitly flagged", () => {
    expect(isLabOrderCandidateService({
      name: "Scaling Gigi",
      category: "PREVENTIVE"
    })).toBe(false);
    expect(isLabOrderCandidateService({
      name: "Perawatan Khusus",
      category: "OTHER",
      requiresLab: true
    })).toBe(true);
  });

  it("shows only requested, eligible treatments without an active order in the matching branch", () => {
    const treatment = {
      branchId: "branch-1",
      labRequestedAt: "2027-03-14T09:00:00.000Z",
      serviceId: "service-gipal",
      status: TreatmentJobStatus.MENUNGGU_LAB
    };
    const service = { name: "Insersi GIPAL", category: "PROSTHODONTIC" };

    expect(isPendingLabOrderTreatment(
      { ...treatment, labRequestedAt: null },
      service,
      false,
      "branch-1"
    )).toBe(false);
    expect(isPendingLabOrderTreatment(treatment, service, false, "branch-1")).toBe(true);
    expect(isPendingLabOrderTreatment(treatment, service, true, "branch-1")).toBe(false);
    expect(isPendingLabOrderTreatment(treatment, service, false, "branch-2")).toBe(false);
    expect(isPendingLabOrderTreatment(
      { ...treatment, status: TreatmentJobStatus.DALAM_PROSES },
      service,
      false,
      "branch-1"
    )).toBe(false);
    expect(isPendingLabOrderTreatment(
      { ...treatment, status: TreatmentJobStatus.DIBATALKAN },
      service,
      false,
      "branch-1"
    )).toBe(false);
    expect(isPendingLabOrderTreatment(
      { ...treatment, status: TreatmentJobStatus.SELESAI },
      service,
      false,
      "branch-1"
    )).toBe(false);
  });
});

describe("isLateLabOrderCorrectionCandidate", () => {
  const service = { name: "Insersi GIPAL", category: "PROSTHODONTIC" };

  it("allows completed eligible treatments with no lab order in the selected branch", () => {
    expect(isLateLabOrderCorrectionCandidate({
      branchId: "branch-1",
      status: TreatmentJobStatus.SELESAI
    }, service, false, "branch-1")).toBe(true);
    expect(isLateLabOrderCorrectionCandidate({
      branchId: "branch-1",
      status: TreatmentJobStatus.DISERAHKAN
    }, service, false, "branch-1")).toBe(true);
  });

  it("rejects active treatments, unrelated services, existing orders, and other branches", () => {
    const treatment = { branchId: "branch-1", status: TreatmentJobStatus.SELESAI };

    expect(isLateLabOrderCorrectionCandidate(
      { ...treatment, status: TreatmentJobStatus.DALAM_PROSES }, service, false, "branch-1"
    )).toBe(false);
    expect(isLateLabOrderCorrectionCandidate(
      treatment, { name: "Scaling", category: "PREVENTIVE" }, false, "branch-1"
    )).toBe(false);
    expect(isLateLabOrderCorrectionCandidate(treatment, service, true, "branch-1")).toBe(false);
    expect(isLateLabOrderCorrectionCandidate(treatment, service, false, "branch-2")).toBe(false);
  });
});

describe("isLabOrderResolved", () => {
  it("archives received orders only after the lab invoice and treatment are closed", () => {
    expect(isLabOrderResolved({
      status: "RECEIVED",
      invoiceReceivedAt: "2026-12-22T02:00:00.000Z"
    }, TreatmentJobStatus.SELESAI)).toBe(true);
    expect(isLabOrderResolved({
      status: "RECEIVED",
      invoiceReceivedAt: "2026-12-22T02:00:00.000Z"
    }, TreatmentJobStatus.DISERAHKAN)).toBe(true);
  });

  it("keeps orders active while the lab invoice, patient invoice, or clinical treatment is still pending", () => {
    expect(isLabOrderResolved({
      status: "RECEIVED",
      invoiceReceivedAt: null
    }, TreatmentJobStatus.SELESAI)).toBe(false);
    expect(isLabOrderResolved({
      status: "RECEIVED",
      invoiceReceivedAt: "2026-12-22T02:00:00.000Z"
    }, TreatmentJobStatus.MENUNGGU_LAB)).toBe(false);
    expect(isLabOrderResolved({
      status: "RECEIVED",
      invoiceReceivedAt: "2026-12-22T02:00:00.000Z"
    }, TreatmentJobStatus.SELESAI, 500000)).toBe(false);
    expect(isLabOrderResolved({
      status: "IN_PROGRESS",
      invoiceReceivedAt: null
    }, TreatmentJobStatus.SELESAI)).toBe(false);
  });

  it("archives a received GIPAL print order after its linked insertion is completed", () => {
    const receivedOrder = {
      status: "RECEIVED" as const,
      invoiceReceivedAt: "2026-12-22T02:00:00.000Z"
    };

    expect(isLabOrderResolved(
      receivedOrder,
      TreatmentJobStatus.MENUNGGU_LAB,
      0,
      true
    )).toBe(true);
    expect(isLabOrderResolved(
      receivedOrder,
      TreatmentJobStatus.MENUNGGU_LAB,
      500000,
      true
    )).toBe(false);
    expect(isLabOrderResolved(
      { ...receivedOrder, invoiceReceivedAt: null },
      TreatmentJobStatus.MENUNGGU_LAB,
      0,
      true
    )).toBe(false);
  });

  it("archives cancelled orders only when no patient balance remains", () => {
    expect(isLabOrderResolved({
      status: "CANCELLED",
      invoiceReceivedAt: null
    })).toBe(true);
    expect(isLabOrderResolved({
      status: "CANCELLED",
      invoiceReceivedAt: null
    }, TreatmentJobStatus.DIBATALKAN, 100000)).toBe(false);
  });
});
