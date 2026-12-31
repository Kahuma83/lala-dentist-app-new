import { beforeEach, describe, expect, it, vi } from "vitest";
import { JournalSourceType, JournalStatus, UserRole } from "../types/domain";

const { mockSupabase } = vi.hoisted(() => ({
  mockSupabase: { from: vi.fn() }
}));

vi.mock("../lib/supabase", () => ({
  supabase: mockSupabase,
  supabaseWriteClient: mockSupabase,
  isSupabaseConfigured: true
}));

import { SupabaseAccountingRepository } from "../repositories/supabaseRepositories";

describe("Supabase accounting journal queries", () => {
  const repository = new SupabaseAccountingRepository();
  let filters: Array<[string, string, unknown]>;
  let selectedColumns: string | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    filters = [];
    selectedColumns = undefined;

    mockSupabase.from.mockImplementation(() => {
      const query = {
        select: vi.fn((columns: string) => {
          selectedColumns = columns;
          return query;
        }),
        order: vi.fn(() => query),
        eq: vi.fn((column: string, value: unknown) => {
          filters.push(["eq", column, value]);
          return query;
        }),
        gte: vi.fn((column: string, value: unknown) => {
          filters.push(["gte", column, value]);
          return query;
        }),
        lte: vi.fn((column: string, value: unknown) => {
          filters.push(["lte", column, value]);
          return query;
        }),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve, reject)
      };
      return query;
    });
  });

  it("applies the assigned branch and journal filters in the database query", async () => {
    const assignedBranchId = "00000000-0000-4000-8000-000000000001";
    const otherBranchId = "00000000-0000-4000-8000-000000000002";

    await repository.getJournals(
      {
        branchId: otherBranchId,
        status: JournalStatus.POSTED,
        sourceType: JournalSourceType.PAYMENT,
        sourceId: "payment-1",
        dateFrom: "2026-12-01",
        dateTo: "2026-12-31"
      },
      UserRole.BRANCH_ADMIN,
      assignedBranchId
    );

    expect(filters).toEqual([
      ["eq", "branch_id", assignedBranchId],
      ["eq", "status", JournalStatus.POSTED],
      ["eq", "source_type", JournalSourceType.PAYMENT],
      ["eq", "source_id", "payment-1"],
      ["gte", "journal_date", "2026-12-01"],
      ["lte", "journal_date", "2026-12-31"]
    ]);
    expect(selectedColumns).toBeDefined();
    expect(selectedColumns).not.toBe("*");
  });
});
