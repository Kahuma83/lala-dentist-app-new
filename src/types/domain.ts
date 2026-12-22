/**
 * LALA DENTIST WEB ADMIN - DOMAIN TYPES
 * Consistent with Lala Dentist Android Domain Models
 */

// ==========================================
// ENUMS
// ==========================================

export enum UserRole {
  SUPER_ADMIN = "SUPER_ADMIN",
  BRANCH_ADMIN = "BRANCH_ADMIN",
  DOCTOR = "DOCTOR",
  DOCTOR_ASSISTANT = "DOCTOR_ASSISTANT",
  OB = "OB",
  OWNER = "OWNER",
  PATIENT = "PATIENT"
}

export enum VisitType {
  BOOKING = "BOOKING",
  WALK_IN = "WALK_IN"
}

export enum VisitStatus {
  WAITING = "WAITING",
  IN_TRIAGE = "IN_TRIAGE",
  IN_TREATMENT = "IN_TREATMENT",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED"
}

export enum BookingStatus {
  PENDING = "PENDING",
  CONFIRMED = "CONFIRMED",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
  RESCHEDULED = "RESCHEDULED",
  NO_SHOW = "NO_SHOW"
}

export enum BookingSource {
  ANDROID = "ANDROID",
  WHATSAPP = "WHATSAPP",
  FRONT_DESK = "FRONT_DESK",
  WALK_IN = "WALK_IN",
  PATIENT_PORTAL = "PATIENT_PORTAL"
}

export enum ConfirmationStatusH1 {
  BELUM_DIHUBUNGI = "BELUM_DIHUBUNGI",
  SUDAH_DIHUBUNGI = "SUDAH_DIHUBUNGI",
  DIKONFIRMASI = "DIKONFIRMASI",
  MINTA_RESCHEDULE = "MINTA_RESCHEDULE",
  BATAL = "BATAL",
  TIDAK_MERESPONS = "TIDAK_MERESPONS"
}

export enum QueueStatus {
  WAITING = "WAITING",
  CALLING = "CALLING",
  IN_PREPARATION = "IN_PREPARATION",
  IN_CONSULTATION = "IN_CONSULTATION",
  COMPLETED = "COMPLETED",
  SKIPPED = "SKIPPED",
  CANCELLED = "CANCELLED"
}

export enum TreatmentJobStatus {
  BELUM_DIMULAI = "BELUM_DIMULAI",
  DALAM_PROSES = "DALAM_PROSES",
  MENUNGGU_LAB = "MENUNGGU_LAB",
  SELESAI = "SELESAI",
  DISERAHKAN = "DISERAHKAN",
  PERLU_REVISI = "PERLU_REVISI",
  DIBATALKAN = "DIBATALKAN"
}

export enum TreatmentActivityType {
  STARTED = "STARTED",
  CONTINUED = "CONTINUED",
  WAITING_FOR_LAB = "WAITING_FOR_LAB",
  PROGRESS = "PROGRESS",
  COMPLETED = "COMPLETED",
  HANDED_OVER = "HANDED_OVER",
  RETURNED_TO_DOCTOR = "RETURNED_TO_DOCTOR",
  REVISION_RESUBMITTED = "REVISION_RESUBMITTED",
  CANCELLED = "CANCELLED",
  DURATION_CHANGE = "DURATION_CHANGE",
  OTHER = "OTHER"
}

export enum IncentiveStatus {
  PENDING = "PENDING",
  ELIGIBLE = "ELIGIBLE",
  APPROVED = "APPROVED",
  PAID = "PAID"
}

export enum InvoiceStatus {
  DRAFT = "DRAFT",
  OPEN = "OPEN",
  PARTIALLY_PAID = "PARTIALLY_PAID",
  PAID = "PAID",
  CANCELLED = "CANCELLED"
}

export enum PaymentMethod {
  CASH = "CASH",
  TRANSFER = "TRANSFER",
  QRIS = "QRIS",
  OTHER = "OTHER"
}

export enum PayrollStatus {
  DRAFT = "DRAFT",
  REVIEW = "REVIEW",
  APPROVED = "APPROVED",
  PAID = "PAID"
}

export enum StaffPosition {
  DOCTOR = "DOCTOR",
  ASSISTANT = "ASSISTANT",
  BRANCH_ADMIN = "BRANCH_ADMIN",
  OB = "OB",
  OTHER = "OTHER"
}

export enum EmploymentStatus {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE"
}

export enum ScheduleStatus {
  ACTIVE = "ACTIVE",
  CANCELLED = "CANCELLED"
}

export enum MedicalRecordStatus {
  DRAFT = "DRAFT",
  FINAL = "FINAL"
}

export enum AccountType {
  ASSET = "ASSET",
  LIABILITY = "LIABILITY",
  EQUITY = "EQUITY",
  REVENUE = "REVENUE",
  EXPENSE = "EXPENSE"
}

export enum NormalBalance {
  DEBIT = "DEBIT",
  CREDIT = "CREDIT"
}

export enum AccountCategory {
  // ASSET
  CASH = "CASH",
  BANK = "BANK",
  ACCOUNTS_RECEIVABLE = "ACCOUNTS_RECEIVABLE",
  INVENTORY = "INVENTORY",
  PREPAID_EXPENSE = "PREPAID_EXPENSE",
  FIXED_ASSET = "FIXED_ASSET",
  OTHER_ASSET = "OTHER_ASSET",

  // LIABILITY
  ACCOUNTS_PAYABLE = "ACCOUNTS_PAYABLE",
  PAYROLL_PAYABLE = "PAYROLL_PAYABLE",
  DOCTOR_PAYABLE = "DOCTOR_PAYABLE",
  INCENTIVE_PAYABLE = "INCENTIVE_PAYABLE",
  TAX_PAYABLE = "TAX_PAYABLE",
  OTHER_LIABILITY = "OTHER_LIABILITY",

  // EQUITY
  OWNER_CAPITAL = "OWNER_CAPITAL",
  RETAINED_EARNINGS = "RETAINED_EARNINGS",
  OTHER_EQUITY = "OTHER_EQUITY",

  // REVENUE
  TREATMENT_REVENUE = "TREATMENT_REVENUE",
  OTHER_REVENUE = "OTHER_REVENUE",

  // EXPENSE
  SALARY_EXPENSE = "SALARY_EXPENSE",
  DOCTOR_FEE_EXPENSE = "DOCTOR_FEE_EXPENSE",
  DOCTOR_REPLACEMENT_EXPENSE = "DOCTOR_REPLACEMENT_EXPENSE",
  INCENTIVE_EXPENSE = "INCENTIVE_EXPENSE",
  RENT_EXPENSE = "RENT_EXPENSE",
  THR_EXPENSE = "THR_EXPENSE",
  UTILITIES_EXPENSE = "UTILITIES_EXPENSE",
  SUPPLIES_EXPENSE = "SUPPLIES_EXPENSE",
  MARKETING_EXPENSE = "MARKETING_EXPENSE",
  RECREATION_EXPENSE = "RECREATION_EXPENSE",
  OTHER_OPERATING_EXPENSE = "OTHER_OPERATING_EXPENSE"
}

export enum JournalStatus {
  DRAFT = "DRAFT",
  POSTED = "POSTED",
  VOID = "VOID"
}

export enum JournalSourceType {
  MANUAL = "MANUAL",
  INVOICE = "INVOICE",
  PAYMENT = "PAYMENT",
  COMPENSATION = "COMPENSATION",
  PAYROLL = "PAYROLL",
  EXPENSE = "EXPENSE",
  ADJUSTMENT = "ADJUSTMENT",
  REVERSAL = "REVERSAL"
}

export enum AttendanceStatus {
  PRESENT = "PRESENT",
  LATE = "LATE",
  ABSENT = "ABSENT",
  SICK = "SICK",
  LEAVE = "LEAVE",
  OFF = "OFF"
}

export enum AttendanceMethod {
  MANUAL = "MANUAL",
  WEB = "WEB",
  MOBILE = "MOBILE"
}

// ==========================================
// DOMAIN ENTITIES
// ==========================================

export type PatientAcquisitionSource =
  | "GOOGLE_MAPS"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "WHATSAPP"
  | "REFERRAL"
  | "DIRECT"
  | "OTHER"
  | "UNKNOWN";

export interface PatientProfile {
  id: string; // stable identifier
  medicalRecordNumber: string; // First assigned RM retained for legacy compatibility
  internalPatientCode?: string; // Immutable branch-prefixed identifier created with the first RM
  branchMedicalRecordNumbers?: Array<{
    branchId: string;
    medicalRecordNumber: string;
    branchName?: string;
    branchCode?: string;
  }>;
  name: string;
  fullName?: string; // Optional alias for name
  phone: string;
  email?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  identityDocumentType?: "NIK" | "PASSPORT";
  identityDocumentNumber?: string;
  identityDocumentMatch?: boolean;
  placeOfBirth?: string;
  dateOfBirth: string; // ISO format (YYYY-MM-DD)
  gender: "L" | "P" | "";
  address: string;
  occupation?: string;
  religion?: string;
  maritalStatus?: string;
  education?: string;
  medicalHistoryNotes?: string;
  acquisitionSource?: PatientAcquisitionSource;
  referralName?: string;
  referringStaffId?: string | null;
  registeredBranchId?: string;
  branch_id?: string;
  assignedBranchId?: string;
  branchId?: string;
  bookingLookupOnly?: boolean;
  createdAt: string; // ISO 8601 (e.g. 2026-09-21T14:30:00Z)
  updatedAt: string;
}

export interface DentalBranch {
  id: string;
  name: string;
  branchName?: string; // e.g. "Lala Dentist Gebang"
  branchCode?: string; // e.g. "GEB", "KMP", "AMB", "MUK", "LEN", "KEN"
  clinicName?: string; // e.g. "Lala Dentist"
  address: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  operationalHours?: string; // e.g. "Senin-Sabtu: 08.00-21.00, Minggu: 08.00-17.00"
  logoUrl?: string | null;
  imageUrl?: string | null;
  geofenceLatitude?: number | null;
  geofenceLongitude?: number | null;
  geofenceRadiusMeters?: number | null;
  isActive: boolean;
  active?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DentalDoctor {
  id: string;
  staffId?: string; // Optional link to Staff record
  doctorCode?: string; // e.g. "DOC-SYAFIRA"
  name: string; // Doctor name, e.g. "drg. Syafira"
  fullName?: string; // Alias for name
  title?: string; // e.g. "Dokter Gigi Umum", "Spesialis Orthodonti"
  specialization: string;
  phone: string;
  email?: string;
  str?: string; // Surat Tanda Registrasi
  sip?: string; // Surat Izin Praktik
  assignedBranchId?: string; // Fallback default branch
  active: boolean; // Status active flag
  isActive: boolean; // Backward compat with existing tests
  avatarUrl?: string | null; // Optional doctor portrait photo URL
  photoUrl?: string | null; // Alias for photo
  profileImage?: string | null; // Alias for profile photo
  bankName?: string; // e.g. "BCA", "Mandiri", "BRI", "BNI", "BSI"
  bankAccountNumber?: string; // e.g. "143-089-2231"
  bankAccountHolder?: string; // e.g. "drg. Syafira Al-Zahra"
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MediaUploadResult {
  url: string;
  path: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

export interface MediaStorageItem {
  id: string;
  path: string;
  url: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  folder: string;
  createdAt: string;
  updatedAt: string;
}

export interface Staff {
  id: string;
  employeeCode: string; // Unique, e.g. "EMP-001"
  nik?: string | null;
  fullName: string;
  phone: string;
  position: StaffPosition;
  employmentStatus: EmploymentStatus;
  joinDate: string; // YYYY-MM-DD
  active: boolean;
  notes?: string;
  branchId?: string | null; // Primary or default branch placement
  userAccountId?: string | null; // Optional link to UserAccount
  profilePhotoPath?: string | null;
  bankName?: string; // e.g. "BCA", "Mandiri", "BRI", "BNI", "BSI"
  bankAccountNumber?: string; // e.g. "143-089-2231"
  bankAccountHolder?: string; // e.g. "Claryssa Putri"
  createdAt: string;
  updatedAt: string;
}

export interface StaffInternshipAssignment {
  id: string;
  staffId: string;
  branchId: string;
  startDate: string;
  endDate: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TreatmentPicStaffCandidate {
  id: string;
  fullName: string;
  position: StaffPosition;
  employmentStatus: EmploymentStatus;
  active: boolean;
  branchId?: string | null;
}

export interface DoctorBranchAssignment {
  id: string;
  doctorId: string;
  branchId: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null; // Optional end date
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorSchedule {
  id: string;
  doctorId: string;
  branchId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm (e.g. "08:00")
  endTime: string; // HH:mm (e.g. "14:00")
  status: ScheduleStatus; // ACTIVE or CANCELLED
  notes?: string;
  isLocalOnly?: boolean;
  syncStatus?: "SYNCED" | "LOCAL_ONLY";
  createdAt: string;
  updatedAt: string;
}

export interface WorkShift {
  id: string;
  branchId: string;
  name: string; // e.g. "Shift 1", "Shift 2"
  startTime: string; // HH:mm (e.g. "08:00")
  endTime: string; // HH:mm (e.g. "14:00" or "19:00" for Lengkong Mumbul Shift 2)
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffShiftAssignment {
  id: string;
  staffId: string;
  branchId: string;
  shiftId: string | null;
  customShiftName?: string | null;
  customStartTime?: string | null;
  customEndTime?: string | null;
  date: string; // YYYY-MM-DD
  active: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffShiftRotationTemplate {
  branchId: string;
  staffId: string;
  initialShiftId: string;
  rotationAnchorMonday: string;
}

export interface Attendance {
  id: string;
  staffId: string;
  branchId: string;
  date: string; // YYYY-MM-DD
  attendanceStatus: AttendanceStatus;
  scheduledStartAt: string; // e.g. "08:00"
  scheduledEndAt: string;   // e.g. "14:00"
  actualCheckInAt: string | null;  // e.g. "07:42" or ISO string
  actualCheckOutAt: string | null; // e.g. "16:17" or null
  lateMinutes: number;
  earlyCheckoutMinutes: number;
  checkInPhotoPath?: string | null;
  checkOutPhotoPath?: string | null;
  checkInLatitude?: number | null;
  checkInLongitude?: number | null;
  checkInAccuracyMeters?: number | null;
  checkOutLatitude?: number | null;
  checkOutLongitude?: number | null;
  checkOutAccuracyMeters?: number | null;
  checkInMethod?: AttendanceMethod;
  checkOutMethod?: AttendanceMethod | null;
  checkOutCorrectionStatus?: "PENDING" | "APPROVED" | "RESOLVED" | null;
  checkOutCorrectionRequestedBy?: string | null;
  checkOutCorrectionRequestedAt?: string | null;
  checkOutCorrectionRequestedCheckOutAt?: string | null;
  checkOutCorrectionApprovedAt?: string | null;
  checkOutCorrectionApprovedBy?: string | null;
  checkOutCorrectionReason?: string | null;
  checkOutCorrectionPreviousAt?: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface UserAccount {
  id: string;
  username: string;
  email?: string;
  password?: string;
  name: string;
  role: UserRole;
  staffId?: string | null;
  patientId?: string | null;
  doctorId?: string | null;
  branchId?: string | null;
  active: boolean;
  authUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorAssistantPairing {
  id: string;
  doctorId: string;
  assistantId: string; // refers to staffId/userId
  assignedBranchId: string;
  pairingDate: string; // ISO date
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export enum ServiceCategory {
  CONSULTATION = "CONSULTATION",
  PREVENTIVE = "PREVENTIVE",
  RESTORATIVE = "RESTORATIVE",
  SURGERY = "SURGERY",
  AESTHETIC = "AESTHETIC",
  ORTHODONTIC = "ORTHODONTIC",
  TREATMENT = "TREATMENT",
  PROSTHODONTIC = "PROSTHODONTIC",
  OTHER = "OTHER"
}

export interface MasterService {
  id: string;
  code?: string;
  name: string;
  description: string;
  basePrice: number; // integer (rupiah)
  estimatedDurationMinutes: number;
  category: string;
  clinicalCategory?: "PREVENTIVE" | "RESTORATIVE" | "SURGERY" | "ENDODONTIC" | "PROSTHODONTIC" | "ORTHODONTIC" | "OTHER";
  clinicalTarget?: "TOOTH" | "JAW" | "TOOTH_OR_REGION" | "NONE" | "ADMIN" | "FREE_TEXT";
  requiresConsent?: boolean;
  isMultiStage?: boolean;
  tracksMaterialLots?: boolean;
  requiresLab?: boolean;
  icd9cmCode?: string;
  displayOrder?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionMedicine {
  id: string;
  genericName: string;
  brandName: string;
  strength: string;
  dosageForm: string;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  submittedBy?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BranchServiceTariff {
  id: string;
  branchId: string;
  serviceId: string;
  customPrice: number; // integer (rupiah), can override basePrice
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlannedTreatment {
  serviceId: string;
  serviceNameSnapshot: string;
  estimatedDurationMinutes: number;
}

export interface Booking {
  id: string;
  patientId: string;
  branchId: string;
  serviceId?: string;
  gipalCaseId?: string | null;
  plannedTreatments?: PlannedTreatment[];
  doctorId: string;
  externalDoctorId?: string | null;
  bookingDateTime: string; // ISO date-time (e.g. 2026-09-21T14:30:00Z)
  timeSlot?: string; // Optional time slot string (e.g. "09:00")
  notes?: string;
  complaint?: string;
  patientNameSnapshot?: string;
  doctorNameSnapshot?: string;
  branchNameSnapshot?: string;
  referringStaffId?: string | null;
  source?: BookingSource;
  channel?: BookingSource;
  enRouteConfirmedAt?: string | null;
  lateCheckInRequestedAt?: string | null;
  rescheduledFromBookingId?: string;
  rescheduleReason?: string;
  cancellationReason?: string;
  status: BookingStatus;
  scheduleVerified?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PatientBookingQueueEstimate {
  patientsAhead: number;
  estimatedServiceAt: string;
  refreshedAt: string;
}

export interface BookingConfirmationH1 {
  id: string;
  bookingId: string;
  confirmationStatus: ConfirmationStatusH1;
  status: ConfirmationStatusH1;
  calledAt?: string; // ISO date-time alias
  contactedAt?: string; // ISO date-time
  confirmedAt?: string; // ISO date-time when confirmed
  contactByStaffId?: string;
  staffId?: string; // the admin caller ID
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientVisit {
  id: string;
  visitNumber?: string;
  patientId: string;
  branchId: string;
  visitDateTime: string; // ISO date-time
  visitType: VisitType; // BOOKING or WALK_IN
  visitStatus: VisitStatus;
  bookingId: string | null; // WALK_IN has bookingId = null (PATIENT != VISIT, BOOKING != VISIT)
  plannedTreatments?: PlannedTreatment[];
  complaint?: string;
  doctorId?: string;
  externalDoctorId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VisitAssistantAssignment {
  assistantStaffId: string | null;
  confirmedBy: string | null;
}

export interface TreatmentPicCorrectionResult {
  visitId: string;
  previousAssistantStaffId: string | null;
  assistantStaffId: string;
  updatedTreatmentCount: number;
  removedAccrualCount: number;
}

export type PatientVisitAnalyticsRecord = Pick<
  PatientVisit,
  "patientId" | "branchId" | "visitDateTime" | "visitStatus"
>;

export interface QueueItem {
  id: string;
  branchId: string;
  doctorId: string;
  externalDoctorId?: string | null;
  visitId: string;
  bookingId?: string | null;
  patientId?: string;
  assistantStaffId?: string | null;
  assistantClaimedAt?: string | null;
  queueNumber: string; // e.g. "A-01", "B-04"
  status: QueueStatus | "WAITING" | "IN_PREPARATION" | "IN_CONSULTATION" | "COMPLETED" | "SKIPPED" | "CALLING" | "CANCELLED";
  sequenceOrder?: number;
  arrivalAt: string; // ISO date-time
  estimatedServiceAt?: string; // ISO date-time
  preferredServiceAt?: string; // Requested walk-in estimate; may move later if the queue changes
  actualServiceStartAt?: string; // ISO date-time
  actualServiceEndAt?: string; // ISO date-time
  estimatedDurationMinutes: number;

  // Backward compatibility fields
  checkInTime?: string; // ISO date-time
  startTime?: string; // ISO date-time
  endTime?: string; // ISO date-time

  createdAt: string;
  updatedAt: string;

  // Snapshots for UI
  patientNameSnapshot?: string;
  doctorNameSnapshot?: string;
  branchNameSnapshot?: string;
  bookingTimeSnapshot?: string;
}

export interface LiveQueueSnapshot {
  id?: string;
  branchId: string;
  doctorId: string;
  operationalDate: string; // YYYY-MM-DD
  currentQueue: QueueItem | null;
  waitingQueue: QueueItem[];
  preparationQueue: QueueItem[];
  consultationQueue: QueueItem[];
  completedQueue: QueueItem[];
  skippedQueue: QueueItem[];
  queueItems: QueueItem[];
  generatedAt: string; // ISO date-time

  // Backward compatibility fields
  date?: string;
  activeQueueItems?: QueueItem[];
  lastUpdated?: string;
}

export interface TreatmentJob {
  id: string;
  visitId: string;
  patientId: string;
  branchId: string;
  doctorId: string;
  externalDoctorId?: string | null;
  serviceId: string;
  status: TreatmentJobStatus | "BELUM_DIMULAI" | "DALAM_PROSES" | "SELESAI" | "DISERAHKAN" | "PERLU_REVISI" | "DIBATALKAN";
  serviceNameSnapshot: string;
  doctorNameSnapshot: string;
  priceSnapshot?: number;
  patientApprovalMethod?: "VERBAL";
  patientApprovedAt?: string;
  patientApprovedBy?: string;
  estimatedDurationMinutes?: number;
  notes?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  handedOverAt?: string;
  returnedAt?: string;
  returnReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  labRequestedAt?: string | null;
  labRequestedBy?: string | null;
  updatedAt: string;

  // Backward compatibility & future phase fields
  assignedDoctorId?: string;
  picAssistantId?: string;
}

export type LabOrderStatus = "ORDERED" | "SENT" | "IN_PROGRESS" | "RECEIVED" | "CANCELLED";

export interface LabOrder {
  id: string;
  treatmentJobId: string;
  branchId: string;
  labName: string;
  status: LabOrderStatus;
  expectedAt?: string | null;
  sentAt?: string | null;
  receivedAt?: string | null;
  invoiceReceivedAt?: string | null;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  invoiceAmount?: number | null;
  lateCorrectionReason?: string | null;
  lateCorrectionBy?: string | null;
  lateCorrectionType?: "PENDING_ORDER" | "RESULT_RECEIVED" | null;
  patientInvoicePriceAdjustedAt?: string | null;
  patientInvoiceNewTreatmentPrice?: number | null;
  patientInvoicePriceAdjustedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GipalCase {
  id: string;
  patientId: string;
  branchId: string;
  invoiceId: string;
  printTreatmentJobId: string;
  printInvoiceItemId: string;
  insertionInvoiceItemId: string;
  insertionBookingId: string | null;
  insertionTreatmentJobId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LabOrderPayment {
  id: string;
  labOrderId: string;
  branchId: string;
  amount: number;
  paidAt: string;
  expenseAccountId: string;
  paymentAccountId: string;
  status: "PENDING" | "POSTED";
  journalId?: string | null;
  createdAt: string;
}

export interface TreatmentJobClinicalDetails {
  treatmentJobId: string;
  branchId: string;
  toothNumbers?: number[];
  surfaces?: string[];
  jaw?: "RA" | "RB" | "BOTH";
  stageNumber?: number;
  stageTotal?: number;
  icd9cmCode?: string;
  sterilePackNumber?: string;
}

export interface TreatmentActivity {
  id: string;
  treatmentId: string;
  actorId: string;
  actorRole: UserRole;
  actorNameSnapshot: string;
  activityType: TreatmentActivityType;
  activityAt: string; // ISO 8601 date-time
  notes?: string;
  branchId?: string;

  // Duration change audit fields
  queueId?: string;
  patientId?: string;
  doctorId?: string;
  previousDurationMinutes?: number;
  addedMinutes?: number;
  newDurationMinutes?: number;

  // Backward compatibility aliases
  createdAt?: string;
  treatmentJobId?: string;
  performerId?: string;
  performerRole?: UserRole;
  description?: string;
  timestamp?: string;
}

export interface TreatmentVisitLink {
  id: string;
  treatmentJobId: string;
  visitId: string;
  linkedAt: string; // ISO date-time
}

export interface MedicalRecord {
  id: string;
  patientId: string;
  visitId: string;
  branchId: string;
  doctorId: string;
  chiefComplaint: string; // Keluhan Utama
  anamnesis?: string; // Anamnesis
  clinicalExamination?: string; // Pemeriksaan Klinis
  diagnosis: string; // Diagnosis
  diagnosisCode?: string;
  procedureCodes?: string[];
  treatmentPlan?: string; // Rencana / Tindakan
  doctorNotes?: string; // Catatan Dokter
  odontogram?: OdontogramData;
  odontogramHistory?: OdontogramHistoryEntry[];
  clinicFormData?: ClinicFormData;
  vitalSigns?: ClinicalVitalSigns;
  medicalHistorySnapshot?: PatientMedicalProfile;
  status: MedicalRecordStatus | "DRAFT" | "FINAL";
  signedByDoctorId?: string;
  signedAt?: string;
  isLocked?: boolean;
  createdAt: string;
  updatedAt: string;

  // UI snapshot fields
  patientNameSnapshot?: string;
  doctorNameSnapshot?: string;
  branchNameSnapshot?: string;
}

export type ClinicalConsentScope = "VISIT" | "TREATMENT";

export interface ClinicalConsentDocument {
  id: string;
  visitId: string;
  branchId: string;
  scope: ClinicalConsentScope;
  treatmentJobId?: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export type ClinicalVisitDocumentType = "PRESCRIPTION" | "SICK_NOTE" | "REFERRAL";

export interface ClinicalVisitDocument {
  id: string;
  visitId: string;
  patientId: string;
  branchId: string;
  doctorId: string;
  type: ClinicalVisitDocumentType;
  formData: Record<string, string>;
  createdAt: string;
  createdBy: string;
}

export interface PatientMedicalProfile {
  patientId: string;
  branchId?: string | null;
  bloodType?: string;
  allergies?: string;
  medicationAllergies?: string;
  foodAllergies?: string;
  congenitalDiseases?: string;
  systemicDiseases?: string;
  routineMedications?: string;
  medicalWarnings?: string;
  medicalHistoryNotes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ClinicalVitalSigns {
  systolicBloodPressure?: number;
  diastolicBloodPressure?: number;
  pulseBpm?: number;
  temperatureCelsius?: number;
  respiratoryRatePerMinute?: number;
  oxygenSaturationPercent?: number;
  weightKg?: number;
  heightCm?: number;
}

export interface ClinicDentalAssessment {
  occlusion?: "NORMAL" | "CROSS_BITE" | "DEEP_BITE";
  torusPalatinus?: "NONE" | "SMALL" | "MEDIUM" | "LARGE" | "MULTIPLE";
  torusMandibularis?: "NONE" | "LEFT" | "RIGHT" | "BOTH";
  palate?: "DALAM" | "SEDANG" | "RENDAH";
  diastemaPresent?: boolean;
  diastemaNotes?: string;
  gingivalAnomalyPresent?: boolean;
  gingivalAnomalyNotes?: string;
  otherNotes?: string;
  d?: number;
  m?: number;
  f?: number;
}

export interface ClinicFormData {
  dentalAssessment?: ClinicDentalAssessment;
  noteB?: string;
  noteL?: string;
}

export type OdontogramCondition =
  | "caries"
  | "filling"
  | "crown"
  | "root_canal"
  | "missing"
  | "extraction_indicated";

export type OdontogramSurface = "O" | "M" | "D" | "B" | "L";

export interface OdontogramTooth {
  condition?: OdontogramCondition;
  surfaces?: Partial<Record<OdontogramSurface, OdontogramCondition>>;
  updatedAt?: string;
}

export interface OdontogramData {
  schemaVersion: 1;
  teeth: Record<string, OdontogramTooth>;
}

export interface OdontogramHistoryEntry {
  odontogram: OdontogramData;
  changedAt: string;
  changedBy?: string;
}

export interface TreatmentIncentive {
  id: string;
  treatmentJobId: string;
  receiverId: string; // Assistant or Doctor
  amount: number; // integer (rupiah)
  status: IncentiveStatus;
  approvedAt?: string; // ISO date-time
  paidAt?: string; // ISO date-time
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber?: string; // Standard format: INV/{BRANCH_CODE}/{YYYYMM}/{RUNNING_4_DIGIT}
  invoiceDate?: string; // Document/accounting date, YYYY-MM-DD; createdAt remains the audit timestamp
  visitId: string;
  visitNumber?: string;
  patientId: string;
  branchId: string;
  totalAmount: number; // Sum of items - integer
  discountAmount: number; // integer
  taxAmount: number; // integer
  netAmount: number; // integer
  paidAmount: number; // integer
  outstandingAmount: number; // integer (Invoice != Payment)
  status: InvoiceStatus;
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  items?: InvoiceItem[];
  itemsSnapshot?: InvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  serviceId?: string;
  treatmentJobId?: string;
  descriptionSnapshot: string; // Snapshot Principle
  unitPriceSnapshot: number; // Snapshot Principle
  quantity: number;
  amount: number; // quantity * unitPriceSnapshot - discount, integer
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  receiptNumber?: string; // Standard format: KWT/{BRANCH_CODE}/{YYYYMM}/{RUNNING_4_DIGIT}
  invoiceId: string;
  branchId?: string;
  amount: number; // integer (Payment != Payroll)
  invoiceNetAmountSnapshot?: number;
  invoicePaidAmountSnapshot?: number;
  invoiceOutstandingAmountSnapshot?: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  paymentDate?: string; // Document/accounting date, YYYY-MM-DD; createdAt remains the audit timestamp
  transactionDateTime: string; // ISO date-time
  staffId: string; // recorded by whom
  status: "SUCCESS" | "REFUNDED" | "FAILED";
  reversalReason?: string;
  reversedAt?: string;
  reversedBy?: string;
  previousPaymentMethod?: PaymentMethod;
  previousReferenceNumber?: string;
  methodCorrectionReason?: string;
  methodCorrectedAt?: string;
  methodCorrectedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffCompensationRule {
  id: string;
  staffId: string;
  name: string;
  ruleTypeSnapshot: "PERCENTAGE" | "FIXED_PER_TREATMENT" | "BASE_SALARY" | "DOCTOR_SITTING_FEE" | "TAX_PERCENTAGE";
  valueSnapshot: number; // percentage or flat amount
  isActive: boolean;
  serviceId?: string | null;
  branchId?: string | null;
  effectiveStartDate?: string; // YYYY-MM-DD
  effectiveEndDate?: string | null; // YYYY-MM-DD or null
  createdAt: string;
  updatedAt: string;
}

export interface ReferralIncentiveRate {
  id: string;
  staffPosition: StaffPosition.BRANCH_ADMIN | StaffPosition.ASSISTANT;
  serviceName: string | null;
  amount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantTreatmentIncentiveRate {
  id: string;
  serviceId: string;
  amount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompensationAccrual {
  id: string;
  staffId: string;
  branchId?: string | null;
  ruleIdSnapshot?: string; // Snapshot Principle
  ruleTypeSnapshot?: string; // Snapshot Principle
  valueSnapshot?: number; // Snapshot Principle
  baseAmountSnapshot?: number; // Snapshot Principle
  amount: number; // calculated accrual - integer
  sourceId: string; // e.g. treatmentJobId
  accruedAt: string; // ISO date-time
}

export interface CompensationIncentiveAdjustment {
  id: string;
  visitId: string;
  staffId: string;
  branchId: string;
  incentiveType: "REFERRAL" | "ASSISTANT_TREATMENT";
  previousAmount: number;
  expectedAmount: number;
  deltaAmount: number;
  status: "REVIEW" | "RESOLVED";
  notes: string;
  createdAt: string;
}

export interface MonthlyPayroll {
  id: string;
  staffId: string;
  month: number; // 1-12
  year: number;
  baseSalary: number; // integer
  totalCompensation: number; // accumulated compensation
  totalDeductions: number; // deductions
  netSalary: number; // integer (Payment != Payroll)
  status: PayrollStatus;
  branchId?: string | null;
  bankNameSnapshot?: string;
  bankAccountNumberSnapshot?: string;
  bankAccountHolderSnapshot?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollItem {
  id: string;
  payrollId: string;
  descriptionSnapshot: string; // Snapshot Principle
  amountSnapshot: number; // Snapshot Principle
  type: "EARNING" | "DEDUCTION";
  sourceId?: string; // referencing trigger event, e.g., compensationAccrualId
}

// ==========================================
// ACCOUNTING DOMAIN ENTITIES (Phase 1)
// ==========================================

export interface ChartOfAccount {
  id: string;
  code: string; // Unique, e.g. "1000"
  name: string; // e.g. "Kas Tunai Cabang"
  accountType: AccountType;
  accountCategory: AccountCategory;
  normalBalance: NormalBalance;
  isActive: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JournalLine {
  id: string;
  journalEntryId: string;
  accountId: string;
  debit: number; // Integer rupiah >= 0
  credit: number; // Integer rupiah >= 0
  branchId: string;
  description?: string;
}

export type ExpenseCashSource = "DAILY_CASH" | "KERITING" | "CENTRAL";

export interface JournalEntry {
  id: string;
  journalNumber: string; // Unique, e.g. "JRN-GEB-20260921-0001"
  journalDate: string; // YYYY-MM-DD
  branchId: string;
  description: string;
  sourceType: JournalSourceType;
  sourceId?: string | null;
  paymentMethod?: PaymentMethod | null;
  cashSource?: ExpenseCashSource | null;
  status: JournalStatus;
  totalDebit: number; // Sum of debits (integer rupiah)
  totalCredit: number; // Sum of credits (integer rupiah)
  lines: JournalLine[];
  createdBy: string;
  createdAt: string;
  postedAt?: string | null;
  postedBy?: string | null;
  voidedAt?: string | null;
  voidedBy?: string | null;
  voidReason?: string | null;
  reversalOfJournalId?: string | null;
  reversalReason?: string | null;
  correctsJournalId?: string | null;
  correctionReason?: string | null;
  updatedAt?: string;
  event?: "ACCRUAL" | "PAYMENT";
}

export type RecurringExpenseType = "RENT" | "THR" | `CUSTOM_${string}`;

export interface RecurringExpensePlan {
  id: string;
  branchId: string;
  expenseType: RecurringExpenseType;
  expenseName?: string | null;
  expenseAccountId?: string | null;
  amount: number;
  startsOn: string;
  isActive: boolean;
  accruedAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneralLedgerEntry {
  journalId: string;
  journalNumber: string;
  journalDate: string;
  lineId: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  normalBalance: NormalBalance;
  branchId: string;
  description: string;
  debit: number;
  credit: number;
  sourceType: JournalSourceType;
  sourceId?: string | null;
  postedAt: string;
  runningBalance?: number;
}

export type BranchFinanceReviewRequestCategory = "INVOICE" | "PAYMENT" | "EXPENSE" | "OTHER";
export type BranchFinanceReviewRequestStatus = "PENDING" | "IN_REVIEW" | "RESOLVED";

export interface BranchFinanceReviewRequest {
  id: string;
  branchId: string;
  submittedByName: string;
  category: BranchFinanceReviewRequestCategory;
  transactionDate: string | null;
  reference: string | null;
  differenceAmount: number | null;
  description: string;
  status: BranchFinanceReviewRequestStatus;
  ownerResponse: string | null;
  reviewedByName: string | null;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface CreateBranchFinanceReviewRequestInput {
  category: BranchFinanceReviewRequestCategory;
  transactionDate?: string;
  reference?: string;
  differenceAmount?: number;
  description: string;
}

// ==========================================
// OVERTIME CORE (Phase HR-3)
// ==========================================

export enum OvertimeStatus {
  DETECTED = "DETECTED",
  SUBMITTED = "SUBMITTED",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  PAID = "PAID"
}

export enum OvertimeType {
  AFTER_SHIFT = "AFTER_SHIFT"
}

export interface OvertimeRecord {
  id: string;
  staffId: string;
  branchId: string;
  attendanceId: string;
  date: string; // YYYY-MM-DD
  scheduledEndAt: string; // HH:mm
  actualEndAt: string; // HH:mm
  overtimeMinutes: number;
  approvedOvertimeMinutes?: number | null;
  overtimeHours: number;
  overtimeType: OvertimeType;
  isNationalHoliday?: boolean;
  calculationMethod?: string | null;
  hourlyRateSnapshot?: number | null;
  overtimeAmountSnapshot?: number | null;
  status: OvertimeStatus;
  notes?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: string | null;
  updatedBy?: string | null;
}

export interface StaffReplacementAssignment {
  id: string;
  absenceRequestId: string;
  coveredDate: string;
  branchId: string;
  shiftId: string | null;
  absentStaffId: string;
  replacementStaffId: string;
  absentBaseSalarySnapshot: number;
  amountSnapshot: number;
  workConfirmedBy: string | null;
  workConfirmedAt: string | null;
  createdAt: string;
}

// ==========================================
// CURRENT USER STATE CONTEXT
// ==========================================

export interface CurrentUser {
  id: string;
  authUserId?: string | null;
  userAccountId?: string | null;
  name: string;
  role: UserRole;
  assignedBranchId: string | null; // null for SUPER_ADMIN, required for BRANCH_ADMIN
  branchId?: string | null; // alias for assignedBranchId
  patientId?: string | null;
  staffId?: string | null;
  doctorId?: string | null;
  isMockFallback?: boolean;
  email?: string | null;
}

// ==========================================
// FINANCIAL REPORT ENTITIES (Phase 9C.2)
// ==========================================

export interface IncomeStatementReportItem {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountCategory: AccountCategory;
  amount: number;
}

export interface IncomeStatementReport {
  branchId?: string | null;
  branchName?: string;
  dateFrom?: string;
  dateTo?: string;
  revenues: IncomeStatementReportItem[];
  dailyRevenues: Array<{ date: string; amount: number }>;
  totalRevenue: number;
  expenses: IncomeStatementReportItem[];
  totalExpense: number;
  netIncome: number; // totalRevenue - totalExpense
  generatedAt: string;
}

export interface TrialBalanceItem {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  accountCategory: AccountCategory;
  normalBalance: NormalBalance;
  debit: number;
  credit: number;
  endingBalance: number;
}

export interface TrialBalanceReport {
  branchId?: string | null;
  branchName?: string;
  dateFrom?: string;
  dateTo?: string;
  items: TrialBalanceItem[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  generatedAt: string;
}

export interface BalanceSheetReport {
  branchId?: string | null;
  branchName?: string;
  dateTo?: string;
  assets: IncomeStatementReportItem[];
  totalAssets: number;
  liabilities: IncomeStatementReportItem[];
  totalLiabilities: number;
  equity: IncomeStatementReportItem[];
  currentPeriodNetIncome: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
  generatedAt: string;
}

export interface ClinicBranding {
  id: string;
  name: string;
  tagline?: string;
  logoUrl?: string | null;
  address: string;
  phone: string;
  whatsapp: string;
  email?: string;
  website?: string;
  footerNote?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface PromotionMedia {
  id: string;
  title: string;
  description?: string;
  imageUrl: string;
  branchId?: string | null; // null/undefined = GLOBAL (Semua Cabang), or specific branch ID (e.g. "branch-gebang")
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// PHASE 10A: BACKUP & STORAGE DOMAIN TYPES
// ==========================================

export enum BackupType {
  DATABASE = "DATABASE",
  MEDIA = "MEDIA",
  FULL = "FULL"
}

export enum BackupStatus {
  PENDING = "PENDING",
  RUNNING = "RUNNING",
  SUCCESS = "SUCCESS",
  FAILED = "FAILED",
  VERIFIED = "VERIFIED"
}

export enum BackupScheduleInterval {
  DAILY = "DAILY",
  WEEKLY = "WEEKLY",
  MONTHLY = "MONTHLY"
}

export interface BackupManifest {
  backupId: string;
  createdAt: string;
  backupType: BackupType;
  intervalType: BackupScheduleInterval;
  databaseVersion: string;
  schemaVersion: string;
  fileName: string;
  fileSize: number; // in bytes
  checksum: string; // SHA-256 hash
  tablesIncluded: string[];
  mediaCount?: number;
  mediaIncluded?: string[];
  status: BackupStatus;
  isVerified: boolean;
  durationMs: number;
  destinationPath: string;
  provider: "GOOGLE_DRIVE" | "LOCAL" | "UNCONFIGURED";
  notes?: string;
}

export interface BackupJob {
  id: string;
  backupType: BackupType;
  intervalType: BackupScheduleInterval;
  startedAt: string;
  completedAt?: string | null;
  status: BackupStatus;
  sizeBytes?: number;
  destination: string;
  provider: "GOOGLE_DRIVE" | "LOCAL" | "UNCONFIGURED";
  checksum?: string | null;
  errorMessage?: string | null;
  manifest?: BackupManifest | null;
  verifiedAt?: string | null;
  verificationNotes?: string | null;
  isVerified: boolean;
  triggeredBy: "SYSTEM_SCHEDULE" | "SUPER_ADMIN_MANUAL";
  createdAt: string;
}

export interface BackupStorageItem {
  name: string;
  path: string;
  sizeBytes: number;
  updatedAt: string;
  checksum?: string;
  mimeType?: string;
}

export interface BackupVerificationResult {
  isValid: boolean;
  fileExists: boolean;
  sizeValid: boolean;
  checksumMatches: boolean;
  schemaMarkersPresent: boolean;
  recordCountValid: boolean;
  details: string[];
}

export interface DisasterRecoveryTestResult {
  testId: string;
  executedAt: string;
  backupId: string;
  schemaVerified: boolean;
  integrityPassed: boolean;
  counts: {
    patients: number;
    visits: number;
    queueItems: number;
    treatments: number;
    medicalRecords: number;
    invoices: number;
    payments: number;
    payrolls: number;
    journalEntries: number;
  };
  orphanCheckPassed: boolean;
  overallStatus: "PASS" | "FAIL";
  message: string;
}

export interface BackupSystemSummary {
  systemHealth: "HEALTHY" | "WARNING" | "CRITICAL";
  provider: "GOOGLE_DRIVE" | "UNCONFIGURED";
  isConnected: boolean;
  lastDatabaseBackup: BackupJob | null;
  lastMediaBackup: BackupJob | null;
  nextScheduledBackupAt: string; // e.g. 02:00 WIB
  totalBackupsCount: number;
  storageUsageBytes: number;
  recentJobs: BackupJob[];
}
