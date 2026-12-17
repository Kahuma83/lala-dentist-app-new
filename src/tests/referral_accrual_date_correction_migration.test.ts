import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Super Admin referral accrual date correction migration", () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/manual-migrations/20261201170500_super_admin_correct_referral_accrual_date.sql"),
    "utf-8"
  );

  it("limits referral corrections to valid visit sources and completed visit treatments", () => {
    expect(migration).toContain("STAFF_VISIT_REFERRAL_RP3000_V1");
    expect(migration).toContain("referral:visit:");
    expect(migration).toContain("Semua invoice aktif pada kunjungan referral harus lunas.");
    expect(migration).toContain("Semua tindakan aktif pada kunjungan referral harus selesai");
  });

  it("requires the latest successful visit payment date and preserves financial guards and audit", () => {
    expect(migration).toContain("MAX(payment.payment_date)");
    expect(migration).toContain("payment.status = 'SUCCESS'");
    expect(migration).toContain("Akrual sudah masuk payroll");
    expect(migration).toContain("Akrual sudah memiliki jurnal");
    expect(migration).toContain("compensation_accrual_date_audit");
    expect(migration).toContain("previous_accrued_at");
    expect(migration).toContain("new_accrued_at");
  });
});
