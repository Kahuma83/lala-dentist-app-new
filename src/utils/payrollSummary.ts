import { PayrollItem } from "../types/domain";

export type PayrollSummaryRow = {
  label: string;
  type: PayrollItem["type"];
  amount: number;
};

export const summarizePayrollItems = (
  items: Pick<PayrollItem, "descriptionSnapshot" | "amountSnapshot" | "type">[],
  isDoctor: boolean
): PayrollSummaryRow[] => {
  const totals = new Map<string, PayrollSummaryRow>();

  for (const item of items) {
    const description = item.descriptionSnapshot.trim().toLocaleLowerCase("id-ID");
    let label: string;

    if (item.type === "DEDUCTION") {
      if (/pajak|tax/.test(description)) {
        label = "Pajak";
      } else if (/ketidakhadiran|absen|attendance|cuti|leave|sakit/.test(description)) {
        label = "Cuti / Ketidakhadiran";
      } else {
        label = "Potongan Lainnya";
      }
    } else if (/gaji pokok|base salary/.test(description)) {
      label = "Gaji Pokok";
    } else if (/total insentif portal/.test(description)) {
      label = "Total Insentif";
    } else if (/referral/.test(description)) {
      label = "Insentif Referral";
    } else if (/sitting fee|uang duduk/.test(description)) {
      label = "Uang Duduk Dokter";
    } else if (/lembur|overtime/.test(description)) {
      label = "Lembur";
    } else if (/upah pengganti|replacement/.test(description)) {
      label = "Upah Pengganti";
    } else if (/jaspel|sharing dokter|kompensasi tindakan|komisi/.test(description)) {
      label = isDoctor ? "Jaspel / Insentif Tindakan" : "Insentif Tindakan";
    } else {
      label = "Penghasilan Lainnya";
    }

    const key = `${item.type}:${label}`;
    const current = totals.get(key);
    const amount = Number.isFinite(item.amountSnapshot) ? item.amountSnapshot : 0;
    totals.set(key, {
      label,
      type: item.type,
      amount: (current?.amount || 0) + amount
    });
  }

  return [...totals.values()].filter((row) => row.amount !== 0);
};
