export type AttendancePeriod = "DAY" | "WEEK" | "MONTH";

export interface AttendanceDateRange {
  startDate: string;
  endDate: string;
}

const toDateString = (date: Date) => date.toISOString().slice(0, 10);

export function getAttendanceDateRange(
  anchorDate: string,
  period: AttendancePeriod
): AttendanceDateRange | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchorDate)) return null;

  const anchor = new Date(`${anchorDate}T00:00:00.000Z`);
  if (Number.isNaN(anchor.getTime()) || toDateString(anchor) !== anchorDate) return null;

  if (period === "DAY") {
    return { startDate: anchorDate, endDate: anchorDate };
  }

  if (period === "WEEK") {
    const daysSinceMonday = (anchor.getUTCDay() + 6) % 7;
    anchor.setUTCDate(anchor.getUTCDate() - daysSinceMonday);
    const end = new Date(anchor);
    end.setUTCDate(end.getUTCDate() + 6);
    return { startDate: toDateString(anchor), endDate: toDateString(end) };
  }

  const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const end = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
  return { startDate: toDateString(start), endDate: toDateString(end) };
}
