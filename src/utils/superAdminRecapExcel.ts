import * as XLSX from "xlsx";

export interface RecapExcelBranch {
  id: string;
  name: string;
}

export interface RecapExcelExpense {
  branchId: string | null;
  branchName: string;
  date: string;
  journalNumber: string;
  description: string;
  paymentMethod: string;
  cashSource: string;
  amount: number;
}

export interface RecapExcelBankBalance {
  branchId: string;
  branchName: string;
  accountCode: string;
  accountName: string;
  balance: number;
}

export interface RecapExcelCompensation {
  branchId: string | null;
  branchName: string;
  date: string;
  staffName: string;
  position: string;
  patientName: string;
  treatmentName: string;
  type: string;
  amount: number;
}

export interface RecapExcelOvertime {
  branchId: string;
  branchName: string;
  date: string;
  staffName: string;
  minutes: number;
  status: string;
  amount: number;
}

export interface SuperAdminRecapExcelData {
  periodLabel: string;
  balanceAsOf: string;
  branches: RecapExcelBranch[];
  expenses: RecapExcelExpense[];
  bankBalances: RecapExcelBankBalance[];
  doctorJapel: RecapExcelCompensation[];
  staffIncentives: RecapExcelCompensation[];
  overtime: RecapExcelOvertime[];
}

interface BranchTotals {
  branchId: string | null;
  branchName: string;
  expenses: number;
  bankBalance: number;
  doctorJapel: number;
  staffIncentives: number;
  overtime: number;
}

const CURRENCY_FORMAT = '"Rp" #,##0;[Red]-"Rp" #,##0';

function appendSheet(
  workbook: XLSX.WorkBook,
  name: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  widths: number[],
  currencyColumns: number[] = [],
  dataStartRow = 1
): void {
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  worksheet["!cols"] = widths.map((wch) => ({ wch }));

  const range = worksheet["!ref"] ? XLSX.utils.decode_range(worksheet["!ref"]) : null;
  if (range) {
    for (let row = dataStartRow; row <= range.e.r; row += 1) {
      for (const column of currencyColumns) {
        const cell = worksheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (cell && typeof cell.v === "number") cell.z = CURRENCY_FORMAT;
      }
    }
  }

  XLSX.utils.book_append_sheet(workbook, worksheet, name);
}

export function createSuperAdminRecapWorkbook(data: SuperAdminRecapExcelData): XLSX.WorkBook {
  const totalsByBranch = new Map<string, BranchTotals>();
  const getBranchTotals = (branchId: string | null, branchName: string): BranchTotals => {
    const key = branchId || `unassigned:${branchName}`;
    const existing = totalsByBranch.get(key);
    if (existing) return existing;
    const totals: BranchTotals = {
      branchId,
      branchName,
      expenses: 0,
      bankBalance: 0,
      doctorJapel: 0,
      staffIncentives: 0,
      overtime: 0
    };
    totalsByBranch.set(key, totals);
    return totals;
  };

  data.branches.forEach((branch) => getBranchTotals(branch.id, branch.name));
  data.expenses.forEach((row) => {
    getBranchTotals(row.branchId, row.branchName).expenses += row.amount;
  });
  data.bankBalances.forEach((row) => {
    getBranchTotals(row.branchId, row.branchName).bankBalance += row.balance;
  });
  data.doctorJapel.forEach((row) => {
    getBranchTotals(row.branchId, row.branchName).doctorJapel += row.amount;
  });
  data.staffIncentives.forEach((row) => {
    getBranchTotals(row.branchId, row.branchName).staffIncentives += row.amount;
  });
  data.overtime.forEach((row) => {
    if (row.status === "APPROVED" || row.status === "PAID") {
      getBranchTotals(row.branchId, row.branchName).overtime += row.amount;
    }
  });

  const workbook = XLSX.utils.book_new();
  const summaryRows: Array<Array<string | number>> = [
    ["Periode", data.periodLabel],
    ["Saldo rekening per", data.balanceAsOf],
    [],
    ["Cabang", "Pengeluaran", "Saldo Rekening", "Japel Dokter", "Insentif Admin/Asisten", "Lembur Disetujui/Dibayar"],
    ...Array.from(totalsByBranch.values())
      .sort((left, right) => left.branchName.localeCompare(right.branchName, "id"))
      .map((row) => [
        row.branchName,
        row.expenses,
        row.bankBalance,
        row.doctorJapel,
        row.staffIncentives,
        row.overtime
      ])
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet["!cols"] = [28, 20, 20, 20, 24, 28].map((wch) => ({ wch }));
  const summaryRange = summarySheet["!ref"] ? XLSX.utils.decode_range(summarySheet["!ref"]) : null;
  if (summaryRange) {
    for (let row = 4; row <= summaryRange.e.r; row += 1) {
      for (const column of [1, 2, 3, 4, 5]) {
        const cell = summarySheet[XLSX.utils.encode_cell({ r: row, c: column })];
        if (cell && typeof cell.v === "number") cell.z = CURRENCY_FORMAT;
      }
    }
  }
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Ringkasan Cabang");

  appendSheet(workbook, "Pengeluaran",
    ["Tanggal", "Cabang", "No. Jurnal", "Keterangan", "Metode Bayar", "Sumber Kas", "Nominal"],
    data.expenses.map((row) => [
      row.date, row.branchName, row.journalNumber, row.description, row.paymentMethod,
      row.cashSource, row.amount
    ]),
    [14, 24, 24, 44, 18, 18, 20],
    [6]
  );
  appendSheet(workbook, "Saldo Rekening",
    ["Cabang", "Kode Rekening", "Nama Rekening", "Saldo per", "Nominal Saldo"],
    data.bankBalances.map((row) => [
      row.branchName, row.accountCode, row.accountName, data.balanceAsOf, row.balance
    ]),
    [24, 16, 36, 16, 20],
    [4]
  );
  appendSheet(workbook, "Japel Dokter",
    ["Tanggal", "Dokter", "Cabang", "Pasien", "Tindakan", "Jenis", "Nominal Japel"],
    data.doctorJapel.map((row) => [
      row.date, row.staffName, row.branchName, row.patientName, row.treatmentName, row.type, row.amount
    ]),
    [14, 24, 24, 28, 38, 24, 20],
    [6]
  );
  appendSheet(workbook, "Insentif Admin Asisten",
    ["Tanggal", "Nama", "Posisi", "Cabang", "Pasien", "Tindakan", "Jenis", "Nominal Insentif"],
    data.staffIncentives.map((row) => [
      row.date, row.staffName, row.position, row.branchName, row.patientName,
      row.treatmentName, row.type, row.amount
    ]),
    [14, 24, 20, 24, 28, 38, 24, 20],
    [7]
  );
  appendSheet(workbook, "Lembur",
    ["Tanggal", "Nama", "Cabang", "Menit Disetujui", "Status", "Nominal"],
    data.overtime.map((row) => [
      row.date, row.staffName, row.branchName, row.minutes, row.status, row.amount
    ]),
    [14, 24, 24, 20, 20, 20],
    [5]
  );

  return workbook;
}
