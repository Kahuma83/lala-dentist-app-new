import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from "react";
import {
  CurrentUser,
  UserRole,
  DentalBranch,
  PatientProfile,
  Booking,
  PatientVisit,
  QueueItem,
  TreatmentJob,
  Invoice,
  PaymentTransaction,
  MonthlyPayroll,
  MasterService,
  ChartOfAccount,
  JournalEntry,
  DentalDoctor,
  Staff,
  DoctorSchedule,
  WorkShift,
  StaffShiftAssignment,
  DoctorBranchAssignment,
  Attendance,
  OvertimeRecord,
  PromotionMedia,
  ClinicBranding
} from "../types/domain";
import {
  PatientRepository,
  BranchRepository,
  DoctorRepository,
  BookingRepository,
  H1ConfirmationRepository,
  VisitRepository,
  QueueRepository,
  TreatmentRepository,
  InvoiceRepository,
  PaymentRepository,
  CompensationRepository,
  PayrollRepository,
  ConfigurationRepository,
  AccountingRepository,
  StaffRepository,
  DoctorScheduleRepository,
  WorkShiftRepository,
  StaffShiftAssignmentRepository,
  AttendanceRepository,
  OvertimeRepository,
  MediaStorageRepository,
  MedicalRecordRepository,
  PromotionRepository,
  BackupRepository
} from "../repositories/interfaces";
import {
  createRepositorySuite,
  RepositoryContainer,
  getRuntimeDataSourceInfo,
  RuntimeDataSourceInfo
} from "../repositories/repositoryFactory";
import { AccountingPostingService } from "../services/accountingPostingService";
import { isSupabaseConfigured } from "../lib/supabase";
import { MockDatabase } from "../data/mockData";
import { isFullAppDemoEnabled, isLocalPatientDemoEnabled } from "../utils/localPatientDemo";
import { AuthService } from "../services/authService";
import { useRealtimeSync, RealtimeSyncStatus } from "../hooks/useRealtimeSync";
import { getOperationalDateString } from "../utils/dateUtils";
import { useRouter } from "../components/Router";

// Initialize repositories using Repository Factory
const suite = createRepositorySuite();
const patientRepo = suite.patient;
const branchRepo = suite.branch;
const doctorRepo = suite.doctor;
const bookingRepo = suite.booking;
const h1Repo = suite.h1;
const visitRepo = suite.visit;
const queueRepo = suite.queue;
const treatmentRepo = suite.treatment;
const treatmentActivityRepo = suite.treatmentActivity;
const invoiceRepo = suite.invoice;
const paymentRepo = suite.payment;
const compensationRepo = suite.compensation;
const payrollRepo = suite.payroll;
const configRepo = suite.config;
const accountingRepo = suite.accounting;
const staffRepo = suite.staff;
const doctorScheduleRepo = suite.doctorSchedule;
const workShiftRepo = suite.workShift;
const staffShiftRepo = suite.staffShift;
const attendanceRepo = suite.attendance;
const overtimeRepo = suite.overtime;
const mediaStorageRepo = suite.mediaStorage;
const medicalRecordRepo = suite.medicalRecord;
const promotionRepo = suite.promotion;
const backupRepo = suite.backup;

const mapRealtimeJournalEntry = (row: any): JournalEntry => ({
  id: row.id,
  journalNumber: row.journal_number,
  journalDate: row.journal_date,
  branchId: row.branch_id,
  description: row.description,
  sourceType: row.source_type,
  sourceId: row.source_id,
  paymentMethod: row.payment_method || null,
  cashSource: row.cash_source || null,
  event: row.event,
  reversalOfJournalId: row.reversal_of_journal_id,
  reversalReason: row.reversal_reason,
  correctsJournalId: row.corrects_journal_id,
  correctionReason: row.correction_reason,
  status: row.status,
  totalDebit: Number(row.total_debit || 0),
  totalCredit: Number(row.total_credit || 0),
  lines: [],
  createdBy: row.created_by || "System",
  createdAt: row.created_at,
  postedAt: row.posted_at,
  postedBy: row.posted_by,
  updatedAt: row.updated_at
});

const PATIENT_REALTIME_TABLES = [
  "bookings",
  "dental_branches",
  "dental_doctors",
  "clinic_branding",
  "promotion_media",
  "patient_visits",
  "queue_items",
  "invoices",
  "payment_transactions"
];

const accountingPostingService = new AccountingPostingService({
  accountingRepo,
  invoiceRepo,
  paymentRepo,
  compRepo: compensationRepo,
  payrollRepo,
  treatmentRepo,
  doctorRepo,
  staffRepo
});

interface AppContextType {
  currentUser: CurrentUser | null;
  setCurrentUser: (user: CurrentUser | null) => void;
  selectedBranchId: string | null;
  setSelectedBranchId: (branchId: string | null) => void;
  dataSourceInfo: RuntimeDataSourceInfo;
  realtimeSyncStatus: RealtimeSyncStatus;
  
  // Direct Repositories (Interface-based)
  patientRepo: PatientRepository;
  branchRepo: BranchRepository;
  doctorRepo: DoctorRepository;
  bookingRepo: BookingRepository;
  h1Repo: H1ConfirmationRepository;
  visitRepo: VisitRepository;
  queueRepo: QueueRepository;
  treatmentRepo: TreatmentRepository;
  invoiceRepo: InvoiceRepository;
  paymentRepo: PaymentRepository;
  compRepo: CompensationRepository;
  payrollRepo: PayrollRepository;
  configRepo: ConfigurationRepository;
  accountingRepo: AccountingRepository;
  staffRepo: StaffRepository;
  doctorScheduleRepo: DoctorScheduleRepository;
  workShiftRepo: WorkShiftRepository;
  staffShiftRepo: StaffShiftAssignmentRepository;
  attendanceRepo: AttendanceRepository;
  overtimeRepo: OvertimeRepository;
  mediaStorageRepo: MediaStorageRepository;
  promotionRepo: PromotionRepository;
  backupRepo: BackupRepository;
  accountingPostingService: AccountingPostingService;

  // Repositories container
  repos: RepositoryContainer;

  // State caches (SSOT)
  branches: DentalBranch[];
  patients: PatientProfile[];
  doctors: DentalDoctor[];
  staff: Staff[];
  doctorSchedules: DoctorSchedule[];
  workShifts: WorkShift[];
  staffShiftAssignments: StaffShiftAssignment[];
  doctorBranchAssignments: DoctorBranchAssignment[];
  attendances: Attendance[];
  overtimes: OvertimeRecord[];
  bookings: Booking[];
  setBookings: React.Dispatch<React.SetStateAction<Booking[]>>;
  visits: PatientVisit[];
  queueItems: QueueItem[];
  treatmentJobs: TreatmentJob[];
  invoices: Invoice[];
  payments: PaymentTransaction[];
  payrolls: MonthlyPayroll[];
  services: MasterService[];
  accounts: ChartOfAccount[];
  journals: JournalEntry[];
  promotions: PromotionMedia[];
  branding: ClinicBranding | null;
  setBranding: React.Dispatch<React.SetStateAction<ClinicBranding | null>>;

  // App States
  loading: boolean;
  error: string | null;
  loadWarnings: string[];
  refreshData: (changedTable?: string) => Promise<void>;

  // Auth States
  authStatus: "loading" | "authenticated" | "unauthenticated" | "error";
  authError: string | null;
  authLoading: boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

// Pre-configured users matching company credentials
export const SIMULATED_USERS: CurrentUser[] = [
  {
    id: "user-super",
    name: "Drg. Lala (Super Admin)",
    role: UserRole.SUPER_ADMIN,
    assignedBranchId: null
  },
  // 15 Users as strictly defined
  {
    id: "user-dinda-ambulu",
    name: "DINDA",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-ambulu",
    staffId: "staff-dinda-ambulu"
  },
  {
    id: "user-anisa-ambulu",
    name: "ANISA",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-ambulu",
    staffId: "staff-anisa-ambulu"
  },
  {
    id: "user-marsa-ambulu",
    name: "MARSA",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-ambulu",
    staffId: "staff-marsa-ambulu"
  },
  {
    id: "user-anggel-gebang",
    name: "ANGGEL",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-gebang",
    staffId: "staff-anggel-gebang"
  },
  {
    id: "user-lilis-gebang",
    name: "LILIS",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-gebang",
    staffId: "staff-lilis-gebang"
  },
  {
    id: "user-cece-gebang",
    name: "CECE",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-gebang",
    staffId: "staff-cece-gebang"
  },
  {
    id: "user-linda-gebang",
    name: "LINDA",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-gebang",
    staffId: "staff-linda-gebang"
  },
  {
    id: "user-novi-gebang",
    name: "NOVI",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-gebang",
    staffId: "staff-novi-gebang"
  },
  {
    id: "user-ayik-kampus",
    name: "AYIK",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-kampus",
    staffId: "staff-ayik-kampus"
  },
  {
    id: "user-usnake-kencong",
    name: "USNAKE",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-kencong",
    staffId: "staff-usnake-kencong"
  },
  {
    id: "user-cyntia-kencong",
    name: "CYNTIA",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-kencong",
    staffId: "staff-cyntia-kencong"
  },
  {
    id: "user-khalisa-kencong",
    name: "KHALISA",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-kencong",
    staffId: "staff-khalisa-kencong"
  },
  {
    id: "user-anita-kencong",
    name: "ANITA",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-kencong",
    staffId: "staff-anita-kencong"
  },
  {
    id: "user-rani-lengkong",
    name: "RANI",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-lengkong-mumbul",
    staffId: "staff-rani-lengkong"
  },
  {
    id: "user-ima-lengkong",
    name: "IMA",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-lengkong-mumbul",
    staffId: "staff-ima-lengkong"
  },
  // Additional system / test accounts
  {
    id: "user-branch-gebang",
    name: "Siska Wardani (Admin Gebang)",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-gebang",
    staffId: "staff-siska"
  },
  {
    id: "user-branch-kampus",
    name: "Rian Hidayat (Admin Kampus)",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-kampus"
  },
  {
    id: "user-branch-lengkong",
    name: "Putri Anggraini (Admin Lengkong Mumbul)",
    role: UserRole.BRANCH_ADMIN,
    assignedBranchId: "branch-lengkong",
    staffId: "staff-putri"
  },
  {
    id: "user-drg-syafira",
    name: "drg. Syafira (Dokter Spesialis Konservasi)",
    role: UserRole.DOCTOR,
    assignedBranchId: "branch-gebang",
    doctorId: "doc-syafira",
    staffId: "staff-syafira"
  },
  {
    id: "assistant-clary",
    name: "Clary (Perawat Gigi / Asisten Gebang)",
    role: UserRole.DOCTOR_ASSISTANT,
    assignedBranchId: "branch-gebang",
    staffId: "staff-clary"
  },
  {
    id: "patient-1",
    name: "Amanda Lestari (Pasien)",
    role: UserRole.PATIENT,
    assignedBranchId: "branch-gebang"
  }
];

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { path } = useRouter();
  const isPaginatedPatientDirectory =
    path === "/super-admin/patients" || path === "/branch-admin/patients";
  const wasPaginatedPatientDirectoryRef = useRef(isPaginatedPatientDirectory);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);

  const [authStatus, setAuthStatus] = useState<"loading" | "authenticated" | "unauthenticated" | "error">(
    isLocalPatientDemoEnabled ? "unauthenticated" : isSupabaseConfigured ? "loading" : "error"
  );
  const [authError, setAuthError] = useState<string | null>(
    isSupabaseConfigured || isLocalPatientDemoEnabled ? null : "Supabase belum dikonfigurasi. Aplikasi hanya berjalan dengan database Supabase."
  );
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured && !isLocalPatientDemoEnabled);

  const [branches, setBranches] = useState<DentalBranch[]>([]);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [doctors, setDoctors] = useState<DentalDoctor[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [doctorSchedules, setDoctorSchedules] = useState<DoctorSchedule[]>([]);
  const [workShifts, setWorkShifts] = useState<WorkShift[]>([]);
  const [staffShiftAssignments, setStaffShiftAssignments] = useState<StaffShiftAssignment[]>([]);
  const [doctorBranchAssignments, setDoctorBranchAssignments] = useState<DoctorBranchAssignment[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [overtimes, setOvertimes] = useState<OvertimeRecord[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [visits, setVisits] = useState<PatientVisit[]>([]);
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [treatmentJobs, setTreatmentJobs] = useState<TreatmentJob[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [payrolls, setPayrolls] = useState<MonthlyPayroll[]>([]);
  const [services, setServices] = useState<MasterService[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [promotions, setPromotions] = useState<PromotionMedia[]>([]);
  const [branding, setBranding] = useState<ClinicBranding | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [loadWarnings, setLoadWarnings] = useState<string[]>([]);

  const clearData = () => {
    setBranches([]);
    setPatients([]);
    setDoctors([]);
    setStaff([]);
    setDoctorSchedules([]);
    setWorkShifts([]);
    setStaffShiftAssignments([]);
    setDoctorBranchAssignments([]);
    setAttendances([]);
    setOvertimes([]);
    setBookings([]);
    setVisits([]);
    setQueueItems([]);
    setTreatmentJobs([]);
    setInvoices([]);
    setPayments([]);
    setPayrolls([]);
    setServices([]);
    setAccounts([]);
    setJournals([]);
    setPromotions([]);
    setBranding(null);
    setLoadWarnings([]);
  };

  // Grouped repository instances
  const repos = useMemo(() => ({
    patient: patientRepo,
    branch: branchRepo,
    doctor: doctorRepo,
    booking: bookingRepo,
    h1: h1Repo,
    visit: visitRepo,
    queue: queueRepo,
    treatment: treatmentRepo,
    lab: suite.lab,
    treatmentActivity: treatmentActivityRepo,
    invoice: invoiceRepo,
    payment: paymentRepo,
    compensation: compensationRepo,
    payroll: payrollRepo,
    config: configRepo,
    accounting: accountingRepo,
    staff: staffRepo,
    doctorSchedule: doctorScheduleRepo,
    workShift: workShiftRepo,
    staffShift: staffShiftRepo,
    attendance: attendanceRepo,
    overtime: overtimeRepo,
    mediaStorage: mediaStorageRepo,
    medicalRecord: medicalRecordRepo,
    promotion: promotionRepo,
    backup: backupRepo
  }), []);

  const refreshData = async (changedTable?: string) => {
    const userRole = currentUser?.role;
    if (userRole === UserRole.OWNER) {
      if (!changedTable) {
        clearData();
        setError(null);
        setLoading(false);
      }
      return;
    }
    const currentPatientId = currentUser?.patientId;
    const today = getOperationalDateString(new Date().toISOString());
    const attendanceMonthStart = `${today.slice(0, 7)}-01`;
    const attendanceFilter = {
      dateRange: { startDate: attendanceMonthStart, endDate: today }
    };
    const userBranchId = currentUser && (
      currentUser.role === UserRole.BRANCH_ADMIN ||
      currentUser.role === UserRole.DOCTOR_ASSISTANT ||
      currentUser.role === UserRole.DOCTOR ||
      currentUser.role === UserRole.OB
    )
      ? (currentUser.assignedBranchId ?? currentUser.branchId ?? null)
      : null;
    const canReadJournalEntries = !isSupabaseConfigured
      || userRole === UserRole.SUPER_ADMIN
      || userRole === UserRole.BRANCH_ADMIN;
    const journalFilter = userRole === UserRole.BRANCH_ADMIN && userBranchId
      ? { branchId: userBranchId }
      : undefined;
    const getUserVisits = () => visitRepo.getOperationalVisits(
      userBranchId,
      userRole,
      userBranchId
    );

    if (userRole === UserRole.OB) {
      if (changedTable) {
        try {
          if (changedTable === "attendances" || changedTable === "attendance_records") {
            setAttendances(await attendanceRepo.list(
              attendanceFilter,
              userRole,
              userBranchId,
              currentUser?.staffId
            ));
          } else if (changedTable === "dental_branches") {
            setBranches(await branchRepo.getBranches(userRole, userBranchId));
          }
        } catch (refreshError: unknown) {
          const message = refreshError instanceof Error
            ? refreshError.message
            : `Gagal menyegarkan data ${changedTable}.`;
          setError(message);
          console.error(`Gagal menyegarkan data ${changedTable}:`, refreshError);
        }
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const [loadedBranches, loadedAttendances] = await Promise.all([
          branchRepo.getBranches(userRole, userBranchId),
          attendanceRepo.list(attendanceFilter, userRole, userBranchId, currentUser?.staffId)
        ]);
        setBranches(loadedBranches);
        setAttendances(loadedAttendances);
      } catch (loadError: unknown) {
        const message = loadError instanceof Error
          ? loadError.message
          : "Gagal memuat data absensi.";
        setError(message);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (userRole === UserRole.PATIENT) {
      if (changedTable) {
        try {
          switch (changedTable) {
            case "bookings":
              setBookings(currentPatientId
                ? await bookingRepo.getBookingsByPatient(currentPatientId)
                : []);
              return;
            case "patient_visits":
              setVisits(currentPatientId
                ? await visitRepo.getVisitsByPatient(currentPatientId)
                : []);
              return;
            case "queue_items":
              setQueueItems(currentPatientId
                ? await queueRepo.getQueueByPatient(currentPatientId, UserRole.PATIENT, currentPatientId)
                : []);
              return;
            case "invoices": {
              const patientInvoices = currentPatientId
                ? await invoiceRepo.getInvoicesByPatient(currentPatientId)
                : [];
              setInvoices(patientInvoices);
              setPayments(await paymentRepo.getPaymentsByInvoices(
                patientInvoices.map((invoice) => invoice.id),
                UserRole.PATIENT
              ));
              return;
            }
            case "payment_transactions":
              setPayments(await paymentRepo.getPaymentsByInvoices(
                invoices.map((invoice) => invoice.id),
                UserRole.PATIENT
              ));
              return;
            case "dental_branches":
              setBranches(await branchRepo.getBranches());
              return;
            case "dental_doctors":
              setDoctors(await doctorRepo.getDoctors());
              return;
            case "clinic_branding":
              setBranding(await configRepo.getClinicBranding());
              return;
            case "promotion_media":
              setPromotions(await promotionRepo.getPromotions(UserRole.PATIENT));
              return;
            default:
              return;
          }
        } catch (refreshError: unknown) {
          const message = refreshError instanceof Error
            ? refreshError.message
            : `Gagal menyegarkan data ${changedTable}.`;
          setError(message);
          console.error(`Gagal menyegarkan data ${changedTable}:`, refreshError);
        }
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const results = await Promise.allSettled([
          branchRepo.getBranches(),
          doctorRepo.getDoctors(),
          currentPatientId
            ? bookingRepo.getBookingsByPatient(currentPatientId)
            : Promise.resolve([]),
          configRepo.getClinicBranding(),
          currentPatientId
            ? visitRepo.getVisitsByPatient(currentPatientId)
            : Promise.resolve([]),
          currentPatientId
            ? queueRepo.getQueueByPatient(currentPatientId, UserRole.PATIENT, currentPatientId)
            : Promise.resolve([]),
          currentPatientId
            ? invoiceRepo.getInvoicesByPatient(currentPatientId)
            : Promise.resolve([]),
          promotionRepo.getPromotions(UserRole.PATIENT)
        ]);
        const [branchResult, doctorResult, bookingResult, brandingResult, visitResult, queueResult, invoiceResult, promotionResult] = results;
        if (branchResult.status === "fulfilled") setBranches(branchResult.value);
        if (doctorResult.status === "fulfilled") setDoctors(doctorResult.value);
        if (bookingResult.status === "fulfilled") setBookings(bookingResult.value);
        if (brandingResult.status === "fulfilled") setBranding(brandingResult.value);
        if (visitResult.status === "fulfilled") setVisits(visitResult.value);
        if (queueResult.status === "fulfilled") setQueueItems(queueResult.value);
        if (promotionResult.status === "fulfilled") setPromotions(promotionResult.value);
        const names = ["branches", "doctors", "bookings", "clinic_branding", "patient_visits", "queue_items", "invoices", "promotion_media"];
        const failedTables = results
          .map((result, index) => result.status === "rejected" ? names[index] : null)
          .filter((name): name is string => Boolean(name));
        if (invoiceResult.status === "fulfilled") {
          setInvoices(invoiceResult.value);
          try {
            setPayments(await paymentRepo.getPaymentsByInvoices(
              invoiceResult.value.map((invoice) => invoice.id),
              UserRole.PATIENT
            ));
          } catch (paymentError) {
            setPayments([]);
            failedTables.push("payment_transactions");
            console.error("Gagal memuat kuitansi portal pasien:", paymentError);
          }
        }
        setLoadWarnings(failedTables);
        if (failedTables.length > 0) {
          console.warn("Sebagian data portal pasien gagal dimuat:", failedTables);
        }
      } catch (loadError: unknown) {
        const message = loadError instanceof Error ? loadError.message : "Gagal memuat data portal pasien.";
        setError(message);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (changedTable) {
      try {
        switch (changedTable) {
          case "dental_branches":
            setBranches(await branchRepo.getBranches(userRole, userBranchId));
            return;
          case "patient_profiles":
          case "patients":
            if (isPaginatedPatientDirectory) {
              window.dispatchEvent(new Event("patient-directory-data-changed"));
              return;
            }
            setPatients(await patientRepo.getPatients(userRole, userBranchId, { includeMedicalEnrichment: false }));
            return;
          case "dental_doctors":
            setDoctors(await doctorRepo.getDoctors(userRole, userBranchId));
            return;
          case "doctor_schedules":
            setDoctorSchedules(await doctorScheduleRepo.getSchedules(
              { date: today },
              userRole,
              userBranchId,
              currentUser?.doctorId
            ));
            return;
          case "work_shifts":
            setWorkShifts(await workShiftRepo.getShifts());
            return;
          case "staff_shift_assignments":
            setStaffShiftAssignments(await staffShiftRepo.getAssignments());
            return;
          case "doctor_branch_assignments":
            setDoctorBranchAssignments(await doctorRepo.getDoctorBranchAssignments());
            return;
          case "attendance_records":
          case "attendances":
          setAttendances(await attendanceRepo.list(
            attendanceFilter,
            userRole,
            userBranchId,
            currentUser?.staffId
          ));
          return;
          case "overtime_records":
            setOvertimes(await overtimeRepo.list());
            return;
          case "bookings":
            setBookings(await bookingRepo.getOperationalBookings(userRole, userBranchId));
            return;
          case "patient_visits":
            setVisits(await getUserVisits());
            return;
          case "queue_items":
            setQueueItems(await queueRepo.getOperationalQueueItems());
            return;
          case "treatment_jobs":
            setTreatmentJobs(await treatmentRepo.getTreatmentJobs());
            return;
          case "invoices":
            setInvoices([]);
            return;
          case "payment_transactions":
            setPayments(await paymentRepo.getPayments(userRole, userBranchId));
            return;
          case "monthly_payrolls":
            setPayrolls(await payrollRepo.getPayrolls());
            return;
          case "master_services":
          case "branch_service_tariffs":
            setServices(await configRepo.getServices());
            return;
          case "chart_of_accounts":
            setAccounts(await accountingRepo.getAccounts());
            return;
          case "journal_entries":
            if (!canReadJournalEntries) {
              setJournals([]);
              return;
            }
            setJournals(await accountingRepo.getJournals(journalFilter, userRole, userBranchId));
            return;
          case "promotion_media":
            setPromotions(await promotionRepo.getPromotions());
            return;
          case "clinic_branding":
            setBranding(await configRepo.getClinicBranding());
            return;
          case "staff":
            setStaff(await staffRepo.getStaff());
            return;
          default:
            return;
        }
      } catch (refreshError: unknown) {
        const message = refreshError instanceof Error
          ? refreshError.message
          : `Gagal menyegarkan data ${changedTable}.`;
        setError(message);
        console.error(`Gagal menyegarkan data ${changedTable}:`, refreshError);
      }
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        branchRepo.getBranches(),
        isPaginatedPatientDirectory
          ? Promise.resolve<PatientProfile[]>([])
          : patientRepo.getPatients(userRole, userBranchId, { includeMedicalEnrichment: false }),
        doctorRepo.getDoctors(),
        staffRepo.getStaff(),
        doctorScheduleRepo.getSchedules(
          { date: today },
          userRole,
          userBranchId,
          currentUser?.doctorId
        ),
        workShiftRepo.getShifts(),
        staffShiftRepo.getAssignments(),
        doctorRepo.getDoctorBranchAssignments(),
        attendanceRepo.list(attendanceFilter, userRole, userBranchId, currentUser?.staffId),
        overtimeRepo.list(),
        bookingRepo.getOperationalBookings(userRole, userBranchId),
        getUserVisits(),
        queueRepo.getOperationalQueueItems(),
        treatmentRepo.getTreatmentJobs(),
        Promise.resolve([]),
        paymentRepo.getPayments(),
        payrollRepo.getPayrolls(),
        configRepo.getServices(),
        accountingRepo.getAccounts(),
        canReadJournalEntries
          ? accountingRepo.getJournals(journalFilter, userRole, userBranchId)
          : Promise.resolve([]),
        promotionRepo.getPromotions(),
        configRepo.getClinicBranding()
      ]);

      const [
        bRes, pRes, docRes, stfRes, schedRes, sftRes, ssaRes, dbaRes, attRes, otRes,
        bkRes, vRes, qRes, tRes, invRes, payRes, prRes, srvRes, accRes, jrnRes, prmRes, brandRes
      ] = results;

      if (bRes.status === "fulfilled") {
        setBranches(bRes.value);
      }
      if (pRes.status === "fulfilled") setPatients(pRes.value);
      if (docRes.status === "fulfilled") {
        setDoctors(docRes.value);
      }
      if (stfRes.status === "fulfilled") setStaff(stfRes.value);
      if (schedRes.status === "fulfilled") setDoctorSchedules(schedRes.value);
      if (sftRes.status === "fulfilled") setWorkShifts(sftRes.value);
      if (ssaRes.status === "fulfilled") setStaffShiftAssignments(ssaRes.value);
      if (dbaRes.status === "fulfilled") setDoctorBranchAssignments(dbaRes.value);
      if (attRes.status === "fulfilled") setAttendances(attRes.value);
      if (otRes.status === "fulfilled") setOvertimes(otRes.value);
      if (bkRes.status === "fulfilled") setBookings(bkRes.value);
      if (vRes.status === "fulfilled") setVisits(vRes.value);
      if (qRes.status === "fulfilled") setQueueItems(qRes.value);
      if (tRes.status === "fulfilled") setTreatmentJobs(tRes.value);
      if (invRes.status === "fulfilled") setInvoices(invRes.value);
      if (payRes.status === "fulfilled") setPayments(payRes.value);
      if (prRes.status === "fulfilled") setPayrolls(prRes.value);
      if (srvRes.status === "fulfilled") {
        setServices(srvRes.value);
      }
      if (accRes.status === "fulfilled") setAccounts(accRes.value);
      if (jrnRes.status === "fulfilled") setJournals(jrnRes.value);
      if (prmRes.status === "fulfilled") setPromotions(prmRes.value);
      if (brandRes.status === "fulfilled") setBranding(brandRes.value);

      // Collect any rejected errors and record in loadWarnings
      const queryNames = [
        "branches",
        "patients",
        "doctors",
        "staff",
        "doctor_schedules",
        "work_shifts",
        "staff_shift_assignments",
        "doctor_branch_assignments",
        "attendances",
        "overtimes",
        "bookings",
        "patient_visits",
        "queue_items",
        "treatment_jobs",
        "invoices",
        "payments",
        "payrolls",
        "services",
        "chart_of_accounts",
        "journal_entries",
        "promotions",
        "clinic_branding"
      ];

      const failedTables = results
        .map((r, i) => (r.status === "rejected" ? queryNames[i] : null))
        .filter((n): n is string => Boolean(n));

      setLoadWarnings(failedTables);
      if (failedTables.length > 0) {
        console.warn("Sebagian data operasional gagal dimuat:", failedTables);
      }
    } catch (e: unknown) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        setError("Terjadi kesalahan yang tidak diketahui saat memuat data.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Load user session on bootstrap
  useEffect(() => {
    let active = true;

    const bootstrapAuth = async () => {
      if (isLocalPatientDemoEnabled) {
        setCurrentUser(null);
        setAuthStatus("unauthenticated");
        setAuthLoading(false);
        setLoading(false);
        return;
      }

      if (!isSupabaseConfigured) {
        setCurrentUser(null);
        setAuthStatus("error");
        setAuthError("Supabase belum dikonfigurasi. Aplikasi hanya berjalan dengan database Supabase.");
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      setAuthStatus("loading");
      try {
        // Safe timeout in case remote Supabase connection hangs
        const sessionPromise = AuthService.getCurrentSession();
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
        const session = await Promise.race([sessionPromise, timeoutPromise]);

        if (session && session.user && active) {
          const context = await AuthService.resolveUserContext(session.user.id, session.user.email || null);
          const userName = (session.user.user_metadata?.name as string) || (session.user.user_metadata?.full_name as string) || session.user.email || "User";
          const resolvedUser: CurrentUser = {
            id: context.userAccountId,
            authUserId: session.user.id,
            userAccountId: context.userAccountId,
            name: userName,
            role: context.role,
            assignedBranchId: context.assignedBranchId ?? null,
            branchId: context.assignedBranchId ?? null,
            patientId: context.patientId ?? null,
            staffId: context.staffId ?? null,
            doctorId: context.doctorId ?? null,
            isMockFallback: context.isMockFallback,
            email: session.user.email || null
          };
          setCurrentUser(resolvedUser);
          setAuthStatus("authenticated");
        } else {
          setCurrentUser(null);
          setAuthStatus("unauthenticated");
          setLoading(false);
        }
      } catch (err: any) {
        console.error("Auth bootstrap failed:", err.message);
        if (active) {
          setError(err.message);
          setAuthStatus("error");
          setAuthError(err.message);
          setCurrentUser(null);
          setLoading(false);
        }
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    bootstrapAuth();

    let subscription: { unsubscribe: () => void } | null = null;
    if (isSupabaseConfigured && !isLocalPatientDemoEnabled) {
      subscription = AuthService.onAuthStateChange(async (event, session) => {
        if (!active) return;
        if (event === "SIGNED_IN" && session?.user) {
          try {
            const context = await AuthService.resolveUserContext(session.user.id, session.user.email || null);
            const userName = (session.user.user_metadata?.name as string) || (session.user.user_metadata?.full_name as string) || session.user.email || "User";
            setCurrentUser({
              id: context.userAccountId,
              authUserId: session.user.id,
              userAccountId: context.userAccountId,
              name: userName,
              role: context.role,
              assignedBranchId: context.assignedBranchId ?? null,
              branchId: context.assignedBranchId ?? null,
              patientId: context.patientId ?? null,
              staffId: context.staffId ?? null,
              doctorId: context.doctorId ?? null,
              isMockFallback: context.isMockFallback,
              email: session.user.email || null
            });
            setAuthStatus("authenticated");
          } catch (err: any) {
            setError(err.message);
            setAuthStatus("error");
            setAuthError(err.message);
            setCurrentUser(null);
          }
        } else if (event === "SIGNED_OUT") {
          setCurrentUser(null);
          setAuthStatus("unauthenticated");
          clearData();
        }
      });
    }

    return () => {
      active = false;
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, []);

  // Enforce branch boundaries automatically
  useEffect(() => {
    if (currentUser) {
      if (currentUser.role === UserRole.BRANCH_ADMIN || currentUser.role === UserRole.OB) {
        setSelectedBranchId(currentUser.assignedBranchId);
      } else {
        // Super Admin defaults to null (all branches) or keeps their selection
      }
    } else {
      setSelectedBranchId(null);
    }
  }, [currentUser]);

  // Load initial data
  useEffect(() => {
    if (!isSupabaseConfigured || isLocalPatientDemoEnabled) {
      refreshData();
    } else if (authStatus === "authenticated" && currentUser?.id) {
      refreshData();
    } else if (authStatus === "unauthenticated" || authStatus === "error") {
      setLoading(false);
    }
  }, [authStatus, currentUser?.id, currentUser?.role, currentUser?.assignedBranchId]);

  useEffect(() => {
    if (wasPaginatedPatientDirectoryRef.current === isPaginatedPatientDirectory) return;
    wasPaginatedPatientDirectoryRef.current = isPaginatedPatientDirectory;

    if (isPaginatedPatientDirectory) {
      setPatients([]);
      return;
    }
    if (
      authStatus !== "authenticated" ||
      !currentUser?.id ||
      currentUser.role === UserRole.OWNER
    ) return;

    let active = true;
    const userBranchId = currentUser.role === UserRole.BRANCH_ADMIN ||
      currentUser.role === UserRole.DOCTOR_ASSISTANT ||
      currentUser.role === UserRole.DOCTOR ||
      currentUser.role === UserRole.OB
      ? currentUser.assignedBranchId ?? currentUser.branchId ?? null
      : null;
    patientRepo.getPatients(currentUser.role, userBranchId, { includeMedicalEnrichment: false })
      .then((loadedPatients) => {
        if (active) setPatients(loadedPatients);
      })
      .catch((loadError: unknown) => {
        const message = loadError instanceof Error
          ? loadError.message
          : "Gagal memuat data pasien.";
        if (active) setError(message);
        console.error("Gagal memuat kembali data pasien setelah keluar dari direktori paginasi:", loadError);
      });

    return () => {
      active = false;
    };
  }, [
    isPaginatedPatientDirectory,
    authStatus,
    currentUser?.id,
    currentUser?.role,
    currentUser?.assignedBranchId,
    currentUser?.branchId
  ]);

  const refreshDataRef = useRef(refreshData);
  refreshDataRef.current = refreshData;
  useEffect(() => {
    if (!isFullAppDemoEnabled) return;

    const handleDemoDatabaseChange = (event: StorageEvent) => {
      if (event.key !== "lala_full_app_demo_db_v1" || !event.newValue) return;
      if (!MockDatabase.getInstance().loadFromStorage()) return;

      void refreshDataRef.current();
      window.dispatchEvent(new Event("demo-database-updated"));
    };

    window.addEventListener("storage", handleDemoDatabaseChange);
    return () => window.removeEventListener("storage", handleDemoDatabaseChange);
  }, []);

  const realtimeBranchId = currentUser && (
    currentUser.role === UserRole.BRANCH_ADMIN ||
    currentUser.role === UserRole.DOCTOR_ASSISTANT ||
    currentUser.role === UserRole.DOCTOR ||
    currentUser.role === UserRole.OB
  )
    ? (currentUser.assignedBranchId ?? currentUser.branchId ?? null)
    : selectedBranchId;
  const realtimeSyncStatus = useRealtimeSync({
    enabled: isSupabaseConfigured && !isLocalPatientDemoEnabled && authStatus === "authenticated" && currentUser?.role !== UserRole.OWNER,
    branchId: realtimeBranchId,
    tables: currentUser?.role === UserRole.PATIENT
      ? PATIENT_REALTIME_TABLES
      : currentUser?.role === UserRole.OB
      ? ["attendances", "dental_branches"]
      : undefined,
    onJournalChange: (eventType, payload) => {
      if (
        isSupabaseConfigured
        && currentUser?.role !== UserRole.SUPER_ADMIN
        && currentUser?.role !== UserRole.BRANCH_ADMIN
      ) return;

      const row = payload?.new;
      const journalId = row?.id || payload?.old?.id;
      if (!journalId) {
        console.error("Perubahan realtime jurnal tidak memiliki ID jurnal.");
        return;
      }

      if (eventType === "DELETE") {
        setJournals((current) => current.filter((journal) => journal.id !== journalId));
        return;
      }
      if (!row?.id) {
        console.error("Perubahan realtime jurnal tidak memiliki data jurnal baru.");
        return;
      }

      const updatedJournal = mapRealtimeJournalEntry(row);
      setJournals((current) => [
        updatedJournal,
        ...current.filter((journal) => journal.id !== journalId)
      ].sort((a, b) =>
        b.journalDate.localeCompare(a.journalDate)
        || b.createdAt.localeCompare(a.createdAt)
      ));
    },
    onAnyChange: (table) => {
      if (table === "journal_entries") return;
      void refreshDataRef.current(table);
    }
  });

  const value = useMemo(() => ({
    currentUser,
    setCurrentUser,
    selectedBranchId,
    setSelectedBranchId,
    dataSourceInfo: getRuntimeDataSourceInfo(),
    realtimeSyncStatus,
    repos,
    patientRepo,
    branchRepo,
    doctorRepo,
    bookingRepo,
    h1Repo,
    visitRepo,
    queueRepo,
    treatmentRepo,
    invoiceRepo,
    paymentRepo,
    compRepo: compensationRepo,
    payrollRepo,
    configRepo,
    accountingRepo,
    staffRepo,
    doctorScheduleRepo,
    workShiftRepo,
    staffShiftRepo,
    attendanceRepo,
    overtimeRepo,
    mediaStorageRepo,
    promotionRepo,
    backupRepo,
    accountingPostingService,
    branches,
    patients,
    doctors,
    staff,
    doctorSchedules,
    workShifts,
    staffShiftAssignments,
    doctorBranchAssignments,
    attendances,
    overtimes,
    bookings,
    setBookings,
    visits,
    queueItems,
    treatmentJobs,
    invoices,
    payments,
    payrolls,
    services,
    accounts,
    journals,
    promotions,
    branding,
    setBranding,
    loading,
    error,
    loadWarnings,
    refreshData,
    authStatus,
    authError,
    authLoading
  }), [
    currentUser,
    selectedBranchId,
    realtimeSyncStatus,
    repos,
    branches,
    patients,
    doctors,
    staff,
    doctorSchedules,
    workShifts,
    staffShiftAssignments,
    doctorBranchAssignments,
    attendances,
    overtimes,
    bookings,
    visits,
    queueItems,
    treatmentJobs,
    invoices,
    payments,
    payrolls,
    services,
    accounts,
    journals,
    promotions,
    branding,
    loading,
    error,
    loadWarnings,
    authStatus,
    authError,
    authLoading
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};

export const useAppContext = useApp;
