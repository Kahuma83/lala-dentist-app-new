import { describe, expect, it } from "vitest";
import { getAttendanceDateRange } from "../utils/attendanceDateRange";

describe("getAttendanceDateRange", () => {
  it("returns the selected date for a daily filter", () => {
    expect(getAttendanceDateRange("2027-01-01", "DAY")).toEqual({
      startDate: "2027-01-01",
      endDate: "2027-01-01"
    });
  });

  it("uses Monday through Sunday for a week spanning two months", () => {
    expect(getAttendanceDateRange("2027-01-01", "WEEK")).toEqual({
      startDate: "2026-12-28",
      endDate: "2027-01-03"
    });
  });

  it("uses the full calendar month, including leap days", () => {
    expect(getAttendanceDateRange("2028-02-14", "MONTH")).toEqual({
      startDate: "2028-02-01",
      endDate: "2028-02-29"
    });
  });

  it("rejects invalid anchor dates", () => {
    expect(getAttendanceDateRange("2027-02-29", "MONTH")).toBeNull();
  });
});
