import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/manual-migrations/20270318000000_super_admin_late_lab_order_correction.sql"),
  "utf8"
);
const requestGuard = migration.match(
  /CREATE OR REPLACE FUNCTION public\.require_doctor_lab_request_for_order\(\)[\s\S]*?\$\$;/
)?.[0] || "";
const lateOrderRpc = migration.match(
  /CREATE OR REPLACE FUNCTION public\.record_late_lab_order_for_completed_treatment\([\s\S]*?\$\$;/
)?.[0] || "";

describe("late lab order correction migration", () => {
  it("keeps the doctor request and open-treatment checks for normal orders", () => {
    expect(requestGuard).toContain("v_lab_requested_at IS NULL");
    expect(requestGuard).toContain("'DALAM_PROSES', 'MENUNGGU_LAB'");
    expect(requestGuard).toContain("lab_order_late_correction_audit");
  });

  it("allows closed treatments only with a matching audited Super Admin correction", () => {
    expect(requestGuard).toContain("audit.auth_user_id = auth.uid()");
    expect(requestGuard).toContain("audit.lab_order_id = NEW.id");
    expect(requestGuard).toContain("v_treatment_status NOT IN ('SELESAI', 'DISERAHKAN')");
    expect(requestGuard).toContain("NEW.status <> 'RECEIVED'");
    expect(lateOrderRpc).toContain("NOT public.is_super_admin()");
    expect(lateOrderRpc.indexOf("INSERT INTO public.lab_order_late_correction_audit"))
      .toBeLessThan(lateOrderRpc.indexOf("INSERT INTO public.lab_orders"));
  });
});
