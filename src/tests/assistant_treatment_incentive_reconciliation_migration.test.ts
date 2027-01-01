import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Assistant treatment incentive reconciliation migration", () => {
  const migration = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "supabase/manual-migrations/20270330000000_reconcile_assistant_incentive_after_visit_changes.sql"
    ),
    "utf-8"
  );

  it("reconciles the visit's highest eligible assistant rate and records the correction", () => {
    expect(migration).toContain("ROW_NUMBER() OVER (ORDER BY rate.amount DESC, job.id, assistant.id)");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.assistant_treatment_incentive_correction_audit");
    expect(migration).toContain("public.reconcile_visit_assistant_treatment_incentive");
    expect(migration).toContain("previous_amount");
    expect(migration).toContain("new_amount");
  });

  it("refreshes linked DRAFT payrolls but blocks journaled or non-DRAFT payroll accruals", () => {
    expect(migration).toContain("payroll.status <> 'DRAFT'");
    expect(migration).toContain("Akrual insentif asisten sudah memiliki jurnal");
    expect(migration).toContain("public.refresh_draft_payroll_after_assistant_incentive_change");
    expect(migration).toContain("refreshed_draft_payroll_ids");
  });

  it("ignores cancelled invoice items when validating completed visit treatments", () => {
    expect(migration).toContain("invoice.status <> 'CANCELLED'");
    expect(migration).toContain("public.accrue_visit_staff_incentives_before_reconciliation");
  });
});
