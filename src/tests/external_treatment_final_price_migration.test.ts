import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270317000000_external_treatment_final_price.sql"),
  "utf-8"
);

describe("External treatment final-price migration", () => {
  it("allows Super Admin, branch-authorized assistants, and assigned doctors", () => {
    expect(migration).toContain("v_treatment.external_doctor_id IS NOT NULL");
    expect(migration).toContain("v_user.role IN ('SUPER_ADMIN', 'DOCTOR_ASSISTANT')");
    expect(migration).toContain("v_user.role = 'DOCTOR_ASSISTANT'");
    expect(migration).toContain("v_user.role = 'DOCTOR'");
    expect(migration).toContain("public.user_can_manage_treatment_branch(v_treatment.branch_id)");
  });

  it("keeps internal finalization restricted to the assigned doctor", () => {
    expect(migration).toContain("v_user.role <> 'DOCTOR'");
    expect(migration).toContain("COALESCE(v_treatment.assigned_doctor_id, v_treatment.doctor_id)");
  });

  it("requires patient approval and validates the final Rupiah amount", () => {
    expect(migration).toContain("p_patient_approval_confirmed IS DISTINCT FROM true");
    expect(migration).toContain("p_final_price_snapshot < 0");
    expect(migration).toContain("p_final_price_snapshot > 9007199254740991");
    expect(migration).toContain("SET price_snapshot = p_final_price_snapshot");
  });
});
