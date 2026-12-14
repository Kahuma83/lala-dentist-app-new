import { describe, expect, it } from "vitest";
import {
  filterAccrualsByPeriod,
  getAccrualPeriodUtcRange,
  getOperationalMonthUtcRange
} from "../utils/accrualPeriodFilter";

const accruals = [
  { id: "feb-23", accruedAt: "2026-02-23T12:00:00.000Z" },
  { id: "feb-28", accruedAt: "2026-02-28T12:00:00.000Z" },
  { id: "mar-01", accruedAt: "2026-03-01T12:00:00.000Z" },
  { id: "mar-02", accruedAt: "2026-03-02T12:00:00.000Z" }
];

describe("compensation accrual period filter", () => {
  it("filters by a selected calendar day", () => {
    expect(filterAccrualsByPeriod(accruals, "DAY", "2026-03-01").map(({ id }) => id))
      .toEqual(["mar-01"]);
  });

  it("uses Monday through Sunday for a week, including a Sunday across month boundaries", () => {
    expect(filterAccrualsByPeriod(accruals, "WEEK", "2026-03-01").map(({ id }) => id))
      .toEqual(["feb-23", "feb-28", "mar-01"]);
  });

  it("filters by the selected month", () => {
    expect(filterAccrualsByPeriod(accruals, "MONTH", "2026-02-01").map(({ id }) => id))
      .toEqual(["feb-23", "feb-28"]);
  });

  it("uses Jakarta day and week boundaries for filtering and synchronization", () => {
    expect(getAccrualPeriodUtcRange("DAY", "2026-03-01")).toEqual({
      startInclusive: "2026-02-28T17:00:00.000Z",
      endExclusive: "2026-03-01T17:00:00.000Z"
    });
    expect(getAccrualPeriodUtcRange("WEEK", "2026-03-01")).toEqual({
      startInclusive: "2026-02-22T17:00:00.000Z",
      endExclusive: "2026-03-01T17:00:00.000Z"
    });
    expect(getAccrualPeriodUtcRange("DAY", "2026-02-30")).toBeNull();
  });

  it("includes the start boundary and excludes the next day's boundary", () => {
    const boundaryAccruals = [
      { id: "before", accruedAt: "2026-02-28T16:59:59.999Z" },
      { id: "start", accruedAt: "2026-02-28T17:00:00.000Z" },
      { id: "end", accruedAt: "2026-03-01T17:00:00.000Z" }
    ];

    expect(filterAccrualsByPeriod(boundaryAccruals, "DAY", "2026-03-01").map(({ id }) => id))
      .toEqual(["start"]);
  });

  it("uses Jakarta month boundaries for payment-period queries", () => {
    expect(getOperationalMonthUtcRange("2026-03")).toEqual({
      startInclusive: "2026-02-28T17:00:00.000Z",
      endExclusive: "2026-03-31T17:00:00.000Z"
    });
    expect(getOperationalMonthUtcRange("2026-13")).toBeNull();
  });
});
