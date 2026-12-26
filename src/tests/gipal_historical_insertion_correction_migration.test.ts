import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270327000000_gipal_historical_insertion_correction.sql"),
  "utf-8"
);

describe("historical GIPAL insertion correction migration", () => {
  it("restricts the correction RPC to an authenticated Super Admin and explicit attestations", () => {
    expect(migration).toContain("auth.uid() IS NULL");
    expect(migration).toContain("v_user.role <> 'SUPER_ADMIN'");
    expect(migration).toContain("p_patient_approval_confirmed IS DISTINCT FROM true");
    expect(migration).toContain("length(v_reason) < 10 OR length(v_reason) > 1000");
  });

  it("requires the exact completed GIPAL booking, visit, doctor, service, and local treatment date", () => {
    expect(migration).toContain("v_booking.status <> 'COMPLETED'");
    expect(migration).toContain("active_booking.status IN ('PENDING', 'CONFIRMED')");
    expect(migration).toContain("v_visit.visit_status <> 'COMPLETED'");
    expect(migration).toContain("v_visit.doctor_id IS DISTINCT FROM p_doctor_id");
    expect(migration).toContain("planned->>'serviceId', planned->>'service_id'");
    expect(migration).toContain("p_completed_at AT TIME ZONE 'Asia/Jakarta'");
    expect(migration).toContain("existing.visit_id = v_visit.id");
  });

  it("limits the active-invoice exception to the validated correction RPC context", () => {
    expect(migration).toContain("app.gipal_insertion_correction_case_id");
    expect(migration).toContain("IF public.is_super_admin()");
    expect(migration).toContain("NEW.notes LIKE 'Koreksi retrospektif GIPAL:%'");
    expect(migration).toContain("Kunjungan ini sudah memiliki invoice aktif. Buat tindakan pada kunjungan baru.");
  });

  it("records the completed treatment and actor audit atomically, then links the package item", () => {
    expect(migration).toContain("'SELESAI'");
    expect(migration).toContain("patient_approved_by");
    expect(migration).toContain("INSERT INTO public.treatment_activities");
    expect(migration).toContain("v_user.name");
    expect(migration).toContain("public.link_gipal_insertion(v_case.id, v_treatment.id)");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.record_completed_gipal_insertion_correction(UUID, UUID, TIMESTAMPTZ, TEXT, BOOLEAN)"
    );
  });
});
