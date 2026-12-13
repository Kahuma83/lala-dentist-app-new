import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountType, JournalSourceType, UserRole } from "../types/domain";

const { mockSupabase } = vi.hoisted(() => ({
  mockSupabase: { from: vi.fn() }
}));

vi.mock("../lib/supabase", () => ({
  supabase: mockSupabase,
  supabaseWriteClient: mockSupabase,
  isSupabaseConfigured: true
}));

import { SupabaseAccountingRepository } from "../repositories/supabaseRepositories";

const gebangBranchId = "00000000-0000-4000-8000-000000000001";
const invoiceId = "00000000-0000-4000-8000-000000000020";
const paymentId = "00000000-0000-4000-8000-000000000021";
const revenueAccount = {
  id: "00000000-0000-4000-8000-000000000010",
  code: "4000",
  name: "Pendapatan Tindakan Medis",
  account_type: AccountType.REVENUE,
  account_category: "TREATMENT_REVENUE",
  normal_balance: "CREDIT",
  is_active: true
};
const receivableAccount = {
  id: "00000000-0000-4000-8000-000000000011",
  code: "1100",
  name: "Piutang Pasien",
  account_type: AccountType.ASSET,
  account_category: "ACCOUNTS_RECEIVABLE",
  normal_balance: "DEBIT",
  is_active: true
};
const ledgerRows = [
  {
    id: "line-invoice-revenue",
    branch_id: gebangBranchId,
    debit: 0,
    credit: 1700000,
    description: `Pendapatan Jasa Medis atas Invoice #${invoiceId}`,
    journal: {
      id: "journal-invoice",
      journal_number: "JRN-GEB-20261015-0001",
      journal_date: "2026-10-15",
      branch_id: gebangBranchId,
      description: "Pengakuan invoice",
      source_type: JournalSourceType.INVOICE,
      source_id: invoiceId,
      status: "POSTED",
      posted_at: "2026-10-15T09:00:00Z",
      created_at: "2026-10-15T09:00:00Z"
    },
    account: revenueAccount
  },
  {
    id: "line-invoice-ar",
    branch_id: gebangBranchId,
    debit: 1700000,
    credit: 0,
    description: `Piutang Pasien atas Invoice #${invoiceId}`,
    journal: {
      id: "journal-invoice",
      journal_number: "JRN-GEB-20261015-0001",
      journal_date: "2026-10-15",
      branch_id: gebangBranchId,
      description: "Pengakuan invoice",
      source_type: JournalSourceType.INVOICE,
      source_id: invoiceId,
      status: "POSTED",
      posted_at: "2026-10-15T09:00:00Z",
      created_at: "2026-10-15T09:00:00Z"
    },
    account: receivableAccount
  },
  {
    id: "line-payment-ar",
    branch_id: gebangBranchId,
    debit: 0,
    credit: 1700000,
    description: `Pelunasan Piutang Pasien Invoice #${invoiceId} - Pembayaran #${paymentId}`,
    journal: {
      id: "journal-payment",
      journal_number: "JRN-GEB-20261015-0002",
      journal_date: "2026-10-15",
      branch_id: gebangBranchId,
      description: "Penerimaan kas",
      source_type: JournalSourceType.PAYMENT,
      source_id: paymentId,
      status: "POSTED",
      posted_at: "2026-10-15T09:10:00Z",
      created_at: "2026-10-15T09:10:00Z"
    },
    account: receivableAccount
  }
];

describe("Supabase financial reporting", () => {
  const repository = new SupabaseAccountingRepository();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase.from.mockImplementation((table: string) => {
      const rows = table === "journal_lines"
        ? ledgerRows
        : table === "chart_of_accounts"
          ? [revenueAccount, receivableAccount]
          : table === "invoices"
            ? [{ id: invoiceId, invoice_number: "INV/GEB/202610/0001" }]
            : table === "payment_transactions"
              ? [{ id: paymentId, receipt_number: "KWT/GEB/202610/0001", invoice_id: invoiceId }]
          : [];
      let rangeStart = 0;
      let rangeEnd = rows.length - 1;
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        neq: vi.fn(() => query),
        gte: vi.fn(() => query),
        lte: vi.fn(() => query),
        order: vi.fn(() => query),
        in: vi.fn(() => query),
        range: vi.fn((start: number, end: number) => {
          rangeStart = start;
          rangeEnd = end;
          return query;
        }),
        maybeSingle: vi.fn(async () => ({
          data: table === "dental_branches" ? { name: "Cabang Gebang" } : null,
          error: null
        })),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve({ data: rows.slice(rangeStart, rangeEnd + 1), error: null }).then(resolve, reject)
      };
      return query;
    });
  });

  it("builds branch-scoped ledger history from posted journal lines", async () => {
    const entries = await repository.getLedgerEntries(
      { branchId: gebangBranchId },
      UserRole.BRANCH_ADMIN,
      gebangBranchId
    );

    expect(entries).toHaveLength(3);
    expect(entries.every((entry) => entry.branchId === gebangBranchId)).toBe(true);
    expect(entries.find((entry) =>
      entry.sourceType === JournalSourceType.INVOICE && entry.accountCode === "4000"
    )?.credit).toBe(1700000);
    expect(entries.find((entry) => entry.sourceType === JournalSourceType.PAYMENT)?.journalNumber)
      .toBe("JRN-GEB-20261015-0002");
    expect(entries.find((entry) => entry.accountCode === "4000")?.description)
      .toContain("INV/GEB/202610/0001");
    expect(entries.find((entry) => entry.sourceType === JournalSourceType.PAYMENT)?.description)
      .toContain("INV/GEB/202610/0001");
    expect(entries.find((entry) => entry.sourceType === JournalSourceType.PAYMENT)?.description)
      .toContain("KWT/GEB/202610/0001");
    expect(entries.find((entry) => entry.sourceType === JournalSourceType.PAYMENT)?.description)
      .not.toContain(invoiceId);
  });

  it("calculates P&L from posted revenue/expense lines and excludes balance-sheet accounts", async () => {
    const report = await repository.getIncomeStatementReport(
      { branchId: gebangBranchId },
      UserRole.SUPER_ADMIN,
      gebangBranchId
    );

    expect(report.branchName).toBe("Cabang Gebang");
    expect(report.totalRevenue).toBe(1700000);
    expect(report.totalExpense).toBe(0);
    expect(report.netIncome).toBe(1700000);
    expect(report.revenues).toHaveLength(1);
    expect(report.dailyRevenues).toEqual([{ date: "2026-10-15", amount: 1700000 }]);
  });

  it("loads every page of journal lines and groups revenue by journal date", async () => {
    const manyLedgerRows = Array.from({ length: 1001 }, (_, index) => ({
      ...ledgerRows[0],
      id: `line-invoice-revenue-${index}`,
      journal: {
        ...ledgerRows[0].journal,
        journal_date: index < 600 ? "2026-10-14" : "2026-10-15"
      },
      credit: 1000
    }));
    mockSupabase.from.mockImplementation((table: string) => {
      const rows = table === "journal_lines"
        ? manyLedgerRows
        : table === "chart_of_accounts"
          ? [revenueAccount, receivableAccount]
          : [];
      let rangeStart = 0;
      let rangeEnd = rows.length - 1;
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        neq: vi.fn(() => query),
        gte: vi.fn(() => query),
        lte: vi.fn(() => query),
        order: vi.fn(() => query),
        in: vi.fn(() => query),
        range: vi.fn((start: number, end: number) => {
          rangeStart = start;
          rangeEnd = end;
          return query;
        }),
        maybeSingle: vi.fn(async () => ({ data: { name: "Cabang Gebang" }, error: null })),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve({ data: rows.slice(rangeStart, rangeEnd + 1), error: null }).then(resolve, reject)
      };
      return query;
    });

    const report = await repository.getIncomeStatementReport(
      { branchId: gebangBranchId },
      UserRole.SUPER_ADMIN,
      gebangBranchId
    );

    expect(report.totalRevenue).toBe(1001000);
    expect(report.dailyRevenues).toEqual([
      { date: "2026-10-14", amount: 600000 },
      { date: "2026-10-15", amount: 401000 }
    ]);
  });

  it("batches invoice reference lookups to avoid oversized API requests", async () => {
    const invoiceRecords = Array.from({ length: 250 }, (_, index) => {
      const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
      return { id, invoice_number: `INV-GEB-${index + 1}` };
    });
    const invoiceJournalRows = invoiceRecords.map((invoice, index) => ({
      ...ledgerRows[0],
      id: `line-invoice-revenue-${index}`,
      description: `Pendapatan Invoice #${invoice.id}`,
      journal: {
        ...ledgerRows[0].journal,
        id: `journal-invoice-${index}`,
        source_id: invoice.id
      },
      account: revenueAccount
    }));
    const requestedInvoiceBatchSizes: number[] = [];

    mockSupabase.from.mockImplementation((table: string) => {
      const rows = table === "journal_lines"
        ? invoiceJournalRows
        : table === "chart_of_accounts"
          ? [revenueAccount, receivableAccount]
          : table === "invoices"
            ? invoiceRecords
            : [];
      let requestedIds: string[] = [];
      let rangeStart = 0;
      let rangeEnd = rows.length - 1;
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        neq: vi.fn(() => query),
        gte: vi.fn(() => query),
        lte: vi.fn(() => query),
        order: vi.fn(() => query),
        in: vi.fn((_column: string, ids: string[]) => {
          if (table === "invoices") requestedInvoiceBatchSizes.push(ids.length);
          requestedIds = ids;
          return query;
        }),
        range: vi.fn((start: number, end: number) => {
          rangeStart = start;
          rangeEnd = end;
          return query;
        }),
        maybeSingle: vi.fn(async () => ({ data: { name: "Cabang Gebang" }, error: null })),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
          if (table === "invoices" && requestedIds.length > 100) {
            return Promise.resolve({ data: null, error: { message: "Bad Request" } }).then(resolve, reject);
          }
          const matchingRows = table === "invoices"
            ? rows.filter((row) => requestedIds.includes(row.id))
            : rows;
          return Promise.resolve({
            data: matchingRows.slice(rangeStart, rangeEnd + 1),
            error: null
          }).then(resolve, reject);
        }
      };
      return query;
    });

    const entries = await repository.getLedgerEntries(
      { branchId: gebangBranchId },
      UserRole.SUPER_ADMIN,
      gebangBranchId
    );

    expect(entries).toHaveLength(250);
    expect(requestedInvoiceBatchSizes).toEqual([100, 100, 50]);
    expect(entries[0].description).toContain("INV-GEB-1");
  });

  it("rejects income statement access for branch admins", async () => {
    await expect(
      repository.getIncomeStatementReport(
        { branchId: gebangBranchId },
        UserRole.BRANCH_ADMIN,
        gebangBranchId
      )
    ).rejects.toThrow("Akses ditolak");
  });

  it("limits finance review requests to the branch assigned to branch admins", async () => {
    await repository.listBranchFinanceReviewRequests(UserRole.BRANCH_ADMIN, gebangBranchId);

    expect(mockSupabase.from).toHaveBeenCalledWith("branch_finance_review_requests");
    const query = mockSupabase.from.mock.results[0].value;
    expect(query.eq).toHaveBeenCalledWith("branch_id", gebangBranchId);
  });

  it("rejects finance review request access or changes for unrelated roles", async () => {
    await expect(repository.listBranchFinanceReviewRequests(UserRole.DOCTOR, null))
      .rejects.toThrow("Akses ditolak");
    await expect(
      repository.createBranchFinanceReviewRequest(
        { category: "OTHER", description: "Mohon pemeriksaan." },
        "Owner",
        UserRole.SUPER_ADMIN,
        gebangBranchId
      )
    ).rejects.toThrow("Akses ditolak");
    await expect(
      repository.updateBranchFinanceReviewRequest(
        "request-1",
        "RESOLVED",
        "Sudah diperiksa.",
        "Admin",
        UserRole.BRANCH_ADMIN
      )
    ).rejects.toThrow("Akses ditolak");
  });

  it("calculates account balances from the matching account's ledger movements", async () => {
    const balance = await repository.getAccountBalance(
      revenueAccount.id,
      gebangBranchId,
      undefined,
      UserRole.BRANCH_ADMIN,
      gebangBranchId
    );

    expect(balance.accountCode).toBe("4000");
    expect(balance.totalCredit).toBe(1700000);
    expect(balance.balance).toBe(1700000);
  });
});
