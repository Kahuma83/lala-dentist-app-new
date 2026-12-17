const SLOT_INTERVAL_MINUTES = 15;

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

export function getBookedBookingCalendarTimeSlots(bookedTimes: readonly string[]): string[] {
  const slots = new Set<string>();
  bookedTimes.forEach((time) => {
    const slot = getBookingCalendarSlotKey(time);
    if (slot) slots.add(slot);
  });
  return [...slots].sort();
}
