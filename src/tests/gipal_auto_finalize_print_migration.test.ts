import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270329000000_gipal_auto_finalize_print_after_insertion.sql"),
  "utf-8"
);

describe("GIPAL automatic print-stage finalization migration", () => {
  it("requires a completed insertion and a received lab order with invoice", () => {
    expect(migration).toContain("v_insertion_job.status NOT IN ('SELESAI', 'DISERAHKAN')");
    expect(migration).toContain("v_print_job.status <> 'MENUNGGU_LAB'");
    expect(migration).toContain("lab_order.status = 'RECEIVED'");
    expect(migration).toContain("lab_order.invoice_received_at IS NOT NULL");
    expect(migration).toContain("lab_order.invoice_amount > 0");
  });

  it("uses the insertion completion time and writes a completion audit", () => {
    expect(migration).toContain(
      "v_completed_at := COALESCE(v_insertion_job.completed_at, v_insertion_job.handed_over_at)"
    );
    expect(migration).toContain("completed_at = v_completed_at");
    expect(migration).toContain("INSERT INTO public.treatment_activities");
    expect(migration).toContain("activity.activity_type IN ('COMPLETED', 'HANDED_OVER')");
  });

  it("runs when the insertion is linked, completed, or the lab order becomes ready", () => {
    expect(migration).toContain("AFTER UPDATE OF insertion_treatment_job_id");
    expect(migration).toContain("AFTER UPDATE OF status");
    expect(migration).toContain("AFTER INSERT OR UPDATE");
    expect(migration).toContain("FOR v_case_id IN");
  });
});
