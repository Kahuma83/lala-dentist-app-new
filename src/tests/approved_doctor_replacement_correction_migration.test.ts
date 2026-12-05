import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270319000000_correct_approved_doctor_external_replacement.sql"),
  "utf-8"
);
const absenceManager = fs.readFileSync(
  path.resolve(process.cwd(), "src/components/AbsenceRequestManager.tsx"),
  "utf-8"
);

describe("Approved doctor replacement correction", () => {
  it("restricts preview and correction to Super Admin and approved doctor requests on their requested branch", () => {
    expect(migration).toMatch(/auth\.uid\(\) IS NULL OR NOT public\.is_super_admin\(\)/);
    expect(migration).toMatch(/v_request\.status <> 'APPROVED'/);
    expect(migration).toMatch(/schedule\.branch_id = v_request\.branch_id/);
    expect(migration).toMatch(/Hanya Super Admin yang dapat mengoreksi penugasan dokter/);
  });

  it("records the correction and refuses requests that already have replacement or payroll records", () => {
    expect(migration).toMatch(/CREATE TABLE IF NOT EXISTS public\.approved_doctor_replacement_corrections/);
    expect(migration).toMatch(/created_by UUID NOT NULL REFERENCES auth\.users\(id\)/);
    expect(migration).toMatch(/staff_replacement_assignments[\s\S]*?external_doctor_replacement_assignments[\s\S]*?external_doctor_payroll_entries/);
    expect(migration).toMatch(/Alasan koreksi wajib diisi/);
  });

  it("updates only open clinical assignments and creates external payroll entries from the corrected schedules", () => {
    expect(migration).toMatch(/UPDATE public\.bookings[\s\S]*?external_doctor_id = v_external_doctor\.id/);
    expect(migration).toMatch(/visit_status IN \('WAITING', 'IN_TRIAGE'\)/);
    expect(migration).toMatch(/queue\.status IN \('WAITING', 'CALLING', 'IN_PREPARATION'\)/);
    expect(migration).toMatch(/WHERE doctor_id = v_absent_doctor\.id[\s\S]*?status = 'BELUM_DIMULAI'/);
    expect(migration).toMatch(/INSERT INTO public\.external_doctor_payroll_entries/);
  });

  it("exposes a preview and audited correction action in approved leave history", () => {
    expect(absenceManager).toMatch(/get_approved_doctor_replacement_correction_schedule/);
    expect(absenceManager).toMatch(/correct_approved_doctor_external_replacement/);
    expect(absenceManager).toMatch(/Koreksi penugasan dokter pengganti/);
    expect(absenceManager).toMatch(/Alasan koreksi/);
  });
});
