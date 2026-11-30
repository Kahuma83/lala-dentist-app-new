import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Owner branch income detail", () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/manual-migrations/20270313000000_owner_branch_income_detail.sql"),
    "utf-8"
  );
  const dashboard = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/OwnerDashboard.tsx"),
    "utf-8"
  );

  it("restricts the income detail RPC to active Owners and bounded active-branch date ranges", () => {
    expect(migration).toMatch(/CREATE OR REPLACE FUNCTION public\.get_owner_branch_income_detail\(/i);
    expect(migration).toMatch(/auth\.uid\(\) IS NULL OR NOT public\.is_owner\(\)/i);
    expect(migration).toMatch(/branch\.id = p_branch_id[\s\S]*?branch\.is_active/i);
    expect(migration).toMatch(/p_end_date - p_start_date > 365/i);
    expect(migration).toMatch(/SECURITY DEFINER/i);
    expect(migration).toMatch(/REVOKE ALL ON FUNCTION public\.get_owner_branch_income_detail\(UUID, DATE, DATE\) FROM PUBLIC, anon/i);
    expect(migration).toMatch(/GRANT EXECUTE ON FUNCTION public\.get_owner_branch_income_detail\(UUID, DATE, DATE\) TO authenticated/i);
  });

  it("aggregates only successful branch payments by Jakarta date and payment method", () => {
    expect(migration).toMatch(/payment\.branch_id = p_branch_id/i);
    expect(migration).toMatch(/payment\.status = 'SUCCESS'/i);
    expect(migration).toMatch(/AT TIME ZONE 'Asia\/Jakarta'/i);
    expect(migration).toMatch(/payment_method = 'CASH'/i);
    expect(migration).toMatch(/payment_method = 'QRIS'/i);
    expect(migration).toMatch(/payment_method = 'OTHER'/i);
    expect(migration).toMatch(/payment_method = 'TRANSFER'/i);
    expect(migration).toMatch(/generate_series\(p_start_date, p_end_date/i);
  });

  it("opens the selected branch's income details for the current dashboard range", () => {
    expect(dashboard).toContain('supabase.rpc("get_owner_branch_income_detail"');
    expect(dashboard).toContain("p_branch_id: selectedIncomeBranch.id");
    expect(dashboard).toContain("onClick={() => setSelectedIncomeBranch({ id: branch.id, name: branch.name })}");
    expect(dashboard).toContain("Rincian harian");
    expect(dashboard).toContain("Total penghasilan menurut metode pembayaran");
  });
});
