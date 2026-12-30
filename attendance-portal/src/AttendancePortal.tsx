import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  BadgeCheck,
  CalendarDays,
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  Home,
  HandCoins,
  KeyRound,
  LogOut,
  MapPin,
  MessagesSquare,
  RefreshCw,
  Settings,
  ShieldCheck,
  Timer,
  UserRound,
  Upload,
  WalletCards
} from "lucide-react";
import { User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../../src/lib/supabase";
import { getOperationalDateString } from "../../src/utils/dateUtils";
import {
  changeAuthenticatedPassword,
  resetAuthenticatedPassword
} from "../../src/services/passwordService";
import {
  getCurrentAttendanceLocation,
  getGeofenceDistanceMeters,
  isWithinAttendanceGeofence
} from "../../src/utils/attendanceGeofence";
import { loadOwnStaffProfilePhoto, uploadStaffProfilePhoto } from "../../src/utils/staffProfilePhoto";
import {
  getDoctorChatUnreadCount,
  markDoctorChatRead,
  subscribeToDoctorChat
} from "./doctorChatService";
import { DoctorGroupChat } from "./DoctorGroupChat";
import { getDoctorPortalBookingDateRange } from "../../src/utils/doctorPortalBookingUtils";

type StaffRole = "BRANCH_ADMIN" | "DOCTOR" | "DOCTOR_ASSISTANT" | "OB";
type AttendanceAction = "check-in" | "check-out";
type Branch = {
  id: string;
  name: string;
  is_active: boolean;
  geofence_latitude: number | null;
  geofence_longitude: number | null;
  geofence_radius_meters: number | null;
};
type AttendanceRow = {
  branch_id: string;
  id: string;
  date: string;
  attendance_status: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  actual_check_in_at: string | null;
  actual_check_out_at: string | null;
  late_minutes: number;
  check_out_correction_status: "PENDING" | "APPROVED" | "RESOLVED" | null;
  check_out_correction_reason: string | null;
};
type StaffContext = {
  branchId: string | null;
  doctorId: string | null;
  name: string;
  role: StaffRole;
  staffId: string;
  userAccountId: string;
};
type PortalTab = "home" | "attendance" | "schedule" | "bookings" | "absence" | "overtime" | "medical-services" | "incentives" | "payroll" | "chat" | "profile";
type AbsenceRequestType = "SICK" | "LEAVE" | "PERMISSION";
type PortalAbsenceRequest = {
  id: string;
  branchId: string | null;
  branchName: string;
  requestType: AbsenceRequestType;
  startDate: string;
  endDate: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewerNote: string | null;
  createdAt: string;
  proposedReplacementStaffId: string | null;
  replacementResponseStatus: "NOT_REQUIRED" | "PENDING" | "ACCEPTED" | "DECLINED";
};
type AbsenceReplacementCandidate = {
  staffId: string;
  fullName: string;
  position: string;
};
type PortalReplacementInboxItem = {
  requestId: string;
  requesterName: string;
  branchName: string;
  requestType: AbsenceRequestType;
  startDate: string;
  endDate: string;
  reason: string;
  responseStatus: "PENDING" | "ACCEPTED" | "DECLINED";
  respondedAt: string | null;
};
type PortalReplacementAssignment = {
  id: string;
  coveredDate: string;
  branchName: string;
  amountSnapshot: number;
  workConfirmedAt: string | null;
};
type PortalSchedule = {
  id: string;
  date: string;
  branchId: string;
  branchName: string;
  startTime: string;
  endTime: string;
  shiftName: string;
  notes: string | null;
};
type DoctorPortalBooking = {
  id: string;
  bookingDateTime: string;
  patientName: string;
  branchName: string;
  status: "PENDING" | "CONFIRMED";
  complaint: string;
  plannedTreatments: string[];
};
type PortalOvertime = {
  id: string;
  date: string;
  minutes: number;
  hours: number;
  status: string;
  amount: number | null;
  notes: string | null;
  rejectionReason: string | null;
};
type PortalPayroll = {
  id: string;
  month: number;
  year: number;
  baseSalary: number;
  totalCompensation: number;
  totalDeductions: number;
  netSalary: number;
  status: string;
};
type PortalPayrollItem = {
  id: string;
  payrollId: string;
  description: string;
  amount: number;
  type: string;
};
type PortalMedicalService = {
  sourceId: string;
  serviceName: string;
  patientName: string | null;
  branchId: string;
  branchName: string;
  accruedAt: string;
  amount: number;
};
type PortalMedicalServiceBranchSummary = {
  branchId: string;
  branchName: string;
  totalAmount: number;
  actionCount: number;
};
type PortalMedicalServicePage = {
  totalAmount: number;
  actionCount: number;
  rows: PortalMedicalService[];
  hasMore: boolean;
  branchSummaries: PortalMedicalServiceBranchSummary[];
};
type PortalIncentive = {
  id: string;
  type: "REFERRAL" | "ASSISTANT_TREATMENT" | "TREATMENT";
  branchName: string;
  accruedAt: string;
  amount: number;
  patientName: string | null;
  treatmentName: string | null;
};
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};
type PasswordView = "login" | "forgot" | "recovery";

function getInitialPasswordView(): PasswordView {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return params.get("mode") === "recovery" || params.get("type") === "recovery" || hash.get("type") === "recovery"
    ? "recovery"
    : "login";
}

const allowedRoles: StaffRole[] = ["BRANCH_ADMIN", "DOCTOR", "DOCTOR_ASSISTANT", "OB"];
const fiveDayScheduleRoles: StaffRole[] = ["BRANCH_ADMIN", "DOCTOR_ASSISTANT"];
const legacyAttendanceColumns = "id,branch_id,date,attendance_status,scheduled_start_at,scheduled_end_at,actual_check_in_at,actual_check_out_at,late_minutes";
const attendanceColumns = `${legacyAttendanceColumns},check_out_correction_status,check_out_correction_reason`;
const portalTabs: { id: PortalTab; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Beranda", icon: Home },
  { id: "attendance", label: "Absensi", icon: BadgeCheck },
  { id: "schedule", label: "Jadwal Saya", icon: CalendarDays },
  { id: "bookings", label: "Booking Pasien", icon: ClipboardList },
  { id: "absence", label: "Cuti & Izin", icon: CalendarDays },
  { id: "overtime", label: "Lembur Saya", icon: Timer },
  { id: "medical-services", label: "JAPEL", icon: HandCoins },
  { id: "incentives", label: "Insentif Saya", icon: HandCoins },
  { id: "payroll", label: "Gaji Saya", icon: WalletCards },
  { id: "chat", label: "Chat Grup", icon: MessagesSquare }
];

function todayWib(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function startOfWeek(date: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  const daysSinceMonday = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - daysSinceMonday);
  return value.toISOString().slice(0, 10);
}

function formatTime(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date(`${value}T12:00:00+07:00`));
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value);
}

function friendlyError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMedicalServicePage(value: unknown): PortalMedicalServicePage {
  if (!isRecord(value) || !Array.isArray(value.rows) ||
    typeof value.totalAmount !== "number" || !Number.isFinite(value.totalAmount) ||
    typeof value.actionCount !== "number" || !Number.isInteger(value.actionCount) ||
    typeof value.hasMore !== "boolean") {
    throw new Error("Respons data jasa medis tidak valid.");
  }

  const rows = value.rows.map((row): PortalMedicalService => {
    if (!isRecord(row) ||
      typeof row.sourceId !== "string" ||
      typeof row.serviceName !== "string" ||
      typeof row.branchId !== "string" ||
      typeof row.branchName !== "string" ||
      typeof row.accruedAt !== "string" ||
      Number.isNaN(Date.parse(row.accruedAt)) ||
      typeof row.amount !== "number" ||
      !Number.isFinite(row.amount)) {
      throw new Error("Rincian tindakan jasa medis tidak valid.");
    }
    return {
      sourceId: row.sourceId,
      serviceName: row.serviceName,
      patientName: null,
      branchId: row.branchId,
      branchName: row.branchName,
      accruedAt: row.accruedAt,
      amount: row.amount
    };
  });

  const branchSummaries = Array.isArray(value.branchSummaries)
    ? value.branchSummaries.map((row): PortalMedicalServiceBranchSummary => {
      if (!isRecord(row) ||
        typeof row.branchId !== "string" ||
        typeof row.branchName !== "string" ||
        typeof row.totalAmount !== "number" ||
        !Number.isFinite(row.totalAmount) ||
        typeof row.actionCount !== "number" ||
        !Number.isInteger(row.actionCount)) {
        throw new Error("Ringkasan cabang jasa medis tidak valid.");
      }
      return {
        branchId: row.branchId,
        branchName: row.branchName,
        totalAmount: row.totalAmount,
        actionCount: row.actionCount
      };
    })
    : [];

  return {
    totalAmount: value.totalAmount,
    actionCount: value.actionCount,
    rows,
    hasMore: value.hasMore,
    branchSummaries
  };
}

async function loadPatientNamesForTreatments(treatmentIds: string[]): Promise<Map<string, string>> {
  const validTreatmentIds = Array.from(new Set(treatmentIds.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )));
  if (validTreatmentIds.length === 0) return new Map();

  const { data: treatments, error: treatmentsError } = await supabase
    .from("treatment_jobs")
    .select("id,patient_id")
    .in("id", validTreatmentIds);
  if (treatmentsError) throw new Error(`Gagal memuat pasien dari tindakan jasa medis: ${treatmentsError.message}`);

  const patientIds = Array.from(new Set(
    (treatments || [])
      .map((treatment) => treatment.patient_id)
      .filter((patientId): patientId is string => Boolean(patientId))
  ));
  if (patientIds.length === 0) return new Map();

  const { data: patients, error: patientsError } = await supabase
    .from("patient_profiles")
    .select("id,name")
    .in("id", patientIds);
  if (patientsError) throw new Error(`Gagal memuat nama pasien jasa medis: ${patientsError.message}`);

  const namesByPatientId = new Map((patients || [])
    .flatMap((patient) => patient.name?.trim() ? [[patient.id, patient.name.trim()] as const] : []));
  return new Map((treatments || []).flatMap((treatment) => {
    const patientName = treatment.patient_id ? namesByPatientId.get(treatment.patient_id) : undefined;
    return patientName ? [[treatment.id, patientName] as const] : [];
  }));
}

function getMedicalServiceDateRange(month: string): { startDate: string; endDate: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) {
    throw new Error("Bulan jasa medis tidak valid.");
  }
  const endDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(endDay).padStart(2, "0")}`
  };
}

function getWibDateKey(value: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(value));
}

async function compressPhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Foto tidak dapat dibaca. Ambil ulang foto dengan kamera ponsel.");
  }

  try {
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Browser tidak dapat menyiapkan kompresi foto.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => blob ? resolve(blob) : reject(new Error("Foto gagal diproses. Ambil ulang foto.")),
        "image/jpeg",
        0.78
      );
    });
  } finally {
    bitmap.close();
  }
}

async function removeOlderPolicyPhotos(staffId: string, keepPath: string): Promise<void> {
  const { data: rows, error: historyError } = await supabase
    .from("attendances")
    .select("check_in_photo_path,check_out_photo_path")
    .eq("staff_id", staffId)
    .or("check_in_photo_path.like.%/latest-%,check_out_photo_path.like.%/latest-%");
  if (historyError) throw new Error(`Gagal membaca foto absensi lama: ${historyError.message}`);

  const oldPaths = Array.from(new Set((rows || []).flatMap((row) => [
    row.check_in_photo_path,
    row.check_out_photo_path
  ]).filter((path): path is string => !!path && path !== keepPath)));

  for (let index = 0; index < oldPaths.length; index += 100) {
    const { error: removeError } = await supabase.storage
      .from("attendance-evidence")
      .remove(oldPaths.slice(index, index + 100));
    if (removeError) throw new Error(`Gagal menghapus foto absensi lama: ${removeError.message}`);
  }

  const { error: clearError } = await supabase.rpc("clear_old_self_attendance_photo_paths", {
    p_keep_photo_path: keepPath
  });
  if (clearError) throw new Error(`Gagal memperbarui referensi foto lama: ${clearError.message}`);
}

function parseSavedAttendance(data: unknown, action: AttendanceAction, branchId: string): AttendanceRow {
  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result !== "object") {
    throw new Error("Server tidak mengonfirmasi catatan absensi. Muat ulang riwayat sebelum mencoba lagi.");
  }

  const row = result as Record<string, unknown>;
  const hasActionTimestamp = action === "check-in"
    ? typeof row.actual_check_in_at === "string"
    : typeof row.actual_check_out_at === "string";
  if (
    typeof row.id !== "string" ||
    row.branch_id !== branchId ||
    typeof row.date !== "string" ||
    typeof row.attendance_status !== "string" ||
    typeof row.scheduled_start_at !== "string" ||
    typeof row.scheduled_end_at !== "string" ||
    !hasActionTimestamp
  ) {
    throw new Error("Server belum mengembalikan catatan absensi yang valid. Muat ulang riwayat untuk memastikan statusnya.");
  }

  return {
    id: row.id,
    branch_id: row.branch_id,
    date: row.date,
    attendance_status: row.attendance_status,
    scheduled_start_at: row.scheduled_start_at,
    scheduled_end_at: row.scheduled_end_at,
    actual_check_in_at: typeof row.actual_check_in_at === "string" ? row.actual_check_in_at : null,
    actual_check_out_at: typeof row.actual_check_out_at === "string" ? row.actual_check_out_at : null,
    late_minutes: typeof row.late_minutes === "number" ? row.late_minutes : 0,
    check_out_correction_status: row.check_out_correction_status === "PENDING" ||
      row.check_out_correction_status === "APPROVED" ||
      row.check_out_correction_status === "RESOLVED"
      ? row.check_out_correction_status
      : null,
    check_out_correction_reason: typeof row.check_out_correction_reason === "string"
      ? row.check_out_correction_reason
      : null
  };
}

export function AttendancePortal() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installScreenDismissed, setInstallScreenDismissed] = useState(false);
  const [isAppInstalled, setIsAppInstalled] = useState(
    () => window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
  const [installHelpMessage, setInstallHelpMessage] = useState("");
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [staffContext, setStaffContext] = useState<StaffContext | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRow[]>([]);
  const [activeTab, setActiveTab] = useState<PortalTab>(
    () => new URLSearchParams(window.location.search).get("tab") === "chat" ? "chat" : "home"
  );
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [chatUnreadError, setChatUnreadError] = useState<string | null>(null);
  const [isPanelLoading, setIsPanelLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [scheduleRows, setScheduleRows] = useState<PortalSchedule[]>([]);
  const [doctorBookingRows, setDoctorBookingRows] = useState<DoctorPortalBooking[]>([]);
  const [scheduleWeekStart, setScheduleWeekStart] = useState(() => startOfWeek(todayWib()));
  const [absenceRows, setAbsenceRows] = useState<PortalAbsenceRequest[]>([]);
  const [absenceBranches, setAbsenceBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [isLoadingAbsenceBranches, setIsLoadingAbsenceBranches] = useState(false);
  const [replacementInbox, setReplacementInbox] = useState<PortalReplacementInboxItem[]>([]);
  const [replacementRows, setReplacementRows] = useState<PortalReplacementAssignment[]>([]);
  const [replacementCandidates, setReplacementCandidates] = useState<AbsenceReplacementCandidate[]>([]);
  const [isLoadingReplacementCandidates, setIsLoadingReplacementCandidates] = useState(false);
  const [absenceForm, setAbsenceForm] = useState({
    requestType: "LEAVE" as AbsenceRequestType,
    branchId: "",
    startDate: todayWib(),
    endDate: todayWib(),
    reason: "",
    replacementStaffId: ""
  });
  const [overtimeRows, setOvertimeRows] = useState<PortalOvertime[]>([]);
  const [medicalServiceMonth, setMedicalServiceMonth] = useState(() => todayWib().slice(0, 7));
  const [medicalServiceRows, setMedicalServiceRows] = useState<PortalMedicalService[]>([]);
  const [medicalServiceTotalAmount, setMedicalServiceTotalAmount] = useState(0);
  const [medicalServiceActionCount, setMedicalServiceActionCount] = useState(0);
  const [medicalServiceHasMore, setMedicalServiceHasMore] = useState(false);
  const [medicalServiceBranchFilter, setMedicalServiceBranchFilter] = useState("ALL");
  const [medicalServiceBranchSummaries, setMedicalServiceBranchSummaries] = useState<PortalMedicalServiceBranchSummary[]>([]);
  const [isExportingMedicalServices, setIsExportingMedicalServices] = useState(false);
  const [incentiveRows, setIncentiveRows] = useState<PortalIncentive[]>([]);
  const [incentiveMonth, setIncentiveMonth] = useState(() => todayWib().slice(0, 7));
  const [incentiveTotalAmount, setIncentiveTotalAmount] = useState(0);
  const [payrollRows, setPayrollRows] = useState<PortalPayroll[]>([]);
  const [payrollItems, setPayrollItems] = useState<PortalPayrollItem[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordView, setPasswordView] = useState<PasswordView>(getInitialPasswordView);
  const [newRecoveryPassword, setNewRecoveryPassword] = useState("");
  const [confirmRecoveryPassword, setConfirmRecoveryPassword] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [profilePhotoError, setProfilePhotoError] = useState<string | null>(null);
  const [isProfilePhotoSubmitting, setIsProfilePhotoSubmitting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [attendanceSuccess, setAttendanceSuccess] = useState<AttendanceAction | null>(null);
  const [correctionSchemaAvailable, setCorrectionSchemaAvailable] = useState(true);
  const photoInput = useRef<HTMLInputElement>(null);
  const profilePhotoInput = useRef<HTMLInputElement>(null);
  const pendingAction = useRef<AttendanceAction | null>(null);
  const today = todayWib();
  const monthStart = `${today.slice(0, 7)}-01`;
  const upcomingDoctorBookingRange = getDoctorPortalBookingDateRange(today);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setInstallScreenDismissed(true);
    };
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = () => setIsAppInstalled(standaloneQuery.matches);

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    standaloneQuery.addEventListener("change", handleDisplayModeChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      standaloneQuery.removeEventListener("change", handleDisplayModeChange);
    };
  }, []);

  const currentBranch = branches.find((branch) => branch.id === selectedBranchId) || null;
  const todayAttendances = attendanceRows.filter((row) => row.date === today);
  const todayAttendance = todayAttendances.find((row) => row.branch_id === selectedBranchId) || null;
  const unfinishedTodayRecords = todayAttendances.filter((row) => row.actual_check_in_at && !row.actual_check_out_at);
  const unfinishedTodayAttendance = unfinishedTodayRecords.find(
    (row) => row.check_out_correction_status === "PENDING"
  ) || unfinishedTodayRecords
    .slice()
    .sort((a, b) => String(b.actual_check_in_at).localeCompare(String(a.actual_check_in_at)))[0] || null;
  const unfinishedCurrentBranchAttendance = todayAttendances.find(
    (row) => row.branch_id === selectedBranchId && row.actual_check_in_at && !row.actual_check_out_at
  ) || null;
  const currentMonthRows = useMemo(
    () => attendanceRows.filter((row) => row.date >= monthStart && row.date <= today),
    [attendanceRows, monthStart, today]
  );
  const geofenceConfigured = Boolean(
    currentBranch?.is_active &&
    currentBranch.geofence_latitude != null &&
    currentBranch.geofence_longitude != null &&
    currentBranch.geofence_radius_meters != null
  );

  useEffect(() => {
    return () => {
      if (profilePhotoUrl) URL.revokeObjectURL(profilePhotoUrl);
    };
  }, [profilePhotoUrl]);

  useEffect(() => {
    if (activeTab !== "absence" || !staffContext) {
      setAbsenceBranches([]);
      return;
    }

    let active = true;
    setIsLoadingAbsenceBranches(true);
    const loadAbsenceBranches = async () => {
      try {
        const { data, error } = await supabase.rpc("get_absence_request_branches", {
          p_start_date: absenceForm.startDate,
          p_end_date: absenceForm.endDate
        });
        if (error) throw new Error(`Gagal memuat cabang untuk pengajuan: ${error.message}`);
        const nextBranches = (data || []).map((branch) => ({
          id: branch.branch_id,
          name: branch.branch_name
        }));
        if (!active) return;
        setAbsenceBranches(nextBranches);
        setAbsenceForm((form) => ({
          ...form,
          branchId: nextBranches.some((branch) => branch.id === form.branchId) ? form.branchId : "",
          replacementStaffId: nextBranches.some((branch) => branch.id === form.branchId)
            ? form.replacementStaffId
            : ""
        }));
      } catch (branchError: unknown) {
        if (active) {
          setAbsenceBranches([]);
          setPanelError(friendlyError(branchError, "Gagal memuat cabang untuk pengajuan."));
        }
      } finally {
        if (active) setIsLoadingAbsenceBranches(false);
      }
    };
    void loadAbsenceBranches();
    return () => {
      active = false;
    };
  }, [absenceForm.endDate, absenceForm.startDate, activeTab, staffContext]);

  useEffect(() => {
    const role = staffContext?.role;
    if (
      activeTab !== "absence" ||
      !role ||
      !["BRANCH_ADMIN", "DOCTOR", "DOCTOR_ASSISTANT"].includes(role)
    ) {
      setReplacementCandidates([]);
      setIsLoadingReplacementCandidates(false);
      return;
    }
    if (!absenceForm.branchId || absenceForm.endDate < absenceForm.startDate) {
      setReplacementCandidates([]);
      setIsLoadingReplacementCandidates(false);
      return;
    }

    let active = true;
    setIsLoadingReplacementCandidates(true);
    const loadCandidates = async () => {
      try {
        const { data, error } = await supabase.rpc("get_absence_replacement_candidates", {
          p_branch_id: absenceForm.branchId,
          p_start_date: absenceForm.startDate,
          p_end_date: absenceForm.endDate
        });
        if (error) throw new Error(`Gagal memuat calon pengganti: ${error.message}`);
        if (active) {
          setReplacementCandidates((data || []).map((candidate) => ({
            staffId: candidate.staff_id,
            fullName: candidate.full_name,
            position: candidate.staff_position
          })));
        }
      } catch (candidateError: unknown) {
        if (active) {
          setReplacementCandidates([]);
          setPanelError(friendlyError(candidateError, "Gagal memuat calon pengganti."));
        }
      } finally {
        if (active) setIsLoadingReplacementCandidates(false);
      }
    };
    void loadCandidates();

    return () => {
      active = false;
    };
  }, [absenceForm.branchId, absenceForm.endDate, absenceForm.startDate, activeTab, staffContext?.role]);

  const loadPortalContext = useCallback(async (user: User) => {
    const { data: account, error: accountError } = await supabase
      .from("user_accounts")
      .select("id,role,branch_id,doctor_id,name,active")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    if (accountError) throw new Error(`Gagal membaca profil akun: ${accountError.message}`);
    if (!account || !account.active || !allowedRoles.includes(account.role as StaffRole)) {
      await supabase.auth.signOut();
      throw new Error("Portal ini hanya untuk akun staf yang berhak melakukan absensi.");
    }

    const { data: resolvedStaffId, error: staffError } = await supabase.rpc("get_user_staff_id");
    if (staffError) throw new Error(`Gagal membaca tautan staf akun: ${staffError.message}`);
    if (!resolvedStaffId) throw new Error("Akun belum terhubung ke data staf. Hubungi Super Admin.");

    const { data: staffProfile, error: staffProfileError } = await supabase
      .from("staff")
      .select("full_name")
      .eq("id", resolvedStaffId)
      .maybeSingle();
    if (staffProfileError) throw new Error(`Gagal membaca nama pegawai: ${staffProfileError.message}`);

    const context: StaffContext = {
      branchId: account.branch_id || null,
      doctorId: account.doctor_id || null,
      name: staffProfile?.full_name?.trim() || account.name || user.user_metadata?.name || user.email || "Staf",
      role: account.role as StaffRole,
      staffId: resolvedStaffId,
      userAccountId: account.id
    };
    let branchIds: string[] = [];

    if (context.role === "DOCTOR") {
      const { data: doctor, error: doctorError } = await supabase
        .from("dental_doctors")
        .select("id")
        .eq("staff_id", context.staffId)
        .eq("active", true)
        .maybeSingle();
      if (doctorError) throw new Error(`Gagal membaca data dokter: ${doctorError.message}`);
      const doctorId = doctor?.id || context.doctorId;

      if (doctorId) {
        context.doctorId = doctorId;
        const { data: schedules, error: scheduleError } = await supabase
          .from("doctor_schedules")
          .select("branch_id,start_time")
          .eq("doctor_id", doctorId)
          .eq("date", today)
          .eq("status", "ACTIVE")
          .order("start_time", { ascending: true });
        if (scheduleError) throw new Error(`Gagal membaca jadwal dokter hari ini: ${scheduleError.message}`);
        branchIds = Array.from(new Set((schedules || []).map((schedule) => schedule.branch_id)));
      }
    } else {
      const { data: assignments, error: assignmentError } = await supabase
        .from("staff_shift_assignments")
        .select("branch_id")
        .eq("staff_id", context.staffId)
        .eq("date", today)
        .eq("active", true);
      if (assignmentError) throw new Error(`Gagal membaca penempatan cabang hari ini: ${assignmentError.message}`);
      branchIds = Array.from(new Set((assignments || []).map((assignment) => assignment.branch_id)));
      if (branchIds.length === 0 && context.branchId) branchIds = [context.branchId];
    }

    const fetchedBranches = branchIds.length
      ? await supabase
        .from("dental_branches")
        .select("id,name,is_active,geofence_latitude,geofence_longitude,geofence_radius_meters")
        .in("id", branchIds)
      : { data: [], error: null };
    if (fetchedBranches.error) {
      throw new Error(`Gagal membaca cabang absensi: ${fetchedBranches.error.message}`);
    }

    let { data: history, error: historyError } = await supabase
      .from("attendances")
      .select(attendanceColumns)
      .eq("staff_id", context.staffId)
      .gte("date", monthStart)
      .lte("date", today)
      .order("date", { ascending: false });
    if (
      historyError?.message.includes("check_out_correction_status") ||
      historyError?.message.includes("check_out_correction_reason")
    ) {
      const fallbackHistory = await supabase
        .from("attendances")
        .select(legacyAttendanceColumns)
        .eq("staff_id", context.staffId)
        .gte("date", monthStart)
        .lte("date", today)
        .order("date", { ascending: false });
      if (fallbackHistory.error) {
        throw new Error(`Gagal membaca riwayat absensi: ${fallbackHistory.error.message}`);
      }
      history = (fallbackHistory.data || []).map((row) => ({
        ...row,
        check_out_correction_status: null,
        check_out_correction_reason: null
      }));
      historyError = null;
      setCorrectionSchemaAvailable(false);
    } else if (!historyError) {
      setCorrectionSchemaAvailable(true);
    }
    if (historyError) throw new Error(`Gagal membaca riwayat absensi: ${historyError.message}`);

    const todayRows = (history || []).filter((row) => row.date === today);
    const unfinishedTodayRecord = todayRows
      .filter((row) => row.actual_check_in_at && !row.actual_check_out_at)
      .sort((a, b) => String(b.actual_check_in_at).localeCompare(String(a.actual_check_in_at)))[0];
    const historyBranchId = unfinishedTodayRecord?.branch_id;
    setStaffContext(context);
    setBranches(fetchedBranches.data || []);
    setSelectedBranchId((current) => {
      const availableBranches = fetchedBranches.data || [];
      if (historyBranchId && availableBranches.some((branch) => branch.id === historyBranchId)) {
        return historyBranchId;
      }
      if (unfinishedTodayRecord && availableBranches.some((branch) => branch.id === unfinishedTodayRecord.branch_id)) {
        return unfinishedTodayRecord.branch_id;
      }
      if (availableBranches.some((branch) => branch.id === current)) return current;
      const preferredBranchId = branchIds.find((branchId) => availableBranches.some((branch) => branch.id === branchId));
      return preferredBranchId || availableBranches[0]?.id || "";
    });
    setAttendanceRows(history || []);
    try {
      setProfilePhotoUrl(await loadOwnStaffProfilePhoto(context.staffId));
      setProfilePhotoError(null);
    } catch (photoError: unknown) {
      setProfilePhotoError(friendlyError(photoError, "Gagal memuat foto profil."));
    }
  }, [monthStart, today]);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      if (!isSupabaseConfigured) {
        setErrorMessage("Portal absensi belum dikonfigurasi. Hubungi administrator.");
        setIsLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (data.session && active) {
          setSessionUser(data.session.user);
          if (getInitialPasswordView() !== "recovery") {
            await loadPortalContext(data.session.user);
          }
        }
      } catch (loadError: unknown) {
        if (active) setErrorMessage(friendlyError(loadError, "Gagal memuat data absensi."));
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void initialize();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSessionUser(nextSession?.user || null);
      if (!nextSession) {
        setStaffContext(null);
        setBranches([]);
        setAttendanceRows([]);
        setActiveTab("home");
        setScheduleRows([]);
        setDoctorBookingRows([]);
        setAbsenceRows([]);
        setReplacementRows([]);
        setOvertimeRows([]);
        setMedicalServiceRows([]);
        setMedicalServiceTotalAmount(0);
        setMedicalServiceActionCount(0);
        setMedicalServiceHasMore(false);
        setIncentiveRows([]);
        setPayrollRows([]);
        setPayrollItems([]);
        setProfilePhotoUrl(null);
        setProfilePhotoError(null);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadPortalContext]);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const identifier = username.trim().toLowerCase();
      let email = identifier;
      if (!identifier.includes("@")) {
        const response = await fetch("/api/auth/lookup-user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usernameOrEmail: identifier })
        });
        if (response.ok) {
          const payload = await response.json();
          if (payload?.account?.active === false) throw new Error("Akun Anda tidak aktif. Hubungi administrator.");
          email = payload?.account?.email || `${identifier.replace(/[^a-z0-9_.-]/g, "")}@laladentist.id`;
        } else if (response.status === 404) {
          throw new Error("Username tidak ditemukan.");
        } else {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.message || "Gagal membaca akun login.");
        }
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(
        error.message.toLowerCase().includes("invalid login credentials")
          ? "Username/email atau password salah."
          : error.message
      );
      if (!data.user || !data.session) throw new Error("Sesi login tidak berhasil dibuat.");
      setSessionUser(data.user);
      await loadPortalContext(data.user);
      setPassword("");
    } catch (loginError: unknown) {
      setErrorMessage(friendlyError(loginError, "Gagal masuk ke portal absensi."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    if (newRecoveryPassword.length < 6) {
      setErrorMessage("Password baru minimal harus 6 karakter.");
      return;
    }
    if (newRecoveryPassword !== confirmRecoveryPassword) {
      setErrorMessage("Konfirmasi password baru tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    try {
      await resetAuthenticatedPassword(newRecoveryPassword);
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(`Password berhasil diperbarui, tetapi sesi belum berhasil diakhiri: ${error.message}`);
      setSessionUser(null);
      setStaffContext(null);
      setNewRecoveryPassword("");
      setConfirmRecoveryPassword("");
      setPasswordView("login");
      window.history.replaceState({}, "", window.location.pathname);
      setSuccessMessage("Password berhasil diperbarui. Silakan login menggunakan password baru.");
    } catch (resetError: unknown) {
      setErrorMessage(friendlyError(resetError, "Gagal memperbarui password. Tautan mungkin sudah kedaluwarsa."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    if (newPassword.length < 6) {
      setErrorMessage("Password baru minimal harus 6 karakter.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMessage("Konfirmasi password baru tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    try {
      await changeAuthenticatedPassword(newPassword, currentPassword, sessionUser?.email || null);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setSuccessMessage("Password berhasil diperbarui. Gunakan password baru saat login berikutnya.");
    } catch (changeError: unknown) {
      setErrorMessage(friendlyError(changeError, "Gagal memperbarui password."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(`Gagal keluar dari portal: ${error.message}`);
      setSessionUser(null);
      setStaffContext(null);
      setBranches([]);
      setAttendanceRows([]);
      setActiveTab("home");
      setScheduleRows([]);
      setDoctorBookingRows([]);
      setOvertimeRows([]);
      setMedicalServiceRows([]);
      setMedicalServiceTotalAmount(0);
      setMedicalServiceActionCount(0);
      setMedicalServiceHasMore(false);
      setIncentiveRows([]);
      setPayrollRows([]);
      setPayrollItems([]);
      setProfilePhotoUrl(null);
      setProfilePhotoError(null);
    } catch (signOutError: unknown) {
      setErrorMessage(friendlyError(signOutError, "Gagal keluar dari portal."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInstallClick = async () => {
    setInstallHelpMessage("");
    if (!installPrompt) {
      const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setInstallHelpMessage(isAppleMobile
        ? "Di iPhone/iPad, ketuk tombol Bagikan di browser lalu pilih “Tambahkan ke Layar Utama”."
        : "Browser ini belum menampilkan prompt pemasangan. Coba buka portal melalui Chrome atau Edge terbaru, lalu pilih Pasang aplikasi dari menu browser.");
      return;
    }

    const promptEvent = installPrompt;
    setInstallPrompt(null);
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      setInstallScreenDismissed(true);
      setSuccessMessage("Aplikasi berhasil dipasang. Silakan login untuk melanjutkan.");
    } else {
      setInstallHelpMessage("Pemasangan belum dilanjutkan. Anda tetap dapat membuka portal melalui browser.");
    }
  };

  const continueWithoutInstall = () => {
    setInstallScreenDismissed(true);
  };

  const handleProfilePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsProfilePhotoSubmitting(true);
    setProfilePhotoError(null);
    try {
      const cleanupWarning = await uploadStaffProfilePhoto(file, staffContext!.staffId);
      setProfilePhotoUrl(await loadOwnStaffProfilePhoto(staffContext!.staffId));
      setSuccessMessage(cleanupWarning || "Foto profil berhasil diperbarui.");
    } catch (photoError: unknown) {
      setProfilePhotoError(friendlyError(photoError, "Gagal memperbarui foto profil."));
    } finally {
      setIsProfilePhotoSubmitting(false);
    }
  };

  const reloadContext = async () => {
    if (!sessionUser) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await loadPortalContext(sessionUser);
    } catch (refreshError: unknown) {
      setErrorMessage(friendlyError(refreshError, "Gagal menyegarkan data."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTabChange = async (
    tab: PortalTab,
    requestedWeekStart = scheduleWeekStart,
    requestedMonth = tab === "incentives" ? incentiveMonth : medicalServiceMonth,
    requestedMedicalServiceBranch = medicalServiceBranchFilter
  ) => {
    if ((tab === "bookings" && staffContext?.role !== "DOCTOR") ||
      (tab === "overtime" && staffContext?.role === "DOCTOR") ||
      (tab === "medical-services" && staffContext?.role !== "DOCTOR") ||
      (tab === "incentives" && staffContext?.role !== "BRANCH_ADMIN" && staffContext?.role !== "DOCTOR_ASSISTANT")) return;

    setActiveTab(tab);
    setPanelError(null);
    if (tab === "home" || tab === "attendance" || tab === "chat" || tab === "profile") return;

    setIsPanelLoading(true);
    try {
      if (tab === "bookings") {
        const doctorId = staffContext?.doctorId;
        if (!doctorId) throw new Error("Data dokter belum tertaut ke akun ini. Hubungi Super Admin.");
        const { startsAt, endsBefore } = upcomingDoctorBookingRange;
        const { data, error } = await supabase
          .from("bookings")
          .select("id,booking_date_time,patient_name_snapshot,branch_name_snapshot,status,complaint,planned_treatments")
          .eq("doctor_id", doctorId)
          .in("status", ["PENDING", "CONFIRMED"])
          .gte("booking_date_time", startsAt)
          .lt("booking_date_time", endsBefore)
          .order("booking_date_time", { ascending: true });
        if (error) throw new Error(`Gagal memuat booking pasien: ${error.message}`);
        const rows = (data || []).map((row): DoctorPortalBooking => {
          if (row.status !== "PENDING" && row.status !== "CONFIRMED") {
            throw new Error("Status booking pasien tidak valid.");
          }
          const plannedTreatments = row.planned_treatments;
          if (plannedTreatments != null && !Array.isArray(plannedTreatments)) {
            throw new Error("Rencana tindakan booking tidak valid.");
          }
          const plannedTreatmentNames = (plannedTreatments || []).map((treatment: unknown) => {
            if (!isRecord(treatment) || typeof treatment.serviceNameSnapshot !== "string") {
              throw new Error("Rincian rencana tindakan booking tidak valid.");
            }
            return treatment.serviceNameSnapshot.trim();
          }).filter(Boolean);
          return {
            id: row.id,
            bookingDateTime: row.booking_date_time,
            patientName: row.patient_name_snapshot?.trim() || "Nama pasien belum tersedia",
            branchName: row.branch_name_snapshot?.trim() || "Cabang",
            status: row.status,
            complaint: row.complaint?.trim() || "",
            plannedTreatments: plannedTreatmentNames
          };
        });
        setDoctorBookingRows(rows);
      } else if (tab === "absence") {
        const [
          { data, error },
          { data: assignmentData, error: assignmentError },
          { data: inboxData, error: inboxError }
        ] = await Promise.all([
          supabase
            .from("staff_absence_requests")
            .select("id,branch_id,request_type,start_date,end_date,reason,status,reviewer_note,created_at,proposed_replacement_staff_id,replacement_response_status")
            .eq("staff_id", staffContext!.staffId)
            .order("created_at", { ascending: false })
            .limit(50),
          supabase
            .from("staff_replacement_assignments")
            .select("id,covered_date,branch_id,amount_snapshot,work_confirmed_at")
            .eq("replacement_staff_id", staffContext!.staffId)
            .order("covered_date", { ascending: false })
            .limit(50),
          supabase.rpc("get_staff_absence_replacement_inbox")
        ]);
        if (error) throw new Error(`Gagal memuat pengajuan cuti/izin: ${error.message}`);
        if (assignmentError) throw new Error(`Gagal memuat penugasan pengganti: ${assignmentError.message}`);
        if (inboxError) throw new Error(`Gagal memuat permintaan persetujuan pengganti: ${inboxError.message}`);
        const absenceBranchIds = Array.from(new Set([
          ...(data || []).map((row) => row.branch_id).filter((branchId): branchId is string => Boolean(branchId)),
          ...(inboxData || []).map((row) => row.branch_id).filter((branchId): branchId is string => Boolean(branchId)),
          ...(assignmentData || []).map((row) => row.branch_id)
        ]));
        const absenceBranchResult = absenceBranchIds.length
          ? await supabase.from("dental_branches").select("id,name").in("id", absenceBranchIds)
          : { data: [], error: null };
        if (absenceBranchResult.error) throw new Error(`Gagal membaca nama cabang pengajuan: ${absenceBranchResult.error.message}`);
        const absenceBranchNames = new Map<string, string>(
          (absenceBranchResult.data || []).map((branch): [string, string] => [branch.id, branch.name])
        );
        setAbsenceRows((data || []).map((row) => ({
          id: row.id,
          branchId: row.branch_id,
          branchName: row.branch_id ? absenceBranchNames.get(row.branch_id) || "Cabang" : "Cabang belum ditentukan (pengajuan lama)",
          requestType: row.request_type,
          startDate: row.start_date,
          endDate: row.end_date,
          reason: row.reason,
          status: row.status,
          reviewerNote: row.reviewer_note,
          createdAt: row.created_at,
          proposedReplacementStaffId: row.proposed_replacement_staff_id,
          replacementResponseStatus: row.replacement_response_status
        })));
        setReplacementInbox((inboxData || []).map((row) => ({
          requestId: row.request_id,
          requesterName: row.requester_name,
          branchName: row.branch_id ? absenceBranchNames.get(row.branch_id) || "Cabang" : "Cabang belum ditentukan",
          requestType: row.request_type,
          startDate: row.start_date,
          endDate: row.end_date,
          reason: row.reason,
          responseStatus: row.replacement_response_status,
          respondedAt: row.replacement_responded_at
        })));
        setReplacementRows((assignmentData || []).map((row) => ({
          id: row.id,
          coveredDate: row.covered_date,
          branchName: absenceBranchNames.get(row.branch_id) || "Cabang",
          amountSnapshot: Number(row.amount_snapshot),
          workConfirmedAt: row.work_confirmed_at
        })));
      } else if (tab === "schedule") {
        let nextSchedules: PortalSchedule[] = [];
        const isFiveDaySchedule = fiveDayScheduleRoles.includes(staffContext!.role);
        if (staffContext?.role === "DOCTOR") {
          if (!staffContext.doctorId) throw new Error("Data dokter belum tertaut ke akun ini. Hubungi Super Admin.");
          const scheduleEnd = addDays(today, 2);
          const { data, error } = await supabase
            .from("doctor_schedules")
            .select("id,date,branch_id,start_time,end_time,notes")
            .eq("doctor_id", staffContext.doctorId)
            .eq("status", "ACTIVE")
            .gte("date", today)
            .lte("date", scheduleEnd)
            .order("date", { ascending: true })
            .order("start_time", { ascending: true });
          if (error) throw new Error(`Gagal memuat jadwal praktik: ${error.message}`);
          nextSchedules = (data || []).map((row) => ({
            id: row.id,
            date: row.date,
            branchId: row.branch_id,
            branchName: "",
            startTime: row.start_time,
            endTime: row.end_time,
            shiftName: "Jadwal praktik",
            notes: row.notes
          }));
        } else {
          const assignmentStart = isFiveDaySchedule ? today : requestedWeekStart;
          const assignmentEnd = isFiveDaySchedule ? addDays(today, 4) : addDays(requestedWeekStart, 6);
          const { data: assignments, error: assignmentError } = await supabase
            .from("staff_shift_assignments")
            .select("id,date,branch_id,shift_id,custom_shift_name,custom_start_time,custom_end_time,notes")
            .eq("staff_id", staffContext!.staffId)
            .eq("active", true)
            .gte("date", assignmentStart)
            .lte("date", assignmentEnd)
            .order("date", { ascending: true });
          if (assignmentError) throw new Error(`Gagal memuat jadwal shift: ${assignmentError.message}`);

          const shiftIds = Array.from(new Set((assignments || [])
            .map((row) => row.shift_id)
            .filter((shiftId): shiftId is string => Boolean(shiftId))));
          const shiftsResult = shiftIds.length
            ? await supabase.from("work_shifts").select("id,name,start_time,end_time").in("id", shiftIds)
            : { data: [], error: null };
          if (shiftsResult.error) throw new Error(`Gagal membaca detail shift: ${shiftsResult.error.message}`);
          const shiftsById = new Map<string, { id: string; name: string; start_time: string; end_time: string }>(
            (shiftsResult.data || []).map((shift): [string, { id: string; name: string; start_time: string; end_time: string }] => [shift.id, shift])
          );
          nextSchedules = (assignments || []).flatMap((assignment) => {
            const shift = assignment.shift_id ? shiftsById.get(assignment.shift_id) : undefined;
            const startTime = assignment.custom_start_time || shift?.start_time;
            const endTime = assignment.custom_end_time || shift?.end_time;
            return startTime && endTime ? [{
              id: assignment.id,
              date: assignment.date,
              branchId: assignment.branch_id,
              branchName: "",
              startTime,
              endTime,
              shiftName: assignment.custom_shift_name || shift?.name || "Jadwal custom",
              notes: assignment.notes
            }] : [];
          });
        }

        const branchIds = Array.from(new Set(nextSchedules.map((row) => row.branchId)));
        const branchesResult = branchIds.length
          ? await supabase.from("dental_branches").select("id,name").in("id", branchIds)
          : { data: [], error: null };
        if (branchesResult.error) throw new Error(`Gagal membaca nama cabang jadwal: ${branchesResult.error.message}`);
        const branchNames = new Map<string, string>(
          (branchesResult.data || []).map((branch): [string, string] => [branch.id, branch.name])
        );
        setScheduleRows(nextSchedules
          .map((row) => ({ ...row, branchName: branchNames.get(row.branchId) || "Cabang" }))
          .sort((left, right) => left.date.localeCompare(right.date) || left.startTime.localeCompare(right.startTime)));
      } else if (tab === "medical-services") {
        const { startDate, endDate } = getMedicalServiceDateRange(requestedMonth);
        const { data, error } = await supabase.rpc("get_own_doctor_medical_services", {
          p_start_date: startDate,
          p_end_date: endDate,
          p_before_accrued_at: null,
          p_before_source_id: null,
          p_limit: 30,
          p_branch_id: requestedMedicalServiceBranch === "ALL" ? null : requestedMedicalServiceBranch
        });
        if (error) throw new Error(`Gagal memuat jasa medis: ${error.message}`);
        const page = parseMedicalServicePage(data);
        const patientNames = await loadPatientNamesForTreatments(page.rows.map((row) => row.sourceId));
        setMedicalServiceRows(page.rows.map((row) => ({
          ...row,
          patientName: patientNames.get(row.sourceId) || null
        })));
        setMedicalServiceTotalAmount(page.totalAmount);
        setMedicalServiceActionCount(page.actionCount);
        setMedicalServiceHasMore(page.hasMore);
        setMedicalServiceBranchSummaries(page.branchSummaries);
      } else if (tab === "incentives") {
        const { startDate, endDate } = getMedicalServiceDateRange(requestedMonth);
        const startsAt = new Date(`${startDate}T00:00:00+07:00`).toISOString();
        const endsAt = new Date(`${addDays(endDate, 1)}T00:00:00+07:00`).toISOString();
        const accrualRows: Array<{
          id: string;
          rule_id_snapshot: string;
          rule_type_snapshot: string;
          source_id: string;
          branch_id: string | null;
          amount: number;
          accrued_at: string;
        }> = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase
            .from("compensation_accruals")
            .select("id,rule_id_snapshot,rule_type_snapshot,source_id,branch_id,amount,accrued_at")
            .eq("staff_id", staffContext!.staffId)
            .in("rule_type_snapshot", ["STAFF_VISIT_REFERRAL", "ASSISTANT_TREATMENT", "PERCENTAGE", "FIXED_PER_TREATMENT"])
            .gte("accrued_at", startsAt)
            .lt("accrued_at", endsAt)
            .order("accrued_at", { ascending: false })
            .order("id", { ascending: false })
            .range(offset, offset + pageSize - 1);
          if (error) throw new Error(`Gagal memuat riwayat insentif: ${error.message}`);
          const page = data || [];
          accrualRows.push(...page);
          if (page.length < pageSize) break;
        }

        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const treatmentIds = new Set<string>();
        const legacyReferralVisitIds = new Set<string>();
        for (const row of accrualRows) {
          const referralSource = row.source_id.match(/^referral:visit:([^:]+)(?::treatment:([^:]+))?$/);
          if (referralSource?.[2] && uuidPattern.test(referralSource[2])) {
            treatmentIds.add(referralSource[2]);
          } else if (referralSource?.[1] && uuidPattern.test(referralSource[1])) {
            legacyReferralVisitIds.add(referralSource[1]);
          } else if (uuidPattern.test(row.source_id)) {
            treatmentIds.add(row.source_id);
          }
        }
        type IncentiveTreatment = {
          id: string;
          visit_id: string;
          service_name_snapshot: string | null;
          patient_id: string | null;
        };
        const treatmentsById = new Map<string, IncentiveTreatment>();
        const treatmentsByVisitId = new Map<string, IncentiveTreatment[]>();
        const treatmentIdList = Array.from(treatmentIds);
        for (let offset = 0; offset < treatmentIdList.length; offset += pageSize) {
          const { data, error } = await supabase
            .from("treatment_jobs")
            .select("id,visit_id,service_name_snapshot,patient_id")
            .in("id", treatmentIdList.slice(offset, offset + pageSize));
          if (error) throw new Error(`Gagal memuat nama tindakan insentif: ${error.message}`);
          for (const treatment of data || []) {
            treatmentsById.set(treatment.id, treatment);
          }
        }
        const legacyVisitIdList = Array.from(legacyReferralVisitIds);
        for (let offset = 0; offset < legacyVisitIdList.length; offset += pageSize) {
          const { data, error } = await supabase
            .from("treatment_jobs")
            .select("id,visit_id,service_name_snapshot,patient_id")
            .in("visit_id", legacyVisitIdList.slice(offset, offset + pageSize));
          if (error) throw new Error(`Gagal memuat detail kunjungan referral: ${error.message}`);
          for (const treatment of data || []) {
            treatmentsById.set(treatment.id, treatment);
            treatmentsByVisitId.set(treatment.visit_id, [
              ...(treatmentsByVisitId.get(treatment.visit_id) || []),
              treatment
            ]);
          }
        }

        const patientIds = Array.from(new Set(
          Array.from(treatmentsById.values())
            .map((treatment) => treatment.patient_id)
            .filter((patientId): patientId is string => Boolean(patientId))
        ));
        const patientNames = new Map<string, string>();
        for (let offset = 0; offset < patientIds.length; offset += pageSize) {
          const { data, error } = await supabase
            .from("patient_profiles")
            .select("id,name")
            .in("id", patientIds.slice(offset, offset + pageSize));
          if (error) throw new Error(`Gagal memuat nama pasien insentif: ${error.message}`);
          for (const patient of data || []) {
            const patientName = patient.name?.trim();
            if (patientName) patientNames.set(patient.id, patientName);
          }
        }

        const branchNames = new Map(branches.map((branch) => [branch.id, branch.name]));
        const rows = accrualRows.map((row): PortalIncentive => {
          const referralSource = row.source_id.match(/^referral:visit:([^:]+)(?::treatment:([^:]+))?$/);
          const sourceTreatments = referralSource
            ? referralSource[2]
              ? [treatmentsById.get(referralSource[2])].filter((treatment): treatment is IncentiveTreatment => Boolean(treatment))
              : treatmentsByVisitId.get(referralSource[1]) || []
            : [treatmentsById.get(row.source_id)].filter((treatment): treatment is IncentiveTreatment => Boolean(treatment));
          const patientId = sourceTreatments[0]?.patient_id;
          const treatmentName = sourceTreatments
            .map((treatment) => treatment.service_name_snapshot?.trim())
            .filter((name): name is string => Boolean(name))
            .join(", ") || null;
          const type: PortalIncentive["type"] = row.rule_type_snapshot === "STAFF_VISIT_REFERRAL" ||
            row.rule_id_snapshot === "STAFF_VISIT_REFERRAL_RP3000_V1"
            ? "REFERRAL"
            : row.rule_type_snapshot === "ASSISTANT_TREATMENT" ||
              row.rule_id_snapshot === "ASSISTANT_TREATMENT_BASE_V1"
              ? "ASSISTANT_TREATMENT"
              : "TREATMENT";
          return {
            id: row.id,
            type,
            branchName: row.branch_id ? branchNames.get(row.branch_id) || "Cabang" : "Cabang",
            accruedAt: row.accrued_at,
            amount: Number(row.amount) || 0,
            patientName: patientId ? patientNames.get(patientId) || null : null,
            treatmentName
          };
        });
        setIncentiveRows(rows);
        setIncentiveTotalAmount(rows.reduce((total, row) => total + row.amount, 0));
      } else if (tab === "overtime") {
        const { data, error } = await supabase
          .from("overtime_records")
          .select("id,date,overtime_minutes,overtime_hours,status,overtime_amount_snapshot,notes,rejection_reason")
          .eq("staff_id", staffContext!.staffId)
          .order("date", { ascending: false })
          .limit(50);
        if (error) throw new Error(`Gagal memuat riwayat lembur: ${error.message}`);
        setOvertimeRows((data || []).map((row) => ({
          id: row.id,
          date: row.date,
          minutes: row.overtime_minutes,
          hours: Number(row.overtime_hours) || 0,
          status: row.status,
          amount: row.overtime_amount_snapshot == null ? null : Number(row.overtime_amount_snapshot),
          notes: row.notes,
          rejectionReason: row.rejection_reason
        })));
      } else {
        const { data, error } = await supabase
          .from("monthly_payrolls")
          .select("id,month,year,base_salary,total_compensation,total_deductions,net_salary,status")
          .eq("staff_id", staffContext!.staffId)
          .in("status", ["APPROVED", "PAID"])
          .order("year", { ascending: false })
          .order("month", { ascending: false })
          .limit(24);
        if (error) throw new Error(`Gagal memuat slip gaji: ${error.message}`);
        const nextPayrolls = (data || []).map((row) => ({
          id: row.id,
          month: row.month,
          year: row.year,
          baseSalary: Number(row.base_salary) || 0,
          totalCompensation: Number(row.total_compensation) || 0,
          totalDeductions: Number(row.total_deductions) || 0,
          netSalary: Number(row.net_salary) || 0,
          status: row.status
        }));
        setPayrollRows(nextPayrolls);
        const payrollIds = nextPayrolls.map((row) => row.id);
        if (!payrollIds.length) {
          setPayrollItems([]);
        } else {
          const { data: items, error: itemsError } = await supabase
            .from("payroll_items")
            .select("id,payroll_id,description_snapshot,amount_snapshot,type")
            .in("payroll_id", payrollIds);
          if (itemsError) throw new Error(`Gagal memuat rincian slip gaji: ${itemsError.message}`);
          setPayrollItems((items || []).map((item) => ({
            id: item.id,
            payrollId: item.payroll_id,
            description: item.description_snapshot,
            amount: Number(item.amount_snapshot) || 0,
            type: item.type
          })));
        }
      }
    } catch (loadError: unknown) {
      setPanelError(friendlyError(loadError, "Gagal memuat data portal pegawai."));
    } finally {
      setIsPanelLoading(false);
    }
  };

  const incentiveGroups = useMemo(() => {
    const groups = new Map<string, { date: string; amount: number; rows: PortalIncentive[] }>();
    for (const row of incentiveRows) {
      const date = getWibDateKey(row.accruedAt);
      const group = groups.get(date) || { date, amount: 0, rows: [] };
      group.amount += row.amount;
      group.rows.push(row);
      groups.set(date, group);
    }
    return Array.from(groups.values()).sort((left, right) => right.date.localeCompare(left.date));
  }, [incentiveRows]);

  const loadMoreMedicalServices = async () => {
    if (staffContext?.role !== "DOCTOR" || !medicalServiceHasMore || isPanelLoading) return;
    const cursor = medicalServiceRows[medicalServiceRows.length - 1];
    if (!cursor) return;

    setPanelError(null);
    setIsPanelLoading(true);
    try {
      const { startDate, endDate } = getMedicalServiceDateRange(medicalServiceMonth);
      const { data, error } = await supabase.rpc("get_own_doctor_medical_services", {
        p_start_date: startDate,
        p_end_date: endDate,
        p_before_accrued_at: cursor.accruedAt,
        p_before_source_id: cursor.sourceId,
        p_limit: 30,
        p_branch_id: medicalServiceBranchFilter === "ALL" ? null : medicalServiceBranchFilter
      });
      if (error) throw new Error(`Gagal memuat tindakan jasa medis berikutnya: ${error.message}`);
      const page = parseMedicalServicePage(data);
      const patientNames = await loadPatientNamesForTreatments(page.rows.map((row) => row.sourceId));
      setMedicalServiceRows((current) => [...current, ...page.rows.map((row) => ({
        ...row,
        patientName: patientNames.get(row.sourceId) || null
      }))]);
      setMedicalServiceTotalAmount(page.totalAmount);
      setMedicalServiceActionCount(page.actionCount);
      setMedicalServiceHasMore(page.hasMore);
      setMedicalServiceBranchSummaries(page.branchSummaries);
    } catch (loadError: unknown) {
      setPanelError(friendlyError(loadError, "Gagal memuat tindakan jasa medis berikutnya."));
    } finally {
      setIsPanelLoading(false);
    }
  };

  const exportMedicalServices = async () => {
    if (staffContext?.role !== "DOCTOR" || isExportingMedicalServices) return;
    setPanelError(null);
    setIsExportingMedicalServices(true);
    try {
      const { startDate, endDate } = getMedicalServiceDateRange(medicalServiceMonth);
      const selectedBranchId = medicalServiceBranchFilter === "ALL" ? null : medicalServiceBranchFilter;
      const rows: PortalMedicalService[] = [];
      let cursor: { accruedAt: string; sourceId: string } | null = null;

      while (true) {
        const { data, error } = await supabase.rpc("get_own_doctor_medical_services", {
          p_start_date: startDate,
          p_end_date: endDate,
          p_before_accrued_at: cursor?.accruedAt || null,
          p_before_source_id: cursor?.sourceId || null,
          p_limit: 50,
          p_branch_id: selectedBranchId
        });
        if (error) throw new Error(`Gagal menyiapkan data JAPEL untuk Excel: ${error.message}`);
        const page = parseMedicalServicePage(data);
        rows.push(...page.rows);
        if (!page.hasMore) break;
        const lastRow = page.rows[page.rows.length - 1];
        if (!lastRow) throw new Error("Kursor data JAPEL tidak lengkap.");
        cursor = { accruedAt: lastRow.accruedAt, sourceId: lastRow.sourceId };
      }

      const patientNames = await loadPatientNamesForTreatments(rows.map((row) => row.sourceId));
      const detailRows = rows.map((row) => ({
        Tanggal: getWibDateKey(row.accruedAt),
        Pasien: patientNames.get(row.sourceId) || "",
        Cabang: row.branchName,
        Tindakan: row.serviceName,
        "JAPEL (Rp)": row.amount
      }));
      const summaryRows = Array.from(rows.reduce((groups, row) => {
        const current = groups.get(row.branchId) || {
          Cabang: row.branchName,
          "Jumlah Tindakan": 0,
          "Total JAPEL (Rp)": 0
        };
        current["Jumlah Tindakan"] += 1;
        current["Total JAPEL (Rp)"] += row.amount;
        groups.set(row.branchId, current);
        return groups;
      }, new Map<string, { Cabang: string; "Jumlah Tindakan": number; "Total JAPEL (Rp)": number }>()).values());

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(detailRows), "Rincian JAPEL");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), "Rekap Cabang");
      XLSX.writeFile(workbook, `rekap-japel-${medicalServiceMonth}${selectedBranchId ? `-${selectedBranchId.slice(0, 8)}` : ""}.xlsx`);
    } catch (loadError: unknown) {
      setPanelError(friendlyError(loadError, "Gagal mengunduh rekap JAPEL."));
    } finally {
      setIsExportingMedicalServices(false);
    }
  };

  const submitAbsenceRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!staffContext) return;
    if (!absenceForm.branchId) {
      setErrorMessage("Pilih cabang untuk pengajuan cuti/izin ini.");
      return;
    }
    if (absenceForm.endDate < absenceForm.startDate) {
      setErrorMessage("Tanggal akhir tidak boleh lebih awal dari tanggal mulai.");
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.rpc("submit_staff_absence_request_with_replacement", {
        p_request_type: absenceForm.requestType,
        p_branch_id: absenceForm.branchId,
        p_start_date: absenceForm.startDate,
        p_end_date: absenceForm.endDate,
        p_reason: absenceForm.reason.trim(),
        p_replacement_staff_id: absenceForm.replacementStaffId || null
      });
      if (error) throw new Error(`Pengajuan tidak dapat dikirim: ${error.message}`);
      setAbsenceForm((form) => ({ ...form, reason: "", replacementStaffId: "" }));
      setSuccessMessage(absenceForm.replacementStaffId
        ? "Pengajuan berhasil dikirim. Calon pengganti perlu menyetujui sebelum Super Admin memprosesnya."
        : "Pengajuan berhasil dikirim dan menunggu persetujuan Super Admin.");
      await handleTabChange("absence");
    } catch (requestError: unknown) {
      setErrorMessage(friendlyError(requestError, "Gagal mengirim pengajuan."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const respondToReplacementRequest = async (
    request: PortalReplacementInboxItem,
    accept: boolean
  ) => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.rpc("respond_to_staff_absence_replacement", {
        p_request_id: request.requestId,
        p_accept: accept
      });
      if (error) throw new Error(`Gagal menyimpan tanggapan: ${error.message}`);
      setSuccessMessage(accept
        ? "Persetujuan Anda tercatat dan akan ditinjau Super Admin."
        : "Anda menolak menjadi pengganti. Pengajuan akan ditinjau Super Admin.");
      await handleTabChange("absence");
    } catch (responseError: unknown) {
      setErrorMessage(friendlyError(responseError, "Gagal menyimpan tanggapan."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const changeScheduleWeek = (offset: number) => {
    if (staffContext && fiveDayScheduleRoles.includes(staffContext.role)) return;
    const nextWeekStart = addDays(scheduleWeekStart, offset * 7);
    setScheduleWeekStart(nextWeekStart);
    if (activeTab === "schedule") void handleTabChange("schedule", nextWeekStart);
  };

  const beginAttendance = (action: AttendanceAction) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setAttendanceSuccess(null);
    pendingAction.current = action;
    photoInput.current?.click();
  };

  const handlePhotoSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const action = pendingAction.current;
    event.target.value = "";
    pendingAction.current = null;
    if (!file || !action || !staffContext || !currentBranch) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    let uploadedPath: string | null = null;
    try {
      if (!file.type.startsWith("image/")) throw new Error("Bukti absensi harus berupa foto.");
      if (!geofenceConfigured) throw new Error("Geofence cabang belum dikonfigurasi atau cabang belum aktif.");
      const location = await getCurrentAttendanceLocation(currentBranch.geofence_radius_meters!);
      const geofence = {
        latitude: currentBranch.geofence_latitude!,
        longitude: currentBranch.geofence_longitude!,
        radiusMeters: currentBranch.geofence_radius_meters!
      };
      const distance = getGeofenceDistanceMeters(location.latitude, location.longitude, geofence);
      if (location.accuracyMeters > geofence.radiusMeters) {
        throw new Error(`Akurasi GPS ${Math.round(location.accuracyMeters)} m; batas ${geofence.radiusMeters} m. Tunggu sinyal lebih baik.`);
      }
      if (!isWithinAttendanceGeofence(location, geofence)) {
        throw new Error(`Anda sekitar ${Math.round(distance)} m dari cabang, di luar radius ${geofence.radiusMeters} m.`);
      }

      const photo = await compressPhoto(file);
      const photoPath = `${currentBranch.id}/${staffContext.staffId}/latest-${crypto.randomUUID()}-${action}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from("attendance-evidence")
        .upload(photoPath, photo, {
          contentType: "image/jpeg",
          cacheControl: "3600",
          upsert: false
        });
      if (uploadError) throw new Error(`Gagal mengunggah foto bukti: ${uploadError.message}`);
      uploadedPath = photoPath;

      if (action === "check-out" && !todayAttendance?.actual_check_in_at) {
        throw new Error("Check-in hari ini tidak ditemukan.");
      }
      const rpcName = action === "check-in"
        ? "record_staff_attendance_check_in"
        : "record_staff_attendance_check_out";
      const rpcArgs = action === "check-in"
        ? {
          p_branch_id: currentBranch.id,
          p_latitude: location.latitude,
          p_longitude: location.longitude,
          p_accuracy_meters: location.accuracyMeters,
          p_photo_path: photoPath
        }
        : {
          p_attendance_id: todayAttendance?.id,
          p_branch_id: currentBranch.id,
          p_latitude: location.latitude,
          p_longitude: location.longitude,
          p_accuracy_meters: location.accuracyMeters,
          p_photo_path: photoPath
        };

      const { data: savedData, error: saveError } = await supabase.rpc(rpcName, rpcArgs);
      if (saveError) throw new Error(saveError.message);
      uploadedPath = null;
      const savedAttendance = parseSavedAttendance(savedData, action, currentBranch.id);
      setAttendanceRows((rows) => [
        ...rows.filter((row) => row.id !== savedAttendance.id &&
          !(row.branch_id === savedAttendance.branch_id && row.date === savedAttendance.date)),
        savedAttendance
      ].sort((a, b) => b.date.localeCompare(a.date)));
      setAttendanceSuccess(action);

      const warnings: string[] = [];
      try {
        await removeOlderPolicyPhotos(staffContext.staffId, photoPath);
      } catch (cleanupError: unknown) {
        warnings.push(`foto lama belum berhasil dibersihkan: ${friendlyError(cleanupError, "Kesalahan tidak diketahui.")}`);
      }
      try {
        await loadPortalContext(sessionUser!);
      } catch (refreshError: unknown) {
        warnings.push(`tampilan belum berhasil diperbarui: ${friendlyError(refreshError, "Kesalahan tidak diketahui.")} Muat ulang riwayat untuk menyegarkan data.`);
      }
      if (warnings.length > 0) setErrorMessage(`Absensi tersimpan, tetapi ${warnings.join(" ")}`);
    } catch (submitError: unknown) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from("attendance-evidence").remove([uploadedPath]);
        if (cleanupError) {
          setErrorMessage(`${friendlyError(submitError, "Gagal menyimpan absensi.")} Foto bukti gagal dibersihkan: ${cleanupError.message}`);
        } else {
          setErrorMessage(friendlyError(submitError, "Gagal menyimpan absensi."));
        }
      } else {
        setErrorMessage(friendlyError(submitError, "Gagal menyimpan absensi."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (staffContext?.role !== "DOCTOR") {
      setChatUnreadCount(0);
      setChatUnreadError(null);
      return;
    }

    let active = true;
    const syncUnread = async () => {
      try {
        const result = await getDoctorChatUnreadCount();
        if (!active) return;
        setChatUnreadCount(result.hasMore ? 100 : result.unreadCount);
        setChatUnreadError(null);
      } catch (unreadError) {
        if (!active) return;
        setChatUnreadError(friendlyError(unreadError, "Gagal memuat jumlah pesan chat yang belum dibaca."));
      }
    };
    const markRead = async () => {
      try {
        await markDoctorChatRead();
        if (!active) return;
        setChatUnreadCount(0);
        setChatUnreadError(null);
      } catch (readError) {
        if (!active) return;
        setChatUnreadError(friendlyError(readError, "Gagal menandai chat sebagai sudah dibaca."));
      }
    };
    const unsubscribe = subscribeToDoctorChat(
      () => {
        if (activeTab === "chat") void markRead();
        else void syncUnread();
      },
      (status) => {
        if (active && status === "configuration_error") {
          setChatUnreadError("Koneksi realtime chat belum dikonfigurasi.");
        }
      }
    );
    if (activeTab === "chat") void markRead();
    else void syncUnread();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeTab, staffContext?.role]);

  useEffect(() => {
    if (staffContext && staffContext.role !== "DOCTOR" && activeTab === "chat") {
      setActiveTab("home");
    }
  }, [activeTab, staffContext]);

  if (isLoading) {
    return <main className="center-state"><RefreshCw className="spin" /><span>Memeriksa sesi absensi...</span></main>;
  }

  if (!isAppInstalled && !installScreenDismissed) {
    return (
      <main className="install-shell">
        <section className="install-card">
          <img className="install-logo" src="/portal-brand.png" alt="Logo Lala Dentist" />
          <p className="install-eyebrow">AKSES LEBIH MUDAH</p>
          <h1>MyLala</h1>
          <p className="install-description">Portal Pegawai Lala Dentist untuk membuka absensi, jadwal, dan informasi kerja dengan cepat.</p>
          <button className="install-button" type="button" onClick={() => void handleInstallClick()}>
            <Download />
            Pasang Sekarang
          </button>
          {installHelpMessage && <p className="install-help" role="status">{installHelpMessage}</p>}
          <button className="install-continue" type="button" onClick={continueWithoutInstall}>Lanjutkan lewat browser</button>
          <p className="install-note">Pemasangan gratis dan tidak mengubah akun staf Anda.</p>
        </section>
      </main>
    );
  }

  if (!sessionUser || !staffContext) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <div className="login-brand">
            <img src="/portal-brand.png" alt="Logo Lala Dentist" />
          </div>
          <div className="login-heading">
            <h1>Selamat Datang Kembali</h1>
            <p className="muted">Masuk untuk mengakses absensi, jadwal, dan informasi kerja Anda.</p>
          </div>
          {errorMessage && <div className="notice error" role="alert"><AlertCircle />{errorMessage}</div>}
          {successMessage && <div className="notice success" role="status"><CheckCircle2 />{successMessage}</div>}
          {passwordView === "login" && <form onSubmit={(event) => void handleLogin(event)} className="login-form">
            <label>
              Username atau email
              <input
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
                disabled={isSubmitting}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={isSubmitting}
              />
            </label>
            <button
              className="forgot-password-link"
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setSuccessMessage(null);
                setPasswordView("forgot");
              }}
            >
              Lupa password?
            </button>
            <button className="primary-button full-width" type="submit" disabled={isSubmitting || !isSupabaseConfigured}>
              {isSubmitting ? <RefreshCw className="spin" /> : <ShieldCheck />}
              {isSubmitting ? "Memeriksa akun..." : "Login"}
            </button>
          </form>}
          {passwordView === "forgot" && (
            <section className="login-form" aria-live="polite">
              <div className="notice warning">
                <KeyRound />
                <span>Akun staf masuk dengan username dan email internal, sehingga tautan pemulihan tidak dapat dikirim ke kotak masuk. Hubungi Super Admin untuk mengatur ulang password.</span>
              </div>
              <button className="text-button" type="button" onClick={() => { setErrorMessage(null); setPasswordView("login"); }}>
                Kembali ke login
              </button>
            </section>
          )}
          {passwordView === "recovery" && (
            <form onSubmit={(event) => void handleResetPassword(event)} className="login-form">
              <p className="muted">Buat password baru untuk akun pegawai Anda. Minimal 6 karakter.</p>
              <label>
                Password baru
                <input type="password" autoComplete="new-password" minLength={6} value={newRecoveryPassword} onChange={(event) => setNewRecoveryPassword(event.target.value)} required disabled={isSubmitting} />
              </label>
              <label>
                Konfirmasi password baru
                <input type="password" autoComplete="new-password" minLength={6} value={confirmRecoveryPassword} onChange={(event) => setConfirmRecoveryPassword(event.target.value)} required disabled={isSubmitting} />
              </label>
              <button className="primary-button full-width" type="submit" disabled={isSubmitting || !isSupabaseConfigured}>
                {isSubmitting ? <RefreshCw className="spin" /> : <KeyRound />}
                {isSubmitting ? "Menyimpan..." : "Simpan Password Baru"}
              </button>
            </form>
          )}
          <div className="privacy-note"><ShieldCheck />Akses dan lokasi absensi divalidasi oleh server.</div>
        </section>
      </main>
    );
  }

  return (
    <main className={`portal-shell${activeTab === "chat" && staffContext.role === "DOCTOR" ? " portal-shell-chat" : ""}`}>
      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && <header className="topbar">
        <div className="brand-lockup">
          <img src="/portal-brand.png" alt="" />
          <div><strong>Lala Dentist</strong><span>Portal Pegawai</span></div>
        </div>
        <details className="account-menu">
          <summary aria-label="Buka menu profil">
            <Settings aria-hidden="true" />
            <span>Profil</span>
          </summary>
          <div className="account-menu-popover">
            <div className="account-menu-person">
              <strong>{staffContext.name}</strong>
              <span>Portal Pegawai</span>
            </div>
            <button type="button" onClick={(event) => {
              setActiveTab("profile");
              event.currentTarget.closest("details")?.removeAttribute("open");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}>
              <UserRound />
              Profil Saya
            </button>
            <button type="button" onClick={(event) => {
              event.currentTarget.closest("details")?.removeAttribute("open");
              void handleSignOut();
            }} disabled={isSubmitting}>
              <LogOut />
              Keluar
            </button>
          </div>
        </details>
      </header>}

      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && <section className="welcome-card">
        <div className="welcome-profile">
          <div className="profile-photo-wrap">
            {profilePhotoUrl
              ? <img className="profile-photo" src={profilePhotoUrl} alt="Foto profil Anda" />
              : <span className="profile-photo-placeholder" aria-hidden="true"><UserRound /></span>}
            <button
              className="profile-photo-button"
              type="button"
              onClick={() => profilePhotoInput.current?.click()}
              disabled={isProfilePhotoSubmitting}
              aria-label="Ubah foto profil"
              title="Ubah foto profil"
            >
              {isProfilePhotoSubmitting ? <RefreshCw className="spin" /> : <Upload />}
            </button>
            <input
              ref={profilePhotoInput}
              className="visually-hidden"
              type="file"
              accept="image/*"
              onChange={(event) => void handleProfilePhotoChange(event)}
            />
          </div>
          <div>
            <h1>Halo, {staffContext.name}</h1>
            <p className="daily-reminder">Jangan lupa absen hari ini</p>
            <p className="muted">{new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(new Date())}</p>
            {profilePhotoError && <p className="profile-photo-error" role="status">{profilePhotoError}</p>}
          </div>
        </div>
        <div className="live-time">
          <Clock3 />
          <span>{new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).format(new Date())} WIB</span>
        </div>
      </section>}

      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && errorMessage && <div className="notice error" role="alert"><AlertCircle />{errorMessage}</div>}
      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && successMessage && <div className="notice success" role="status"><CheckCircle2 />{successMessage}</div>}
      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && attendanceSuccess && (
        <div className="attendance-success" role="status" aria-live="polite">
          <CheckCircle2 aria-hidden="true" />
          <div className="attendance-success-copy">
            <strong>{attendanceSuccess === "check-in" ? "Absen masuk berhasil" : "Absen pulang selesai"}</strong>
            <span>{attendanceSuccess === "check-in"
              ? "Siap melayani! Semoga lancar hari ini."
              : "Waktunya istirahat! Sampai ketemu lagi besok 😊"}</span>
          </div>
        </div>
      )}

      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && chatUnreadError && staffContext.role === "DOCTOR" && (
        <p className="chat-unread-error" role="alert">{chatUnreadError}</p>
      )}
      {!(activeTab === "chat" && staffContext.role === "DOCTOR") && <nav className="portal-nav" aria-label="Menu portal pegawai">
        {portalTabs
          .filter(({ id }) =>
            (id !== "chat" || staffContext.role === "DOCTOR") &&
              (id !== "bookings" || staffContext.role === "DOCTOR") &&
              (id !== "overtime" || staffContext.role !== "DOCTOR") &&
            (id !== "medical-services" || staffContext.role === "DOCTOR") &&
            (id !== "incentives" || staffContext.role === "BRANCH_ADMIN" || staffContext.role === "DOCTOR_ASSISTANT")
          )
          .map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`portal-nav-item${activeTab === id ? " active" : ""}`}
            aria-current={activeTab === id ? "page" : undefined}
            aria-label={id === "chat" && chatUnreadCount > 0
              ? `${label}, ${chatUnreadCount > 99 ? "lebih dari 99" : chatUnreadCount} pesan belum dibaca`
              : undefined}
            aria-disabled={isPanelLoading}
            onClick={() => {
              if (!isPanelLoading) void handleTabChange(id);
            }}
          >
            <Icon />
            <span>{label}</span>
            {id === "chat" && chatUnreadCount > 0 && (
              <span className="chat-unread-badge" aria-hidden="true">
                {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
              </span>
            )}
          </button>
          ))}
      </nav>}

      {activeTab === "home" && (
        <section className="portal-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">RINGKASAN PEGAWAI</p><h2>Aktivitas hari ini</h2></div>
            <span className="status-badge">{staffContext.role === "DOCTOR"
              ? branches.length ? `${todayAttendances.length}/${branches.length} cabang tercatat` : "Belum ada jadwal"
              : todayAttendance?.actual_check_out_at ? "Selesai" : todayAttendance?.actual_check_in_at ? "Sudah masuk" : "Belum absen"}</span>
          </div>
          <div className="summary-grid">
            <div className="summary-card"><span>Masuk · {staffContext.role === "DOCTOR" ? currentBranch?.name || "cabang terpilih" : "hari ini"}</span><strong>{formatTime(todayAttendance?.actual_check_in_at || null)}</strong></div>
            <div className="summary-card"><span>Pulang · {staffContext.role === "DOCTOR" ? currentBranch?.name || "cabang terpilih" : "hari ini"}</span><strong>{formatTime(todayAttendance?.actual_check_out_at || null)}</strong></div>
            <div className="summary-card"><span>{staffContext.role === "DOCTOR" ? "Cabang sudah diabsen" : "Riwayat bulan ini"}</span><strong>{staffContext.role === "DOCTOR" ? `${todayAttendances.length} dari ${branches.length}` : `${currentMonthRows.length} hari`}</strong></div>
          </div>
          <div className="quick-links">
            <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("attendance")}><BadgeCheck /><span><strong>Absensi Saya</strong><small>Absen masuk, pulang, dan lihat riwayat</small></span></button>
            <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("schedule")}><CalendarDays /><span><strong>Jadwal Saya</strong><small>Lihat jadwal praktik atau shift</small></span></button>
            {staffContext.role === "DOCTOR" && <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("bookings")}><ClipboardList /><span><strong>Booking Pasien</strong><small>Lihat pasien yang dijadwalkan besok dan lusa</small></span></button>}
            <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("absence")}><CalendarDays /><span><strong>Cuti & Izin</strong><small>Ajukan sakit, cuti, atau izin</small></span></button>
            {staffContext.role === "DOCTOR" && <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("medical-services")}><HandCoins /><span><strong>JAPEL</strong><small>Pantau jasa pelayanan tindakan</small></span></button>}
            {(staffContext.role === "BRANCH_ADMIN" || staffContext.role === "DOCTOR_ASSISTANT") && <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("incentives")}><HandCoins /><span><strong>Insentif Saya</strong><small>Lihat insentif referral dan tindakan</small></span></button>}
            <button type="button" className="portal-shortcut" onClick={() => void handleTabChange("payroll")}><WalletCards /><span><strong>Gaji Saya</strong><small>Lihat slip yang sudah disetujui</small></span></button>
          </div>
          <p className="portal-footnote">Menu pegawai menampilkan data dari sistem klinik dan hanya untuk akun Anda.</p>
        </section>
      )}

      {activeTab === "chat" && staffContext.role === "DOCTOR" && (
        <DoctorGroupChat
          currentUserId={staffContext.userAccountId}
          onBack={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete("tab");
            window.history.replaceState(null, "", url);
            setActiveTab("home");
          }}
        />
      )}

      {activeTab === "attendance" && (
        <>
      {branches.length > 1 && (
        <label className="branch-picker">
          Cabang praktik hari ini
        <select
          value={selectedBranchId}
          onChange={(event) => setSelectedBranchId(event.target.value)}
        >
          {branches.map((branch) => {
            const branchAttendance = todayAttendances.find((row) => row.branch_id === branch.id);
            const status = branchAttendance?.check_out_correction_status === "PENDING"
              ? "Perlu koreksi"
              : branchAttendance?.actual_check_out_at
              ? "Selesai"
              : branchAttendance?.actual_check_in_at
              ? "Sudah masuk"
              : branchAttendance
              ? "Sudah dicatat"
              : "Belum absen";
            return <option key={branch.id} value={branch.id}>{branch.name} · {status}</option>;
          })}
        </select>
        <span className="branch-picker-note">{unfinishedTodayAttendance
          ? `Check-out ${branches.find((branch) => branch.id === unfinishedTodayAttendance.branch_id)?.name || "cabang sebelumnya"} belum tercatat. Anda tetap dapat check-in di cabang lain; absensi ini akan menunggu koreksi Super Admin.`
          : "Setiap cabang memiliki catatan masuk dan pulang terpisah. Selesaikan check-in dan check-out di cabang yang sama sebelum berpindah."}</span>
        </label>
      )}

      {branches.length === 0 ? (
        <div className="notice warning">
          <MapPin />
          <span>{staffContext.role === "DOCTOR"
            ? "Tidak ada jadwal praktik aktif Anda hari ini."
            : "Cabang akun Anda belum tersedia. Hubungi Super Admin."}</span>
        </div>
      ) : (
        <section className="action-card">
          <div className="location-heading"><MapPin /><div><strong>{currentBranch?.name}</strong><span>{geofenceConfigured
            ? `Radius absensi ${currentBranch?.geofence_radius_meters} meter`
            : "Geofence belum dikonfigurasi"}</span></div></div>
          {unfinishedCurrentBranchAttendance && (
            <div className="notice warning compact"><AlertCircle />Absensi Aktif</div>
          )}
          {unfinishedTodayAttendance && unfinishedTodayAttendance.branch_id !== currentBranch?.id && (
            <div className="notice warning compact"><AlertCircle />Check-out di {branches.find((branch) => branch.id === unfinishedTodayAttendance.branch_id)?.name || "cabang sebelumnya"} belum tercatat. Check-in di cabang ini akan menandai absensi sebelumnya untuk koreksi Super Admin.</div>
          )}
          {!geofenceConfigured && <div className="notice warning compact"><AlertCircle />Absensi belum dapat dilakukan di cabang ini.</div>}
          {!correctionSchemaAvailable && unfinishedTodayAttendance && unfinishedTodayAttendance.branch_id !== currentBranch?.id && (
            <div className="notice warning compact"><AlertCircle />Database belum diperbarui. Check-in di cabang berbeda sementara belum dapat diproses. Hubungi Super Admin untuk menerapkan pembaruan database.</div>
          )}
          <div className="action-buttons">
            <button
              className={todayAttendance ? "secondary-button" : "primary-button"}
              onClick={() => beginAttendance("check-in")}
              disabled={isSubmitting || !geofenceConfigured || !!todayAttendance || !!unfinishedCurrentBranchAttendance || (!correctionSchemaAvailable && !!unfinishedTodayAttendance && unfinishedTodayAttendance.branch_id !== currentBranch?.id)}
            >
              {isSubmitting ? <RefreshCw className="spin" /> : <Camera />}
              {todayAttendance?.actual_check_in_at ? "Masuk tercatat" : "Masuk"}
            </button>
            <button
              className={todayAttendance?.actual_check_in_at && !todayAttendance.actual_check_out_at ? "primary-button" : "secondary-button"}
              onClick={() => beginAttendance("check-out")}
              disabled={isSubmitting || !geofenceConfigured || !todayAttendance?.actual_check_in_at || currentBranch?.id !== todayAttendance.branch_id || !!todayAttendance.actual_check_out_at}
            >
              <Camera />
              {todayAttendance?.actual_check_out_at
                ? "Pulang tercatat"
                : todayAttendance && !todayAttendance.actual_check_in_at
                ? "Belum masuk hari ini"
                : "Pulang"}
            </button>
          </div>
          <p className="camera-note">Foto dan lokasi GPS diminta setiap kali absensi. Pastikan izin kamera dan lokasi aktif.</p>
        </section>
      )}

      <section className="history-card">
        <div className="section-heading">
          <div><h2>Riwayat bulan ini</h2><p>Data yang tampil hanya riwayat akun Anda.</p></div>
          <button className="icon-button light" onClick={() => void reloadContext()} disabled={isSubmitting} aria-label="Muat ulang riwayat">
            <RefreshCw />
          </button>
        </div>
        {currentMonthRows.length === 0 ? (
          <p className="empty-state">Belum ada catatan absensi bulan ini.</p>
        ) : (
          <div className="history-list">
            {currentMonthRows.map((row) => (
              <article className="history-row" key={row.id}>
                <div>
                  <strong>{new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(new Date(`${row.date}T12:00:00+07:00`))}</strong>
                  <span>{row.attendance_status === "LATE" ? `Terlambat ${row.late_minutes} menit` : row.attendance_status === "PRESENT" ? "Hadir" : row.attendance_status}</span>
                  {branches.find((branch) => branch.id === row.branch_id) && <small>{branches.find((branch) => branch.id === row.branch_id)?.name}</small>}
                </div>
                <div className="history-times">
                  <span>Masuk {formatTime(row.actual_check_in_at)}</span>
                  <span>Pulang {formatTime(row.actual_check_out_at)}</span>
                  {row.check_out_correction_status === "PENDING" && <small className="correction-pending">Menunggu persetujuan koreksi Super Admin</small>}
                  {row.check_out_correction_status === "APPROVED" && <small className="correction-approved">Koreksi disetujui Super Admin</small>}
                  {row.check_out_correction_status === "RESOLVED" && <small>Pulang tercatat langsung di cabang</small>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
        </>
      )}

      {activeTab === "schedule" && (
        <section className="portal-panel">
          <div className="panel-heading schedule-heading">
            <div><p className="eyebrow">JADWAL KERJA</p><h2>Jadwal Saya</h2></div>
            {staffContext?.role === "DOCTOR" || (staffContext && fiveDayScheduleRoles.includes(staffContext.role)) ? (
              <span className="schedule-date-range">{formatDate(today)} – {formatDate(addDays(today, staffContext.role === "DOCTOR" ? 2 : 4))}</span>
            ) : (
              <div className="schedule-week-controls" aria-label="Navigasi minggu jadwal">
              <button type="button" className="icon-button light" onClick={() => changeScheduleWeek(-1)} disabled={isPanelLoading} aria-label="Minggu sebelumnya">
                <ChevronLeft />
              </button>
              <span>{formatDate(scheduleWeekStart)} – {formatDate(addDays(scheduleWeekStart, 6))}</span>
              <button type="button" className="icon-button light" onClick={() => changeScheduleWeek(1)} disabled={isPanelLoading} aria-label="Minggu berikutnya">
                <ChevronRight />
              </button>
              {scheduleWeekStart !== startOfWeek(today) && (
                <button type="button" className="schedule-current-week" onClick={() => {
                  const currentWeek = startOfWeek(today);
                  setScheduleWeekStart(currentWeek);
                  if (activeTab === "schedule") void handleTabChange("schedule", currentWeek);
                }} disabled={isPanelLoading}>
                  Minggu ini
                </button>
              )}
              </div>
            )}
          </div>
          {isPanelLoading ? <p className="empty-state"><RefreshCw className="spin" /> Memuat jadwal...</p> : panelError ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div> : (
            <>
              {scheduleRows.length === 0 && <p className="schedule-empty-note">{staffContext?.role === "DOCTOR"
                ? "Belum ada jadwal dokter yang ditetapkan untuk tiga hari ini."
                : staffContext && fiveDayScheduleRoles.includes(staffContext.role)
                ? "Belum ada jadwal yang ditetapkan untuk lima hari ini."
                : "Belum ada jadwal yang ditetapkan untuk minggu ini."}</p>}
              <div className="schedule-week-list">
                {Array.from(
                  { length: staffContext?.role === "DOCTOR" ? 3 : staffContext && fiveDayScheduleRoles.includes(staffContext.role) ? 5 : 7 },
                  (_, index) => staffContext?.role === "DOCTOR" || (staffContext && fiveDayScheduleRoles.includes(staffContext.role))
                    ? addDays(today, index)
                    : addDays(scheduleWeekStart, index)
                ).map((date) => {
                  const daySchedules = scheduleRows.filter((row) => row.date === date);
                  return (
                    <section className="schedule-day" key={date}>
                      <h3>{new Intl.DateTimeFormat("id-ID", {
                        timeZone: "Asia/Jakarta",
                        weekday: "long",
                        day: "numeric",
                        month: "long"
                      }).format(new Date(`${date}T12:00:00+07:00`))}</h3>
                      {daySchedules.length === 0 ? <p>Tidak ada jadwal</p> : daySchedules.map((row) => (
                        <article className="schedule-day-row" key={row.id}>
                          <div>
                            <strong>{row.shiftName}</strong>
                            <span>{row.branchName}</span>
                            {row.notes && !/^salinan mingguan\b/i.test(row.notes.trim()) && <small>{row.notes}</small>}
                          </div>
                          <strong className="portal-list-value schedule-time">{row.startTime}–{row.endTime}</strong>
                        </article>
                      ))}
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {activeTab === "bookings" && staffContext.role === "DOCTOR" && (
        <section className="portal-panel">
          <div className="panel-heading schedule-heading">
            <div><p className="eyebrow">JADWAL PASIEN</p><h2>Booking Pasien</h2></div>
            <span className="schedule-date-range">{formatDate(upcomingDoctorBookingRange.dates[0])} – {formatDate(upcomingDoctorBookingRange.dates[1])}</span>
          </div>
          <p className="doctor-booking-note">Daftar ini hanya menampilkan booking aktif untuk dokter yang sedang login. Informasi dibatasi pada data booking dan keluhan untuk persiapan praktik.</p>
          {isPanelLoading
            ? <p className="empty-state"><RefreshCw className="spin" /> Memuat booking pasien...</p>
            : panelError
            ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div>
            : (
              <div className="schedule-week-list">
                {upcomingDoctorBookingRange.dates.map((date) => {
                  const dayBookings = doctorBookingRows.filter((booking) =>
                    getOperationalDateString(booking.bookingDateTime) === date
                  );
                  return (
                    <section className="schedule-day" key={date}>
                      <h3>{new Intl.DateTimeFormat("id-ID", {
                        timeZone: "Asia/Jakarta",
                        weekday: "long",
                        day: "numeric",
                        month: "long"
                      }).format(new Date(`${date}T12:00:00+07:00`))}</h3>
                      {dayBookings.length === 0 ? <p>Tidak ada booking</p> : dayBookings.map((booking) => (
                        <article className="doctor-booking-row" key={booking.id}>
                          <div className="doctor-booking-heading">
                            <strong>{booking.patientName}</strong>
                            <span className="doctor-booking-time">{formatTime(booking.bookingDateTime)}</span>
                          </div>
                          <p className="doctor-booking-meta">{booking.branchName} · {booking.status === "CONFIRMED" ? "Terkonfirmasi" : "Menunggu konfirmasi"}</p>
                          {booking.complaint && <p className="doctor-booking-detail"><strong>Keluhan:</strong> {booking.complaint}</p>}
                          {booking.plannedTreatments.length > 0 && <p className="doctor-booking-detail"><strong>Rencana:</strong> {booking.plannedTreatments.join(", ")}</p>}
                        </article>
                      ))}
                    </section>
                  );
                })}
              </div>
            )}
        </section>
      )}

      {activeTab === "medical-services" && staffContext.role === "DOCTOR" && (
        <section className="portal-panel">
          <div className="medical-services-heading">
            <div><p className="eyebrow">JASA PELAYANAN</p><h2>JAPEL Saya</h2></div>
            <div className="medical-service-controls">
              <label className="medical-service-month">
                Bulan
                <input
                  aria-label="Pilih bulan jasa medis"
                  type="month"
                  value={medicalServiceMonth}
                  onChange={(event) => {
                    const nextMonth = event.target.value;
                    if (nextMonth) {
                      setMedicalServiceMonth(nextMonth);
                      setMedicalServiceRows([]);
                      setMedicalServiceTotalAmount(0);
                      setMedicalServiceActionCount(0);
                      setMedicalServiceHasMore(false);
                      void handleTabChange("medical-services", scheduleWeekStart, nextMonth, medicalServiceBranchFilter);
                    }
                  }}
                  disabled={isPanelLoading}
                />
              </label>
              <label className="medical-service-month">
                Cabang
                <select
                  aria-label="Pilih cabang jasa medis"
                  value={medicalServiceBranchFilter}
                  onChange={(event) => {
                    setMedicalServiceBranchFilter(event.target.value);
                    setMedicalServiceRows([]);
                    setMedicalServiceTotalAmount(0);
                    setMedicalServiceActionCount(0);
                    setMedicalServiceHasMore(false);
                    void handleTabChange("medical-services", scheduleWeekStart, medicalServiceMonth, event.target.value);
                  }}
                  disabled={isPanelLoading}
                >
                  <option value="ALL">Semua Cabang</option>
                  {medicalServiceBranchSummaries.map((summary) => (
                    <option key={summary.branchId} value={summary.branchId}>{summary.branchName}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="secondary-button medical-service-export"
                onClick={() => void exportMedicalServices()}
                disabled={isPanelLoading || isExportingMedicalServices}
              >
                {isExportingMedicalServices ? <RefreshCw className="spin" /> : <Download />}
                {isExportingMedicalServices ? "Menyiapkan Excel..." : "Download Excel"}
              </button>
            </div>
          </div>
          <div className="summary-grid medical-service-summary">
            <div className="summary-card"><span>Total jasa medis tercatat</span><strong>{formatRupiah(medicalServiceTotalAmount)}</strong></div>
            <div className="summary-card"><span>Tindakan dengan pembagian jasa</span><strong>{medicalServiceActionCount.toLocaleString("id-ID")}</strong></div>
          </div>
          {medicalServiceBranchSummaries.length > 0 && (
            <div className="medical-service-branch-summary">
              {medicalServiceBranchSummaries.map((summary) => (
                <button
                  type="button"
                  key={summary.branchId}
                  className={medicalServiceBranchFilter === summary.branchId ? "active" : ""}
                  onClick={() => {
                    setMedicalServiceBranchFilter(summary.branchId);
                    setMedicalServiceRows([]);
                    setMedicalServiceTotalAmount(0);
                    setMedicalServiceActionCount(0);
                    setMedicalServiceHasMore(false);
                    void handleTabChange("medical-services", scheduleWeekStart, medicalServiceMonth, summary.branchId);
                  }}
                >
                  <span>{summary.branchName}</span>
                  <strong>{formatRupiah(summary.totalAmount)}</strong>
                  <small>{summary.actionCount} tindakan</small>
                </button>
              ))}
            </div>
          )}
          <p className="medical-service-note">Ringkasan dapat dipisahkan per cabang. File Excel berisi rincian tindakan dan rekap total per cabang. Pembayaran yang sudah disetujui dapat dilihat pada menu Gaji Saya.</p>
          {isPanelLoading && medicalServiceRows.length === 0
            ? <p className="empty-state"><RefreshCw className="spin" /> Memuat jasa medis...</p>
            : panelError
            ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div>
            : medicalServiceRows.length === 0
            ? <p className="empty-state">Belum ada jasa medis yang tercatat pada bulan ini.</p>
            : (
              <div className="portal-list">
                {medicalServiceRows.map((row) => (
                  <article className="portal-list-row" key={row.sourceId}>
                    <div>
                      <strong>{row.patientName ? `Pasien: ${row.patientName}` : row.serviceName}</strong>
                      <span>{new Intl.DateTimeFormat("id-ID", {
                        timeZone: "Asia/Jakarta",
                        day: "numeric",
                        month: "long",
                        year: "numeric"
                      }).format(new Date(row.accruedAt))} · {row.serviceName} · {row.branchName}</span>
                    </div>
                    <div className="portal-list-end"><strong className="portal-list-value">{formatRupiah(row.amount)}</strong></div>
                  </article>
                ))}
              </div>
            )}
          {medicalServiceHasMore && (
            <button
              className="secondary-button medical-services-more"
              type="button"
              onClick={() => void loadMoreMedicalServices()}
              disabled={isPanelLoading}
            >
              {isPanelLoading ? <RefreshCw className="spin" /> : <Download />}
              {isPanelLoading ? "Memuat..." : "Muat tindakan berikutnya"}
            </button>
          )}
        </section>
      )}

      {activeTab === "absence" && (
        <section className="portal-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">PENGAJUAN KETIDAKHADIRAN</p>
              <h2>Cuti, Izin & Sakit</h2>
              <p className="muted">Pengajuan ditinjau Super Admin. Jika memilih pengganti, ia perlu menyetujui lebih dulu. Absensi dan payroll diperbarui setelah pengajuan disetujui.</p>
            </div>
          </div>
          <form className="absence-request-form" onSubmit={submitAbsenceRequest}>
            <label>
              Jenis pengajuan
              <select
                value={absenceForm.requestType}
                onChange={(event) => setAbsenceForm({ ...absenceForm, requestType: event.target.value as AbsenceRequestType })}
                disabled={isSubmitting}
              >
                <option value="LEAVE">Cuti</option>
                <option value="PERMISSION">Izin</option>
                <option value="SICK">Sakit</option>
              </select>
            </label>
            <label>
              Cabang pengajuan
              <select
                required
                value={absenceForm.branchId}
                onChange={(event) => setAbsenceForm({
                  ...absenceForm,
                  branchId: event.target.value,
                  replacementStaffId: ""
                })}
                disabled={isSubmitting || isLoadingAbsenceBranches}
              >
                <option value="">
                  {isLoadingAbsenceBranches ? "Memuat cabang..." : "Pilih cabang"}
                </option>
                {absenceBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
              <small>Satu pengajuan berlaku untuk satu cabang. Jika jadwal Anda ada di beberapa cabang, ajukan masing-masing secara terpisah.</small>
            </label>
            <label>
              Dari tanggal
              <input
                type="date"
                required
                value={absenceForm.startDate}
                onChange={(event) => setAbsenceForm({
                  ...absenceForm,
                  startDate: event.target.value,
                  endDate: absenceForm.endDate < event.target.value ? event.target.value : absenceForm.endDate,
                  branchId: "",
                  replacementStaffId: ""
                })}
                disabled={isSubmitting}
              />
            </label>
            <label>
              Sampai tanggal
              <input
                type="date"
                required
                min={absenceForm.startDate}
                value={absenceForm.endDate}
                onChange={(event) => setAbsenceForm({
                  ...absenceForm,
                  endDate: event.target.value,
                  branchId: "",
                  replacementStaffId: ""
                })}
                disabled={isSubmitting}
              />
            </label>
            {staffContext && ["BRANCH_ADMIN", "DOCTOR", "DOCTOR_ASSISTANT"].includes(staffContext.role) && (
              <label>
                Pengganti (opsional)
                <select
                  value={absenceForm.replacementStaffId}
                  onChange={(event) => setAbsenceForm({ ...absenceForm, replacementStaffId: event.target.value })}
                  disabled={isSubmitting || isLoadingReplacementCandidates}
                >
                  <option value="">
                    {isLoadingReplacementCandidates ? "Memuat calon pengganti..." : "Tanpa pengganti"}
                  </option>
                  {replacementCandidates.map((candidate) => (
                    <option key={candidate.staffId} value={candidate.staffId}>
                      {candidate.fullName} · {candidate.position === "DOCTOR"
                        ? "Dokter"
                        : candidate.position === "ASSISTANT" ? "Asisten" : "Admin Cabang"}
                    </option>
                  ))}
                </select>
                <small>
                  {staffContext.role === "DOCTOR"
                    ? "Semua dokter internal aktif dengan akun portal dapat dipilih meskipun memiliki jadwal. Super Admin akan mengatur jadwal pengganti."
                    : "Calon pengganti dapat Admin Cabang atau Asisten di cabang yang sama, selama jam shift tidak bertumpang tindih."}
                  {" "}Jika dipilih, ia perlu menyetujui sebelum pengajuan diproses. Jika tidak memilih, Super Admin dapat mencari pengganti kemudian.
                  {!isLoadingReplacementCandidates && replacementCandidates.length === 0 && (
                    staffContext.role === "DOCTOR"
                      ? " Tidak ada dokter internal aktif dengan akun portal yang dapat dipilih."
                      : " Tidak ada calon yang tersedia untuk rentang tanggal ini."
                  )}
                </small>
              </label>
            )}
            <label className="absence-request-reason">
              Alasan / keterangan
              <textarea
                required
                minLength={3}
                maxLength={2000}
                rows={3}
                value={absenceForm.reason}
                onChange={(event) => setAbsenceForm({ ...absenceForm, reason: event.target.value })}
                placeholder="Jelaskan alasan pengajuan. Untuk sakit mendadak, pengajuan dapat dikirim setelah tanggal kejadian."
                disabled={isSubmitting}
              />
            </label>
            <button className="primary-button" type="submit" disabled={isSubmitting}>
              {isSubmitting ? <RefreshCw className="spin" /> : <CalendarDays />}
              {isSubmitting ? "Mengirim..." : "Kirim Pengajuan"}
            </button>
          </form>
          <div className="panel-heading absence-history-heading">
            <div><p className="eyebrow">PERMINTAAN MASUK</p><h2>Persetujuan Pengganti</h2></div>
          </div>
          {replacementInbox.length === 0 ? <p className="empty-state">Tidak ada permintaan persetujuan pengganti untuk Anda.</p> : (
            <div className="portal-list">
              {replacementInbox.map((request) => (
                <article className="portal-list-row" key={request.requestId}>
                  <div>
                    <strong>{request.requesterName} · {({ SICK: "Sakit", LEAVE: "Cuti", PERMISSION: "Izin" } as const)[request.requestType]}</strong>
                    <span>{request.branchName}</span>
                    <span>{formatDate(request.startDate)}{request.endDate !== request.startDate ? ` – ${formatDate(request.endDate)}` : ""}</span>
                    <small>{request.reason}</small>
                    {request.responseStatus === "ACCEPTED" && <small>Anda menyetujui menjadi pengganti{request.respondedAt ? ` pada ${formatDateTime(request.respondedAt)}` : ""}. Menunggu keputusan Super Admin.</small>}
                    {request.responseStatus === "DECLINED" && <small>Anda menolak menjadi pengganti. Menunggu keputusan Super Admin.</small>}
                  </div>
                  {request.responseStatus === "PENDING" ? (
                    <div className="portal-list-end">
                      <button
                        type="button"
                        className="primary-button"
                        disabled={isSubmitting}
                        onClick={() => void respondToReplacementRequest(request, true)}
                      >
                        <CheckCircle2 />Setuju
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={isSubmitting}
                        onClick={() => void respondToReplacementRequest(request, false)}
                      >
                        Tidak dapat menggantikan
                      </button>
                    </div>
                  ) : (
                    <div className="portal-list-end">
                      <span className={`status-badge status-${request.responseStatus.toLowerCase()}`}>
                        {request.responseStatus === "ACCEPTED" ? "Disetujui" : "Ditolak"}
                      </span>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
          <div className="panel-heading absence-history-heading">
            <div><p className="eyebrow">RIWAYAT</p><h2>Pengajuan Saya</h2></div>
          </div>
          {isPanelLoading ? <p className="empty-state"><RefreshCw className="spin" /> Memuat pengajuan...</p> : panelError ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div> : absenceRows.length === 0 ? <p className="empty-state">Belum ada pengajuan ketidakhadiran.</p> : (
            <div className="portal-list">
              {absenceRows.map((row) => (
                <article className="portal-list-row" key={row.id}>
                  <div>
                    <strong>{({ SICK: "Sakit", LEAVE: "Cuti", PERMISSION: "Izin" } as const)[row.requestType]} · {row.branchName}</strong>
                    <span>{formatDate(row.startDate)}{row.endDate !== row.startDate ? ` – ${formatDate(row.endDate)}` : ""}</span>
                    <span>{row.reason}</span>
                    {row.reviewerNote && <small>Catatan Super Admin: {row.reviewerNote}</small>}
                    {row.proposedReplacementStaffId && <small>
                      Persetujuan pengganti: {({
                        PENDING: "menunggu",
                        ACCEPTED: "disetujui calon pengganti",
                        DECLINED: "ditolak calon pengganti",
                        NOT_REQUIRED: "tidak diperlukan"
                      } as const)[row.replacementResponseStatus]}
                    </small>}
                  </div>
                  <div className="portal-list-end">
                    <span className={`status-badge status-${row.status.toLowerCase()}`}>
                      {({ PENDING: "Menunggu", APPROVED: "Disetujui", REJECTED: "Ditolak" } as const)[row.status]}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="portal-footnote">Jika disetujui, hari kerja terjadwal akan tercatat pada absensi. Hari tanpa jadwal tidak mengurangi payroll.</p>
          <div className="panel-heading absence-history-heading">
            <div><p className="eyebrow">PENUGASAN</p><h2>Tugas Pengganti Saya</h2></div>
          </div>
          {replacementRows.length === 0 ? <p className="empty-state">Tidak ada penugasan pengganti.</p> : (
            <div className="portal-list">
              {replacementRows.map((row) => (
                <article className="portal-list-row" key={row.id}>
                  <div>
                    <strong>{formatDate(row.coveredDate)} · {row.branchName}</strong>
                    <span>Tugas pengganti</span>
                    <small>{row.workConfirmedAt ? "Pekerjaan dikonfirmasi Super Admin" : "Menunggu konfirmasi pekerjaan"}</small>
                  </div>
                  <div className="portal-list-end"><strong className="portal-list-value">{formatRupiah(row.amountSnapshot)}</strong></div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "overtime" && (
        <section className="portal-panel">
          <div className="panel-heading"><div><p className="eyebrow">CATATAN KERJA TAMBAHAN</p><h2>Lembur Saya</h2></div></div>
          {isPanelLoading ? <p className="empty-state"><RefreshCw className="spin" /> Memuat data lembur...</p> : panelError ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div> : overtimeRows.length === 0 ? <p className="empty-state">Belum ada catatan lembur untuk akun Anda.</p> : (
            <div className="portal-list">
              {overtimeRows.map((row) => (
                <article className="portal-list-row" key={row.id}>
                  <div><strong>{formatDate(row.date)}</strong><span>{row.hours.toLocaleString("id-ID")} jam · {row.minutes} menit</span>{(row.rejectionReason || row.notes) && <small>{row.rejectionReason || row.notes}</small>}</div>
                  <div className="portal-list-end"><span className={`status-badge status-${row.status.toLowerCase()}`}>{({ DETECTED: "Terdeteksi", SUBMITTED: "Diajukan", APPROVED: "Disetujui", REJECTED: "Ditolak", PAID: "Dibayar" } as Record<string, string>)[row.status] || row.status}</span>{row.amount != null && <strong className="portal-list-value">{formatRupiah(row.amount)}</strong>}</div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "incentives" && (staffContext.role === "BRANCH_ADMIN" || staffContext.role === "DOCTOR_ASSISTANT") && (
        <section className="portal-panel">
          <div className="panel-heading medical-services-heading">
            <div><p className="eyebrow">PENDAPATAN TAMBAHAN</p><h2>Insentif Saya</h2><p className="muted">Ringkasan insentif berdasarkan tanggal pencatatan.</p></div>
            <label className="medical-service-month">
              <span>Bulan</span>
              <input
                aria-label="Pilih bulan insentif"
                type="month"
                value={incentiveMonth}
                onChange={(event) => {
                  const nextMonth = event.target.value;
                  if (nextMonth) {
                    setIncentiveMonth(nextMonth);
                    setIncentiveRows([]);
                    setIncentiveTotalAmount(0);
                    void handleTabChange("incentives", scheduleWeekStart, nextMonth);
                  }
                }}
              />
            </label>
          </div>
          {!isPanelLoading && !panelError && (
            <div className="summary-grid medical-service-summary">
              <div className="summary-card"><span>Total insentif bulan ini</span><strong>{formatRupiah(incentiveTotalAmount)}</strong></div>
              <div className="summary-card"><span>Jumlah insentif</span><strong>{incentiveRows.length}</strong></div>
            </div>
          )}
          {isPanelLoading
            ? <p className="empty-state"><RefreshCw className="spin" /> Memuat riwayat insentif...</p>
            : panelError
            ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div>
            : incentiveRows.length === 0
            ? <p className="empty-state">Belum ada insentif yang tercatat pada bulan ini.</p>
            : (
              <div className="incentive-day-list">
                {incentiveGroups.map((group) => (
                  <section className="incentive-day-group" key={group.date}>
                    <div className="incentive-day-heading">
                      <strong>{formatDate(group.date)}</strong>
                      <strong>{formatRupiah(group.amount)}</strong>
                    </div>
                    <div className="portal-list">
                      {group.rows.map((row) => (
                        <article className="portal-list-row" key={row.id}>
                          <div>
                            <strong>{row.patientName ? `Pasien: ${row.patientName}` : row.treatmentName || (row.type === "REFERRAL" ? "Insentif referral pasien" : row.type === "ASSISTANT_TREATMENT" ? "Insentif tindakan asisten" : "Insentif tindakan")}</strong>
                            <span>
                              {row.type === "REFERRAL" ? "Insentif referral pasien" : row.type === "ASSISTANT_TREATMENT" ? "Insentif tindakan asisten" : "Insentif tindakan"}
                              {row.treatmentName && row.patientName ? ` · ${row.treatmentName}` : ""}
                              {" · "}{row.branchName}
                            </span>
                          </div>
                          <div className="portal-list-end"><strong className="portal-list-value">{formatRupiah(row.amount)}</strong></div>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
        </section>
      )}

      {activeTab === "payroll" && (
        <section className="portal-panel">
          <div className="panel-heading"><div><p className="eyebrow">SLIP GAJI</p><h2>Gaji Saya</h2><p className="muted">Hanya slip yang sudah disetujui atau dibayar yang ditampilkan.</p></div></div>
          {isPanelLoading ? <p className="empty-state"><RefreshCw className="spin" /> Memuat slip gaji...</p> : panelError ? <div className="notice error" role="alert"><AlertCircle />{panelError}</div> : payrollRows.length === 0 ? <p className="empty-state">Belum ada slip gaji yang disetujui.</p> : (
            <div className="portal-list">
              {payrollRows.map((row) => (
                <article className="payroll-card" key={row.id}>
                  <div className="panel-heading">
                    <div><strong>{new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(row.year, row.month - 1, 1))}</strong><span className={`status-badge status-${row.status.toLowerCase()}`}>{row.status === "PAID" ? "Dibayar" : "Disetujui"}</span></div>
                    <strong className="payroll-total">{formatRupiah(row.netSalary)}</strong>
                  </div>
                  <div className="summary-grid payroll-summary">
                    <div className="summary-card"><span>Gaji pokok</span><strong>{formatRupiah(row.baseSalary)}</strong></div>
                    <div className="summary-card"><span>Tambahan</span><strong>{formatRupiah(row.totalCompensation)}</strong></div>
                    <div className="summary-card"><span>Potongan</span><strong>{formatRupiah(row.totalDeductions)}</strong></div>
                  </div>
                  {payrollItems.filter((item) => item.payrollId === row.id).length > 0 && (
                    <details className="payroll-details">
                      <summary>Rincian slip</summary>
                      {payrollItems.filter((item) => item.payrollId === row.id).map((item) => (
                        <div className="payroll-item" key={item.id}><span>{item.description}</span><strong>{item.type === "DEDUCTION" ? "−" : "+"}{formatRupiah(item.amount)}</strong></div>
                      ))}
                    </details>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "profile" && (
        <section className="portal-panel">
          <div className="panel-heading"><div><p className="eyebrow">AKUN PEGAWAI</p><h2>Profil Saya</h2></div></div>
          <div className="profile-details">
            <div><span>Nama</span><strong>{staffContext.name}</strong></div>
            <div><span>Jabatan</span><strong>{{ BRANCH_ADMIN: "Branch Admin", DOCTOR: "Dokter", DOCTOR_ASSISTANT: "Asisten Dokter", OB: "Staf" }[staffContext.role]}</strong></div>
            <div><span>Penempatan</span><strong>{branches.find((branch) => branch.id === staffContext.branchId)?.name || "Sesuai penugasan"}</strong></div>
          </div>
          {profilePhotoError && <div className="notice error" role="alert"><AlertCircle />{profilePhotoError}</div>}
          <form className="password-form" onSubmit={(event) => void handleChangePassword(event)}>
            <div className="panel-heading">
              <div><p className="eyebrow">KEAMANAN AKUN</p><h2>Ubah Password</h2></div>
            </div>
            <p className="muted">Masukkan password saat ini untuk memverifikasi identitas sebelum menyimpan password baru.</p>
            <label>
              Password saat ini
              <input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required disabled={isSubmitting} />
            </label>
            <label>
              Password baru
              <input type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required disabled={isSubmitting} />
            </label>
            <label>
              Konfirmasi password baru
              <input type="password" autoComplete="new-password" minLength={6} value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} required disabled={isSubmitting} />
            </label>
            <button className="primary-button full-width" type="submit" disabled={isSubmitting}>
              {isSubmitting ? <RefreshCw className="spin" /> : <ShieldCheck />}
              {isSubmitting ? "Menyimpan..." : "Simpan Password Baru"}
            </button>
          </form>
        </section>
      )}

      {activeTab !== "schedule" && activeTab !== "overtime" && activeTab !== "payroll" && activeTab !== "incentives" && activeTab !== "profile" && activeTab !== "chat" && isPanelLoading && (
        <div className="notice warning compact"><RefreshCw className="spin" /> Memuat data portal...</div>
      )}

      <input
        ref={photoInput}
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Ambil foto bukti absensi"
        onChange={(event) => void handlePhotoSelected(event)}
      />
      {activeTab !== "chat" && <footer>Portal Pegawai Lala Dentist · Waktu dan lokasi absensi diverifikasi oleh server.</footer>}
    </main>
  );
}
