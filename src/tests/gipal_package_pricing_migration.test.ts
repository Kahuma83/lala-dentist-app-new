import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/manual-migrations/20270325000000_gipal_package_pricing.sql"),
  "utf-8"
);

describe("GIPAL package pricing migration", () => {
  it("uses the saved doctor-set package price and leaves insertion included", () => {
    expect(migration).toContain("v_print_job.price_snapshot");
    expect(migration).toContain("v_print_service_price + v_insertion_service_price");
    expect(migration).toContain("v_print_item.unit_price_snapshot <> v_print_package_price");
    expect(migration).toContain("v_print_item.amount <> v_print_package_price");
    expect(migration).toContain("v_insertion_item.unit_price_snapshot <> 0");
    expect(migration).toContain("v_insertion_item.amount <> 0");
  });

  it("preserves authenticated access to package registration", () => {
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.create_gipal_case(UUID, UUID, UUID, UUID) TO authenticated"
    );
  });
});
