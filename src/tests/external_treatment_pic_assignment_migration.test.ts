import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270318000000_external_treatment_pic_assignment.sql"),
  "utf-8"
);

describe("External treatment PIC assignment migration", () => {
  it("allows Super Admin and branch-authorized assistants only for external visits", () => {
    expect(migration).toContain("v_visit.external_doctor_id IS NOT NULL");
    expect(migration).toContain("v_user.role IN ('SUPER_ADMIN', 'DOCTOR_ASSISTANT')");
    expect(migration).toContain("v_user.role = 'DOCTOR_ASSISTANT'");
    expect(migration).toContain("public.user_can_manage_treatment_branch(v_visit.branch_id)");
  });

  it("preserves active branch staff validation and prevents PIC changes after treatment starts", () => {
    expect(migration).toContain("assistant.position IN ('ASSISTANT', 'BRANCH_ADMIN')");
    expect(migration).toContain("assistant.employment_status = 'ACTIVE'");
    expect(migration).toContain("assistant.active = true");
    expect(migration).toContain("PIC kunjungan sudah terkunci saat tindakan dimulai.");
  });
});
