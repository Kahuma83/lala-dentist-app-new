import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";

describe("Manual doctor schedule upsert migration", () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/manual-migrations/20270325000000_upsert_manual_doctor_schedules.sql"),
    "utf-8"
  );

  it("serializes saves and replaces manual schedules only for the same doctor, branch, and date", () => {
    expect(migration).toMatch(/CREATE OR REPLACE FUNCTION public\.save_doctor_schedule/i);
    expect(migration).toMatch(/SECURITY INVOKER/i);
    expect(migration).toMatch(/pg_advisory_xact_lock/i);
    expect(migration).toMatch(/schedule\.doctor_id = p_doctor_id[\s\S]*?schedule\.branch_id = p_branch_id[\s\S]*?schedule\.date = p_date/i);
    expect(migration).toMatch(/SET status = 'CANCELLED'/i);
    expect(migration).toMatch(/Jadwal dokter bentrok dengan jadwal aktif/i);
  });

  it("does not replace schedules generated for absence coverage", () => {
    expect(migration).toMatch(/NOT LIKE 'Pengganti dokter berdasarkan pengajuan %'/i);
    expect(migration).toMatch(/NOT LIKE 'Jadwal diperpanjang untuk penugasan dokter pengganti%'/i);
    expect(migration).toMatch(/Jadwal penugasan dokter pengganti tidak dapat diubah/i);
  });
});
