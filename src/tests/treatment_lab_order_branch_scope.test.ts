import { describe, expect, it } from "vitest";
import { getTreatmentLabOrderBranchIds } from "../utils/treatmentLabOrderBranchScope";

const GEBANG_ID = "e3f2e047-387a-45a0-b0fb-300a856c871c";
const KENCONG_ID = "ac82d768-4ea8-4d9a-9e59-454ce9db03b4";

describe("treatment lab order branch scope", () => {
  it("uses unique UUID branches from a doctor's account, queue, treatments, and visits", () => {
    const branchIds = getTreatmentLabOrderBranchIds({
      accountBranchId: null,
      queueItems: [{ branchId: GEBANG_ID }, { branchId: KENCONG_ID }],
      treatments: [{ branchId: GEBANG_ID }],
      visits: [{ branchId: KENCONG_ID }],
      requireUuid: true
    });

    expect(branchIds).toEqual([GEBANG_ID, KENCONG_ID]);
  });

  it("ignores legacy slugs rather than sending them to UUID columns", () => {
    const branchIds = getTreatmentLabOrderBranchIds({
      accountBranchId: "branch-gebang",
      queueItems: [{ branchId: GEBANG_ID }],
      treatments: [],
      visits: [],
      requireUuid: true
    });

    expect(branchIds).toEqual([GEBANG_ID]);
  });

  it("preserves mock branch identifiers when Supabase UUIDs are not required", () => {
    const branchIds = getTreatmentLabOrderBranchIds({
      accountBranchId: "branch-gebang",
      queueItems: [{ branchId: "branch-kencong" }],
      treatments: [],
      visits: [],
      requireUuid: false
    });

    expect(branchIds).toEqual(["branch-gebang", "branch-kencong"]);
  });
});
