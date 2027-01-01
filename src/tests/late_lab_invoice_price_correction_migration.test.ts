import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/manual-migrations/20270319000000_late_lab_patient_invoice_price_correction.sql"),
  "utf8"
);
const correctionRpc = migration.match(
  /CREATE OR REPLACE FUNCTION public\.apply_late_lab_invoice_price_correction\([\s\S]*?\$\$;/
)?.[0] || "";
const createAndCorrectRpc = migration.match(
  /CREATE OR REPLACE FUNCTION public\.record_late_lab_order_with_invoice_price_correction\([\s\S]*?\$\$;/
)?.[0] || "";
const pendingPriceMigration = readFileSync(
  resolve(process.cwd(), "supabase/manual-migrations/20270321000000_pending_late_lab_patient_invoice_price_correction.sql"),
  "utf8"
);
const pendingPriceRpc = pendingPriceMigration.match(
  /CREATE OR REPLACE FUNCTION public\.apply_late_lab_invoice_price_correction\([\s\S]*?\$\$;/
)?.[0] || "";
const labOrderPriceUpdate = pendingPriceRpc.match(
  /UPDATE public\.lab_orders[\s\S]*?RETURNING \* INTO v_order;/
)?.[0] || "";
const journalRedatingMigration = readFileSync(
  resolve(process.cwd(), "supabase/manual-migrations/20270322000000_late_lab_invoice_journal_redating.sql"),
  "utf8"
);
const journalRedatingRpc = journalRedatingMigration.match(
  /CREATE OR REPLACE FUNCTION public\.redate_late_lab_invoice_adjustment_internal\([\s\S]*?\$\$;/
)?.[0] || "";
const futureJournalRedatingTrigger = journalRedatingMigration.match(
  /CREATE OR REPLACE FUNCTION public\.redate_new_late_lab_invoice_adjustment\(\)[\s\S]*?\$\$;/
)?.[0] || "";

describe("late lab invoice price correction migration", () => {
  it("limits correction to received late-result orders, excluding pending late orders", () => {
    expect(correctionRpc).toContain("v_order.status <> 'RECEIVED'");
    expect(correctionRpc).toContain("v_order.received_at IS NULL");
    expect(correctionRpc).toContain("COALESCE(v_order.late_correction_type, 'RESULT_RECEIVED') <> 'RESULT_RECEIVED'");
  });

  it("preserves payments and recalculates invoice totals, balance, and payment status", () => {
    expect(correctionRpc).toContain("v_treatment_invoice_item_count <> 1");
    expect(correctionRpc).toContain("FROM public.payment_transactions payment");
    expect(correctionRpc).toContain("v_payment_total <> v_invoice.paid_amount");
    expect(correctionRpc).toContain("UPDATE public.invoices");
    expect(correctionRpc).toContain("outstanding_amount = v_new_net - paid_amount");
    expect(correctionRpc).toContain("WHEN v_new_net = paid_amount THEN 'PAID'");
    expect(correctionRpc).not.toMatch(/(?:UPDATE|DELETE FROM) public\.payment_transactions/i);
  });

  it("requires audited reasons and applies invoice price changes atomically for new late orders", () => {
    expect(correctionRpc).toContain("invoice_price_correction_reason");
    expect(correctionRpc).toContain("invoice_adjustment_journal_id");
    expect(correctionRpc).toContain("invalidated_treatment_accruals");
    expect(correctionRpc).toContain("WHERE accrual.source_id = v_treatment.id::TEXT");
    expect(correctionRpc).not.toContain("accrual.staff_id = v_doctor_staff_id");
    expect(createAndCorrectRpc).toContain("public.record_late_lab_order_for_completed_treatment");
    expect(createAndCorrectRpc).toContain("public.apply_late_lab_invoice_price_correction");
    expect(createAndCorrectRpc).toContain("p_price_correction_reason");
  });

  it("allows patient-price correction for pending orders without changing lab status or cost", () => {
    expect(pendingPriceRpc).toContain("NOT IN ('RESULT_RECEIVED', 'PENDING_ORDER')");
    expect(pendingPriceRpc).toContain("v_order.status = 'CANCELLED'");
    expect(pendingPriceRpc).toContain("v_audit.correction_type IS DISTINCT FROM");
    expect(labOrderPriceUpdate).toContain("patient_invoice_new_treatment_price = p_new_treatment_price");
    expect(labOrderPriceUpdate).not.toMatch(/\bstatus\s*=/i);
    expect(labOrderPriceUpdate).not.toContain("invoice_amount =");
  });

  it("re-dates historical lab adjustments with linked reversal, replacement, and audit records", () => {
    expect(journalRedatingRpc).toContain("public.reverse_posted_journal");
    expect(journalRedatingRpc).toContain("v_invoice.invoice_date");
    expect(journalRedatingRpc).toContain("late_lab_invoice_journal_redate_audit");
    expect(journalRedatingRpc).toContain("invoice_adjustment_replacement_journal_id");
    expect(journalRedatingRpc).toContain("account.code = '1100'");
    expect(journalRedatingRpc).toContain("account.code = '4000'");
    expect(journalRedatingRpc).not.toMatch(/UPDATE public\.journal_entries[\s\S]*?journal_date\s*=/i);
  });

  it("automatically aligns future lab price adjustments with their immutable invoice date", () => {
    expect(futureJournalRedatingTrigger).toContain("NEW.invoice_adjustment_journal_id");
    expect(futureJournalRedatingTrigger).toContain("v_invoice_date");
    expect(futureJournalRedatingTrigger).toContain("redate_late_lab_invoice_adjustment_internal");
    expect(journalRedatingMigration).toContain("AFTER UPDATE OF invoice_adjustment_journal_id, invoice_id, invoice_price_adjusted_at");
    expect(journalRedatingMigration).toContain("preview_late_lab_invoice_adjustment_redate");
  });
});
