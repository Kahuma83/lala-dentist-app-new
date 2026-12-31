import { describe, expect, it } from "vitest";
import { createSuperAdminRecapWorkbook } from "../utils/superAdminRecapExcel";

describe("Super Admin recap Excel workbook", () => {
  it("exports the requested branch sheets and summarizes only approved overtime", () => {
    const workbook = createSuperAdminRecapWorkbook({
      periodLabel: "2026-12 s.d. 2026-12",
      balanceAsOf: "2026-12-31",
      branches: [
        { id: "branch-ambulu", name: "Ambulu" },
        { id: "branch-gebang", name: "Gebang" }
      ],
      expenses: [{
        branchId: "branch-ambulu",
        branchName: "Ambulu",
        date: "2026-12-10",
        journalNumber: "JRN-001",
        description: "Listrik",
        paymentMethod: "TRANSFER",
        cashSource: "CENTRAL",
        amount: 100000
      }],
      bankBalances: [
        {
          branchId: "branch-ambulu",
          branchName: "Ambulu",
          accountCode: "1010",
          accountName: "Bank Cabang",
          balance: 500000
        },
        {
          branchId: "branch-gebang",
          branchName: "Gebang",
          accountCode: "1010",
          accountName: "Bank Cabang",
          balance: 250000
        }
      ],
      doctorJapel: [{
        branchId: "branch-ambulu",
        branchName: "Ambulu",
        date: "2026-12-10",
        staffName: "drg. Dewi",
        position: "Dokter",
        patientName: "Pasien A",
        treatmentName: "Tambal Gigi",
        type: "PERCENTAGE",
        amount: 75000
      }],
      staffIncentives: [{
        branchId: "branch-gebang",
        branchName: "Gebang",
        date: "2026-12-10",
        staffName: "Marsa",
        position: "Asisten",
        patientName: "Pasien B",
        treatmentName: "Referral",
        type: "STAFF_VISIT_REFERRAL",
        amount: 15000
      }],
      overtime: [
        {
          branchId: "branch-ambulu",
          branchName: "Ambulu",
          date: "2026-12-11",
          staffName: "Marsa",
          minutes: 60,
          status: "APPROVED",
          amount: 30000
        },
        {
          branchId: "branch-gebang",
          branchName: "Gebang",
          date: "2026-12-12",
          staffName: "Rani",
          minutes: 30,
          status: "SUBMITTED",
          amount: 10000
        }
      ]
    });

    expect(workbook.SheetNames).toEqual([
      "Ringkasan Cabang",
      "Pengeluaran",
      "Saldo Rekening",
      "Japel Dokter",
      "Insentif Admin Asisten",
      "Lembur"
    ]);

    const summary = workbook.Sheets["Ringkasan Cabang"];
    expect(summary?.A5?.v).toBe("Ambulu");
    expect(summary?.B5?.v).toBe(100000);
    expect(summary?.C5?.v).toBe(500000);
    expect(summary?.D5?.v).toBe(75000);
    expect(summary?.E5?.v).toBe(0);
    expect(summary?.F5?.v).toBe(30000);
    expect(summary?.A6?.v).toBe("Gebang");
    expect(summary?.E6?.v).toBe(15000);
    expect(summary?.F6?.v).toBe(0);

    expect(workbook.Sheets["Japel Dokter"]?.G2?.v).toBe(75000);
    expect(workbook.Sheets["Saldo Rekening"]?.E3?.v).toBe(250000);
  });
});
