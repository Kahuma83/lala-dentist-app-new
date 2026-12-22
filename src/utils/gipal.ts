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
