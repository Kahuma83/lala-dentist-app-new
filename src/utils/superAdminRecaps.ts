import { getOperationalMonthUtcRange } from "./accrualPeriodFilter";
import { PatientVisitAnalyticsRecord, StaffPosition, VisitStatus } from "../types/domain";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ReferralPatientType = "NEW" | "RETURNING";
export type ReferralPatientTypeFilter = "ALL" | ReferralPatientType;

export interface ReferralRecapBooking {
  patientId: string;
  referringStaffId: string | null;
  createdAt: string;
}

export interface ReferralRecapStaff {
  id: string;
  name: string;
  position: StaffPosition;
}

export interface ReferralRankingRow {
  key: string;
  staffId: string;
  name: string;
  position: StaffPosition;
  patientCount: number;
}

export interface ReferralAccrualSource {
  visitId: string;
  treatmentId: string | null;
}

export interface RecipientCompensationItem {
  recipientId: string;
  recipientName: string;
  position: string;
  branchName: string;
  amount: number;
}

export interface RecipientCompensationTotal {
  recipientId: string;
  recipientName: string;
  position: string;
  branchNames: string[];
  itemCount: number;
  totalAmount: number;
}

export const RECAP_ROWS_PER_PAGE = 50;

export function getRecapPageRows<T>(rows: T[], page: number): T[] {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const start = (safePage - 1) * RECAP_ROWS_PER_PAGE;
  return rows.slice(start, start + RECAP_ROWS_PER_PAGE);
}

export function parseReferralAccrualSourceId(sourceId: string): ReferralAccrualSource | null {
  const match = sourceId.match(/^referral:visit:([^:]+)(?::treatment:([^:]+))?$/);
  if (!match || !UUID_PATTERN.test(match[1]) || (match[2] && !UUID_PATTERN.test(match[2]))) return null;
  return {
    visitId: match[1],
    treatmentId: match[2] || null
  };
}

export function aggregateRecipientCompensation(
  items: RecipientCompensationItem[]
): RecipientCompensationTotal[] {
  const totals = new Map<string, {
    recipientId: string;
    recipientName: string;
    position: string;
    branchNames: Set<string>;
    itemCount: number;
    totalAmount: number;
  }>();
  for (const item of items) {
    const total = totals.get(item.recipientId) || {
      recipientId: item.recipientId,
      recipientName: item.recipientName,
      position: item.position,
      branchNames: new Set<string>(),
      itemCount: 0,
      totalAmount: 0
    };
    total.branchNames.add(item.branchName);
    total.itemCount += 1;
    total.totalAmount += item.amount;
    totals.set(item.recipientId, total);
  }
  return [...totals.values()]
    .map((total) => ({
      ...total,
      branchNames: [...total.branchNames].sort((left, right) => left.localeCompare(right, "id"))
    }))
    .sort((left, right) =>
      right.totalAmount - left.totalAmount ||
      left.recipientName.localeCompare(right.recipientName, "id")
    );
}

export function getRecapMonthRange(
  startMonth: string,
  endMonth: string
): { startInclusive: string; endExclusive: string } | null {
  const start = getOperationalMonthUtcRange(startMonth);
  const end = getOperationalMonthUtcRange(endMonth);
  if (!start || !end || start.startInclusive > end.startInclusive) return null;
  return {
    startInclusive: start.startInclusive,
    endExclusive: end.endExclusive
  };
}

function isNewPatientAtReferral(
  patientId: string,
  referralCreatedAt: string,
  completedVisitsByPatient: Map<string, string[]>
): boolean {
  const priorCompletedVisits = completedVisitsByPatient.get(patientId) || [];
  return !priorCompletedVisits.some((visitDate) => visitDate < referralCreatedAt);
}

export function rankReferralPatients(
  bookings: ReferralRecapBooking[],
  staff: ReferralRecapStaff[],
  visits: PatientVisitAnalyticsRecord[],
  patientTypeFilter: ReferralPatientTypeFilter
): ReferralRankingRow[] {
  const staffById = new Map(staff.map((person) => [person.id, person]));
  const completedVisitsByPatient = new Map<string, string[]>();
  for (const visit of visits) {
    if (visit.visitStatus !== VisitStatus.COMPLETED) continue;
    const dates = completedVisitsByPatient.get(visit.patientId) || [];
    dates.push(visit.visitDateTime);
    completedVisitsByPatient.set(visit.patientId, dates);
  }

  const earliestReferralByStaff = new Map<string, Map<string, string>>();
  for (const booking of bookings) {
    if (!booking.referringStaffId || !staffById.has(booking.referringStaffId)) continue;
    const patients = earliestReferralByStaff.get(booking.referringStaffId) || new Map<string, string>();
    const currentEarliest = patients.get(booking.patientId);
    if (!currentEarliest || booking.createdAt < currentEarliest) {
      patients.set(booking.patientId, booking.createdAt);
    }
    earliestReferralByStaff.set(booking.referringStaffId, patients);
  }

  const rows: ReferralRankingRow[] = [];
  for (const [staffId, patientDates] of earliestReferralByStaff) {
    const person = staffById.get(staffId);
    if (!person || (person.position !== StaffPosition.BRANCH_ADMIN && person.position !== StaffPosition.ASSISTANT)) continue;
    const patientIds = [...patientDates.entries()]
      .filter(([patientId, referralDate]) => {
        const patientType = isNewPatientAtReferral(patientId, referralDate, completedVisitsByPatient) ? "NEW" : "RETURNING";
        return patientTypeFilter === "ALL" || patientType === patientTypeFilter;
      })
      .map(([patientId]) => patientId);
    if (patientIds.length === 0) continue;

    rows.push({
      key: staffId,
      staffId,
      name: person.name,
      position: person.position,
      patientCount: patientIds.length
    });
  }

  return rows.sort((left, right) =>
    right.patientCount - left.patientCount || left.name.localeCompare(right.name, "id")
  );
}
