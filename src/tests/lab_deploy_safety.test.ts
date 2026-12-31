import { beforeEach, describe, expect, it } from "vitest";
import { MockDatabase } from "../data/mockData";
import { MockLabRepository, MockTreatmentRepository, MockVisitRepository } from "../repositories/mockRepositories";
import { AccountingPostingService } from "../services/accountingPostingService";
import {
  InvoiceStatus,
  JournalSourceType,
  JournalStatus,
  PaymentMethod,
  TreatmentJobStatus,
  UserRole,
  VisitType
} from "../types/domain";
import { AppClock } from "../utils/clock";

describe("Lab deployment safety", () => {
  beforeEach(() => {
    MockDatabase.resetInstance();
    AppClock.reset();
    AppClock.setFixedTime("2027-03-13T09:00:00.000Z");
  });

  it("does not let completion change a treatment price already billed to the patient", async () => {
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
      serviceId: "service-scaling",
      doctorId: "doc-syafira",
      priceSnapshot: 600000
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.status = TreatmentJobStatus.MENUNGGU_LAB;
    storedTreatment.startedAt = AppClock.nowISO();
    const now = AppClock.nowISO();

    db.labOrders.push({
      id: "lab-order-price-lock",
      treatmentJobId: treatment.id,
      branchId: visit.branchId,
      labName: "Laboratorium Gigi",
      status: "RECEIVED",
      invoiceReceivedAt: now,
      invoiceAmount: 100000,
      createdAt: now,
      updatedAt: now
    });
    db.invoices.push({
      id: "invoice-price-lock",
      visitId: visit.id,
      patientId: visit.patientId,
      branchId: visit.branchId,
      totalAmount: 600000,
      discountAmount: 0,
      taxAmount: 0,
      netAmount: 600000,
      paidAmount: 0,
      outstandingAmount: 600000,
      status: InvoiceStatus.OPEN,
      createdAt: now,
      updatedAt: now
    });
    db.invoiceItems.push({
      id: "invoice-item-price-lock",
      invoiceId: "invoice-price-lock",
      treatmentJobId: treatment.id,
      descriptionSnapshot: "Gigi tiruan",
      unitPriceSnapshot: 600000,
      quantity: 1,
      amount: 600000,
      createdAt: now
    });

    await expect(treatmentRepo.completeTreatmentJob(
      treatment.id,
      UserRole.DOCTOR,
      visit.branchId,
      "doc-syafira",
      undefined,
      { finalPriceSnapshot: 700000, patientApprovalConfirmed: true }
    )).rejects.toThrow("Harga final tidak boleh berbeda dari invoice aktif");

    expect(storedTreatment.status).toBe(TreatmentJobStatus.MENUNGGU_LAB);
    expect(storedTreatment.priceSnapshot).toBe(600000);
  });

  it("requires Cetak GIPAL to go through the lab before doctor completion", async () => {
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
      serviceId: "service-scaling",
      doctorId: "doc-syafira"
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.serviceNameSnapshot = "CETAK GIPAL";
    storedTreatment.status = TreatmentJobStatus.DALAM_PROSES;
    storedTreatment.startedAt = AppClock.nowISO();

    await expect(treatmentRepo.completeTreatmentJob(
      treatment.id,
      UserRole.DOCTOR,
      visit.branchId,
      "doc-syafira"
    )).rejects.toThrow("Cetak GIPAL wajib menunggu hasil laboratorium");
    expect(storedTreatment.status).toBe(TreatmentJobStatus.DALAM_PROSES);

    const now = AppClock.nowISO();
    storedTreatment.status = TreatmentJobStatus.MENUNGGU_LAB;
    db.labOrders.push({
      id: "gipal-print-lab-order",
      treatmentJobId: treatment.id,
      branchId: visit.branchId,
      labName: "Laboratorium Gigi",
      status: "RECEIVED",
      invoiceReceivedAt: now,
      invoiceAmount: 100000,
      createdAt: now,
      updatedAt: now
    });

    const completed = await treatmentRepo.completeTreatmentJob(
      treatment.id,
      UserRole.DOCTOR,
      visit.branchId,
      "doc-syafira"
    );
    expect(completed.status).toBe(TreatmentJobStatus.SELESAI);
  });

  it("allows completion at the price already billed to the patient", async () => {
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
      serviceId: "service-scaling",
      doctorId: "doc-syafira",
      priceSnapshot: 600000
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.status = TreatmentJobStatus.MENUNGGU_LAB;
    storedTreatment.startedAt = AppClock.nowISO();
    const now = AppClock.nowISO();

    db.labOrders.push({
      id: "lab-order-price-match",
      treatmentJobId: treatment.id,
      branchId: visit.branchId,
      labName: "Laboratorium Gigi",
      status: "RECEIVED",
      invoiceReceivedAt: now,
      invoiceAmount: 100000,
      createdAt: now,
      updatedAt: now
    });
    db.invoices.push({
      id: "invoice-price-match",
      visitId: visit.id,
      patientId: visit.patientId,
      branchId: visit.branchId,
      totalAmount: 600000,
      discountAmount: 0,
      taxAmount: 0,
      netAmount: 600000,
      paidAmount: 0,
      outstandingAmount: 600000,
      status: InvoiceStatus.OPEN,
      createdAt: now,
      updatedAt: now
    });
    db.invoiceItems.push({
      id: "invoice-item-price-match",
      invoiceId: "invoice-price-match",
      treatmentJobId: treatment.id,
      descriptionSnapshot: "Gigi tiruan",
      unitPriceSnapshot: 600000,
      quantity: 1,
      amount: 600000,
      createdAt: now
    });

    const completed = await treatmentRepo.completeTreatmentJob(
      treatment.id,
      UserRole.DOCTOR,
      visit.branchId,
      "doc-syafira",
      undefined,
      { finalPriceSnapshot: 600000, patientApprovalConfirmed: true }
    );

    expect(completed.status).toBe(TreatmentJobStatus.SELESAI);
    expect(completed.priceSnapshot).toBe(600000);
  });

  it("records a late lab order without changing the completed treatment", async () => {
    const visit = await new MockVisitRepository().createVisit({
      patientId: "patient-1",
      branchId: "branch-gebang",
      visitType: VisitType.WALK_IN,
      bookingId: null,
      doctorId: "doc-syafira"
    });
    const treatment = await new MockTreatmentRepository().createTreatmentJob({
      visitId: visit.id,
      serviceId: "service-gipal-insertion",
      doctorId: "doc-syafira",
      priceSnapshot: 1200000
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.status = TreatmentJobStatus.SELESAI;
    storedTreatment.completedAt = AppClock.nowISO();
    const originalCompletedAt = storedTreatment.completedAt;
    const originalLabRequestedAt = storedTreatment.labRequestedAt;

    const order = await new MockLabRepository().createLateLabOrder({
      treatmentJobId: treatment.id,
      labName: "Laboratorium Gigi",
      receivedDate: "2027-03-13",
      invoiceNumber: "LAB-001",
      invoiceDate: "2027-03-13",
      invoiceAmount: 300000,
      reason: "Order terlewat saat tindakan selesai"
    });

    expect(order.status).toBe("RECEIVED");
    expect(order.invoiceAmount).toBe(300000);
    expect(order.lateCorrectionReason).toBe("Order terlewat saat tindakan selesai");
    expect(storedTreatment.status).toBe(TreatmentJobStatus.SELESAI);
    expect(storedTreatment.completedAt).toBe(originalCompletedAt);
    expect(storedTreatment.labRequestedAt).toBe(originalLabRequestedAt);
    await expect(new MockLabRepository().createLateLabOrder({
      treatmentJobId: treatment.id,
      labName: "Laboratorium Gigi",
      receivedDate: "2027-03-13",
      invoiceNumber: "LAB-001",
      invoiceDate: "2027-03-13",
      invoiceAmount: 300000,
      reason: "Duplikasi koreksi order"
    })).rejects.toThrow("sudah memiliki order");
  });

  it("corrects a late-result treatment price without changing the recorded payment", async () => {
    const visit = await new MockVisitRepository().createVisit({
      patientId: "patient-1",
      branchId: "branch-gebang",
      visitType: VisitType.WALK_IN,
      bookingId: null,
      doctorId: "doc-syafira"
    });
    const treatment = await new MockTreatmentRepository().createTreatmentJob({
      visitId: visit.id,
      serviceId: "service-gipal-insertion",
      doctorId: "doc-syafira",
      priceSnapshot: 84_000
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.status = TreatmentJobStatus.SELESAI;
    storedTreatment.completedAt = AppClock.nowISO();
    const invoice = {
      id: "invoice-late-price",
      invoiceNumber: "INV-LATE-PRICE",
      visitId: visit.id,
      patientId: visit.patientId,
      branchId: visit.branchId,
      totalAmount: 84_000,
      discountAmount: 0,
      taxAmount: 0,
      netAmount: 84_000,
      paidAmount: 42_000,
      outstandingAmount: 42_000,
      status: InvoiceStatus.PARTIALLY_PAID,
      createdAt: AppClock.nowISO(),
      updatedAt: AppClock.nowISO()
    };
    const invoiceItem = {
      id: "invoice-item-late-price",
      invoiceId: "invoice-late-price",
      treatmentJobId: treatment.id,
      descriptionSnapshot: "Gigi tiruan",
      unitPriceSnapshot: 84_000,
      quantity: 1,
      amount: 84_000,
      createdAt: AppClock.nowISO()
    };
    db.invoices.push(invoice);
    db.invoiceItems.push(invoiceItem);
    db.payments.push({
      id: "payment-late-price",
      invoiceId: "invoice-late-price",
      branchId: visit.branchId,
      amount: 42_000,
      paymentMethod: PaymentMethod.CASH,
      transactionDateTime: AppClock.nowISO(),
      staffId: "staff-adm-gebang",
      status: "SUCCESS",
      createdAt: AppClock.nowISO(),
      updatedAt: AppClock.nowISO()
    });
    db.accruals.push({
      id: "accrual-late-price-assistant",
      staffId: "staff-assistant-late-price",
      branchId: visit.branchId,
      ruleIdSnapshot: "assistant-late-price",
      ruleTypeSnapshot: "PERCENTAGE",
      valueSnapshot: 5,
      baseAmountSnapshot: 84_000,
      amount: 4_200,
      sourceId: treatment.id,
      accruedAt: AppClock.nowISO()
    });
    const order = await new MockLabRepository().createLateLabOrder({
      treatmentJobId: treatment.id,
      labName: "Laboratorium Gigi",
      receivedDate: "2027-03-13",
      invoiceNumber: "LAB-PRICE-001",
      invoiceDate: "2027-03-13",
      invoiceAmount: 30_000,
      reason: "Order terlewat saat tindakan selesai"
    });

    const result = await new MockLabRepository().adjustLateLabOrderInvoice(
      order.id,
      126_000,
      "Harga tindakan disesuaikan"
    );

    expect(result.status).toBe(InvoiceStatus.PARTIALLY_PAID);
    expect(result.paidAmount).toBe(42_000);
    expect(result.outstandingAmount).toBe(84_000);
    expect(invoice.paidAmount).toBe(42_000);
    expect(invoice.outstandingAmount).toBe(84_000);
    expect(invoiceItem.amount).toBe(126_000);
    expect(db.accruals.some((accrual) => accrual.sourceId === treatment.id)).toBe(false);
    const invoicePayments = db.payments.filter((payment) => payment.invoiceId === invoice.id);
    expect(invoicePayments).toHaveLength(1);
    expect(invoicePayments[0]?.amount).toBe(42_000);
    await expect(new MockLabRepository().adjustLateLabOrderInvoice(
      order.id,
      127_000,
      "Harga tindakan berubah lagi"
    )).rejects.toThrow("sudah pernah dicatat");
  });

  it("corrects patient price on a pending lab order without changing lab status or cost", async () => {
    const visit = await new MockVisitRepository().createVisit({
      patientId: "patient-1",
      branchId: "branch-gebang",
      visitType: VisitType.WALK_IN,
      bookingId: null,
      doctorId: "doc-syafira"
    });
    const treatment = await new MockTreatmentRepository().createTreatmentJob({
      visitId: visit.id,
      serviceId: "service-gipal-insertion",
      doctorId: "doc-syafira",
      priceSnapshot: 600_000
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.status = TreatmentJobStatus.SELESAI;
    storedTreatment.completedAt = AppClock.nowISO();
    const invoice = {
      id: "invoice-pending-lab-price",
      invoiceNumber: "INV-PENDING-LAB-PRICE",
      visitId: visit.id,
      patientId: visit.patientId,
      branchId: visit.branchId,
      totalAmount: 600_000,
      discountAmount: 0,
      taxAmount: 0,
      netAmount: 600_000,
      paidAmount: 600_000,
      outstandingAmount: 0,
      status: InvoiceStatus.PAID,
      createdAt: AppClock.nowISO(),
      updatedAt: AppClock.nowISO()
    };
    const invoiceItem = {
      id: "invoice-item-pending-lab-price",
      invoiceId: invoice.id,
      treatmentJobId: treatment.id,
      descriptionSnapshot: "Gigi tiruan",
      unitPriceSnapshot: 600_000,
      quantity: 1,
      amount: 600_000,
      createdAt: AppClock.nowISO()
    };
    db.invoices.push(invoice);
    db.invoiceItems.push(invoiceItem);
    db.payments.push({
      id: "payment-pending-lab-price",
      invoiceId: invoice.id,
      branchId: visit.branchId,
      amount: 600_000,
      paymentMethod: PaymentMethod.CASH,
      transactionDateTime: AppClock.nowISO(),
      staffId: "staff-adm-gebang",
      status: "SUCCESS",
      createdAt: AppClock.nowISO(),
      updatedAt: AppClock.nowISO()
    });
    db.accruals.push({
      id: "accrual-pending-lab-price-assistant",
      staffId: "staff-assistant-late-price",
      branchId: visit.branchId,
      ruleIdSnapshot: "assistant-late-price",
      ruleTypeSnapshot: "PERCENTAGE",
      valueSnapshot: 5,
      baseAmountSnapshot: 600_000,
      amount: 30_000,
      sourceId: treatment.id,
      accruedAt: AppClock.nowISO()
    });
    const labRepo = new MockLabRepository();
    const order = await labRepo.createPendingLateLabOrder({
      treatmentJobId: treatment.id,
      labName: "Laboratorium Gigi",
      expectedAt: "2027-03-20",
      reason: "Order susulan menunggu hasil"
    });
    const storedOrder = db.labOrders.find((item) => item.id === order.id)!;

    const result = await labRepo.adjustLateLabOrderInvoice(
      order.id,
      1_200_000,
      "Harga tindakan disepakati klinik"
    );

    expect(result).toMatchObject({
      status: InvoiceStatus.PARTIALLY_PAID,
      paidAmount: 600_000,
      outstandingAmount: 600_000
    });
    expect(invoiceItem.amount).toBe(1_200_000);
    expect(invoice.paidAmount).toBe(600_000);
    expect(db.payments.filter((payment) => payment.invoiceId === invoice.id)).toHaveLength(1);
    expect(db.accruals.some((accrual) => accrual.sourceId === treatment.id)).toBe(false);
    expect(storedOrder.status).toBe("ORDERED");
    expect(storedOrder.lateCorrectionType).toBe("PENDING_ORDER");
    expect(storedOrder.receivedAt).toBeUndefined();
    expect(storedOrder.invoiceReceivedAt).toBeUndefined();
    expect(storedOrder.invoiceAmount).toBeUndefined();
    expect(storedOrder.patientInvoiceNewTreatmentPrice).toBe(1_200_000);
  });

  it("creates a pending late lab order without claiming the result or invoice is received", async () => {
    const visit = await new MockVisitRepository().createVisit({
      patientId: "patient-1",
      branchId: "branch-gebang",
      visitType: VisitType.WALK_IN,
      bookingId: null,
      doctorId: "doc-syafira"
    });
    const treatment = await new MockTreatmentRepository().createTreatmentJob({
      visitId: visit.id,
      serviceId: "service-gipal-insertion",
      doctorId: "doc-syafira",
      priceSnapshot: 1200000
    }, UserRole.DOCTOR, visit.branchId, "doc-syafira");
    const db = MockDatabase.getInstance();
    const storedTreatment = db.treatmentJobs.find((item) => item.id === treatment.id)!;
    storedTreatment.status = TreatmentJobStatus.SELESAI;
    storedTreatment.completedAt = AppClock.nowISO();
    const originalTreatment = { ...storedTreatment };

    const order = await new MockLabRepository().createPendingLateLabOrder({
      treatmentJobId: treatment.id,
      labName: "Laboratorium Gigi",
      expectedAt: "2027-03-20",
      reason: "Order terlewat sebelum menu lab tersedia"
    });

    expect(order.status).toBe("ORDERED");
    expect(order.invoiceReceivedAt).toBeUndefined();
    expect(order.invoiceNumber).toBeUndefined();
    expect(order.invoiceAmount).toBeUndefined();
    expect(order.receivedAt).toBeUndefined();
    expect(order.lateCorrectionType).toBe("PENDING_ORDER");
    expect(storedTreatment.status).toBe(originalTreatment.status);
    expect(storedTreatment.completedAt).toBe(originalTreatment.completedAt);
    expect(storedTreatment.labRequestedAt).toBe(originalTreatment.labRequestedAt);

    const labRepo = new MockLabRepository();
    await expect(labRepo.updateLabOrder(order.id, {
      invoiceReceivedAt: AppClock.nowISO(),
      invoiceNumber: "LAB-002",
      invoiceDate: "2027-03-20",
      invoiceAmount: 300000
    })).rejects.toThrow("setelah hasil diterima");
    const received = await labRepo.updateLabOrder(order.id, {
      status: "RECEIVED",
      receivedAt: AppClock.nowISO()
    });
    expect(received.status).toBe("RECEIVED");
    expect(received.lateCorrectionType).toBe("PENDING_ORDER");
    const invoiced = await labRepo.updateLabOrder(order.id, {
      invoiceReceivedAt: AppClock.nowISO(),
      invoiceNumber: "LAB-002",
      invoiceDate: "2027-03-20",
      invoiceAmount: 300000
    });
    expect(invoiced.invoiceAmount).toBe(300000);
  });

  it("blocks lab payment journals from generic expense corrections", async () => {
    const db = MockDatabase.getInstance();
    db.journals.push({
      id: "lab-payment-journal",
      journalNumber: "JRN-GEB-20270313-0001",
      journalDate: "2027-03-13",
      branchId: "branch-gebang",
      description: "Pembayaran nota lab",
      sourceType: JournalSourceType.EXPENSE,
      sourceId: "LAB_PAYMENT:payment-1",
      status: JournalStatus.POSTED,
      totalDebit: 100000,
      totalCredit: 100000,
      lines: [],
      createdBy: "admin",
      createdAt: AppClock.nowISO()
    });

    await expect(new AccountingPostingService().correctPostedExpense({
      journalId: "lab-payment-journal",
      correctionDate: "2027-03-13",
      reason: "Koreksi pembayaran laboratorium",
      expenseAccountId: "expense-account",
      paymentAccountId: "bank-account",
      paymentMethod: PaymentMethod.TRANSFER,
      amount: 100000,
      description: "Koreksi nota"
    })).rejects.toThrow("Pembayaran nota lab tidak dapat dikoreksi melalui Pengeluaran umum");
  });
});
