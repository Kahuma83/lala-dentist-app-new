import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Super Admin compensation accrual date correction migration", () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/manual-migrations/20261201000000_super_admin_correct_compensation_accrual_date.sql"),
    "utf-8"
  );

  it("restricts correction to Super Admin and records an immutable audit trail", () => {
    expect(migration).toContain("public.correct_compensation_accrual_date");
    expect(migration).toContain("NOT public.is_super_admin()");
    expect(migration).toContain("compensation_accrual_date_audit");
    expect(migration).toContain("previous_accrued_at");
    expect(migration).toContain("new_accrued_at");
    expect(migration).toContain("auth.uid()");
    expect(migration).toContain("FROM PUBLIC, anon");
  });

  it("requires the latest successful payment date and blocks payroll or journal-linked accruals", () => {
    expect(migration).toContain("MAX(payment.payment_date)");
    expect(migration).toContain("payment.status = 'SUCCESS'");
    expect(migration).toContain("invoice.status = 'PAID'");
    expect(migration).toContain("item.source_id = accrual_row.id::TEXT");
    expect(migration).toContain("journal.source_type = 'COMPENSATION'");
    expect(migration).toContain("Akrual sudah masuk payroll");
    expect(migration).toContain("Akrual sudah memiliki jurnal");
  });
});
