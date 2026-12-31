import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseCompensationRepository } from "../repositories/supabaseRepositories";
import * as supabaseLib from "../lib/supabase";
import { UserRole } from "../types/domain";

describe("Supabase compensation repository", () => {
  let compensationRepo: SupabaseCompensationRepository;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabaseLib, "isSupabaseConfigured", "get").mockReturnValue(true);
    compensationRepo = new SupabaseCompensationRepository();
  });

  it("corrects an accrual date through the guarded audit RPC", async () => {
    const accrualId = "00000000-0000-4000-8000-000000000001";
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
      data: {
        id: accrualId,
        staff_id: "00000000-0000-4000-8000-000000000002",
        branch_id: "00000000-0000-4000-8000-000000000003",
        amount: 15000,
        source_id: "00000000-0000-4000-8000-000000000004",
        accrued_at: "2026-11-29T00:00:00.000Z"
      },
      error: null
    } as any);

    const corrected = await compensationRepo.correctAccrualDate(
      accrualId,
      "2026-11-29",
      "Pembayaran diterima November, terlambat dicatat.",
      UserRole.SUPER_ADMIN
    );

    expect(rpc).toHaveBeenCalledWith("correct_compensation_accrual_date", {
      p_accrual_id: accrualId,
      p_accrued_date: "2026-11-29",
      p_reason: "Pembayaran diterima November, terlambat dicatat."
    });
    expect(corrected.accruedAt).toBe("2026-11-29T00:00:00.000Z");
  });

  it("rejects non-super-admin users before calling the database", async () => {
    const rpc = vi.spyOn(supabaseLib.supabase, "rpc");

    await expect(
      compensationRepo.correctAccrualDate(
        "00000000-0000-4000-8000-000000000001",
        "2026-11-29",
        "Alasan koreksi",
        UserRole.BRANCH_ADMIN
      )
    ).rejects.toThrow("Hanya Super Admin");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("surfaces database guards when the accrual is already posted or in payroll", async () => {
    vi.spyOn(supabaseLib.supabase, "rpc").mockResolvedValue({
      data: null,
      error: { message: "Akrual sudah masuk payroll dan tidak dapat dikoreksi." }
    } as any);

    await expect(
      compensationRepo.correctAccrualDate(
        "00000000-0000-4000-8000-000000000001",
        "2026-11-29",
        "Pembayaran terlambat dicatat",
        UserRole.SUPER_ADMIN
      )
    ).rejects.toThrow("Akrual sudah masuk payroll");
  });
});
