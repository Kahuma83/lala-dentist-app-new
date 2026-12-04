import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MockDatabase } from "../data/mockData";
import { MockPaymentRepository } from "../repositories/mockRepositories";
import {
  AccountType,
  InvoiceStatus,
  JournalSourceType,
  JournalStatus,
  PaymentMethod,
  UserRole
} from "../types/domain";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/manual-migrations/20270317000000_correct_invoice_payment_method.sql"),
  "utf-8"
);
const paymentsPage = readFileSync(
  resolve(process.cwd(), "src/pages/Payments.tsx"),
  "utf-8"
);
const repository = readFileSync(
  resolve(process.cwd(), "src/repositories/supabaseRepositories.ts"),
  "utf-8"
);

describe("Payment method correction", () => {
  it("audits the old method and adjusts a posted cash/bank journal without refunding payment", () => {
    expect(migration).toContain("method_corrected_from");
    expect(migration).toContain("method_correction_reason");
    expect(migration).toContain("correct_invoice_payment_method_atomic");
    expect(migration).toContain("corrects_journal_id");
    expect(migration).toContain("v_new_account_id");
    expect(migration).toContain("'ADJUSTMENT'");
    expect(migration).toContain("SET payment_method = p_new_payment_method");
    expect(migration).not.toContain("status = 'REFUNDED'");
    expect(migration).toContain("reverse_invoice_payment_with_correction_atomic");
    expect(migration).toContain("reverse_posted_journal");
  });

  it("uses a separate audited UI flow and the atomic correction RPC", () => {
    const handler = paymentsPage.slice(
      paymentsPage.indexOf("const handleConfirmCorrectPaymentMethod"),
      paymentsPage.indexOf("useEffect(() =>", paymentsPage.indexOf("const handleConfirmCorrectPaymentMethod"))
    );

    expect(handler).toContain("paymentRepo.correctPaymentMethod(");
    expect(paymentsPage).toContain("Koreksi Metode Pembayaran");
    expect(paymentsPage).toContain("tidak dibatalkan atau ditandai REFUNDED");
    expect(repository).toContain('supabase.rpc("correct_invoice_payment_method_atomic"');
  });

  it("reclassifies the posted balance and reverses the correction if the payment is later refunded", async () => {
    const db = MockDatabase.getInstance();
    const paymentRepo = new MockPaymentRepository();
    const id = `payment-method-correction-test-${Date.now()}`;
    const branchId = "branch-kampus";
    const amount = 150000;
    const now = new Date().toISOString();
    const cashAccount = db.accounts.find((account) => account.code === "1000" && account.accountType === AccountType.ASSET);
    const qrisAccount = db.accounts.find((account) => account.code === "1010" && account.accountType === AccountType.ASSET);
    const receivableAccount = db.accounts.find((account) => account.code === "1100" && account.accountType === AccountType.ASSET);

    expect(cashAccount).toBeDefined();
    expect(qrisAccount).toBeDefined();
    expect(receivableAccount).toBeDefined();

    const invoice = {
      id: `${id}-invoice`,
      visitId: `${id}-visit`,
      patientId: "patient-correction-test",
      branchId,
      totalAmount: amount,
      discountAmount: 0,
      taxAmount: 0,
      netAmount: amount,
      paidAmount: amount,
      outstandingAmount: 0,
      status: InvoiceStatus.PAID,
      createdAt: now,
      updatedAt: now
    };
    const payment = {
      id,
      invoiceId: invoice.id,
      branchId,
      amount,
      paymentMethod: PaymentMethod.CASH,
      paymentDate: now.slice(0, 10),
      transactionDateTime: now,
      staffId: "staff-test",
      status: "SUCCESS" as const,
      createdAt: now,
      updatedAt: now
    };
    const originalJournal = {
      id: `${id}-journal`,
      journalNumber: `${id}-journal-number`,
      journalDate: now.slice(0, 10),
      branchId,
      description: "Cash receipt",
      sourceType: JournalSourceType.PAYMENT,
      sourceId: id,
      paymentMethod: PaymentMethod.CASH,
      status: JournalStatus.POSTED,
      totalDebit: amount,
      totalCredit: amount,
      lines: [
        {
          id: `${id}-cash-line`,
          journalEntryId: `${id}-journal`,
          accountId: cashAccount!.id,
          branchId,
          debit: amount,
          credit: 0
        },
        {
          id: `${id}-ar-line`,
          journalEntryId: `${id}-journal`,
          accountId: receivableAccount!.id,
          branchId,
          debit: 0,
          credit: amount
        }
      ],
      createdBy: "test",
      createdAt: now,
      postedAt: now,
      postedBy: "test"
    };

    db.invoices.push(invoice);
    db.payments.push(payment);
    db.journals.push(originalJournal);
    let adjustmentJournalId: string | undefined;
    try {
      const corrected = await paymentRepo.correctPaymentMethod(
        id,
        PaymentMethod.QRIS,
        "QRIS-12345",
        "Salah pilih metode saat input",
        UserRole.SUPER_ADMIN
      );
      const adjustment = db.journals.find((journal) => journal.correctsJournalId === originalJournal.id);
      adjustmentJournalId = adjustment?.id;

      expect(corrected.paymentMethod).toBe(PaymentMethod.QRIS);
      expect(adjustment?.status).toBe(JournalStatus.POSTED);
      expect(adjustment?.lines[0]).toMatchObject({
        accountId: qrisAccount!.id,
        debit: amount,
        credit: 0
      });
      expect(adjustment?.lines[1]).toMatchObject({
        accountId: cashAccount!.id,
        debit: 0,
        credit: amount
      });

      const refunded = await paymentRepo.reversePayment(
        id,
        "Pengembalian dana kepada pasien",
        "Admin Uji",
        UserRole.SUPER_ADMIN
      );
      expect(refunded.status).toBe("REFUNDED");
      expect(db.journals.some((journal) => journal.reversalOfJournalId === adjustment?.id)).toBe(true);
    } finally {
      db.invoices = db.invoices.filter((item) => item.id !== invoice.id);
      db.payments = db.payments.filter((item) => item.id !== payment.id);
      db.journals = db.journals.filter((item) =>
        item.id !== originalJournal.id
        && item.id !== adjustmentJournalId
        && item.reversalOfJournalId !== originalJournal.id
        && (!adjustmentJournalId || item.reversalOfJournalId !== adjustmentJournalId)
      );
      db.saveToStorage();
    }
  });
});
