import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270322000000_treatment_waiting_lab_final_price.sql"),
  "utf-8"
);

describe("Treatment waiting lab final price migration", () => {
  it("records the approved final price and lab status in one secure transaction", () => {
    expect(migration).toContain("mark_treatment_waiting_lab_with_final_price_secure");
    expect(migration).toContain("v_treatment.status <> 'DALAM_PROSES'");
    expect(migration).toContain("Harga final hanya dapat dicatat saat penyelesaian tindakan biasa");
    expect(migration).toContain("p_patient_approval_confirmed IS DISTINCT FROM true");
    expect(migration).toContain("p_final_price_snapshot < 0");
    expect(migration).toContain("price_snapshot = p_final_price_snapshot");
    expect(migration).toContain("mark_treatment_waiting_lab_secure");
    expect(migration).toContain("Harga final Rp %s disepakati pasien sebelum tindakan menunggu lab");
    expect(migration).toContain("FOR UPDATE");
  });

  it("limits the RPC to authenticated callers and prevents the old RPC bypass", () => {
    expect(migration).toContain("auth.uid()");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.mark_treatment_waiting_lab_with_final_price_secure");
    expect(migration).toContain("TO authenticated, service_role");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.complete_treatment_job_with_final_price_secure");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.mark_treatment_waiting_lab_secure(UUID, TEXT)");
    expect(migration).toContain("FROM PUBLIC, anon, authenticated");
  });
});
