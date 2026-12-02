export type AccrualPeriod = "DAY" | "WEEK" | "MONTH";

export const formatDateInputValue = (date: Date) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, "0"),
  String(date.getDate()).padStart(2, "0")
].join("-");

export function getOperationalMonthUtcRange(monthValue: string): {
  startInclusive: string;
  endExclusive: string;
} | null {
  const match = monthValue.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const jakartaOffsetMilliseconds = 7 * 60 * 60 * 1000;
  return {
    startInclusive: new Date(Date.UTC(year, month - 1, 1) - jakartaOffsetMilliseconds).toISOString(),
    endExclusive: new Date(Date.UTC(year, month, 1) - jakartaOffsetMilliseconds).toISOString()
  };
}

export function filterAccrualsByPeriod<T extends { accruedAt: string }>(
  accruals: T[],
  period: AccrualPeriod,
  selectedDateValue: string
): T[] {
  const selectedDate = new Date(`${selectedDateValue}T00:00:00`);
  if (Number.isNaN(selectedDate.getTime())) return [];

  if (period === "MONTH") {
    const selectedMonth = selectedDateValue.slice(0, 7);
    return accruals.filter((accrual) => {
      const accruedDate = new Date(accrual.accruedAt);
      return !Number.isNaN(accruedDate.getTime()) &&
        formatDateInputValue(accruedDate).slice(0, 7) === selectedMonth;
    });
  }

  const startDate = new Date(selectedDate);
  if (period === "WEEK") {
    startDate.setDate(startDate.getDate() - ((startDate.getDay() + 6) % 7));
  }
  const endDate = new Date(startDate);
  if (period === "WEEK") endDate.setDate(endDate.getDate() + 6);
  const startKey = formatDateInputValue(startDate);
  const endKey = formatDateInputValue(endDate);

  return accruals.filter((accrual) => {
    const accruedDate = new Date(accrual.accruedAt);
    if (Number.isNaN(accruedDate.getTime())) return false;
    const dateKey = formatDateInputValue(accruedDate);
    return dateKey >= startKey && dateKey <= endKey;
  });
}
