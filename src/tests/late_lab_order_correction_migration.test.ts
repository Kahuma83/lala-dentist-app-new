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
const pendingMigration = readFileSync(
  resolve(process.cwd(), "supabase/manual-migrations/20270320000000_super_admin_pending_late_lab_order.sql"),
  "utf8"
);
const pendingRequestGuard = pendingMigration.match(
  /CREATE OR REPLACE FUNCTION public\.require_doctor_lab_request_for_order\(\)[\s\S]*?\$\$;/
)?.[0] || "";
const pendingOrderRpc = pendingMigration.match(
  /CREATE OR REPLACE FUNCTION public\.record_pending_late_lab_order_for_completed_treatment\([\s\S]*?\$\$;/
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

  it("keeps normal doctor requests gated while allowing only audited pending Super Admin orders", () => {
    expect(pendingRequestGuard).toContain("v_lab_requested_at IS NULL");
    expect(pendingRequestGuard).toContain("'DALAM_PROSES', 'MENUNGGU_LAB'");
    expect(pendingRequestGuard).toContain("audit.correction_type = COALESCE(NEW.late_correction_type, 'RESULT_RECEIVED')");
    expect(pendingRequestGuard).toContain("NEW.late_correction_type = 'PENDING_ORDER'");
    expect(pendingOrderRpc).toContain("NOT public.is_super_admin()");
    expect(pendingOrderRpc).toContain("'PENDING_ORDER'");
    expect(pendingOrderRpc).toContain("'ORDERED'");
    expect(pendingOrderRpc).toContain("FOR UPDATE");
    expect(pendingOrderRpc).not.toContain("p_invoice_amount");
    expect(pendingOrderRpc.indexOf("INSERT INTO public.lab_order_late_correction_audit"))
      .toBeLessThan(pendingOrderRpc.indexOf("INSERT INTO public.lab_orders"));
    expect(pendingMigration).toContain("record_late_lab_order_result_received");
    expect(pendingMigration).toContain("result_received_at = NEW.received_at");
    expect(pendingMigration).toContain("Nota dan biaya lab hanya dapat dicatat setelah hasil diterima.");
  });
});
