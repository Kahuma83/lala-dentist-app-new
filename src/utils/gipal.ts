import { MasterService, TreatmentJobStatus } from "../types/domain";

const serviceWords = (name: string): string[] =>
  name.normalize("NFKD").replace(/[^a-z0-9]+/gi, " ").toLowerCase().trim().split(/\s+/);

export const isGipalPrintService = (name: string): boolean => {
  const words = serviceWords(name);
  return words.includes("cetak") && words.includes("gipal");
};

export const isGipalInsertionService = (name: string): boolean => {
  const words = serviceWords(name);
  return words.includes("insersi") && words.includes("gipal");
};

export const getGipalInsertionService = (
  services: MasterService[]
): MasterService | undefined =>
  services.find((service) => service.isActive && isGipalInsertionService(service.name));

export const getGipalPackageInvoicePrices = (
  packagePriceSnapshot: number | null | undefined,
  printServicePrice: number,
  insertionServicePrice: number
): { printPrice: number; insertionPrice: number } => ({
  printPrice: packagePriceSnapshot ?? printServicePrice + insertionServicePrice,
  insertionPrice: 0
});

export const shouldAccrueDoctorCompensationForTreatment = (
  isGipalCase: boolean,
  serviceName: string
): boolean => !isGipalCase || isGipalPrintService(serviceName);

export const canAccrueGipalDoctorCompensation = (
  printStatus?: TreatmentJobStatus,
  insertionStatus?: TreatmentJobStatus
): boolean => {
  const completedStatuses = [TreatmentJobStatus.SELESAI, TreatmentJobStatus.DISERAHKAN];
  return Boolean(
    printStatus
    && insertionStatus
    && completedStatuses.includes(printStatus)
    && completedStatuses.includes(insertionStatus)
  );
};
