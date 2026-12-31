import { beforeEach, describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { MockDatabase } from "../data/mockData";
import { MockAccountingRepository } from "../repositories/mockRepositories";
import { UserRole } from "../types/domain";

describe("Branch finance review requests", () => {
  let repository: MockAccountingRepository;

  beforeEach(() => {
    MockDatabase.resetInstance();
    repository = new MockAccountingRepository();
  });

  it("allows branch admins to submit requests only for their assigned branch", async () => {
    const request = await repository.createBranchFinanceReviewRequest(
      {
        category: "INVOICE",
        reference: "INV-001",
        differenceAmount: 25000,
        description: "Nominal pada kwitansi berbeda dengan invoice."
      },
      "Admin Gebang",
      UserRole.BRANCH_ADMIN,
      "branch-gebang"
    );

    expect(request.branchId).toBe("branch-gebang");
    expect(request.status).toBe("PENDING");
    expect(await repository.listBranchFinanceReviewRequests(UserRole.BRANCH_ADMIN, "branch-ambulu"))
      .toHaveLength(0);
    expect(await repository.listBranchFinanceReviewRequests(UserRole.SUPER_ADMIN)).toHaveLength(1);
  });

  it("allows only super admins to respond to and resolve requests", async () => {
    const request = await repository.createBranchFinanceReviewRequest(
      { category: "EXPENSE", description: "Mohon cek pencatatan pengeluaran." },
      "Admin Gebang",
      UserRole.BRANCH_ADMIN,
      "branch-gebang"
    );

    await expect(
      repository.updateBranchFinanceReviewRequest(
        request.id,
        "RESOLVED",
        "Sudah diperiksa.",
        "Admin Gebang",
        UserRole.BRANCH_ADMIN
      )
    ).rejects.toThrow("Akses ditolak");

    const updated = await repository.updateBranchFinanceReviewRequest(
      request.id,
      "RESOLVED",
      "Sudah diperiksa.",
      "Owner",
      UserRole.SUPER_ADMIN
    );
    expect(updated.status).toBe("RESOLVED");
    expect(updated.ownerResponse).toBe("Sudah diperiksa.");
    expect(updated.reviewedByName).toBe("Owner");
  });

  it("requires a branch-admin identity to submit a request", async () => {
    await expect(
      repository.createBranchFinanceReviewRequest(
        { category: "OTHER", description: "Perlu pemeriksaan transaksi." },
        "Owner",
        UserRole.SUPER_ADMIN,
        "branch-gebang"
      )
    ).rejects.toThrow("Akses ditolak");
  });

  it("restricts income statement access to super admins", async () => {
    await expect(
      repository.getIncomeStatementReport(undefined, UserRole.BRANCH_ADMIN, "branch-gebang")
    ).rejects.toThrow("Akses ditolak");
  });
});

describe("Branch finance review request RLS migration", () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/manual-migrations/20261207000000_branch_finance_review_requests.sql"),
    "utf-8"
  );

  it("scopes branch-admin requests to assigned branches and restricts updates to super admins", () => {
    expect(migration).toContain("public.user_can_access_branch(branch_id)");
    expect(migration).toContain("created_by = auth.uid()");
    expect(migration).toContain('CREATE POLICY "Super admins update finance review requests"');
    expect(migration).toContain("WITH CHECK (public.is_super_admin())");
  });
});
