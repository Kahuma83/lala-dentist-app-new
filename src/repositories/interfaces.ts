import {
  PatientProfile,
  DentalBranch,
  Booking,
  PatientBookingQueueEstimate,
  PlannedTreatment,
  BookingConfirmationH1,
  PatientVisit,
  PatientVisitAnalyticsRecord,
  VisitAssistantAssignment,
  QueueItem,
  QueueStatus,
  LiveQueueSnapshot,
  TreatmentJob,
  LabOrder,
  GipalCase,
  LabOrderPayment,
  TreatmentActivity,
  TreatmentActivityType,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  PaymentTransaction,
  PaymentMethod,
  StaffCompensationRule,
  ReferralIncentiveRate,
  AssistantTreatmentIncentiveRate,
  CompensationAccrual,
  CompensationIncentiveAdjustment,
  MonthlyPayroll,
  PayrollItem,
  PayrollStatus,
  MasterService,
  PrescriptionMedicine,
  BranchServiceTariff,
  DentalDoctor,
  Staff,
  StaffInternshipAssignment,
  TreatmentPicStaffCandidate,
  StaffPosition,
  EmploymentStatus,
  DoctorBranchAssignment,
  ScheduleStatus,
  DoctorSchedule,
  TreatmentPicCorrectionResult,
  WorkShift,
  StaffShiftAssignment,
  StaffShiftRotationTemplate,
  UserAccount,
  UserRole,
  VisitStatus,
  BookingStatus,
  BookingSource,
  ConfirmationStatusH1,
  AccountType,
  NormalBalance,
  AccountCategory,
  JournalStatus,
  JournalSourceType,
  ChartOfAccount,
  JournalLine,
  JournalEntry,
  ExpenseCashSource,
  RecurringExpensePlan,
  RecurringExpenseType,
  GeneralLedgerEntry,
  BranchFinanceReviewRequest,
  BranchFinanceReviewRequestStatus,
  CreateBranchFinanceReviewRequestInput,
  Attendance,
  AttendanceStatus,
  AttendanceMethod,
  OvertimeRecord,
  IncomeStatementReport,
  TrialBalanceReport,
  BalanceSheetReport,
  ClinicBranding,
  MediaUploadResult,
  MedicalRecord,
  MedicalRecordStatus,
  OdontogramData,
  PatientMedicalProfile,
  ClinicalVitalSigns,
  ClinicFormData,
  ClinicalConsentDocument,
  ClinicalConsentScope,
  ClinicalVisitDocument,
  ClinicalVisitDocumentType,
  PromotionMedia,
  BackupJob,
  BackupManifest,
  BackupType,
  BackupStatus,
  BackupScheduleInterval,
  BackupSystemSummary,
  BackupVerificationResult,
  DisasterRecoveryTestResult
} from "../types/domain";

export interface MediaStorageRepository {
  uploadImage(
    file: File | Blob | { name: string; type: string; size: number; base64OrDataUrl?: string; content?: string },
    folder?: string
  ): Promise<MediaUploadResult>;
  replaceImage(
    oldPathOrUrl: string,
    newFile: File | Blob | { name: string; type: string; size: number; base64OrDataUrl?: string; content?: string },
    folder?: string
  ): Promise<MediaUploadResult>;
  deleteImage(pathOrUrl: string): Promise<void>;
  getPublicUrl(path: string): string;
}

export interface DuplicateCheckResult {
  byPhone: PatientProfile[];
  byRM: PatientProfile[];
  byName: PatientProfile[];
  hasDuplicates: boolean;
}

export interface PatientSearchPage {
  patients: PatientProfile[];
  totalCount: number;
}

export interface PatientRepository {
  getPatients(
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    options?: { includeMedicalEnrichment?: boolean }
  ): Promise<PatientProfile[]>;
  getPatientById(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientProfile | null>;
  getPatientNamesByIds(
    patientIds: string[],
    currentUserRole?: UserRole
  ): Promise<Array<{ id: string; name?: string; fullName?: string }>>;
  getPatientPhoneForMedicalRecord(
    patientId: string,
    branchId: string,
    currentUserRole?: UserRole
  ): Promise<string>;
  searchPatients(query: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<PatientProfile[]>;
  searchPatientsPage(
    query: string,
    currentUserRole: UserRole | undefined,
    userBranchId: string | null | undefined,
    offset: number,
    limit: number
  ): Promise<PatientSearchPage>;
  createPatient(
    patientData: Omit<PatientProfile, "id" | "medicalRecordNumber" | "createdAt" | "updatedAt"> & { id?: string; medicalRecordNumber?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientProfile>;
  updatePatient(
    id: string,
    updates: Partial<Omit<PatientProfile, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientProfile>;
  registerPatientBranchMedicalRecordNumber(
    patientId: string,
    branchId: string,
    medicalRecordNumber: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<void>;
  checkDuplicates(
    phone?: string,
    medicalRecordNumber?: string,
    fullName?: string,
    currentUserRole?: UserRole,
    branchId?: string
  ): Promise<DuplicateCheckResult>;
  deletePatient(id: string, currentUserRole?: UserRole): Promise<boolean>;
  clearAllPatients?(currentUserRole?: UserRole): Promise<boolean>;
}

export interface BranchRepository {
  getBranches(currentUserRole?: UserRole, userBranchId?: string | null): Promise<DentalBranch[]>;
  getBranchById(id: string): Promise<DentalBranch | null>;
  getDoctors(): Promise<DentalDoctor[]>;
  createBranch(
    data: Omit<DentalBranch, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole
  ): Promise<DentalBranch>;
  updateBranch(
    id: string,
    updates: Partial<Omit<DentalBranch, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DentalBranch>;
  updateBranchBranding(
    id: string,
    brandingUpdates: {
      logoUrl?: string | null;
      imageUrl?: string | null;
      clinicName?: string;
      phone?: string;
      whatsapp?: string;
      email?: string;
      address?: string;
    },
    currentUserRole?: UserRole
  ): Promise<DentalBranch>;
}

export interface StaffFilter {
  branchId?: string | null;
  position?: StaffPosition;
  employmentStatus?: EmploymentStatus;
  activeOnly?: boolean;
}

export interface StaffRepository {
  getStaff(filter?: StaffFilter, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Staff[]>;
  getTreatmentPicStaffCandidates(): Promise<TreatmentPicStaffCandidate[]>;
  getStaffById(id: string): Promise<Staff | null>;
  getStaffByEmployeeCode(employeeCode: string): Promise<Staff | null>;
  getInternshipAssignments(
    staffId?: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<StaffInternshipAssignment[]>;
  saveInternshipAssignment(
    data: Omit<StaffInternshipAssignment, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<StaffInternshipAssignment>;
  createStaff(
    data: Omit<Staff, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Staff>;
  updateStaff(
    id: string,
    updates: Partial<Omit<Staff, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Staff>;
  deactivateStaff(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Staff>;
  deleteStaff(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<boolean>;
}

export interface DoctorRepository {
  getDoctors(
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    includeInactive?: boolean
  ): Promise<DentalDoctor[]>;
  getDoctorById(id: string): Promise<DentalDoctor | null>;
  getDoctorByStaffId(staffId: string): Promise<DentalDoctor | null>;
  getDoctorByCode(code: string): Promise<DentalDoctor | null>;
  getDoctorsByBranch(branchId: string): Promise<DentalDoctor[]>;
  createDoctor(
    data: Omit<DentalDoctor, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DentalDoctor>;
  updateDoctor(
    id: string,
    updates: Partial<Omit<DentalDoctor, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DentalDoctor>;
  updateDoctorPhoto(
    id: string,
    photoUrl: string | null,
    currentUserRole?: UserRole
  ): Promise<DentalDoctor>;
  getDoctorBranchAssignments(doctorId?: string, branchId?: string): Promise<DoctorBranchAssignment[]>;
  assignDoctorToBranch(
    data: Omit<DoctorBranchAssignment, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DoctorBranchAssignment>;
  removeDoctorBranchAssignment(id: string): Promise<void>;
  deleteDoctor(id: string, currentUserRole?: UserRole): Promise<void>;
}

export interface ScheduleFilter {
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  branchId?: string;
  doctorId?: string;
  status?: ScheduleStatus;
}

export interface DoctorScheduleRepository {
  getSchedules(
    filter?: ScheduleFilter,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentDoctorId?: string | null
  ): Promise<DoctorSchedule[]>;
  getScheduleById(id: string): Promise<DoctorSchedule | null>;
  createSchedule(
    data: Omit<DoctorSchedule, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DoctorSchedule>;
  updateSchedule(
    id: string,
    updates: Partial<Omit<DoctorSchedule, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DoctorSchedule>;
  cancelSchedule(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<DoctorSchedule>;
}

export interface WorkShiftRepository {
  getShifts(branchId?: string): Promise<WorkShift[]>;
  getShiftById(id: string): Promise<WorkShift | null>;
  createShift(data: Omit<WorkShift, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<WorkShift>;
  updateShift(id: string, updates: Partial<Omit<WorkShift, "id" | "createdAt" | "updatedAt">>): Promise<WorkShift>;
}

export interface StaffShiftAssignmentFilter {
  date?: string;
  branchId?: string;
  staffId?: string;
}

export interface StaffShiftAssignmentRepository {
  getAssignments(
    filter?: StaffShiftAssignmentFilter,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<StaffShiftAssignment[]>;
  getAssignmentById(id: string): Promise<StaffShiftAssignment | null>;
  assignStaffShift(
    data: Omit<StaffShiftAssignment, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<StaffShiftAssignment>;
  updateAssignment(
    id: string,
    updates: Partial<Omit<StaffShiftAssignment, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<StaffShiftAssignment>;
  removeAssignment(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<void>;
  getRotationTemplates(branchId: string): Promise<StaffShiftRotationTemplate[]>;
  saveMonthlyRoster(
    branchId: string,
    rotationAnchorMonday: string,
    templates: StaffShiftRotationTemplate[],
    assignments: Array<Pick<StaffShiftAssignment, "staffId" | "branchId" | "shiftId" | "date" | "active" | "notes">>
  ): Promise<number>;
}

export interface AttendanceFilter {
  branchId?: string;
  staffId?: string;
  date?: string;
  dateRange?: {
    startDate?: string;
    endDate?: string;
  };
  attendanceStatus?: AttendanceStatus;
}

export interface CheckInInput {
  staffId: string;
  branchId?: string;
  date?: string;
  checkInTime?: string;
  photoPath?: string | null;
  checkInPhotoPath?: string | null;
  method?: AttendanceMethod;
  checkInMethod?: AttendanceMethod;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  notes?: string;
  scheduledStartAt?: string;
  scheduledEndAt?: string;
  actorRole?: UserRole;
  actorBranchId?: string | null;
  actorId?: string;
}

export interface CheckOutInput {
  attendanceId?: string;
  staffId?: string;
  branchId?: string;
  date?: string;
  checkOutTime?: string;
  photoPath?: string | null;
  checkOutPhotoPath?: string | null;
  method?: AttendanceMethod;
  checkOutMethod?: AttendanceMethod;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  notes?: string;
  actorRole?: UserRole;
  actorBranchId?: string | null;
  actorId?: string;
}

export interface CreateAbsenceInput {
  staffId: string;
  date: string;
  attendanceStatus: AttendanceStatus.SICK | AttendanceStatus.LEAVE | AttendanceStatus.OFF | AttendanceStatus.ABSENT;
  branchId?: string;
  notes?: string;
  scheduledStartAt?: string;
  scheduledEndAt?: string;
  actorRole?: UserRole;
  actorBranchId?: string | null;
  actorId?: string;
}

export interface AttendanceRepository {
  getById(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance | null>;
  getByStaff(staffId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance[]>;
  getByDate(date: string, branchId?: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance[]>;
  getByBranch(branchId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance[]>;
  list(
    filter?: AttendanceFilter,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentStaffId?: string | null
  ): Promise<Attendance[]>;
  checkIn(input: CheckInInput, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance>;
  checkOut(input: CheckOutInput, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance>;
  approveCheckOutCorrection(input: {
    attendanceId: string;
    checkOutAt: string;
    notes?: string;
    actorRole?: UserRole;
    actorId?: string;
  }): Promise<Attendance>;
  requestCheckOutCorrection(
    input: { attendanceId: string; checkOutAt: string; reason: string },
    currentUserRole?: UserRole,
    currentStaffId?: string | null
  ): Promise<Attendance>;
  correctScheduledEndTime(input: {
    attendanceId: string;
    scheduledEndAt: string;
    reason: string;
    actorRole?: UserRole;
    actorId?: string;
  }): Promise<Attendance>;
  createAbsence(input: CreateAbsenceInput, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Attendance>;
}

export interface BookingRepository {
  updateBookingReferral(
    bookingId: string,
    referringStaffId: string | null,
    currentUserRole?: UserRole
  ): Promise<{
    booking: Booking;
    transferredAccrualCount: number;
    createdReferralAccrualCount: number;
    updatedDraftPayrollCount: number;
  }>;
  getBookings(currentUserRole?: UserRole, userBranchId?: string | null): Promise<Booking[]>;
  getAllBookingsPaged(currentUserRole?: UserRole, userBranchId?: string | null): Promise<Booking[]>;
  getOperationalBookings(
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    lookbackDays?: number
  ): Promise<Booking[]>;
  getBookingById(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Booking | null>;
  getBookingsByBranch(branchId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Booking[]>;
  getBookingsByPatient(patientId: string): Promise<Booking[]>;
  getBookingsByDate(dateStr: string, branchId?: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Booking[]>;
  getPatientAvailableBookingSlots(branchId: string, doctorId: string, operationalDate: string): Promise<string[]>;
  confirmPatientEnRoute(bookingId: string): Promise<string>;
  getPatientQueueEstimate(bookingId: string): Promise<PatientBookingQueueEstimate>;
  requestLateCheckInConfirmation(bookingId: string): Promise<string>;
  createBooking(
    bookingData: Omit<Booking, "id" | "status" | "createdAt" | "updatedAt"> & {
      id?: string;
      status?: BookingStatus;
      source?: BookingSource;
      channel?: BookingSource;
      referringStaffId?: string | null;
      rescheduledFromBookingId?: string;
      rescheduleReason?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Booking>;
  updateBooking(
    id: string,
    updates: Partial<Omit<Booking, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Booking>;
  cancelBooking(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Booking>;
}

export interface H1ConfirmationRepository {
  getH1Confirmation(bookingId: string): Promise<BookingConfirmationH1 | null>;
  listH1Confirmations(branchId?: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<BookingConfirmationH1[]>;
  createOrInitializeH1Confirmation(bookingId: string, staffId?: string): Promise<BookingConfirmationH1>;
  updateH1Confirmation(
    bookingId: string,
    updates: Partial<Omit<BookingConfirmationH1, "id" | "bookingId" | "createdAt" | "updatedAt">>,
    staffId?: string
  ): Promise<BookingConfirmationH1>;
}

export interface VisitRepository {
  getVisits(): Promise<PatientVisit[]>;
  getAllVisitsPaged(
    branchId?: string | null,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientVisit[]>;
  getOperationalVisits(
    branchId?: string | null,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    lookbackDays?: number
  ): Promise<PatientVisit[]>;
  getVisitAnalyticsRecords(
    branchId?: string | null,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientVisitAnalyticsRecord[]>;
  getVisitById(id: string): Promise<PatientVisit | null>;
  getVisitsByIds(ids: string[]): Promise<PatientVisit[]>;
  getVisitsByPatient(patientId: string): Promise<PatientVisit[]>;
  getVisitsByBranch(branchId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<PatientVisit[]>;
  createVisit(
    visitData: Omit<PatientVisit, "id" | "visitDateTime" | "visitStatus" | "createdAt" | "updatedAt"> & {
      id?: string;
      visitDateTime?: string;
      visitStatus?: VisitStatus;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientVisit>;
  updateVisitStatus(
    id: string,
    status: VisitStatus,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientVisit>;
}

export interface QueueRepository {
  getQueueItems(): Promise<QueueItem[]>;
  getAllQueueItemsPaged(
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<QueueItem[]>;
  getOperationalQueueItems(lookbackDays?: number): Promise<QueueItem[]>;
  getQueueByBranch(
    branchId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentDoctorId?: string | null
  ): Promise<QueueItem[]>;
  getQueueByDoctor(
    doctorId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem[]>;
  getQueueByPatient(
    patientId: string,
    currentUserRole?: UserRole,
    currentUserId?: string | null
  ): Promise<QueueItem[]>;
  getLiveQueueSnapshot(
    branchId: string,
    date: string,
    doctorId?: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<LiveQueueSnapshot | null>;
  checkInVisitToQueue(
    visitId: string | null,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    options?: {
      estimatedDurationMinutes?: number;
      preferredServiceAt?: string;
      plannedTreatments?: PlannedTreatment[];
      bookingId?: string | null;
      doctorId?: string;
      customId?: string;
      branchId?: string;
      patientId?: string;
      patientNameSnapshot?: string;
      doctorNameSnapshot?: string;
      bookingTimeSnapshot?: string;
      complaint?: string;
    }
  ): Promise<QueueItem>;
  callQueuePatient(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  prepareQueuePatient(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  claimQueueVisitAsAssistant(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  startService(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  finishService(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  skipQueuePatient(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  cancelQueuePatient(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  restoreQueueStatus(
    queueId: string,
    status: QueueStatus,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<QueueItem>;
  removeQueuePatient(
    queueId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<void>;
  updateEstimatedDuration(
    queueId: string,
    newDurationMinutes: number,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    options?: {
      reason?: string;
      addedMinutes?: number;
      previousDurationMinutes?: number;
      actorNameSnapshot?: string;
      treatmentId?: string;
    }
  ): Promise<QueueItem>;
  recalculateQueue(
    branchId: string,
    doctorId: string,
    operationalDate: string
  ): Promise<QueueItem[]>;
}

export interface TreatmentRepository {
  getTreatmentJobs(): Promise<TreatmentJob[]>;
  getTreatmentJobById(id: string): Promise<TreatmentJob | null>;
  getTreatmentsByVisit(visitId: string): Promise<TreatmentJob[]>;
  listTreatments(
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentJob[]>;
  listTreatmentsWithPaidInvoicesInPeriod(
    startInclusive: string,
    endExclusive: string
  ): Promise<TreatmentJob[]>;
  getTreatmentById(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentJob | null>;
  listTreatmentsByVisit(
    visitId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentJob[]>;
  getAssistantAssignmentsForVisits(visitIds: string[]): Promise<Record<string, VisitAssistantAssignment>>;
  assignAssistantToVisit(
    visitId: string,
    assistantStaffId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<void>;
  correctVisitAssistantPic(
    visitId: string,
    assistantStaffId: string,
    reason: string,
    currentUserRole?: UserRole
  ): Promise<TreatmentPicCorrectionResult>;
  listTreatmentsByBranch(
    branchId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentJob[]>;
  createTreatmentJob(
    data: {
      visitId: string;
      serviceId: string;
      doctorId: string;
      externalDoctorId?: string | null;
      priceSnapshot?: number;
      patientApprovalConfirmed?: boolean;
      estimatedDurationMinutes?: number;
      notes?: string;
      customId?: string;
      branchId?: string;
      patientId?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentJob>;
  startTreatmentJob(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string; notes?: string }
  ): Promise<TreatmentJob>;
  requestTreatmentLabOrder(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentJob>;
  markTreatmentWaitingForLab(
    id: string,
    finalPriceData: { finalPriceSnapshot: number; patientApprovalConfirmed: boolean },
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string; notes?: string }
  ): Promise<TreatmentJob>;
  cancelTreatmentJob(
    id: string,
    reason: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string },
    notPerformedConfirmed?: boolean
  ): Promise<TreatmentJob>;
  completeTreatmentJob(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string; notes?: string },
    completionData?: { finalPriceSnapshot: number; patientApprovalConfirmed: boolean }
  ): Promise<TreatmentJob>;
  handOverTreatmentJob(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string; notes?: string }
  ): Promise<TreatmentJob>;
  returnTreatmentToDoctor(
    id: string,
    reason: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string }
  ): Promise<TreatmentJob>;
  resubmitTreatmentToCashier(
    id: string,
    correctedNotes: string,
    serviceId: string,
    priceSnapshot: number,
    patientApprovalConfirmed: boolean,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null,
    actorData?: { actorId?: string; actorRole?: UserRole; actorNameSnapshot?: string }
  ): Promise<TreatmentJob>;
}

export interface LabRepository {
  getLabOrders(branchId?: string | null): Promise<LabOrder[]>;
  getGipalCases(branchId?: string | null): Promise<GipalCase[]>;
  createGipalCase(data: {
    invoiceId: string;
    printTreatmentJobId: string;
    printInvoiceItemId: string;
    insertionInvoiceItemId: string;
  }): Promise<GipalCase>;
  linkGipalInsertion(caseId: string, treatmentJobId: string): Promise<GipalCase>;
  recordCompletedGipalInsertion(data: {
    caseId: string;
    doctorId: string;
    completedAt: string;
    reason: string;
    patientApprovalConfirmed: boolean;
    actor: { id: string; name: string; role: UserRole };
  }): Promise<GipalCase>;
  getLabOrderPayments(orderIds?: string[]): Promise<LabOrderPayment[]>;
  createLabOrder(data: {
    treatmentJobId: string;
    branchId: string;
    labName: string;
    expectedAt?: string | null;
    createdBy?: string;
  }): Promise<LabOrder>;
  createLateLabOrder(data: {
    treatmentJobId: string;
    labName: string;
    receivedDate: string;
    invoiceNumber: string;
    invoiceDate: string;
    invoiceAmount: number;
    reason: string;
    patientTreatmentPrice?: number;
    priceCorrectionReason?: string;
  }): Promise<LabOrder>;
  adjustLateLabOrderInvoice(
    labOrderId: string,
    newTreatmentPrice: number,
    reason: string
  ): Promise<{
    invoiceId: string;
    invoiceNumber: string;
    previousTreatmentPrice: number;
    newTreatmentPrice: number;
    paidAmount: number;
    outstandingAmount: number;
    status: InvoiceStatus;
    idempotent: boolean;
  }>;
  createPendingLateLabOrder(data: {
    treatmentJobId: string;
    labName: string;
    expectedAt?: string | null;
    reason: string;
  }): Promise<LabOrder>;
  updateLabOrder(
    id: string,
    updates: Partial<Pick<LabOrder, "labName" | "status" | "expectedAt" | "sentAt" | "receivedAt" | "invoiceReceivedAt" | "invoiceNumber" | "invoiceDate" | "invoiceAmount">>
  ): Promise<LabOrder>;
  createLabOrderPayment(data: {
    labOrderId: string;
    branchId: string;
    amount: number;
    paidAt: string;
    expenseAccountId: string;
    paymentAccountId: string;
    createdBy: string;
  }): Promise<LabOrderPayment>;
  markLabOrderPaymentPosted(id: string, journalId: string): Promise<void>;
}

export interface TreatmentActivityRepository {
  listActivitiesByTreatment(
    treatmentId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentActivity[]>;

  getActivityById(
    activityId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentActivity | null>;

  addActivity(
    data: {
      treatmentId: string;
      actorId: string;
      actorRole: UserRole;
      actorNameSnapshot?: string;
      activityType: TreatmentActivityType;
      branchId?: string;
      notes?: string;
      customId?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<TreatmentActivity>;
}

export interface MedicalRecordRepository {
  getClinicalVisitDocuments(
    visitId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<ClinicalVisitDocument[]>;

  createClinicalVisitDocument(
    data: {
      visitId: string;
      patientId: string;
      branchId: string;
      doctorId: string;
      type: ClinicalVisitDocumentType;
      formData: Record<string, string>;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<ClinicalVisitDocument>;

  getConsentDocumentsByVisit(
    visitId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<ClinicalConsentDocument[]>;

  uploadConsentDocument(
    data: {
      visitId: string;
      branchId: string;
      scope: ClinicalConsentScope;
      treatmentJobId?: string;
      file: File;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<ClinicalConsentDocument>;

  downloadConsentDocument(
    documentId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<{ fileName: string; blob: Blob }>;

  getPatientMedicalProfile(
    patientId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PatientMedicalProfile | null>;

  savePatientMedicalProfile(
    profile: PatientMedicalProfile,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<PatientMedicalProfile>;

  getMedicalRecordById(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<MedicalRecord | null>;

  getMedicalRecordByVisit(
    visitId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<MedicalRecord | null>;

  getMedicalRecordsByPatient(
    patientId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<MedicalRecord[]>;

  createOrUpdateMedicalRecord(
    data: {
      visitId: string;
      patientId: string;
      branchId: string;
      doctorId: string;
      chiefComplaint: string;
      anamnesis?: string;
      clinicalExamination?: string;
      diagnosis: string;
      diagnosisCode?: string;
      procedureCodes?: string[];
      treatmentPlan?: string;
      doctorNotes?: string;
      odontogram?: OdontogramData;
      clinicFormData?: ClinicFormData;
      vitalSigns?: ClinicalVitalSigns;
      medicalHistorySnapshot?: PatientMedicalProfile;
      status?: MedicalRecordStatus | "DRAFT" | "FINAL";
      customId?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<MedicalRecord>;

  finalizeMedicalRecord(
    id: string,
    doctorId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<MedicalRecord>;
}

export interface InvoicePageFilters {
  startDate?: string | null;
  endDate?: string | null;
  status?: InvoiceStatus | "ALL" | "UNPAID";
  branchId?: string | null;
  search?: string;
  offset: number;
  limit: number;
}

export interface InvoiceBillingSummary {
  totalInvoiced: number;
  totalPaid: number;
  totalOutstanding: number;
  openCount: number;
}

export interface InvoicePage {
  invoices: Invoice[];
  totalCount: number;
  summary: InvoiceBillingSummary;
}

export interface InvoiceRepository {
  getInvoices(currentUserRole?: UserRole, userBranchId?: string | null): Promise<Invoice[]>;
  getPaidInvoicesUpdatedBetween(
    startAt: string,
    endAt: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Invoice[]>;
  getInvoicePage(
    filters: InvoicePageFilters,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<InvoicePage>;
  getActiveInvoiceVisitIds(
    visitIds: string[],
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<string[]>;
  getInvoiceById(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Invoice | null>;
  getInvoiceItems(invoiceId: string): Promise<InvoiceItem[]>;
  getInvoiceItemsByInvoices(invoiceIds: string[]): Promise<InvoiceItem[]>;
  getInvoicesByBranch(branchId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<Invoice[]>;
  getInvoicesByPatient(patientId: string): Promise<Invoice[]>;
  createInvoice(
    data: {
      visitId: string;
      patientId: string;
      branchId: string;
      items: Array<{
        serviceId?: string;
        treatmentJobId?: string;
        descriptionSnapshot: string;
        unitPriceSnapshot: number;
        quantity: number;
        amount?: number;
      }>;
      discountAmount?: number;
      taxAmount?: number;
      invoiceDate?: string;
      customId?: string;
      customInvoiceNumber?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Invoice>;
  updateInvoiceStatus(
    id: string,
    status: InvoiceStatus,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<Invoice>;
  cancelInvoice(
    id: string,
    reason: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    currentUserId?: string | null
  ): Promise<Invoice>;
  deleteInvoice(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<boolean>;
}

export interface PaymentRepository {
  getPayments(currentUserRole?: UserRole, userBranchId?: string | null): Promise<PaymentTransaction[]>;
  getPaymentsByInvoice(invoiceId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<PaymentTransaction[]>;
  getPaymentsByInvoices(invoiceIds: string[], currentUserRole?: UserRole): Promise<PaymentTransaction[]>;
  createPayment(
    data: {
      invoiceId: string;
      amount: number;
      paymentMethod: PaymentMethod;
      referenceNumber?: string;
      staffId: string;
      notes?: string;
      paymentDate?: string;
      customId?: string;
      customReceiptNumber?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PaymentTransaction>;
  reversePayment(
    id: string,
    reason: string,
    reversedBy: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PaymentTransaction>;
  correctPaymentMethod(
    id: string,
    paymentMethod: PaymentMethod,
    referenceNumber: string | undefined,
    reason: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PaymentTransaction>;
}

export interface CompensationRepository {
  getCompensationRules(): Promise<StaffCompensationRule[]>;
  getCompensationRulesByStaff(staffId: string): Promise<StaffCompensationRule[]>;
  createCompensationRule(
    data: Omit<StaffCompensationRule, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<StaffCompensationRule>;
  updateCompensationRule(
    id: string,
    updates: Partial<Omit<StaffCompensationRule, "id" | "createdAt" | "updatedAt">>
  ): Promise<StaffCompensationRule>;
  getCompensationAccruals(staffId?: string): Promise<CompensationAccrual[]>;
  getCompensationAccrualsForSource(sourceId: string): Promise<CompensationAccrual[]>;
  getIncentiveAdjustments(): Promise<CompensationIncentiveAdjustment[]>;
  getReferralIncentiveRates(): Promise<ReferralIncentiveRate[]>;
  saveReferralIncentiveRate(
    data: Omit<ReferralIncentiveRate, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole
  ): Promise<ReferralIncentiveRate>;
  getAssistantTreatmentIncentiveRates(): Promise<AssistantTreatmentIncentiveRate[]>;
  saveAssistantTreatmentIncentiveRate(
    data: Omit<AssistantTreatmentIncentiveRate, "id" | "createdAt" | "updatedAt"> & { id?: string },
    currentUserRole?: UserRole
  ): Promise<AssistantTreatmentIncentiveRate>;
  calculateAndAccrueForTreatment(treatmentJobId: string): Promise<CompensationAccrual[]>;
  correctAccrualDate(
    id: string,
    accruedDate: string,
    reason: string,
    currentUserRole?: UserRole
  ): Promise<CompensationAccrual>;
  deleteAccrual(id: string, currentUserRole?: UserRole): Promise<boolean>;
  deleteCompensationRule(id: string, currentUserRole?: UserRole): Promise<boolean>;
}

export interface PayrollRepository {
  getPayrolls(month?: number, year?: number): Promise<MonthlyPayroll[]>;
  getPayrollById(id: string): Promise<MonthlyPayroll | null>;
  getPayrollItems(payrollId: string): Promise<PayrollItem[]>;
  getPayrollItemsByPayrollIds(payrollIds: string[]): Promise<PayrollItem[]>;
  generateMonthlyPayroll(
    staffId: string,
    month: number,
    year: number,
    baseSalary?: number,
    preserveExisting?: boolean,
    branchId?: string | null
  ): Promise<MonthlyPayroll>;
  updatePayrollStatus(
    id: string,
    status: PayrollStatus
  ): Promise<MonthlyPayroll>;
  reopenReviewedPayrollForCorrection(id: string, currentUserRole?: UserRole): Promise<MonthlyPayroll>;
  cancelApprovedUnpostedPayroll(
    id: string,
    reason: string,
    transferNotMadeConfirmed: boolean,
    currentUserRole?: UserRole
  ): Promise<boolean>;
  deletePayroll(id: string, currentUserRole?: UserRole): Promise<boolean>;
}

export interface ConfigurationRepository {
  getServices(): Promise<MasterService[]>;
  createService(
    data: Omit<MasterService, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<MasterService>;
  updateService(
    id: string,
    updates: Partial<Omit<MasterService, "id" | "createdAt" | "updatedAt">>
  ): Promise<MasterService>;
  getPrescriptionMedicines(currentUserRole?: UserRole, currentUserAuthId?: string): Promise<PrescriptionMedicine[]>;
  createPrescriptionMedicine(
    data: Omit<PrescriptionMedicine, "id" | "createdAt" | "updatedAt" | "approvalStatus"> & {
      approvalStatus?: PrescriptionMedicine["approvalStatus"];
      id?: string;
    },
    currentUserRole?: UserRole,
    currentUserAuthId?: string
  ): Promise<PrescriptionMedicine>;
  withdrawPrescriptionMedicineSuggestion(id: string, currentUserRole?: UserRole, currentUserAuthId?: string): Promise<void>;
  updatePrescriptionMedicine(
    id: string,
    updates: Partial<Omit<PrescriptionMedicine, "id" | "createdAt" | "updatedAt">>,
    currentUserRole?: UserRole
  ): Promise<PrescriptionMedicine>;
  getBranchTariffs(branchId: string): Promise<BranchServiceTariff[]>;
  setBranchTariff(
    branchId: string,
    serviceId: string,
    customPrice: number
  ): Promise<BranchServiceTariff>;
  getClinicBranding(): Promise<ClinicBranding>;
  updateClinicBranding(
    updates: Partial<Omit<ClinicBranding, "id" | "updatedAt">>,
    currentUserRole?: UserRole
  ): Promise<ClinicBranding>;
}

// ==========================================
// ACCOUNTING REPOSITORY INTERFACES (Phase 1)
// ==========================================

export interface CreateAccountInput {
  id?: string;
  code: string;
  name: string;
  accountType: AccountType;
  accountCategory: AccountCategory;
  normalBalance: NormalBalance;
  isActive?: boolean;
  description?: string;
}

export interface UpdateAccountInput {
  name?: string;
  accountType?: AccountType;
  accountCategory?: AccountCategory;
  normalBalance?: NormalBalance;
  isActive?: boolean;
  description?: string;
}

export interface CreateJournalLineInput {
  id?: string;
  accountId: string;
  debit: number;
  credit: number;
  branchId?: string;
  description?: string;
}

export interface CreateJournalInput {
  id?: string;
  journalNumber?: string;
  journalDate: string; // YYYY-MM-DD
  branchId: string;
  description: string;
  sourceType: JournalSourceType;
  sourceId?: string | null;
  paymentMethod?: PaymentMethod | null;
  cashSource?: ExpenseCashSource | null;
  lines: CreateJournalLineInput[];
  event?: "ACCRUAL" | "PAYMENT";
}

export interface UpdateJournalInput {
  journalDate?: string;
  branchId?: string;
  description?: string;
  sourceType?: JournalSourceType;
  sourceId?: string | null;
  lines?: CreateJournalLineInput[];
}

export interface JournalFilter {
  branchId?: string | null;
  status?: JournalStatus;
  sourceType?: JournalSourceType;
  sourceId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}

export interface CorrectPostedExpenseInput {
  journalId: string;
  correctionDate: string;
  reason: string;
  expenseAccountId: string;
  paymentAccountId: string;
  paymentMethod: PaymentMethod;
  cashSource?: ExpenseCashSource | null;
  amount: number;
  description: string;
}

export interface CorrectPostedExpenseResult {
  reversal: JournalEntry;
  replacement: JournalEntry;
}

export interface LateLabInvoiceJournalRedatePreview {
  canRedate: boolean;
  message: string | null;
  journalId: string;
  journalNumber: string;
  currentDate: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  branchId: string;
  amount: number;
  lines: Array<{
    accountCode: string;
    accountName: string;
    debit: number;
    credit: number;
  }>;
}

export interface LateLabInvoiceJournalRedateResult {
  reversal: JournalEntry;
  replacement: JournalEntry;
}

export interface LedgerQuery {
  accountId?: string;
  accountCode?: string;
  branchId?: string | null;
  dateFrom?: string;
  dateTo?: string;
  includeDrafts?: boolean;
}

export interface AccountBalanceResult {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  accountCategory: AccountCategory;
  normalBalance: NormalBalance;
  totalDebit: number;
  totalCredit: number;
  balance: number;
}

export interface AccountingRepository {
  // Chart of Accounts
  getAccounts(
    filterOrActiveOnly?:
      | boolean
      | {
          activeOnly?: boolean;
          isActive?: boolean;
          accountType?: AccountType;
          accountCategory?: AccountCategory;
          search?: string;
        }
  ): Promise<ChartOfAccount[]>;
  getAccountById(id: string): Promise<ChartOfAccount | null>;
  getAccountByCode(code: string): Promise<ChartOfAccount | null>;
  createAccount(data: CreateAccountInput): Promise<ChartOfAccount>;
  updateAccount(id: string, updates: UpdateAccountInput): Promise<ChartOfAccount>;

  getRecurringExpensePlans(branchId?: string): Promise<RecurringExpensePlan[]>;
  saveRecurringExpensePlan(
    data: {
      branchId: string;
      expenseType: RecurringExpenseType;
      expenseName?: string;
      expenseAccountId?: string;
      amount: number;
      startsOn: string;
      isActive: boolean;
    },
    createdBy: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<RecurringExpensePlan>;

  // Journal Entries
  getJournals(
    filter?: JournalFilter,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry[]>;
  getJournalById(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry | null>;
  getJournalsBySource(
    sourceType: JournalSourceType,
    sourceId: string
  ): Promise<JournalEntry[]>;
  createDraftJournal(
    data: CreateJournalInput,
    createdBy: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry>;
  updateDraftJournal(
    id: string,
    data: UpdateJournalInput,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry>;
  postJournal(
    id: string,
    postedBy: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry>;
  voidJournal(
    id: string,
    voidedBy: string,
    reason?: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry>;
  reversePostedJournal(
    id: string,
    reason: string,
    reversalDate: string,
    reversedBy: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry>;
  previewLateLabInvoiceJournalRedate(
    journalId: string
  ): Promise<LateLabInvoiceJournalRedatePreview>;
  redateLateLabInvoiceJournal(
    journalId: string,
    expectedInvoiceDate: string,
    reason: string
  ): Promise<LateLabInvoiceJournalRedateResult>;
  correctPostedExpense(
    input: CorrectPostedExpenseInput,
    correctedBy: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<CorrectPostedExpenseResult>;
  deleteDraftJournal(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<boolean>;
  deleteJournal(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<boolean>;
  findBySource(
    sourceType: JournalSourceType,
    sourceId: string
  ): Promise<JournalEntry | null>;
  listByBranch(
    branchId: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry[]>;
  listByDateRange(
    dateFrom: string,
    dateTo: string,
    branchId?: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<JournalEntry[]>;

  // General Ledger
  getLedgerEntries(
    query?: LedgerQuery,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<GeneralLedgerEntry[]>;
  getAccountBalance(
    accountId: string,
    branchId?: string,
    dateTo?: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<AccountBalanceResult>;

  // Financial Reports (Phase 9C.2)
  getIncomeStatementReport(
    query?: { branchId?: string; dateFrom?: string; dateTo?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<IncomeStatementReport>;
  listBranchFinanceReviewRequests(
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<BranchFinanceReviewRequest[]>;
  createBranchFinanceReviewRequest(
    input: CreateBranchFinanceReviewRequestInput,
    submittedByName: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<BranchFinanceReviewRequest>;
  updateBranchFinanceReviewRequest(
    id: string,
    status: Exclude<BranchFinanceReviewRequestStatus, "PENDING">,
    ownerResponse: string,
    reviewedByName: string,
    currentUserRole?: UserRole
  ): Promise<BranchFinanceReviewRequest>;
  getTrialBalanceReport(
    query?: { branchId?: string; dateFrom?: string; dateTo?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<TrialBalanceReport>;
  getBalanceSheetReport(
    query?: { branchId?: string; dateTo?: string },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<BalanceSheetReport>;
}

export interface OvertimeSummary {
  totalDetectedMinutes: number;
  totalSubmittedMinutes: number;
  totalApprovedMinutes: number;
  totalRejectedMinutes: number;
  totalPaidMinutes: number;
}

export interface OvertimeRepository {
  getById(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord | null>;
  getByAttendanceId(attendanceId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord | null>;
  getByStaff(staffId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord[]>;
  getByBranch(branchId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord[]>;
  getByDateRange(dateFrom: string, dateTo: string, branchId?: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord[]>;
  list(currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord[]>;
  detectFromAttendance(attendanceId: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord | null>;
  submit(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord>;
  resetAndResubmit(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord>;
  correctApproved(
    id: string,
    approvedOvertimeMinutes: number,
    reason: string,
    currentUserRole?: UserRole
  ): Promise<OvertimeRecord>;
  approve(
    id: string,
    approverName: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null,
    approvedOvertimeMinutes?: number,
    isNationalHoliday?: boolean
  ): Promise<OvertimeRecord>;
  reject(id: string, approverName: string, reason: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeRecord>;
  getSummary(branchId?: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<OvertimeSummary>;
}

export interface PromotionRepository {
  getPromotions(currentUserRole?: UserRole, userBranchId?: string | null): Promise<PromotionMedia[]>;
  getPromotionById(id: string, currentUserRole?: UserRole, userBranchId?: string | null): Promise<PromotionMedia | null>;
  getActivePromotions(branchId?: string | null): Promise<PromotionMedia[]>;
  createPromotion(
    data: {
      title?: string;
      description?: string;
      imageUrl: string;
      branchId?: string | null;
      isActive?: boolean;
      displayOrder?: number;
      customId?: string;
    },
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PromotionMedia>;
  updatePromotion(
    id: string,
    updates: Partial<{
      title: string;
      description: string;
      imageUrl: string;
      branchId: string | null;
      isActive: boolean;
      displayOrder: number;
    }>,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PromotionMedia>;
  deletePromotion(
    id: string,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<boolean>;
  toggleActive(
    id: string,
    isActive: boolean,
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PromotionMedia>;
  reorderPromotions(
    orderedIds: string[],
    currentUserRole?: UserRole,
    userBranchId?: string | null
  ): Promise<PromotionMedia[]>;
}

export interface BackupRepository {
  getBackupJobs(currentUserRole?: UserRole): Promise<BackupJob[]>;
  getBackupJobById(id: string, currentUserRole?: UserRole): Promise<BackupJob | null>;
  createBackupJob(
    job: Omit<BackupJob, "id" | "createdAt"> & { id?: string },
    currentUserRole?: UserRole
  ): Promise<BackupJob>;
  updateBackupJob(
    id: string,
    updates: Partial<BackupJob>,
    currentUserRole?: UserRole
  ): Promise<BackupJob>;
  deleteBackupJob(id: string, currentUserRole?: UserRole): Promise<boolean>;
  getLatestDatabaseBackup(currentUserRole?: UserRole): Promise<BackupJob | null>;
  getLatestMediaBackup(currentUserRole?: UserRole): Promise<BackupJob | null>;
  getSystemSummary(currentUserRole?: UserRole): Promise<BackupSystemSummary>;
}
