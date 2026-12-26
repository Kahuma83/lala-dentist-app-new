import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270326000000_gipal_legacy_case_link_backfill.sql"),
  "utf-8"
);

describe("GIPAL legacy case-link backfill migration", () => {
  it("matches an existing completed booking and treatment to the package's exact insertion service", () => {
    expect(migration).toContain("booking.status = 'COMPLETED'");
    expect(migration).toContain("insertion_job.status IN ('SELESAI', 'DISERAHKAN')");
    expect(migration).toContain("insertion_job.service_id = insertion_item.service_id");
    expect(migration).toContain("insertion_visit.booking_id = booking.id");
    expect(migration).toContain("booking.patient_id = gipal_case.patient_id");
    expect(migration).toContain("booking.branch_id = gipal_case.branch_id");
    expect(migration).toContain("insertion_visit.id <> print_job.visit_id");
    expect(migration).toContain("invoice.status <> 'CANCELLED'");
    expect(migration).toContain("insertion_item.amount = 0");
  });

  it("leaves ambiguous matches and missing treatment jobs untouched", () => {
    expect(migration).toContain("case_match_count = 1");
    expect(migration).toContain("booking_match_count = 1");
    expect(migration).toContain("treatment_match_count = 1");
    expect(migration).toContain("gipal_case.insertion_treatment_job_id IS NULL");
    expect(migration).not.toMatch(/INSERT\s+INTO\s+public\.treatment_jobs/i);
    expect(migration).not.toMatch(/SET\s+status\s*=/i);
  });
});
