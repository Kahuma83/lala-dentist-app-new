import { describe, expect, it } from "vitest";
import { getAttendanceDateRange } from "../utils/attendanceDateRange";

describe("getAttendanceDateRange", () => {
  it("accepts an inclusive date range spanning two months", () => {
    expect(getAttendanceDateRange("2026-12-28", "2027-01-03")).toEqual({
      startDate: "2026-12-28",
      endDate: "2027-01-03"
    });
  });

  it("accepts the same date as both range endpoints", () => {
    expect(getAttendanceDateRange("2027-01-01", "2027-01-01")).toEqual({
      startDate: "2027-01-01",
      endDate: "2027-01-01"
    });
  });

  it("rejects invalid and reversed ranges", () => {
    expect(getAttendanceDateRange("2027-02-29", "2027-03-01")).toBeNull();
    expect(getAttendanceDateRange("2027-01-02", "2027-01-01")).toBeNull();
    expect(getAttendanceDateRange("", "2027-01-01")).toBeNull();
  });
});
