export type AccrualPeriod = "DAY" | "WEEK" | "MONTH";

export const formatDateInputValue = (date: Date) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, "0"),
  String(date.getDate()).padStart(2, "0")
].join("-");

export function getAccrualPeriodUtcRange(period: AccrualPeriod, selectedDateValue: string): {
  startInclusive: string;
  endExclusive: string;
} | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDateValue)) return null;
  const selectedDate = new Date(`${selectedDateValue}T00:00:00.000Z`);
  if (
    Number.isNaN(selectedDate.getTime()) ||
    selectedDate.toISOString().slice(0, 10) !== selectedDateValue
  ) {
    return null;
  }

  const start = new Date(Date.UTC(
    selectedDate.getUTCFullYear(),
    selectedDate.getUTCMonth(),
    selectedDate.getUTCDate()
  ));
  if (period === "MONTH") {
    start.setUTCDate(1);
  } else if (period === "WEEK") {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  }

  const end = new Date(start);
  if (period === "MONTH") {
    end.setUTCMonth(end.getUTCMonth() + 1);
  } else if (period === "WEEK") {
    end.setUTCDate(end.getUTCDate() + 7);
  } else {
    end.setUTCDate(end.getUTCDate() + 1);
  }

  const jakartaOffsetMilliseconds = 7 * 60 * 60 * 1000;
  return {
    startInclusive: new Date(start.getTime() - jakartaOffsetMilliseconds).toISOString(),
    endExclusive: new Date(end.getTime() - jakartaOffsetMilliseconds).toISOString()
  };
}

export function getOperationalMonthUtcRange(monthValue: string): {
  startInclusive: string;
  endExclusive: string;
} | null {
  const match = monthValue.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) return null;
  return getAccrualPeriodUtcRange("MONTH", `${monthValue}-01`);
}

export function filterAccrualsByPeriod<T extends { accruedAt: string }>(
  accruals: T[],
  period: AccrualPeriod,
  selectedDateValue: string
): T[] {
  const range = getAccrualPeriodUtcRange(period, selectedDateValue);
  if (!range) return [];
  const startTime = Date.parse(range.startInclusive);
  const endTime = Date.parse(range.endExclusive);

  return accruals.filter((accrual) => {
    const accruedAt = Date.parse(accrual.accruedAt);
    return Number.isFinite(accruedAt) && accruedAt >= startTime && accruedAt < endTime;
  });
}
