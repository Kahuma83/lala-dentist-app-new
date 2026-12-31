import { describe, expect, it } from "vitest";
import {
  Booking,
  BookingStatus,
  PatientVisit,
  QueueItem,
  QueueStatus,
  VisitStatus,
  VisitType
} from "../types/domain";
import {
  getCompletedDoctorBookings,
  mergeDoctorQueueSources,
  getNotArrivedDoctorBookings
} from "../utils/doctorDashboardUtils";
import { getCheckedInBookingIds } from "../utils/bookingCheckInUtils";

const makeBooking = (id: string, status: BookingStatus): Booking => ({
  id,
  patientId: `patient-${id}`,
  branchId: "branch-ambulu",
  doctorId: "doctor-ulfa",
  bookingDateTime: "2026-10-31T04:00:00.000Z",
  status,
  createdAt: "",
  updatedAt: ""
});

describe("doctor dashboard booking status", () => {
  it("uses doctor queue results to avoid showing checked-in bookings as not arrived", () => {
    const booking = makeBooking("checked-in-booking", BookingStatus.CONFIRMED);
    const branchQueueItems = [{
      id: "completed-queue",
      branchId: "branch-ambulu",
      doctorId: "doctor-ulfa",
      status: QueueStatus.COMPLETED,
      arrivalAt: "2026-10-31T04:00:00.000Z"
    } as QueueItem];
    const doctorQueueItems = [
      branchQueueItems[0],
      {
        id: "waiting-queue",
        branchId: "branch-ambulu",
        doctorId: "doctor-ulfa",
        bookingId: booking.id,
        status: QueueStatus.WAITING,
        arrivalAt: "2026-10-31T04:00:00.000Z"
      } as QueueItem,
      {
        id: "other-branch-queue",
        branchId: "branch-gebang",
        doctorId: "doctor-ulfa",
        status: QueueStatus.WAITING,
        arrivalAt: "2026-10-31T04:00:00.000Z"
      } as QueueItem
    ];
    const queueItems = mergeDoctorQueueSources(
      branchQueueItems,
      doctorQueueItems,
      "branch-ambulu",
      "doctor-ulfa",
      "2026-10-31"
    );

    expect(queueItems.map((item) => item.id)).toEqual(["completed-queue", "waiting-queue"]);
    expect(getNotArrivedDoctorBookings([booking], queueItems, [])).toEqual([]);
  });

  it("does not label completed bookings without a linked queue item as not arrived", () => {
    const bookings = [
      makeBooking("completed-booking", BookingStatus.COMPLETED),
      makeBooking("confirmed-booking", BookingStatus.CONFIRMED),
      makeBooking("completed-visit-booking", BookingStatus.CONFIRMED),
      makeBooking("checked-in-booking", BookingStatus.CONFIRMED)
    ];
    const queueItems = [{
      id: "queue-1",
      bookingId: "checked-in-booking",
      status: QueueStatus.COMPLETED
    } as QueueItem];
    const visits = [{
      id: "visit-1",
      patientId: "patient-completed-visit-booking",
      branchId: "branch-ambulu",
      visitDateTime: "2026-10-31T04:00:00.000Z",
      visitType: VisitType.BOOKING,
      visitStatus: VisitStatus.COMPLETED,
      bookingId: "completed-visit-booking",
      createdAt: "",
      updatedAt: ""
    } as PatientVisit];

    expect(getNotArrivedDoctorBookings(bookings, queueItems, visits).map((booking) => booking.id))
      .toEqual(["confirmed-booking"]);
  });

  it("shows completed bookings without queue links and avoids duplicating completed queue rows", () => {
    const bookings = [
      makeBooking("completed-booking", BookingStatus.COMPLETED),
      makeBooking("completed-visit-booking", BookingStatus.CONFIRMED),
      makeBooking("checked-in-booking", BookingStatus.CONFIRMED)
    ];
    const queueItems = [{
      id: "queue-1",
      bookingId: "checked-in-booking",
      status: QueueStatus.COMPLETED
    } as QueueItem];
    const visits = [{
      id: "visit-1",
      patientId: "patient-completed-visit-booking",
      branchId: "branch-ambulu",
      visitDateTime: "2026-10-31T04:00:00.000Z",
      visitType: VisitType.BOOKING,
      visitStatus: VisitStatus.COMPLETED,
      bookingId: "completed-visit-booking",
      createdAt: "",
      updatedAt: ""
    } as PatientVisit];

    expect(getCompletedDoctorBookings(bookings, queueItems, visits).map((booking) => booking.id))
      .toEqual(["completed-booking", "completed-visit-booking"]);
  });

  it("does not treat cancelled visits or queue items as check-ins", () => {
    const queueItems = [{
      id: "cancelled-queue",
      bookingId: "cancelled-queue-booking",
      status: QueueStatus.CANCELLED
    } as QueueItem];
    const visits = [{
      id: "cancelled-visit",
      patientId: "patient-cancelled-visit",
      branchId: "branch-ambulu",
      visitDateTime: "2026-10-31T04:00:00.000Z",
      visitType: VisitType.BOOKING,
      visitStatus: VisitStatus.CANCELLED,
      bookingId: "cancelled-visit-booking",
      createdAt: "",
      updatedAt: ""
    } as PatientVisit];

    expect(getCheckedInBookingIds(queueItems, visits)).toEqual(new Set());
    expect(getNotArrivedDoctorBookings([
      makeBooking("cancelled-queue-booking", BookingStatus.CONFIRMED),
      makeBooking("cancelled-visit-booking", BookingStatus.CONFIRMED)
    ], queueItems, visits).map((booking) => booking.id)).toEqual([
      "cancelled-queue-booking",
      "cancelled-visit-booking"
    ]);
  });

  it("keeps a booking visible when its visit exists but no active queue is available", () => {
    const activeVisit = {
      id: "active-visit",
      patientId: "patient-active-visit-booking",
      branchId: "branch-ambulu",
      visitDateTime: "2026-10-31T04:00:00.000Z",
      visitType: VisitType.BOOKING,
      visitStatus: VisitStatus.IN_TRIAGE,
      bookingId: "active-visit-booking",
      createdAt: "",
      updatedAt: ""
    } as PatientVisit;

    expect(getCheckedInBookingIds([], [activeVisit])).toEqual(new Set());
    expect(getNotArrivedDoctorBookings(
      [makeBooking("active-visit-booking", BookingStatus.CONFIRMED)],
      [],
      [activeVisit]
    ).map((booking) => booking.id)).toEqual(["active-visit-booking"]);
  });
});
