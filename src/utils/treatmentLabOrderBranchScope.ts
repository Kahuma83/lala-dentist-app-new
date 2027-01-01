import { QueueItem, PatientVisit, TreatmentJob } from "../types/domain";
import { isValidUUID } from "../repositories/supabaseRepositories";

interface TreatmentLabOrderBranchScope {
  accountBranchId?: string | null;
  queueItems: Pick<QueueItem, "branchId">[];
  treatments: Pick<TreatmentJob, "branchId">[];
  visits: Pick<PatientVisit, "branchId">[];
  requireUuid: boolean;
}

export const getTreatmentLabOrderBranchIds = ({
  accountBranchId,
  queueItems,
  treatments,
  visits,
  requireUuid
}: TreatmentLabOrderBranchScope): string[] => {
  const branchIds = [
    accountBranchId,
    ...queueItems.map((item) => item.branchId),
    ...treatments.map((treatment) => treatment.branchId),
    ...visits.map((visit) => visit.branchId)
  ];

  return [...new Set(branchIds
    .map((branchId) => branchId?.trim())
    .filter((branchId): branchId is string =>
      Boolean(branchId) && (!requireUuid || isValidUUID(branchId))
    ))];
};
