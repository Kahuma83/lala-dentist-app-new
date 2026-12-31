import { describe, expect, it } from "vitest";
import {
  getBookedBookingCalendarTimeSlots,
  getBookingCalendarSlotKey
} from "../utils/bookingCalendarGrid";

describe("booking calendar booked-time rows", () => {
  it("shows only unique quarter-hour rows that contain bookings", () => {
    expect(getBookedBookingCalendarTimeSlots([
      "14:30",
      "09:15",
      "14:30",
      "09:00"
    ])).toEqual(["09:00", "09:15", "14:30"]);
  });

  it("returns no rows when the selected week has no bookings", () => {
    expect(getBookedBookingCalendarTimeSlots([])).toEqual([]);
  });

  it("ignores invalid booking times", () => {
    expect(getBookedBookingCalendarTimeSlots(["invalid", "25:00"])).toEqual([]);
  });

  it("maps booking times onto their containing quarter-hour row", () => {
    expect(getBookingCalendarSlotKey("09:15")).toBe("09:15");
    expect(getBookingCalendarSlotKey("09:22")).toBe("09:15");
    expect(getBookingCalendarSlotKey("invalid")).toBeNull();
  });
});
