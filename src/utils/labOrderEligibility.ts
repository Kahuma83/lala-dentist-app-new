import {
  LabOrder,
  MasterService,
  TreatmentJob,
  TreatmentJobStatus
} from "../types/domain";
import { isGipalPrintService } from "./gipal";

export function isLabOrderCandidateService(
  service: Pick<MasterService, "name" | "category" | "clinicalCategory" | "requiresLab">
): boolean {
  if (service.requiresLab || isGipalPrintService(service.name)) return true;

  const categories = [service.category, service.clinicalCategory]
    .filter((category): category is string => Boolean(category))
    .map((category) => category.toUpperCase().replace(/[^A-Z0-9]/g, ""));

  return categories.some((category) => category.includes("PROSTHODONTIC") || category === "GIGIPALSU")
    || /\b(gigi\s*(palsu|tiruan)|denture)\b/i.test(service.name);
}

export function isPendingLabOrderTreatment(
  treatment: Pick<TreatmentJob, "branchId" | "labRequestedAt" | "serviceId" | "status">,
  service: Pick<MasterService, "name" | "category" | "clinicalCategory" | "requiresLab"> | undefined,
  hasLabOrder: boolean,
  branchFilter?: string | null
): boolean {
  return Boolean(
    treatment.labRequestedAt
    && service
    && isLabOrderCandidateService(service)
    && !hasLabOrder
    && treatment.status === TreatmentJobStatus.MENUNGGU_LAB
    && (!branchFilter || treatment.branchId === branchFilter)
  );
}

export function isLateLabOrderCorrectionCandidate(
  treatment: Pick<TreatmentJob, "branchId" | "status">,
  service: Pick<MasterService, "name" | "category" | "clinicalCategory" | "requiresLab"> | undefined,
  hasLabOrder: boolean,
  branchFilter?: string | null
): boolean {
  return Boolean(
    service
    && isLabOrderCandidateService(service)
    && !hasLabOrder
    && (treatment.status === TreatmentJobStatus.SELESAI || treatment.status === TreatmentJobStatus.DISERAHKAN)
    && (!branchFilter || treatment.branchId === branchFilter)
  );
}

export function isLabOrderResolved(
  order: Pick<LabOrder, "status" | "invoiceReceivedAt">,
  treatmentStatus?: TreatmentJob["status"] | null,
  patientInvoiceOutstanding = 0,
  completedGipalInsertion = false
): boolean {
  if (patientInvoiceOutstanding > 0) return false;
  if (order.status === "CANCELLED") return true;
  if (order.status !== "RECEIVED" || !order.invoiceReceivedAt) return false;

  return completedGipalInsertion
    || treatmentStatus === TreatmentJobStatus.SELESAI
    || treatmentStatus === TreatmentJobStatus.DISERAHKAN
    || treatmentStatus === TreatmentJobStatus.DIBATALKAN;
}
