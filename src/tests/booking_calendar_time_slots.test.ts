import { describe, expect, it } from "vitest";
import {
  createBookingCalendarTimeSlots,
  getBookingCalendarSlotKey
} from "../utils/bookingCalendarGrid";

describe("booking calendar 15-minute grid", () => {
  it("shows quarter-hour rows throughout the regular clinic day", () => {
    const slots = createBookingCalendarTimeSlots([]);

    expect(slots[0]).toBe("08:00");
    expect(slots[1]).toBe("08:15");
    expect(slots[2]).toBe("08:30");
    expect(slots[slots.length - 1]).toBe("20:45");
    expect(slots).toHaveLength(52);
  });

  it("extends the visible range to include early or late bookings and their duration", () => {
    const slots = createBookingCalendarTimeSlots([
      { time: "07:22", durationMinutes: 30 },
      { time: "21:15", durationMinutes: 45 }
    ]);

    expect(slots[0]).toBe("07:15");
    expect(slots[slots.length - 1]).toBe("21:45");
  });

  it("maps booking times onto their containing quarter-hour row", () => {
    expect(getBookingCalendarSlotKey("09:15")).toBe("09:15");
    expect(getBookingCalendarSlotKey("09:22")).toBe("09:15");
    expect(getBookingCalendarSlotKey("invalid")).toBeNull();
  });
});
