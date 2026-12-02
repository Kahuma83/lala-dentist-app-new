const SLOT_INTERVAL_MINUTES = 15;
const DEFAULT_START_MINUTES = 8 * 60;
const DEFAULT_END_MINUTES = 21 * 60;

export interface BookingCalendarTimeRangeSource {
  time: string;
  durationMinutes: number;
}

const parseTime = (time: string): number | null => {
  const match = time.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  if (hours > 23) return null;
  return hours * 60 + Number(match[2]);
};

const formatTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function getBookingCalendarSlotKey(time: string): string | null {
  const minutes = parseTime(time);
  if (minutes === null) return null;
  return formatTime(Math.floor(minutes / SLOT_INTERVAL_MINUTES) * SLOT_INTERVAL_MINUTES);
}

export function createBookingCalendarTimeSlots(
  bookings: readonly BookingCalendarTimeRangeSource[]
): string[] {
  let startMinutes = DEFAULT_START_MINUTES;
  let endMinutes = DEFAULT_END_MINUTES;

  bookings.forEach(({ time, durationMinutes }) => {
    const bookingStart = parseTime(time);
    if (bookingStart === null) return;
    const validDuration = Number.isSafeInteger(durationMinutes) && durationMinutes > 0
      ? durationMinutes
      : 30;
    startMinutes = Math.min(
      startMinutes,
      Math.floor(bookingStart / SLOT_INTERVAL_MINUTES) * SLOT_INTERVAL_MINUTES
    );
    endMinutes = Math.max(
      endMinutes,
      Math.ceil((bookingStart + validDuration) / SLOT_INTERVAL_MINUTES) * SLOT_INTERVAL_MINUTES
    );
  });

  const slots: string[] = [];
  for (let minutes = startMinutes; minutes < endMinutes; minutes += SLOT_INTERVAL_MINUTES) {
    slots.push(formatTime(minutes));
  }
  return slots;
}
