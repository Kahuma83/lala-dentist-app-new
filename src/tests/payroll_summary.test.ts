import { describe, expect, it } from "vitest";
import { summarizePayrollItems } from "../utils/payrollSummary";

describe("payroll slip summary", () => {
  it("groups doctor earnings and deductions without exposing source details", () => {
    const rows = summarizePayrollItems([
      { descriptionSnapshot: "Gaji Pokok Periode 12/2026", amountSnapshot: 15_000_000, type: "EARNING" },
      { descriptionSnapshot: "Sharing Dokter - Kompensasi Tindakan (#accrual-1)", amountSnapshot: 1_000_000, type: "EARNING" },
      { descriptionSnapshot: "Sharing Dokter - Kompensasi Tindakan (#accrual-2)", amountSnapshot: 500_000, type: "EARNING" },
      { descriptionSnapshot: "Lembur Disetujui (2 jam / 2026-12-12)", amountSnapshot: 100_000, type: "EARNING" },
      { descriptionSnapshot: "Potongan Ketidakhadiran (LEAVE / 2026-12-23)", amountSnapshot: 60_000, type: "DEDUCTION" },
      { descriptionSnapshot: "Potongan Pajak (2.5% dari bruto)", amountSnapshot: 415_000, type: "DEDUCTION" }
    ], true);

    expect(rows).toEqual([
      { label: "Gaji Pokok", type: "EARNING", amount: 15_000_000 },
      { label: "Jaspel / Insentif Tindakan", type: "EARNING", amount: 1_500_000 },
      { label: "Lembur", type: "EARNING", amount: 100_000 },
      { label: "Cuti / Ketidakhadiran", type: "DEDUCTION", amount: 60_000 },
      { label: "Pajak", type: "DEDUCTION", amount: 415_000 }
    ]);
    expect(JSON.stringify(rows)).not.toContain("accrual");
    expect(JSON.stringify(rows)).not.toContain("2026-12-23");
  });

  it("labels referral incentives for non-doctor staff", () => {
    const rows = summarizePayrollItems([
      { descriptionSnapshot: "Insentif Referral Kunjungan (#referral-id)", amountSnapshot: 3_000, type: "EARNING" }
    ], false);

    expect(rows).toEqual([
      { label: "Insentif Referral", type: "EARNING", amount: 3_000 }
    ]);
  });

  it("groups portal incentive types into one total", () => {
    const rows = summarizePayrollItems([
      { descriptionSnapshot: "Total Insentif Portal (#referral-id)", amountSnapshot: 572_000, type: "EARNING" },
      { descriptionSnapshot: "Total Insentif Portal (#treatment-id)", amountSnapshot: 24_000, type: "EARNING" }
    ], false);

    expect(rows).toEqual([
      { label: "Total Insentif", type: "EARNING", amount: 596_000 }
    ]);
  });
});
