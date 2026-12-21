import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseTreatmentRepository } from "../repositories/supabaseRepositories";
import * as supabaseLib from "../lib/supabase";

describe("Supabase treatment repository", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabaseLib, "isSupabaseConfigured", "get").mockReturnValue(true);
  });

  it("loads treatment jobs across Supabase result pages", async () => {
    let requestedOffset = 0;
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `treatment-${index}`,
      created_at: "2026-12-01T00:00:00.000Z"
    }));
    const secondPage = [{ id: "older-lab-treatment", created_at: "2026-11-01T00:00:00.000Z" }];
    const query = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn((offset: number) => {
        requestedOffset = offset;
        return query;
      }),
      then: (
        resolve: (value: { data: typeof firstPage; error: null }) => unknown,
        reject?: (reason: unknown) => unknown
      ) => Promise.resolve({
        data: requestedOffset === 0 ? firstPage : secondPage,
        error: null
      }).then(resolve, reject)
    };
    const from = vi.spyOn(supabaseLib.supabase, "from").mockReturnValue(
      query as unknown as ReturnType<typeof supabaseLib.supabase.from>
    );

    const treatments = await new SupabaseTreatmentRepository().getTreatmentJobs();

    expect(from).toHaveBeenCalledTimes(2);
    expect(query.range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(query.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(treatments).toHaveLength(1001);
    expect(treatments[1000].id).toBe("older-lab-treatment");
  });
});
