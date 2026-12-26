import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270328000000_gipal_cross_visit_invoice_link.sql"),
  "utf-8"
);

describe("GIPAL cross-visit invoice link migration", () => {
  it("allows only the exact insertion item of a matching GIPAL package", () => {
    expect(migration).toContain("gipal_case.insertion_invoice_item_id = p_invoice_item_id");
    expect(migration).toContain("invoice.visit_id = print_job.visit_id");
    expect(migration).toContain("insertion_job.visit_id <> print_job.visit_id");
    expect(migration).toContain("insertion_item.service_id = insertion_job.service_id");
    expect(migration).toContain("insertion_service.name ~*");
    expect(migration).toContain("AND NOT EXISTS (");
  });

  it("preserves the same-visit rule for non-GIPAL treatment links in both validators", () => {
    const validationCalls = migration.match(
      /NOT public\.is_gipal_package_insertion_invoice_link\(/g
    );
    expect(validationCalls).toHaveLength(2);
    expect(migration.match(/Tindakan dan invoice harus berasal dari kunjungan yang sama\./g))
      .toHaveLength(2);
  });

  it("retains active invoice duplicate checks and restricts direct helper execution", () => {
    expect(migration).toContain("existing_invoice.status <> 'CANCELLED'");
    expect(migration).toContain("Tindakan sudah tertaut ke baris invoice aktif.");
    expect(migration).toContain("Tindakan ini sudah tercantum pada invoice aktif.");
    expect(migration).toContain("FROM PUBLIC, anon, authenticated");
  });
});
