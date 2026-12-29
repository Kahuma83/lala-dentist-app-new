import { PatientVisit, QueueItem, QueueStatus, VisitStatus } from "../types/domain";

export function getCheckedInBookingIds(
  queueItems: QueueItem[],
  visits: PatientVisit[]
): Set<string> {
  const ids = new Set<string>();
  const visitsById = new Map(visits.map((visit) => [visit.id, visit]));

  visits.forEach((visit) => {
    if (visit.bookingId && visit.visitStatus !== VisitStatus.CANCELLED) {
      ids.add(visit.bookingId);
    }
  });

  queueItems.forEach((queueItem) => {
    if (queueItem.status === QueueStatus.CANCELLED) return;
    if (queueItem.bookingId) ids.add(queueItem.bookingId);
    const visit = visitsById.get(queueItem.visitId);
    if (visit?.bookingId && visit.visitStatus !== VisitStatus.CANCELLED) {
      ids.add(visit.bookingId);
    }
  });

  return ids;
}
