import { Booking, BookingStatus, PatientVisit, QueueItem, QueueStatus, VisitStatus } from "../types/domain";
import { getCheckedInBookingIds } from "./bookingCheckInUtils";
import { getOperationalDateString } from "./dateUtils";

export function mergeDoctorQueueSources(
  branchQueueItems: QueueItem[],
  doctorQueueItems: QueueItem[],
  branchId: string,
  doctorId: string,
  operationalDate: string
): QueueItem[] {
  const inScope = [...branchQueueItems, ...doctorQueueItems].filter((item) =>
    item.branchId === branchId &&
    item.doctorId === doctorId &&
    getOperationalDateString(item.arrivalAt || item.checkInTime || item.createdAt) === operationalDate
  );
  return inScope.filter((item, index, items) =>
    items.findIndex((candidate) => candidate.id === item.id) === index
  );
}

export function getCompletedDoctorBookings(
  bookings: Booking[],
  queueItems: QueueItem[],
  visits: PatientVisit[]
): Booking[] {
  const queueBookingIds = new Set(
    queueItems
      .filter((item) => item.status !== QueueStatus.CANCELLED)
      .map((item) => item.bookingId)
      .filter((id): id is string => !!id)
  );
  const completedVisitBookingIds = new Set(
    visits
      .filter(
        (visit): visit is PatientVisit & { bookingId: string } =>
          visit.visitStatus === VisitStatus.COMPLETED && visit.bookingId !== null
      )
      .map((visit) => visit.bookingId)
  );
  return bookings.filter(
    (booking) =>
      (booking.status === BookingStatus.COMPLETED || completedVisitBookingIds.has(booking.id)) &&
      !queueBookingIds.has(booking.id)
  );
}

export function getNotArrivedDoctorBookings(
  bookings: Booking[],
  queueItems: QueueItem[],
  visits: PatientVisit[]
): Booking[] {
  const checkedInBookingIds = getCheckedInBookingIds(queueItems, visits);
  const completedVisitBookingIds = new Set(
    visits
      .filter(
        (visit): visit is PatientVisit & { bookingId: string } =>
          visit.visitStatus === VisitStatus.COMPLETED && visit.bookingId !== null
      )
      .map((visit) => visit.bookingId)
  );
  return bookings.filter(
    (booking) =>
      booking.status !== BookingStatus.COMPLETED &&
      !checkedInBookingIds.has(booking.id) &&
      !completedVisitBookingIds.has(booking.id)
  );
}
