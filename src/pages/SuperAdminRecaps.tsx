import React, { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  BarChart3,
  Building2,
  Clock3,
  Download,
  FileSearch,
  Pencil,
  Percent,
  RefreshCw,
  Search,
  Stethoscope,
  Users,
  Wallet
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
  CompensationAccrual,
  AccountCategory,
  DentalBranch,
  DentalDoctor,
  Invoice,
  InvoiceItem,
  JournalSourceType,
  JournalStatus,
  NormalBalance,
  OvertimeRecord,
  PatientProfile,
  PatientVisit,
  PatientVisitAnalyticsRecord,
  PayrollStatus,
  Staff,
  StaffPosition,
  UserRole
} from "../types/domain";
import {
  aggregateRecipientCompensation,
  ReferralPatientTypeFilter,
  ReferralRankingRow,
  ReferralRecapBooking,
  getRecapPageRows,
  getRecapMonthRange,
  parseReferralAccrualSourceId,
  rankReferralPatients,
  RECAP_ROWS_PER_PAGE
} from "../utils/superAdminRecaps";
import { getOperationalDateString, getTodayDateString } from "../utils/dateUtils";
import { SuperAdminRecapCorrections } from "../components/SuperAdminRecapCorrections";
import {
  createSuperAdminRecapWorkbook,
  RecapExcelBankBalance,
  RecapExcelCompensation,
  RecapExcelExpense,
  RecapExcelOvertime
} from "../utils/superAdminRecapExcel";

type RecapTab = "JAPEL" | "STAFF_INCENTIVES" | "OVERTIME" | "DOCTOR_TAX" | "FU_RANKING" | "HISTORY" | "CORRECTIONS";

interface AccrualDbRow {
  id: string;
  staff_id: string;
  branch_id: string | null;
  rule_type_snapshot: string | null;
  amount: number | string;
  source_id: string;
  accrued_at: string;
}

interface TreatmentDbRow {
  id: string;
  patient_id: string;
  branch_id: string;
  visit_id: string;
  service_name_snapshot: string | null;
}

interface InvoiceItemDbRow {
  invoice_id: string;
  treatment_job_id: string | null;
}

interface InvoiceStatusDbRow {
  id: string;
  status: string;
}

interface PatientNameDbRow {
  id: string;
  name: string | null;
  full_name: string | null;
}

interface RecapAccrualRow {
  id: string;
  date: string;
  branchId: string | null;
  branchName: string;
  staffId: string;
  staffName: string;
  position: string;
  amount: number;
  type: string;
  patientName: string;
  treatmentName: string;
}

interface OvertimeDbRow {
  id: string;
  staff_id: string;
  branch_id: string;
  date: string;
  overtime_minutes: number;
  approved_overtime_minutes: number | null;
  overtime_amount_snapshot: number | null;
  status: OvertimeRecord["status"];
}

interface PayrollDbRow {
  id: string;
  staff_id: string;
  branch_id: string | null;
  month: number;
  year: number;
  status: PayrollStatus;
}

interface PayrollItemDbRow {
  id: string;
  payroll_id: string;
  type: "EARNING" | "DEDUCTION";
  amount_snapshot: number;
  description_snapshot: string;
}

interface ExpenseJournalExportDbRow {
  id: string;
  journal_number: string;
  journal_date: string;
  branch_id: string | null;
  description: string;
  source_id: string | null;
  payment_method: string | null;
  cash_source: string | null;
  total_debit: number | string;
}

interface ReversalExportDbRow {
  reversal_of_journal_id: string | null;
}

interface BankAccountExportDbRow {
  id: string;
  code: string;
  name: string;
  normal_balance: string;
  is_active: boolean | null;
}

interface BankLedgerExportDbRow {
  account_id: string;
  branch_id: string | null;
  debit: number | string;
  credit: number | string;
}

interface TaxRecapRow {
  id: string;
  payrollId: string;
  date: string;
  branchId: string | null;
  branchName: string;
  doctorId: string;
  doctorName: string;
  amount: number;
  payrollStatus: PayrollStatus;
}

interface HistoryRecapRow {
  id: string;
  date: string;
  branchId: string;
  patientName: string;
  treatmentNames: string;
  invoiceNumber: string;
  invoiceStatus: string;
  receiptNumbers: string;
  paymentMethods: string;
  paidAmount: number;
}

const RECAP_TABS: Array<{ id: RecapTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "JAPEL", label: "Japel Dokter", icon: Stethoscope },
  { id: "STAFF_INCENTIVES", label: "Insentif Staf", icon: Users },
  { id: "OVERTIME", label: "Lembur", icon: Clock3 },
  { id: "DOCTOR_TAX", label: "Pajak Dokter", icon: Percent },
  { id: "FU_RANKING", label: "Peringkat Referral (FU)", icon: BarChart3 },
  { id: "HISTORY", label: "Pencarian Riwayat", icon: FileSearch },
  { id: "CORRECTIONS", label: "Koreksi Referral/PIC", icon: Pencil }
];

const PAGE_SIZE = 1000;
const QUERY_BATCH_SIZE = 100;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function monthDateRange(startMonth: string, endMonth: string): { startDate: string; endDate: string } | null {
  if (!getRecapMonthRange(startMonth, endMonth)) return null;
  const [year, month] = endMonth.split("-").map(Number);
  return {
    startDate: `${startMonth}-01`,
    endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  };
}

async function loadPagedRows<T>(
  createQuery: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
  errorPrefix: string
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await createQuery(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`${errorPrefix}: ${error.message}`);
    const page = data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function chunk<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let offset = 0; offset < values.length; offset += size) {
    result.push(values.slice(offset, offset + size));
  }
  return result;
}

async function loadPatientNames(
  patientIds: string[],
  fallbackPatients: Array<{ id: string; fullName?: string; name?: string }>
): Promise<Map<string, string>> {
  const patientNameById = new Map(fallbackPatients.map((patient) => [
    patient.id,
    patient.fullName || patient.name || "Pasien"
  ]));
  const uniquePatientIds = [...new Set(patientIds.filter((id) => UUID_PATTERN.test(id)))];
  for (const ids of chunk(uniquePatientIds, QUERY_BATCH_SIZE)) {
    const rows = await loadPagedRows<PatientNameDbRow>((from, to) =>
      supabase
        .from("patient_profiles")
        .select("id,name,full_name")
        .in("id", ids)
        .range(from, to),
    "Gagal memuat nama pasien rekap");
    for (const patient of rows) {
      const name = patient.full_name?.trim() || patient.name?.trim();
      if (name) patientNameById.set(patient.id, name);
    }
  }
  return patientNameById;
}

interface CompensationRecapLoadArgs {
  startInclusive: string;
  endExclusive: string;
  branchFilter: string;
  branches: DentalBranch[];
  doctors: DentalDoctor[];
  staff: Staff[];
  patients: PatientProfile[];
}

async function loadCompensationRecapRows({
  startInclusive,
  endExclusive,
  branchFilter,
  branches,
  doctors,
  staff,
  patients
}: CompensationRecapLoadArgs): Promise<{
  japelRows: RecapAccrualRow[];
  staffIncentiveRows: RecapAccrualRow[];
}> {
  const accrualDbRows = await loadPagedRows<AccrualDbRow>((from, to) => {
    let query = supabase
      .from("compensation_accruals")
      .select("id,staff_id,branch_id,rule_type_snapshot,amount,source_id,accrued_at")
      .gte("accrued_at", startInclusive)
      .lt("accrued_at", endExclusive)
      .order("accrued_at", { ascending: false });
    if (branchFilter !== "ALL") query = query.eq("branch_id", branchFilter);
    return query.range(from, to);
  }, "Gagal memuat akrual kompensasi");

  const directTreatmentIds = new Set<string>();
  const treatmentIds = new Set<string>();
  const referralVisitIds = new Set<string>();
  for (const accrual of accrualDbRows) {
    if (UUID_PATTERN.test(accrual.source_id)) {
      directTreatmentIds.add(accrual.source_id);
      treatmentIds.add(accrual.source_id);
      continue;
    }
    const referralSource = parseReferralAccrualSourceId(accrual.source_id);
    if (!referralSource) continue;
    if (referralSource.treatmentId) {
      treatmentIds.add(referralSource.treatmentId);
    } else {
      referralVisitIds.add(referralSource.visitId);
    }
  }

  const treatments: TreatmentDbRow[] = [];
  for (const ids of chunk([...treatmentIds], QUERY_BATCH_SIZE)) {
    const batch = await loadPagedRows<TreatmentDbRow>((from, to) =>
      supabase
        .from("treatment_jobs")
        .select("id,patient_id,branch_id,visit_id,service_name_snapshot")
        .in("id", ids)
        .range(from, to),
    "Gagal memuat rincian tindakan untuk rekap");
    treatments.push(...batch);
  }
  for (const ids of chunk([...referralVisitIds], QUERY_BATCH_SIZE)) {
    const batch = await loadPagedRows<TreatmentDbRow>((from, to) =>
      supabase
        .from("treatment_jobs")
        .select("id,patient_id,branch_id,visit_id,service_name_snapshot")
        .in("visit_id", ids)
        .range(from, to),
    "Gagal memuat rincian tindakan untuk referral");
    treatments.push(...batch);
  }

  const invoiceItems: InvoiceItemDbRow[] = [];
  for (const ids of chunk([...directTreatmentIds], QUERY_BATCH_SIZE)) {
    const batch = await loadPagedRows<InvoiceItemDbRow>((from, to) =>
      supabase
        .from("invoice_items")
        .select("invoice_id,treatment_job_id")
        .in("treatment_job_id", ids)
        .range(from, to),
    "Gagal memuat rincian invoice tindakan");
    invoiceItems.push(...batch);
  }
  const invoiceIds = [...new Set(invoiceItems.map((item) => item.invoice_id))];
  const invoiceStatuses: InvoiceStatusDbRow[] = [];
  for (const ids of chunk(invoiceIds, QUERY_BATCH_SIZE)) {
    const batch = await loadPagedRows<InvoiceStatusDbRow>((from, to) =>
      supabase.from("invoices").select("id,status").in("id", ids).range(from, to),
    "Gagal memeriksa status invoice tindakan");
    invoiceStatuses.push(...batch);
  }
  const paidTreatmentIds = new Set(
    invoiceItems
      .filter((item) => invoiceStatuses.some((invoice) =>
        invoice.id === item.invoice_id && invoice.status === "PAID"
      ))
      .map((item) => item.treatment_job_id)
      .filter((id): id is string => Boolean(id))
  );
  const treatmentById = new Map(treatments.map((treatment) => [treatment.id, treatment]));
  const treatmentByVisitId = new Map(treatments.map((treatment) => [treatment.visit_id, treatment]));
  const branchNameById = new Map(branches.map((branch) => [branch.id, branch.name]));
  const patientNameById = await loadPatientNames(
    treatments.map((treatment) => treatment.patient_id),
    patients
  );
  const treatmentForAccrual = (accrual: CompensationAccrual): TreatmentDbRow | undefined => {
    const directTreatment = treatmentById.get(accrual.sourceId);
    if (directTreatment) return directTreatment;
    const referralSource = parseReferralAccrualSourceId(accrual.sourceId);
    if (!referralSource) return undefined;
    return referralSource.treatmentId
      ? treatmentById.get(referralSource.treatmentId)
      : treatmentByVisitId.get(referralSource.visitId);
  };
  const doctorByStaffId = new Map<string, DentalDoctor>();
  for (const doctor of doctors) {
    doctorByStaffId.set(doctor.id, doctor);
    if (doctor.staffId) doctorByStaffId.set(doctor.staffId, doctor);
  }
  const staffById = new Map(staff.map((person) => [person.id, person]));
  const accruals: CompensationAccrual[] = accrualDbRows.map((row) => ({
    id: row.id,
    staffId: row.staff_id,
    branchId: row.branch_id,
    ruleTypeSnapshot: row.rule_type_snapshot || undefined,
    amount: Number(row.amount) || 0,
    sourceId: row.source_id,
    accruedAt: row.accrued_at
  }));
  const japelRows: RecapAccrualRow[] = [];
  const staffIncentiveRows: RecapAccrualRow[] = [];

  for (const accrual of accruals) {
    const ruleType = accrual.ruleTypeSnapshot || "";
    const treatment = treatmentForAccrual(accrual);
    const doctor = doctorByStaffId.get(accrual.staffId);
    const staffMember = staffById.get(accrual.staffId);
    const patientId = treatment?.patient_id;
    const branchId = accrual.branchId || treatment?.branch_id || null;
    const common = {
      id: accrual.id,
      date: getOperationalDateString(accrual.accruedAt),
      branchId,
      branchName: branchId ? branchNameById.get(branchId) || "Cabang" : "Semua cabang",
      staffId: accrual.staffId,
      amount: accrual.amount,
      type: ruleType,
      patientName: patientId ? patientNameById.get(patientId) || "Pasien" : "Pasien",
      treatmentName: treatment?.service_name_snapshot || "Rujukan kunjungan"
    };

    if (
      doctor
      && ["PERCENTAGE", "FIXED_PER_TREATMENT"].includes(ruleType)
      && treatment
      && paidTreatmentIds.has(treatment.id)
    ) {
      japelRows.push({
        ...common,
        staffName: doctor.name,
        position: "Dokter"
      });
    }

    if (
      staffMember
      && [StaffPosition.ASSISTANT, StaffPosition.BRANCH_ADMIN].includes(staffMember.position)
      && ["PERCENTAGE", "FIXED_PER_TREATMENT", "STAFF_VISIT_REFERRAL"].includes(ruleType)
    ) {
      staffIncentiveRows.push({
        ...common,
        staffName: staffMember.fullName,
        position: staffMember.position === StaffPosition.ASSISTANT ? "Asisten" : "Admin"
      });
    }
  }

  return { japelRows, staffIncentiveRows };
}

function formatCurrency(value: number): string {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

function isInMonthRange(value: string | undefined, startMonth: string, endMonth: string): boolean {
  const date = getOperationalDateString(value);
  return Boolean(date && date.slice(0, 7) >= startMonth && date.slice(0, 7) <= endMonth);
}

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    DRAFT: "Draft",
    REVIEW: "Menunggu review",
    APPROVED: "Disetujui",
    PAID: "Dibayar",
    DETECTED: "Terdeteksi",
    SUBMITTED: "Diajukan",
    REJECTED: "Ditolak",
    OPEN: "Belum lunas",
    PARTIALLY_PAID: "Dibayar sebagian",
    CANCELLED: "Dibatalkan"
  };
  return labels[status] || status;
}

export const SuperAdminRecaps: React.FC = () => {
  const {
    currentUser,
    selectedBranchId,
    branches,
    accounts,
    patients,
    doctors,
    staff,
    bookingRepo,
    invoiceRepo,
    paymentRepo,
    visitRepo,
    treatmentRepo
  } = useApp();

  const currentMonth = getTodayDateString().slice(0, 7);
  const [activeTab, setActiveTab] = useState<RecapTab>("JAPEL");
  const [startMonth, setStartMonth] = useState(currentMonth);
  const [endMonth, setEndMonth] = useState(currentMonth);
  const [branchFilter, setBranchFilter] = useState(selectedBranchId || "ALL");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [accrualRows, setAccrualRows] = useState<RecapAccrualRow[]>([]);
  const [overtimeRows, setOvertimeRows] = useState<OvertimeDbRow[]>([]);
  const [taxRows, setTaxRows] = useState<TaxRecapRow[]>([]);
  const [referralData, setReferralData] = useState<{
    bookings: ReferralRecapBooking[];
    visits: PatientVisitAnalyticsRecord[];
  }>({ bookings: [], visits: [] });
  const [historyRows, setHistoryRows] = useState<HistoryRecapRow[]>([]);
  const [referralNewPatients, setReferralNewPatients] = useState(true);
  const [referralReturningPatients, setReferralReturningPatients] = useState(true);
  const [taxStatusFilter, setTaxStatusFilter] = useState<"ALL" | PayrollStatus>(PayrollStatus.PAID);
  const [selectedDoctorId, setSelectedDoctorId] = useState("ALL");
  const [selectedRecipientId, setSelectedRecipientId] = useState("ALL");
  const [historyQuery, setHistoryQuery] = useState("");
  const [submittedHistoryQuery, setSubmittedHistoryQuery] = useState("");

  const monthRange = useMemo(
    () => getRecapMonthRange(startMonth, endMonth),
    [startMonth, endMonth]
  );
  const dateRange = useMemo(
    () => monthDateRange(startMonth, endMonth),
    [startMonth, endMonth]
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (activeTab === "CORRECTIONS") {
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      if (!monthRange || !dateRange) {
        setError("Rentang bulan tidak valid. Pastikan bulan awal tidak melewati bulan akhir.");
        setLoading(false);
        return;
      }
      if (!isSupabaseConfigured || currentUser?.role !== UserRole.SUPER_ADMIN) {
        setError("Rekapan ini memerlukan koneksi Supabase dan akses Super Admin.");
        setLoading(false);
        return;
      }

      try {
        if (activeTab === "JAPEL" || activeTab === "STAFF_INCENTIVES") {
          const recapRows = await loadCompensationRecapRows({
            startInclusive: monthRange.startInclusive,
            endExclusive: monthRange.endExclusive,
            branchFilter,
            branches,
            doctors,
            staff,
            patients
          });
          if (!cancelled) {
            setAccrualRows(activeTab === "JAPEL" ? recapRows.japelRows : recapRows.staffIncentiveRows);
          }
        } else if (activeTab === "OVERTIME") {
          const rows = await loadPagedRows<OvertimeDbRow>((from, to) => {
            let query = supabase
              .from("overtime_records")
              .select("id,staff_id,branch_id,date,overtime_minutes,approved_overtime_minutes,overtime_amount_snapshot,status")
              .gte("date", dateRange.startDate)
              .lte("date", dateRange.endDate)
              .order("date", { ascending: false });
            if (branchFilter !== "ALL") query = query.eq("branch_id", branchFilter);
            return query.range(from, to);
          }, "Gagal memuat data lembur");
          if (!cancelled) setOvertimeRows(rows);
        } else if (activeTab === "DOCTOR_TAX") {
          const startParts = startMonth.split("-").map(Number);
          const endParts = endMonth.split("-").map(Number);
          const payrolls = await loadPagedRows<PayrollDbRow>((from, to) => {
            let query = supabase
              .from("monthly_payrolls")
              .select("id,staff_id,branch_id,month,year,status")
              .gte("year", startParts[0])
              .lte("year", endParts[0])
              .order("year", { ascending: false })
              .order("month", { ascending: false });
            if (branchFilter !== "ALL") query = query.eq("branch_id", branchFilter);
            return query.range(from, to);
          }, "Gagal memuat payroll dokter");
          const filteredPayrolls = payrolls.filter((payroll) => {
            const period = `${payroll.year}-${String(payroll.month).padStart(2, "0")}`;
            return period >= startMonth && period <= endMonth;
          });
          const doctorByStaffId = new Map<string, (typeof doctors)[number]>();
          for (const doctor of doctors) {
            doctorByStaffId.set(doctor.id, doctor);
            if (doctor.staffId) doctorByStaffId.set(doctor.staffId, doctor);
          }
          const branchNameById = new Map(branches.map((branch) => [branch.id, branch.name]));
          const taxItems: Array<{ item: PayrollItemDbRow; payroll: PayrollDbRow }> = [];
          for (const rows of chunk(filteredPayrolls, QUERY_BATCH_SIZE)) {
            const payrollIds = rows.map((row) => row.id);
            const items = await loadPagedRows<PayrollItemDbRow>((from, to) =>
              supabase
                .from("payroll_items")
                .select("id,payroll_id,type,amount_snapshot,description_snapshot")
                .eq("type", "DEDUCTION")
                .in("payroll_id", payrollIds)
                .range(from, to),
            "Gagal memuat rincian potongan payroll");
            const payrollById = new Map(rows.map((row) => [row.id, row]));
            for (const item of items) {
              const payroll = payrollById.get(item.payroll_id);
              if (payroll && /pajak/i.test(item.description_snapshot)) taxItems.push({ item, payroll });
            }
          }
          const rows = taxItems.flatMap(({ item, payroll }) => {
            const doctor = doctorByStaffId.get(payroll.staff_id);
            if (!doctor) return [];
            return [{
              id: item.id,
              payrollId: payroll.id,
              date: `${payroll.year}-${String(payroll.month).padStart(2, "0")}`,
              branchId: payroll.branch_id,
              branchName: payroll.branch_id ? branchNameById.get(payroll.branch_id) || "Cabang" : "Semua cabang",
              doctorId: doctor.id,
              doctorName: doctor.name,
              amount: Number(item.amount_snapshot) || 0,
              payrollStatus: payroll.status
            }];
          });
          if (!cancelled) setTaxRows(rows);
        } else if (activeTab === "FU_RANKING") {
          const [allBookings, allVisits] = await Promise.all([
            bookingRepo.getAllBookingsPaged(currentUser.role),
            visitRepo.getAllVisitsPaged(undefined, currentUser.role)
          ]);
          const bookings = allBookings
            .filter((booking) =>
              Boolean(booking.referringStaffId) &&
              isInMonthRange(booking.createdAt, startMonth, endMonth) &&
              (branchFilter === "ALL" || booking.branchId === branchFilter)
            )
            .map((booking) => ({
              patientId: booking.patientId,
              referringStaffId: booking.referringStaffId || null,
              createdAt: booking.createdAt
            }));
          const visitRecords: PatientVisitAnalyticsRecord[] = allVisits.map((visit) => ({
            patientId: visit.patientId,
            branchId: visit.branchId,
            visitDateTime: visit.visitDateTime,
            visitStatus: visit.visitStatus
          }));
          if (!cancelled) setReferralData({ bookings, visits: visitRecords });
        } else if (activeTab === "HISTORY") {
          const [allInvoices, allPayments, allVisits, allTreatments] = await Promise.all([
            invoiceRepo.getInvoices(currentUser.role),
            paymentRepo.getPayments(currentUser.role),
            visitRepo.getAllVisitsPaged(undefined, currentUser.role),
            treatmentRepo.listTreatments(currentUser.role)
          ]);
          const invoicesInScope = allInvoices.filter((invoice) =>
            isInMonthRange(invoice.invoiceDate || invoice.createdAt, startMonth, endMonth) &&
            (branchFilter === "ALL" || invoice.branchId === branchFilter)
          );
          const paymentsInScope = allPayments.filter((payment) =>
            isInMonthRange(payment.paymentDate || payment.transactionDateTime, startMonth, endMonth) &&
            (branchFilter === "ALL" || payment.branchId === branchFilter)
          );
          const visitsInScope = allVisits.filter((visit) =>
            isInMonthRange(visit.visitDateTime, startMonth, endMonth) &&
            (branchFilter === "ALL" || visit.branchId === branchFilter)
          );
          const invoiceIds = [...new Set(invoicesInScope.map((invoice) => invoice.id))];
          const items: InvoiceItem[] = invoiceIds.length
            ? await invoiceRepo.getInvoiceItemsByInvoices(invoiceIds)
            : [];
          const invoiceById = new Map(allInvoices.map((invoice) => [invoice.id, invoice]));
          const invoicesByVisit = new Map<string, Invoice[]>();
          for (const invoice of invoicesInScope) {
            const rows = invoicesByVisit.get(invoice.visitId) || [];
            rows.push(invoice);
            invoicesByVisit.set(invoice.visitId, rows);
          }
          const itemsByInvoice = new Map<string, InvoiceItem[]>();
          for (const item of items) {
            const rows = itemsByInvoice.get(item.invoiceId) || [];
            rows.push(item);
            itemsByInvoice.set(item.invoiceId, rows);
          }
          const paymentsByInvoice = new Map<string, typeof allPayments>();
          for (const payment of paymentsInScope) {
            const rows = paymentsByInvoice.get(payment.invoiceId) || [];
            rows.push(payment);
            paymentsByInvoice.set(payment.invoiceId, rows);
          }
          const visitsById = new Map(allVisits.map((visit) => [visit.id, visit]));
          const treatmentsByVisit = new Map<string, typeof allTreatments>();
          for (const treatment of allTreatments) {
            const rows = treatmentsByVisit.get(treatment.visitId) || [];
            rows.push(treatment);
            treatmentsByVisit.set(treatment.visitId, rows);
          }
          const scopedPatientIds = [
            ...invoicesInScope.map((invoice) => invoice.patientId),
            ...visitsInScope.map((visit) => visit.patientId),
            ...paymentsInScope.map((payment) => invoiceById.get(payment.invoiceId)?.patientId || "")
          ];
          const patientNameById = await loadPatientNames(scopedPatientIds, patients);
          const branchNameById = new Map(branches.map((branch) => [branch.id, branch.name]));
          const results: HistoryRecapRow[] = [];
          const visitedIds = new Set<string>();
          const createHistoryRow = (visit: PatientVisit | undefined, invoice: Invoice | undefined): HistoryRecapRow => {
            const visitId = invoice?.visitId || visit?.id || "";
            const invoicePayments = invoice ? paymentsByInvoice.get(invoice.id) || [] : [];
            const treatmentNames = invoice
              ? (itemsByInvoice.get(invoice.id) || []).map((item) => item.descriptionSnapshot)
              : (treatmentsByVisit.get(visitId) || []).map((item) => item.serviceNameSnapshot || "");
            const visiblePayments = invoicePayments;
            const date = (visiblePayments[0]?.paymentDate ||
              invoice?.invoiceDate ||
              invoice?.createdAt ||
              visit?.visitDateTime ||
              "");
            return {
              id: invoice?.id || visit?.id || "",
              date: getOperationalDateString(date),
              branchId: invoice?.branchId || visit?.branchId || "",
              patientName: patientNameById.get(invoice?.patientId || visit?.patientId || "") || "Pasien",
              treatmentNames: [...new Set(treatmentNames.filter(Boolean))].join(", ") || visit?.complaint || "Tindakan belum tercatat",
              invoiceNumber: invoice?.invoiceNumber || "-",
              invoiceStatus: invoice ? invoice.status : "TANPA_INVOICE",
              receiptNumbers: visiblePayments.map((payment) => payment.receiptNumber || "-").join(", ") || "-",
              paymentMethods: [...new Set(visiblePayments.map((payment) => payment.paymentMethod))].join(", ") || "-",
              paidAmount: invoice?.paidAmount || visiblePayments.reduce((sum, payment) => sum + payment.amount, 0)
            };
          };
          for (const visit of visitsInScope) {
            visitedIds.add(visit.id);
            const visitInvoices = invoicesByVisit.get(visit.id) || [];
            if (visitInvoices.length) {
              visitInvoices.forEach((invoice) => results.push(createHistoryRow(visit, invoice)));
            } else {
              results.push(createHistoryRow(visit, undefined));
            }
          }
          for (const invoice of invoicesInScope) {
            if (!visitedIds.has(invoice.visitId)) {
              results.push(createHistoryRow(visitsById.get(invoice.visitId), invoice));
            }
          }
          for (const payment of paymentsInScope) {
            if (invoicesInScope.some((invoice) => invoice.id === payment.invoiceId)) continue;
            const invoice = invoiceById.get(payment.invoiceId);
            if (invoice) results.push(createHistoryRow(visitsById.get(invoice.visitId), invoice));
          }
          const uniqueResults = [...new Map(results.map((row) => [row.id, row])).values()];
          if (!cancelled) setHistoryRows(uniqueResults);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Gagal memuat rekap Super Admin.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    branchFilter,
    bookingRepo,
    branches,
    currentUser,
    dateRange,
    endMonth,
    invoiceRepo,
    monthRange,
    patients,
    paymentRepo,
    reloadKey,
    staff,
    startMonth,
    treatmentRepo,
    visitRepo,
    doctors
  ]);

  const referralTypeFilter: ReferralPatientTypeFilter = referralNewPatients && referralReturningPatients
    ? "ALL"
    : referralNewPatients
      ? "NEW"
      : referralReturningPatients
        ? "RETURNING"
        : "ALL";
  const referralRanking: ReferralRankingRow[] = useMemo(
    () => referralNewPatients || referralReturningPatients
      ? rankReferralPatients(
        referralData.bookings,
        staff.map((person) => ({
          id: person.id,
          name: person.fullName,
          position: person.position
        })),
        referralData.visits,
        referralTypeFilter
      )
      : [],
    [referralData, referralNewPatients, referralReturningPatients, referralTypeFilter, staff]
  );

  const filteredTaxRows = useMemo(
    () => taxRows.filter((row) =>
      (taxStatusFilter === "ALL" || row.payrollStatus === taxStatusFilter) &&
      (selectedDoctorId === "ALL" || row.doctorId === selectedDoctorId)
    ),
    [taxRows, taxStatusFilter, selectedDoctorId]
  );
  const filteredHistoryRows = useMemo(() => {
    const query = submittedHistoryQuery.trim().toLocaleLowerCase("id-ID");
    if (!query) return historyRows;
    return historyRows.filter((row) =>
      [row.patientName, row.treatmentNames, row.invoiceNumber, row.receiptNumbers, row.paymentMethods]
        .some((value) => value.toLocaleLowerCase("id-ID").includes(query))
    );
  }, [historyRows, submittedHistoryQuery]);

  const staffById = useMemo(() => new Map(staff.map((person) => [person.id, person])), [staff]);
  const branchNameById = useMemo(() => new Map(branches.map((branch) => [branch.id, branch.name])), [branches]);
  const overtimeReportRows = useMemo(() => overtimeRows
    .filter((row) => {
      const person = staffById.get(row.staff_id);
      return person?.position === StaffPosition.ASSISTANT || person?.position === StaffPosition.BRANCH_ADMIN;
    })
    .map((row) => ({
      ...row,
      staffName: staffById.get(row.staff_id)?.fullName || "Staf",
      branchName: branchNameById.get(row.branch_id) || "Cabang",
      amount: Number(row.overtime_amount_snapshot) || 0,
      minutes: Number(row.approved_overtime_minutes ?? row.overtime_minutes) || 0
    })), [overtimeRows, staffById, branchNameById]);

  const reportRows = accrualRows.filter((row) =>
    activeTab !== "JAPEL" || doctors.some((doctor) => doctor.id === row.staffId || doctor.staffId === row.staffId)
  );
  const recipientTotals = useMemo(() => {
    const rows = activeTab === "JAPEL" ? reportRows : accrualRows;
    return aggregateRecipientCompensation(rows.map((row) => {
      const doctor = activeTab === "JAPEL"
        ? doctors.find((candidate) => candidate.id === row.staffId || candidate.staffId === row.staffId)
        : undefined;
      return {
        recipientId: doctor?.staffId || doctor?.id || row.staffId,
        recipientName: row.staffName,
        position: row.position,
        branchName: row.branchName,
        amount: row.amount
      };
    }));
  }, [activeTab, accrualRows, doctors, reportRows]);
  const incentiveRows = activeTab === "JAPEL" ? reportRows : accrualRows;
  const selectedRecipient = recipientTotals.find((row) => row.recipientId === selectedRecipientId);
  const filteredIncentiveRows = useMemo(() => {
    if (selectedRecipientId === "ALL") return incentiveRows;
    return incentiveRows.filter((row) => {
      if (activeTab !== "JAPEL") return row.staffId === selectedRecipientId;
      const doctor = doctors.find((candidate) =>
        candidate.id === row.staffId || candidate.staffId === row.staffId
      );
      return (doctor?.staffId || doctor?.id || row.staffId) === selectedRecipientId;
    });
  }, [activeTab, doctors, incentiveRows, selectedRecipientId]);

  useEffect(() => {
    setSelectedRecipientId("ALL");
  }, [activeTab]);

  useEffect(() => {
    if (selectedRecipientId !== "ALL" && !selectedRecipient) {
      setSelectedRecipientId("ALL");
    }
  }, [selectedRecipient, selectedRecipientId]);

  const performHistorySearch = () => {
    setSubmittedHistoryQuery(historyQuery.trim());
    setReloadKey((value) => value + 1);
  };

  const handleExportExcel = async () => {
    if (!monthRange || !dateRange || currentUser?.role !== UserRole.SUPER_ADMIN || !isSupabaseConfigured) {
      setError("Ekspor memerlukan rentang bulan yang valid, koneksi Supabase, dan akses Super Admin.");
      return;
    }

    setExporting(true);
    setError(null);
    try {
      const branchNameById = new Map(branches.map((branch) => [branch.id, branch.name]));
      const expenseDbRows = await loadPagedRows<ExpenseJournalExportDbRow>((from, to) => {
        let query = supabase
          .from("journal_entries")
          .select("id,journal_number,journal_date,branch_id,description,source_id,payment_method,cash_source,total_debit")
          .eq("source_type", JournalSourceType.EXPENSE)
          .eq("status", JournalStatus.POSTED)
          .gte("journal_date", dateRange.startDate)
          .lte("journal_date", dateRange.endDate)
          .order("journal_date", { ascending: false });
        if (branchFilter !== "ALL") query = query.eq("branch_id", branchFilter);
        return query.range(from, to);
      }, "Gagal memuat data pengeluaran");

      const expenseJournalIds = expenseDbRows.map((row) => row.id);
      const reversalRows: ReversalExportDbRow[] = [];
      for (const ids of chunk(expenseJournalIds, QUERY_BATCH_SIZE)) {
        const batch = await loadPagedRows<ReversalExportDbRow>((from, to) =>
          supabase
            .from("journal_entries")
            .select("reversal_of_journal_id")
            .in("reversal_of_journal_id", ids)
            .range(from, to),
        "Gagal memeriksa pembatalan pengeluaran");
        reversalRows.push(...batch);
      }
      const reversedJournalIds = new Set(
        reversalRows.map((row) => row.reversal_of_journal_id).filter((id): id is string => Boolean(id))
      );
      const expenses: RecapExcelExpense[] = expenseDbRows
        .filter((row) =>
          !row.source_id?.startsWith("RECURRING_SETTLEMENT:") && !reversedJournalIds.has(row.id)
        )
        .map((row) => ({
          branchId: row.branch_id,
          branchName: row.branch_id ? branchNameById.get(row.branch_id) || "Cabang" : "Tidak diketahui",
          date: row.journal_date,
          journalNumber: row.journal_number,
          description: row.description,
          paymentMethod: row.payment_method || "-",
          cashSource: row.cash_source || "-",
          amount: Number(row.total_debit) || 0
        }));

      const bankAccounts = accounts.filter((account) =>
        account.isActive && account.accountCategory === AccountCategory.BANK
      );
      const [compensationRows, overtimeDbRows, bankLedgerRows] = await Promise.all([
        loadCompensationRecapRows({
          startInclusive: monthRange.startInclusive,
          endExclusive: monthRange.endExclusive,
          branchFilter,
          branches,
          doctors,
          staff,
          patients
        }),
        loadPagedRows<OvertimeDbRow>((from, to) => {
          let query = supabase
            .from("overtime_records")
            .select("id,staff_id,branch_id,date,overtime_minutes,approved_overtime_minutes,overtime_amount_snapshot,status")
            .gte("date", dateRange.startDate)
            .lte("date", dateRange.endDate)
            .order("date", { ascending: false });
          if (branchFilter !== "ALL") query = query.eq("branch_id", branchFilter);
          return query.range(from, to);
        }, "Gagal memuat data lembur"),
        (async () => {
          const rows: BankLedgerExportDbRow[] = [];
          for (const accountIds of chunk(bankAccounts.map((account) => account.id), QUERY_BATCH_SIZE)) {
            const batch = await loadPagedRows<BankLedgerExportDbRow>((from, to) => {
              let query = supabase
                .from("journal_lines")
                .select("account_id,branch_id,debit,credit,journal:journal_entries!inner(journal_date,status)")
                .in("account_id", accountIds)
                .eq("journal.status", JournalStatus.POSTED)
                .lte("journal.journal_date", dateRange.endDate)
                .order("id", { ascending: true });
              if (branchFilter !== "ALL") query = query.eq("branch_id", branchFilter);
              return query.range(from, to);
            }, "Gagal memuat saldo rekening");
            rows.push(...batch);
          }
          return rows;
        })()
      ]);

      const bankAccountById = new Map(bankAccounts.map((account) => [account.id, account]));
      const bankBalanceByBranchAccount = new Map<string, {
        branchId: string;
        accountId: string;
        balance: number;
      }>();
      for (const entry of bankLedgerRows) {
        const account = bankAccountById.get(entry.account_id);
        if (!account) continue;
        const branchId = entry.branch_id || "unassigned";
        const key = `${branchId}:${entry.account_id}`;
        const current = bankBalanceByBranchAccount.get(key) || {
          branchId,
          accountId: entry.account_id,
          balance: 0
        };
        const debit = Number(entry.debit) || 0;
        const credit = Number(entry.credit) || 0;
        current.balance += account.normalBalance === NormalBalance.DEBIT
          ? debit - credit
          : credit - debit;
        bankBalanceByBranchAccount.set(key, current);
      }
      const bankBalances: RecapExcelBankBalance[] = [...bankBalanceByBranchAccount.values()].map((row) => {
        const account = bankAccountById.get(row.accountId);
        return {
          branchId: row.branchId,
          branchName: branchNameById.get(row.branchId) || "Cabang",
          accountCode: account?.code || "-",
          accountName: account?.name || "Rekening",
          balance: row.balance
        };
      });

      const staffById = new Map(staff.map((person) => [person.id, person]));
      const overtime: RecapExcelOvertime[] = overtimeDbRows
        .filter((row) => {
          const person = staffById.get(row.staff_id);
          return person?.position === StaffPosition.ASSISTANT || person?.position === StaffPosition.BRANCH_ADMIN;
        })
        .map((row) => ({
          branchId: row.branch_id,
          branchName: branchNameById.get(row.branch_id) || "Cabang",
          date: row.date,
          staffName: staffById.get(row.staff_id)?.fullName || "Staf",
          minutes: Number(row.approved_overtime_minutes ?? row.overtime_minutes) || 0,
          status: row.status,
          amount: Number(row.overtime_amount_snapshot) || 0
        }));
      const toExcelCompensation = (rows: RecapAccrualRow[]): RecapExcelCompensation[] =>
        rows.map((row) => ({
          branchId: row.branchId,
          branchName: row.branchName,
          date: row.date,
          staffName: row.staffName,
          position: row.position,
          patientName: row.patientName,
          treatmentName: row.treatmentName,
          type: row.type,
          amount: row.amount
        }));

      const workbook = createSuperAdminRecapWorkbook({
        periodLabel: `${startMonth} - ${endMonth}`,
        balanceAsOf: dateRange.endDate,
        branches: branches
          .filter((branch) => branchFilter === "ALL" || branch.id === branchFilter)
          .map((branch) => ({ id: branch.id, name: branch.name })),
        expenses,
        bankBalances,
        doctorJapel: toExcelCompensation(compensationRows.japelRows),
        staffIncentives: toExcelCompensation(compensationRows.staffIncentiveRows),
        overtime
      });
      XLSX.writeFile(workbook, `rekapan-super-admin-${startMonth}-sampai-${endMonth}.xlsx`);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Gagal mengekspor rekap Excel.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 pb-12 sm:p-6 lg:p-8" id="super-admin-recaps-page">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            <BarChart3 className="h-4 w-4" />
            <span>Rekapan Super Admin</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Rekapan Operasional</h1>
          <p className="mt-1 text-sm text-slate-500">Japel, insentif staf, lembur, pajak dokter, FU, riwayat, dan koreksi data.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            disabled={loading || exporting}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Perbarui
          </button>
          {activeTab !== "CORRECTIONS" && (
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={exporting || loading || !monthRange || !dateRange}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {exporting ? "Menyiapkan Excel..." : "Ekspor Excel"}
            </button>
          )}
        </div>
      </header>

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
        <label className="text-xs font-semibold text-slate-600">
          Dari bulan
          <input
            type="month"
            value={startMonth}
            onChange={(event) => setStartMonth(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"
          />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Sampai bulan
          <input
            type="month"
            value={endMonth}
            onChange={(event) => setEndMonth(event.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"
          />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Cabang
          <span className="relative mt-1 block">
            <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <select
              value={branchFilter}
              onChange={(event) => setBranchFilter(event.target.value)}
              className="block w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800"
            >
              <option value="ALL">Semua Cabang</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </span>
        </label>
      </section>

      <nav className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2" aria-label="Jenis rekap">
        {RECAP_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            aria-pressed={activeTab === id}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === id ? "bg-emerald-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div role="status" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">
          Memuat rekap...
        </div>
      )}

      {!loading && !error && activeTab === "JAPEL" && (
        <section className="space-y-4">
          <RecapSummary
            label={selectedRecipientId === "ALL" ? "Total Japel dokter" : `Total Japel ${selectedRecipient?.recipientName || ""}`}
            value={formatCurrency(filteredIncentiveRows.reduce((sum, row) => sum + row.amount, 0))}
          />
          <div>
            <h2 className="mb-2 text-sm font-bold text-slate-800">Total Japel per penerima</h2>
            <RecapTable
              headers={["Dokter", "Cabang", "Jumlah Rincian", "Total Japel"]}
              rows={recipientTotals.map((row) => [
                row.recipientName,
                row.branchNames.join(", "),
                row.itemCount.toLocaleString("id-ID"),
                formatCurrency(row.totalAmount)
              ])}
              empty="Belum ada Japel dokter untuk diringkas pada periode ini."
            />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-sm font-bold text-slate-800">Rincian Japel</h2>
            <RecipientFilter
              label="Dokter"
              recipients={recipientTotals}
              value={selectedRecipientId}
              onChange={setSelectedRecipientId}
            />
          </div>
          <RecapTable
            headers={["Tanggal", "Dokter", "Cabang", "Pasien", "Tindakan", "Japel"]}
            rows={filteredIncentiveRows.map((row) => [row.date, row.staffName, row.branchName, row.patientName, row.treatmentName, formatCurrency(row.amount)])}
            empty="Belum ada Japel dokter pada periode ini. Japel gigi palsu hanya masuk setelah invoice pasien lunas."
          />
        </section>
      )}

      {!loading && !error && activeTab === "STAFF_INCENTIVES" && (
        <section className="space-y-4">
          <RecapSummary
            label={selectedRecipientId === "ALL" ? "Total insentif asisten/admin" : `Total insentif ${selectedRecipient?.recipientName || ""}`}
            value={formatCurrency(filteredIncentiveRows.reduce((sum, row) => sum + row.amount, 0))}
          />
          <div>
            <h2 className="mb-2 text-sm font-bold text-slate-800">Total insentif per penerima</h2>
            <RecapTable
              headers={["Penerima", "Posisi", "Cabang", "Jumlah Rincian", "Total Insentif"]}
              rows={recipientTotals.map((row) => [
                row.recipientName,
                row.position,
                row.branchNames.join(", "),
                row.itemCount.toLocaleString("id-ID"),
                formatCurrency(row.totalAmount)
              ])}
              empty="Belum ada insentif asisten/admin untuk diringkas pada periode ini."
            />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-sm font-bold text-slate-800">Rincian insentif staf</h2>
            <RecipientFilter
              label="Penerima"
              recipients={recipientTotals}
              value={selectedRecipientId}
              onChange={setSelectedRecipientId}
            />
          </div>
          <RecapTable
            headers={["Tanggal", "Nama", "Posisi", "Cabang", "Pasien", "Tindakan", "Jenis", "Jumlah"]}
            rows={filteredIncentiveRows.map((row) => [row.date, row.staffName, row.position, row.branchName, row.patientName, row.treatmentName, row.type, formatCurrency(row.amount)])}
            empty="Belum ada akrual insentif asisten/admin pada periode ini."
          />
        </section>
      )}

      {!loading && !error && activeTab === "OVERTIME" && (
        <section className="space-y-4">
          <RecapSummary
            label="Nilai lembur disetujui/dibayar"
            value={formatCurrency(overtimeReportRows
              .filter((row) => row.status === "APPROVED" || row.status === "PAID")
              .reduce((sum, row) => sum + row.amount, 0))}
          />
          <RecapTable
            headers={["Tanggal", "Nama", "Cabang", "Menit", "Status", "Nilai"]}
            rows={overtimeReportRows.map((row) => [
              row.date,
              row.staffName,
              row.branchName,
              `${row.minutes} menit`,
              getStatusLabel(row.status),
              formatCurrency(row.amount)
            ])}
            empty="Belum ada catatan lembur asisten/admin pada periode ini."
          />
        </section>
      )}

      {!loading && !error && activeTab === "DOCTOR_TAX" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <RecapSummary label="Total potongan pajak dokter" value={formatCurrency(filteredTaxRows.reduce((sum, row) => sum + row.amount, 0))} />
            <div className="flex flex-wrap gap-3">
              <label className="text-xs font-semibold text-slate-600">
                Dokter
                <select
                  value={selectedDoctorId}
                  onChange={(event) => setSelectedDoctorId(event.target.value)}
                  className="mt-1 block min-w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">Semua Dokter</option>
                  {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Status payroll
                <select
                  value={taxStatusFilter}
                  onChange={(event) => setTaxStatusFilter(event.target.value as "ALL" | PayrollStatus)}
                  className="mt-1 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="PAID">Dibayar</option>
                  <option value="ALL">Semua status</option>
                  <option value={PayrollStatus.APPROVED}>Disetujui</option>
                  <option value={PayrollStatus.REVIEW}>Menunggu review</option>
                  <option value={PayrollStatus.DRAFT}>Draft</option>
                </select>
              </label>
            </div>
          </div>
          <RecapTable
            headers={["Bulan", "Dokter", "Cabang", "Status Payroll", "Potongan Pajak"]}
            rows={filteredTaxRows.map((row) => [row.date, row.doctorName, row.branchName, getStatusLabel(row.payrollStatus), formatCurrency(row.amount)])}
            empty="Belum ada potongan pajak dokter pada periode/status yang dipilih."
          />
        </section>
      )}

      {!loading && !error && activeTab === "FU_RANKING" && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <h2 className="text-sm font-bold text-slate-800">Peringkat pasien referral</h2>
              <p className="mt-1 text-xs text-slate-500">Satu pasien dihitung satu kali per petugas, berdasarkan tanggal booking dibuat.</p>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={referralNewPatients} onChange={(event) => setReferralNewPatients(event.target.checked)} />
                Pasien Baru
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={referralReturningPatients} onChange={(event) => setReferralReturningPatients(event.target.checked)} />
                Pasien Lama
              </label>
            </div>
          </div>
          <RecapTable
            headers={["Peringkat", "Nama Admin/Asisten", "Posisi", "Jumlah Pasien Referral"]}
            rows={referralRanking.map((row, index) => [
              String(index + 1),
              row.name,
              row.position === StaffPosition.ASSISTANT ? "Asisten" : "Admin",
              String(row.patientCount)
            ])}
            empty="Belum ada referral yang tercatat pada periode ini."
          />
        </section>
      )}

      {!loading && !error && activeTab === "HISTORY" && (
        <section className="space-y-4">
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") performHistorySearch(); }}
                placeholder="Cari nama pasien, tindakan, invoice, nomor kuitansi..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <button type="button" onClick={performHistorySearch} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
              <Search className="h-4 w-4" /> Cari Riwayat
            </button>
          </div>
          <RecapTable
            headers={["Tanggal", "Pasien", "Tindakan", "Invoice", "Status", "Kuitansi/Metode", "Dibayar"]}
            rows={filteredHistoryRows.map((row) => [
              row.date,
              row.patientName,
              row.treatmentNames,
              row.invoiceNumber,
              getStatusLabel(row.invoiceStatus),
              `${row.receiptNumbers} / ${row.paymentMethods}`,
              formatCurrency(row.paidAmount)
            ])}
            empty="Tidak ada riwayat yang cocok. Masukkan kata kunci lalu tekan Cari Riwayat."
          />
        </section>
      )}
      {activeTab === "CORRECTIONS" && (
        <SuperAdminRecapCorrections
          startMonth={startMonth}
          endMonth={endMonth}
          branchFilter={branchFilter}
          reloadKey={reloadKey}
          onRefresh={() => setReloadKey((value) => value + 1)}
        />
      )}
    </div>
  );
};

const RecipientFilter: React.FC<{
  label: string;
  recipients: Array<{ recipientId: string; recipientName: string }>;
  value: string;
  onChange: (value: string) => void;
}> = ({ label, recipients, value, onChange }) => (
  <label className="text-xs font-semibold text-slate-600">
    Filter {label}
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1 block min-w-56 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
    >
      <option value="ALL">Semua Penerima</option>
      {recipients.map((recipient) => (
        <option key={recipient.recipientId} value={recipient.recipientId}>{recipient.recipientName}</option>
      ))}
    </select>
  </label>
);

const RecapSummary: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><Wallet className="h-5 w-5" /></span>
    <div>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-slate-900">{value}</p>
    </div>
  </div>
);

const RecapTable: React.FC<{ headers: string[]; rows: string[][]; empty: string }> = ({ headers, rows, empty }) => {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / RECAP_ROWS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = getRecapPageRows(rows, currentPage);
  const firstRow = rows.length ? (currentPage - 1) * RECAP_ROWS_PER_PAGE + 1 : 0;
  const lastRow = Math.min(currentPage * RECAP_ROWS_PER_PAGE, rows.length);

  useEffect(() => {
    setPage(1);
  }, [rows]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>{headers.map((header) => <th key={header} className="whitespace-nowrap px-4 py-3 font-semibold">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {pageRows.length ? pageRows.map((row, index) => {
              const rowIndex = firstRow + index - 1;
              return (
                <tr key={`${rowIndex}-${row[0]}`} className="hover:bg-slate-50">
                  {row.map((cell, cellIndex) => <td key={`${rowIndex}-${cellIndex}`} className="px-4 py-3">{cell}</td>)}
                </tr>
              );
            }) : (
              <tr><td colSpan={headers.length} className="px-4 py-10 text-center text-slate-500">{empty}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <span>Menampilkan {firstRow}-{lastRow} dari {rows.length} baris</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={currentPage === 1}
              className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span>Halaman {currentPage} dari {pageCount}</span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={currentPage === pageCount}
              className="rounded-md border border-slate-200 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
