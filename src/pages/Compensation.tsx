import React, { useState, useEffect, useMemo } from "react";
import { useApp } from "../context/AppContext";
import { useRouter } from "../components/Router";
import {
  StaffCompensationRule,
  ReferralIncentiveRate,
  CompensationAccrual,
  CompensationIncentiveAdjustment,
  AssistantTreatmentIncentiveRate,
  UserRole,
  JournalEntry,
  JournalSourceType,
  StaffPosition,
  Staff,
  DentalDoctor,
  MasterService,
  DentalBranch,
  DoctorBranchAssignment,
  StaffInternshipAssignment,
  TreatmentJob,
  TreatmentJobStatus
} from "../types/domain";
import {
  Award,
  Plus,
  Search,
  Filter,
  Percent,
  CheckCircle2,
  DollarSign,
  User,
  Activity,
  Layers,
  Calendar,
  AlertCircle,
  BookOpen,
  ArrowUpRight,
  RefreshCw,
  Tag,
  Stethoscope,
  Briefcase,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Pencil
} from "lucide-react";
import { normalizeReferralServiceName } from "../utils/referralIncentives";
import {
  AccrualPeriod,
  filterAccrualsByPeriod,
  formatDateInputValue,
  getAccrualPeriodUtcRange
} from "../utils/accrualPeriodFilter";
import { canCorrectAccrualDate } from "../utils/accrualDateCorrection";

type CompensationRuleType = "PERCENTAGE" | "FIXED_PER_TREATMENT" | "BASE_SALARY" | "TAX_PERCENTAGE";
const ACCRUAL_SYNC_BATCH_SIZE = 6;

const compensationRuleOptions: Array<{
  type: CompensationRuleType;
  label: string;
  description: string;
  defaultValue: number;
}> = [
  {
    type: "PERCENTAGE",
    label: "Bagi hasil persentase tindakan",
    description: "Persentase komisi dari tindakan yang dikerjakan.",
    defaultValue: 30
  },
  {
    type: "FIXED_PER_TREATMENT",
    label: "Flat fee per tindakan",
    description: "Nominal tetap untuk setiap tindakan.",
    defaultValue: 50000
  },
  {
    type: "BASE_SALARY",
    label: "Gaji pokok bulanan",
    description: "Nominal default gaji pokok saat payroll dibuat.",
    defaultValue: 2500000
  },
  {
    type: "TAX_PERCENTAGE",
    label: "Potongan pajak payroll",
    description: "Persentase potongan dari penghasilan bruto pegawai.",
    defaultValue: 2.5
  }
];

export const Compensation: React.FC<{ employeePortal?: boolean }> = ({ employeePortal = false }) => {
  const {
    currentUser,
    patientRepo,
    patients,
    compRepo,
    treatmentRepo,
    doctorRepo,
    staffRepo,
    configRepo,
    branchRepo,
    accountingRepo,
    refreshData
  } = useApp();
  const { navigate } = useRouter();

  const [rules, setRules] = useState<StaffCompensationRule[]>([]);
  const [referralRates, setReferralRates] = useState<ReferralIncentiveRate[]>([]);
  const [assistantTreatmentRates, setAssistantTreatmentRates] = useState<AssistantTreatmentIncentiveRate[]>([]);
  const [accruals, setAccruals] = useState<CompensationAccrual[]>([]);
  const [incentiveAdjustments, setIncentiveAdjustments] = useState<CompensationIncentiveAdjustment[]>([]);
  const [accrualSourceTreatments, setAccrualSourceTreatments] = useState<Map<string, TreatmentJob[]>>(new Map());
  const [accrualPatientNames, setAccrualPatientNames] = useState<Map<string, string>>(new Map());
  const [doctors, setDoctors] = useState<DentalDoctor[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [services, setServices] = useState<MasterService[]>([]);
  const [branches, setBranches] = useState<DentalBranch[]>([]);
  const [doctorAssignments, setDoctorAssignments] = useState<DoctorBranchAssignment[]>([]);
  const [internshipAssignments, setInternshipAssignments] = useState<StaffInternshipAssignment[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingAccruals, setSyncingAccruals] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [accrualPeriod, setAccrualPeriod] = useState<AccrualPeriod>("MONTH");
  const [accrualPeriodDate, setAccrualPeriodDate] = useState(() => formatDateInputValue(new Date()));

  const [activeTab, setActiveTab] = useState<"RULES" | "ACCRUALS">("RULES");
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [ruleTypeFilter, setRuleTypeFilter] = useState<string>("ALL");

  // Deletion modal state (iframe safe without window.confirm)
  const [ruleToDelete, setRuleToDelete] = useState<StaffCompensationRule | null>(null);
  const [isDeletingRule, setIsDeletingRule] = useState(false);
  const [accrualToDelete, setAccrualToDelete] = useState<CompensationAccrual | null>(null);
  const [isDeletingAccrual, setIsDeletingAccrual] = useState(false);
  const [accrualToCorrect, setAccrualToCorrect] = useState<CompensationAccrual | null>(null);
  const [accrualCorrectionDate, setAccrualCorrectionDate] = useState("");
  const [accrualCorrectionReason, setAccrualCorrectionReason] = useState("");
  const [isCorrectingAccrual, setIsCorrectingAccrual] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Rule Modal state
  const [formStaffId, setFormStaffId] = useState("");
  const [selectedRuleTypes, setSelectedRuleTypes] = useState<CompensationRuleType[]>(["BASE_SALARY"]);
  const [includeReferralRate, setIncludeReferralRate] = useState(false);
  const [formValues, setFormValues] = useState<Record<CompensationRuleType, number>>({
    PERCENTAGE: 30,
    FIXED_PER_TREATMENT: 50000,
    BASE_SALARY: 2500000,
    TAX_PERCENTAGE: 2.5
  });
  const [formServiceIds, setFormServiceIds] = useState<Record<"PERCENTAGE" | "FIXED_PER_TREATMENT", string>>({
    PERCENTAGE: "",
    FIXED_PER_TREATMENT: ""
  });
  const [formBranchId, setFormBranchId] = useState("");
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingRule, setEditingRule] = useState<StaffCompensationRule | null>(null);
  const [editingReferralRate, setEditingReferralRate] = useState<ReferralIncentiveRate | null>(null);
  const [referralCustomServiceName, setReferralCustomServiceName] = useState("");
  const [referralFormAmount, setReferralFormAmount] = useState(0);
  const [referralFormIsActive, setReferralFormIsActive] = useState(true);
  const [showAssistantRateModal, setShowAssistantRateModal] = useState(false);
  const [editingAssistantRate, setEditingAssistantRate] = useState<AssistantTreatmentIncentiveRate | null>(null);
  const [assistantRateServiceId, setAssistantRateServiceId] = useState("");
  const [assistantRateAmount, setAssistantRateAmount] = useState(0);
  const [assistantRateIsActive, setAssistantRateIsActive] = useState(true);
  const [assistantRateError, setAssistantRateError] = useState("");
  const [isSavingAssistantRate, setIsSavingAssistantRate] = useState(false);

  const sharedReferralRateGroups = useMemo(() => {
    const groups = new Map<string, ReferralIncentiveRate[]>();
    for (const rate of referralRates) {
      const key = normalizeReferralServiceName(rate.serviceName);
      groups.set(key, [...(groups.get(key) || []), rate]);
    }
    return [...groups.values()].map((rates) => ({
      rates,
      amount: rates[0].amount,
      amountsMatch: rates.every((rate) => rate.amount === rates[0].amount),
      active: rates.every((rate) => rate.isActive),
      hasBothPositions: rates.some((rate) => rate.staffPosition === StaffPosition.BRANCH_ADMIN) &&
        rates.some((rate) => rate.staffPosition === StaffPosition.ASSISTANT),
      statusesMatch: rates.every((rate) => rate.isActive === rates[0].isActive)
    }));
  }, [referralRates]);

  const isAssistant = currentUser?.role === UserRole.DOCTOR_ASSISTANT;
  const isEmployeePortal = employeePortal && (
    currentUser?.role === UserRole.BRANCH_ADMIN || isAssistant
  );
  const consultationServiceIds = new Set(
    services.filter((service) => service.code === "CONSULTATION").map((service) => service.id)
  );
  const consultationServiceNames = new Set(
    services
      .filter((service) => service.code === "CONSULTATION")
      .map((service) => normalizeReferralServiceName(service.name))
  );
  const selectedCompensationStaff = staffList.find((staff) => staff.id === formStaffId);
  const selectedStaffIsAssistantOrBranchAdmin =
    selectedCompensationStaff?.position === StaffPosition.ASSISTANT ||
    selectedCompensationStaff?.position === StaffPosition.BRANCH_ADMIN;
  const ruleFormServices = selectedStaffIsAssistantOrBranchAdmin
    ? services.filter((service) => service.code !== "CONSULTATION")
    : services;

  const periodAccruals = useMemo(
    () => filterAccrualsByPeriod(accruals, accrualPeriod, accrualPeriodDate),
    [accrualPeriod, accrualPeriodDate, accruals]
  );

  const loadData = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const employeeStaffId = isEmployeePortal ? (currentUser?.staffId || currentUser?.id) : undefined;
      if (isEmployeePortal && !employeeStaffId) {
        throw new Error("Akun pegawai belum terhubung dengan data staf.");
      }
      const [rList, aList, dList, sList, srvList, bList, jList, assignmentList, internshipAssignmentList, referralRateList, assistantTreatmentRateList, adjustmentList] = await Promise.all([
        isEmployeePortal ? Promise.resolve([]) : compRepo.getCompensationRules(),
        compRepo.getCompensationAccruals(employeeStaffId),
        isEmployeePortal ? Promise.resolve([]) : doctorRepo.getDoctors(),
        isEmployeePortal ? Promise.resolve([]) : staffRepo.getStaff(),
        isEmployeePortal ? Promise.resolve([]) : configRepo.getServices(),
        isEmployeePortal ? Promise.resolve([]) : branchRepo.getBranches(),
        isEmployeePortal
          ? Promise.resolve([])
          : accountingRepo.getJournals(
            currentUser?.role === UserRole.BRANCH_ADMIN && currentUser.branchId
              ? { branchId: currentUser.branchId }
              : undefined
          ),
        isEmployeePortal ? Promise.resolve([]) : doctorRepo.getDoctorBranchAssignments(),
        isEmployeePortal
          ? Promise.resolve([])
          : staffRepo.getInternshipAssignments(undefined, currentUser?.role, currentUser?.branchId),
        currentUser?.role === UserRole.SUPER_ADMIN
          ? compRepo.getReferralIncentiveRates()
          : Promise.resolve([]),
        currentUser?.role === UserRole.SUPER_ADMIN
          ? compRepo.getAssistantTreatmentIncentiveRates()
          : Promise.resolve([]),
        currentUser?.role === UserRole.SUPER_ADMIN
          ? compRepo.getIncentiveAdjustments()
          : Promise.resolve([])
      ]);

      let filteredAccruals = aList;
      if (isEmployeePortal && employeeStaffId) {
        filteredAccruals = aList.filter(
          (a) => a.staffId === employeeStaffId || a.staffId === currentUser?.id || a.staffId === currentUser?.staffId
        );
      }

      const sourceTreatmentIds = new Set<string>();
      const legacyReferralVisitIds = new Set<string>();
      for (const accrual of filteredAccruals) {
        if (accrual.sourceId.startsWith("referral:visit:")) {
          const referralSource = accrual.sourceId.match(/^referral:visit:([^:]+)(?::treatment:([^:]+))?$/);
          if (referralSource?.[2]) sourceTreatmentIds.add(referralSource[2]);
          else if (referralSource?.[1]) legacyReferralVisitIds.add(referralSource[1]);
        } else {
          sourceTreatmentIds.add(accrual.sourceId);
        }
      }
      const [sourceTreatments, legacyVisitTreatments] = await Promise.all([
        Promise.all([...sourceTreatmentIds].map((id) => treatmentRepo.getTreatmentJobById(id))),
        Promise.all([...legacyReferralVisitIds].map((id) => treatmentRepo.getTreatmentsByVisit(id)))
      ]);
      const treatmentsById = new Map(
        sourceTreatments.filter((treatment): treatment is TreatmentJob => Boolean(treatment))
          .map((treatment) => [treatment.id, treatment])
      );
      const treatmentsByVisitId = new Map(
        [...legacyReferralVisitIds].map((visitId, index) => [visitId, legacyVisitTreatments[index]])
      );
      const sourceTreatmentMap = new Map<string, TreatmentJob[]>();
      for (const accrual of filteredAccruals) {
        if (accrual.sourceId.startsWith("referral:visit:")) {
          const referralSource = accrual.sourceId.match(/^referral:visit:([^:]+)(?::treatment:([^:]+))?$/);
          if (referralSource?.[2]) {
            const treatment = treatmentsById.get(referralSource[2]);
            sourceTreatmentMap.set(accrual.sourceId, treatment ? [treatment] : []);
          } else if (referralSource?.[1]) {
            sourceTreatmentMap.set(accrual.sourceId, treatmentsByVisitId.get(referralSource[1]) || []);
          }
        } else {
          const treatment = treatmentsById.get(accrual.sourceId);
          sourceTreatmentMap.set(accrual.sourceId, treatment ? [treatment] : []);
        }
      }
      const patientIds = new Set(
        [...sourceTreatmentMap.values()].flatMap((treatments) => treatments.map((treatment) => treatment.patientId))
      );
      let patientProfiles = patients;
      if ([...patientIds].some((patientId) => !patientProfiles.some((patient) => patient.id === patientId))) {
        patientProfiles = await patientRepo.getPatients(currentUser?.role, currentUser?.branchId);
      }
      const patientNameMap = new Map(
        patientProfiles.map((patient) => [patient.id, patient.fullName || patient.name])
      );

      setRules(rList);
      setReferralRates(referralRateList);
      setAssistantTreatmentRates(assistantTreatmentRateList);
      setAccruals(filteredAccruals);
      setIncentiveAdjustments(adjustmentList);
      setAccrualSourceTreatments(sourceTreatmentMap);
      setAccrualPatientNames(patientNameMap);
      setDoctors(dList);
      setStaffList(sList);
      setServices(srvList);
      setBranches(bList);
      setDoctorAssignments(assignmentList);
      setInternshipAssignments(internshipAssignmentList);
      setJournals(jList);
    } catch (err) {
      console.error("Error loading compensation data:", err);
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat data kompensasi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === UserRole.BRANCH_ADMIN && currentUser.branchId) {
      setSelectedBranchId(currentUser.branchId);
    } else if (!selectedBranchId && branches.length > 0) {
      setSelectedBranchId(branches[0].id);
    } else if (selectedBranchId && branches.length > 0 && !branches.some((branch) => branch.id === selectedBranchId)) {
      setSelectedBranchId(branches[0].id);
    }
  }, [currentUser, branches, selectedBranchId]);

  useEffect(() => {
    if (isEmployeePortal) {
      setActiveTab("ACCRUALS");
    }
    loadData();
  }, [currentUser, isEmployeePortal]);

  const getCompensationJournal = (accrualId: string) => {
    return journals.find(
      (j) => j.sourceType === JournalSourceType.COMPENSATION && j.sourceId === accrualId
    );
  };

  const getBranchName = (branchId?: string | null) => {
    if (!branchId) return "";
    const b = branches.find((branch) => branch.id === branchId);
    return b ? b.name : branchId;
  };

  const getServiceName = (serviceId?: string | null) => {
    if (!serviceId) return "Semua Layanan (Global)";
    const s = services.find((srv) => srv.id === serviceId);
    return s ? s.name : serviceId;
  };

  const getStaffInfo = (staffId: string) => {
    // Check in staff
    const s = staffList.find((st) => st.id === staffId || st.userAccountId === staffId);
    if (s) {
      return {
        name: s.fullName,
        code: s.employeeCode,
        role: s.position,
        branch: getBranchName(s.branchId),
        isDoctor: s.position === StaffPosition.DOCTOR
      };
    }
    // Check in doctors
    const d = doctors.find((doc) => doc.id === staffId || doc.staffId === staffId);
    if (d) {
      return {
        name: d.name,
        code: d.doctorCode || d.id,
        role: "Dokter Gigi",
        branch: getBranchName(d.assignedBranchId),
        isDoctor: true
      };
    }
    // Fallback
    if (staffId === "assistant-clary") {
      return {
        name: "Claryssa",
        code: "EMP-201",
        role: StaffPosition.ASSISTANT,
        branch: "Gebang",
        isDoctor: false
      };
    }
    return {
      name: staffId,
      code: staffId,
      role: "Staff",
      branch: "",
      isDoctor: false
    };
  };

  // Filtered staff for creation based on current role
  const availableStaff = useMemo(() => {
    const branchId = currentUser?.role === UserRole.BRANCH_ADMIN
      ? currentUser.branchId
      : selectedBranchId;
    const filteredStaff = staffList.filter((staff) =>
      !branchId ||
      staff.branchId === branchId ||
      internshipAssignments.some((assignment) =>
        assignment.staffId === staff.id && assignment.branchId === branchId
      )
    );
    const doctorsAssignedToBranch = new Set(
      doctorAssignments
        .filter((assignment) =>
          (!branchId || assignment.branchId === branchId) &&
          assignment.active
        )
        .map((assignment) => assignment.doctorId)
    );
    const filteredDoctors = doctors.filter((doctor) =>
      !branchId ||
      doctor.assignedBranchId === branchId ||
      doctorsAssignedToBranch.has(doctor.id)
    );

    return {
      branchAdmins: filteredStaff.filter((s) => s.position === StaffPosition.BRANCH_ADMIN),
      assistants: filteredStaff.filter((s) => s.position === StaffPosition.ASSISTANT),
      officeBoys: filteredStaff.filter((s) => s.position === StaffPosition.OB),
      otherStaff: filteredStaff.filter((s) => s.position === StaffPosition.OTHER),
      doctors: filteredDoctors
    };
  }, [staffList, doctors, currentUser, doctorAssignments, internshipAssignments, selectedBranchId]);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const referralServiceName = referralCustomServiceName.trim() || null;
    if (
      (selectedRuleTypes.length === 0 && !includeReferralRate) ||
      (selectedRuleTypes.length > 0 && (!formStaffId || (!formBranchId && !editingRule))) ||
      selectedRuleTypes.some((type) =>
        formValues[type] < 0 ||
        (type !== "TAX_PERCENTAGE" && formValues[type] === 0) ||
        ((type === "TAX_PERCENTAGE" || type === "PERCENTAGE") && formValues[type] > 100)
      ) ||
      (includeReferralRate && (!Number.isFinite(referralFormAmount) || referralFormAmount <= 0)) ||
      (includeReferralRate && referralServiceName && referralServiceName.length > 120)
    ) {
      setFormError("Mohon lengkapi semua field dengan benar");
      return;
    }
    if (
      selectedStaffIsAssistantOrBranchAdmin &&
      selectedRuleTypes.some((type) =>
        (type === "PERCENTAGE" || type === "FIXED_PER_TREATMENT") &&
        consultationServiceIds.has(formServiceIds[type])
      )
    ) {
      setFormError("Konsultasi tidak dapat diatur sebagai tindakan insentif asisten/admin.");
      return;
    }

    setIsSubmitting(true);
    setFormError("");
    const createdTypes: CompensationRuleType[] = [];
    let referralRateSaved = false;
    try {
      if (editingRule) {
        const type = editingRule.ruleTypeSnapshot as CompensationRuleType;
        const option = compensationRuleOptions.find((item) => item.type === type);
        const serviceId = type === "PERCENTAGE" || type === "FIXED_PER_TREATMENT"
          ? formServiceIds[type] || null
          : null;
        const serviceName = serviceId
          ? services.find((service) => service.id === serviceId)?.name
          : null;
        await compRepo.updateCompensationRule(editingRule.id, {
          name: `${option?.label || "Aturan kompensasi"}${serviceName ? ` - ${serviceName}` : ""}`,
          ruleTypeSnapshot: type,
          valueSnapshot: Number(formValues[type]),
          serviceId
        });
      } else {
        for (const type of selectedRuleTypes) {
          const option = compensationRuleOptions.find((item) => item.type === type);
          const serviceId = type === "PERCENTAGE" || type === "FIXED_PER_TREATMENT"
            ? formServiceIds[type] || null
            : null;
          const serviceName = serviceId
            ? services.find((service) => service.id === serviceId)?.name
            : null;
          await compRepo.createCompensationRule({
            staffId: formStaffId,
            name: `${option?.label || "Aturan kompensasi"}${serviceName ? ` - ${serviceName}` : ""}`,
            ruleTypeSnapshot: type,
            valueSnapshot: Number(formValues[type]),
            serviceId,
            branchId: formBranchId,
            isActive: true
          });
          createdTypes.push(type);
        }
      }
      if (includeReferralRate && !editingRule) {
        if (currentUser?.role !== UserRole.SUPER_ADMIN) {
          throw new Error("Hanya Super Admin yang dapat mengatur tarif insentif referral.");
        }
        await compRepo.saveReferralIncentiveRate({
          id: editingReferralRate?.id,
          staffPosition: StaffPosition.BRANCH_ADMIN,
          serviceName: referralServiceName,
          amount: Math.round(referralFormAmount),
          isActive: referralFormIsActive
        }, currentUser.role);
        referralRateSaved = true;
      }
      setShowRuleModal(false);
      setEditingRule(null);
      setEditingReferralRate(null);
      await loadData();
      setFeedbackMessage(editingRule
        ? "Aturan kompensasi berhasil diperbarui."
        : "Aturan kompensasi berhasil disimpan.");
    } catch (err: any) {
      if (createdTypes.length > 0 || referralRateSaved) {
        const remainingTypes = selectedRuleTypes.filter((type) => !createdTypes.includes(type));
        setSelectedRuleTypes(remainingTypes);
        if (referralRateSaved) setIncludeReferralRate(false);
        await loadData();
        setFormError(
          `${createdTypes.length + (referralRateSaved ? 1 : 0)} komponen berhasil disimpan. Komponen lainnya gagal: ${err.message || "Gagal membuat aturan kompensasi"}. Silakan periksa daftar aturan sebelum mencoba lagi.`
        );
      } else {
        setFormError(err.message || "Gagal membuat aturan kompensasi");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditRule = (rule: StaffCompensationRule) => {
    const type = rule.ruleTypeSnapshot as CompensationRuleType;
    setEditingRule(rule);
    setEditingReferralRate(null);
    setFormStaffId(rule.staffId);
    setSelectedRuleTypes([type]);
    setIncludeReferralRate(false);
    setFormValues((current) => ({ ...current, [type]: rule.valueSnapshot }));
    setFormServiceIds({
      PERCENTAGE: type === "PERCENTAGE" ? rule.serviceId || "" : "",
      FIXED_PER_TREATMENT: type === "FIXED_PER_TREATMENT" ? rule.serviceId || "" : ""
    });
    setFormBranchId(rule.branchId || "");
    setFormError("");
    setShowRuleModal(true);
  };

  const handleToggleRuleStatus = async (rule: StaffCompensationRule) => {
    setErrorMessage(null);
    try {
      await compRepo.updateCompensationRule(rule.id, {
        isActive: !rule.isActive
      });
      await loadData();
      setFeedbackMessage(`Status aturan "${rule.name}" berhasil diubah menjadi ${!rule.isActive ? "Aktif" : "Nonaktif"}.`);
    } catch (err: any) {
      setErrorMessage(err.message || "Gagal mengubah status aturan");
    }
  };

  const handleConfirmDeleteRule = async () => {
    if (!ruleToDelete) return;
    setIsDeletingRule(true);
    setErrorMessage(null);
    try {
      const deleted = await compRepo.deleteCompensationRule(ruleToDelete.id, currentUser?.role);
      if (!deleted) throw new Error("Aturan kompensasi tidak ditemukan atau sudah dihapus.");
      setRules((prev) => prev.filter((r) => r.id !== ruleToDelete.id));
      setFeedbackMessage(`Aturan kompensasi "${ruleToDelete.name}" berhasil dihapus dari database.`);
      setRuleToDelete(null);
      await loadData();
      if (typeof refreshData === "function") await refreshData();
    } catch (err: any) {
      setErrorMessage(err.message || "Gagal menghapus aturan kompensasi");
    } finally {
      setIsDeletingRule(false);
    }
  };

  const handleConfirmDeleteAccrual = async () => {
    if (!accrualToDelete) return;
    setIsDeletingAccrual(true);
    setErrorMessage(null);
    try {
      const deleted = await compRepo.deleteAccrual(accrualToDelete.id, currentUser?.role);
      if (!deleted) throw new Error("Akrual kompensasi tidak ditemukan atau sudah dihapus.");
      setAccruals((prev) => prev.filter((a) => a.id !== accrualToDelete.id));
      setFeedbackMessage("Akrual kompensasi berhasil dihapus.");
      setAccrualToDelete(null);
      await loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Gagal menghapus akrual kompensasi");
    } finally {
      setIsDeletingAccrual(false);
    }
  };

  const handleCorrectAccrualDate = async () => {
    if (!accrualToCorrect || currentUser?.role !== UserRole.SUPER_ADMIN) return;
    setIsCorrectingAccrual(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const corrected = await compRepo.correctAccrualDate(
        accrualToCorrect.id,
        accrualCorrectionDate,
        accrualCorrectionReason,
        currentUser.role
      );
      setAccruals((current) => current.map((item) => item.id === corrected.id ? corrected : item));
      setFeedbackMessage("Periode akrual berhasil dikoreksi dan alasannya tercatat di audit.");
      setAccrualToCorrect(null);
      setAccrualCorrectionReason("");
      await loadData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal mengoreksi periode akrual.");
    } finally {
      setIsCorrectingAccrual(false);
    }
  };

  const handleSyncCompletedTreatmentAccruals = async () => {
    if (currentUser?.role !== UserRole.SUPER_ADMIN || syncingAccruals) return;
    const syncRange = getAccrualPeriodUtcRange(accrualPeriod, accrualPeriodDate);
    if (!syncRange) {
      setErrorMessage("Pilih periode akrual yang valid untuk sinkronisasi.");
      return;
    }
    setSyncingAccruals(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const completedTreatments = await treatmentRepo.listTreatmentsWithPaidInvoicesInPeriod(
        syncRange.startInclusive,
        syncRange.endExclusive
      );
      const createdAccruals: CompensationAccrual[] = [];
      const failures: string[] = [];
      setSyncProgress({ completed: 0, total: completedTreatments.length });
      for (let offset = 0; offset < completedTreatments.length; offset += ACCRUAL_SYNC_BATCH_SIZE) {
        const batch = completedTreatments.slice(offset, offset + ACCRUAL_SYNC_BATCH_SIZE);
        const results = await Promise.all(batch.map(async (treatment) => {
          try {
            return { accruals: await compRepo.calculateAndAccrueForTreatment(treatment.id), failure: null };
          } catch (err) {
            return {
              accruals: [],
              failure: `${treatment.id}: ${err instanceof Error ? err.message : "kesalahan tidak diketahui"}`
            };
          }
        }));
        for (const result of results) {
          createdAccruals.push(...result.accruals);
          if (result.failure) failures.push(result.failure);
        }
        setSyncProgress({
          completed: Math.min(offset + batch.length, completedTreatments.length),
          total: completedTreatments.length
        });
      }

      const treatmentsById = new Map(completedTreatments.map((treatment) => [treatment.id, treatment]));
      const treatmentsByVisitId = new Map<string, TreatmentJob[]>();
      completedTreatments.forEach((treatment) => {
        treatmentsByVisitId.set(treatment.visitId, [
          ...(treatmentsByVisitId.get(treatment.visitId) || []),
          treatment
        ]);
      });
      const reconciledAccruals = [...new Map(
        createdAccruals.map((accrual) => [accrual.id, accrual])
      ).values()];
      const newAccruals = reconciledAccruals.filter((accrual) =>
        !accruals.some((item) => item.id === accrual.id)
      );
      setAccruals((current) => {
        const reconciledById = new Map(reconciledAccruals.map((accrual) => [accrual.id, accrual]));
        const existingIds = new Set(current.map((item) => item.id));
        return [
          ...newAccruals.filter((item) => !existingIds.has(item.id)),
          ...current.map((item) => reconciledById.get(item.id) || item)
        ];
      });
      setAccrualSourceTreatments((current) => {
        const next = new Map(current);
        reconciledAccruals.forEach((accrual) => {
          const previousSourceId = accruals.find((item) => item.id === accrual.id)?.sourceId;
          if (previousSourceId && previousSourceId !== accrual.sourceId) {
            next.delete(previousSourceId);
          }
          const referralSource = accrual.sourceId.match(/^referral:visit:([^:]+)(?::treatment:([^:]+))?$/);
          const treatment = referralSource?.[2]
            ? treatmentsById.get(referralSource[2])
            : referralSource?.[1]
              ? treatmentsByVisitId.get(referralSource[1]) || []
              : treatmentsById.get(accrual.sourceId);
          next.set(accrual.sourceId, Array.isArray(treatment) ? treatment : treatment ? [treatment] : []);
        });
        return next;
      });
      setAccrualPatientNames((current) => {
        const next = new Map(current);
        completedTreatments.forEach((treatment) => {
          const patient = patients.find((item) => item.id === treatment.patientId);
          if (patient) next.set(patient.id, patient.fullName || patient.name);
        });
        return next;
      });
      setFeedbackMessage(
        reconciledAccruals.length > 0
          ? `${reconciledAccruals.length} akrual kompensasi baru atau diperbarui dari ${completedTreatments.length} tindakan dengan invoice lunas pada periode yang dipilih.`
          : `Tidak ada akrual baru atau perubahan dari ${completedTreatments.length} tindakan selesai dengan invoice lunas pada periode yang dipilih. Pastikan aturan kompensasi aktif dan tanggal berlakunya sesuai.`
      );
      if (failures.length > 0) {
        setErrorMessage(`${failures.length} tindakan gagal disinkronkan. Contoh: ${failures[0]}`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Gagal menyinkronkan akrual tindakan selesai.");
    } finally {
      setSyncingAccruals(false);
      setSyncProgress(null);
    }
  };

  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      if (selectedBranchId && r.branchId !== selectedBranchId) return false;
      if (ruleTypeFilter !== "ALL" && r.ruleTypeSnapshot !== ruleTypeFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const staffInfo = getStaffInfo(r.staffId);
        const matchesName = r.name.toLowerCase().includes(q);
        const matchesStaff = staffInfo.name.toLowerCase().includes(q) || staffInfo.code.toLowerCase().includes(q);
        const matchesService = getServiceName(r.serviceId).toLowerCase().includes(q);
        return matchesName || matchesStaff || matchesService;
      }
      return true;
    });
  }, [rules, ruleTypeFilter, searchQuery, staffList, doctors, services, selectedBranchId]);

  const getBranchStaffCount = (branchId: string) => {
    const staffIds = new Set(
      staffList
        .filter((staff) => staff.branchId === branchId && staff.active)
        .map((staff) => staff.id)
    );
    doctors.forEach((doctor) => {
      const hasAssignment = doctorAssignments.some(
        (assignment) => assignment.doctorId === doctor.id && assignment.branchId === branchId && assignment.active
      );
      if (doctor.active && doctor.isActive && (doctor.assignedBranchId === branchId || hasAssignment)) {
        staffIds.add(doctor.staffId || doctor.id);
      }
    });
    return staffIds.size;
  };

  const visibleBranches = branches.filter((branch) =>
    currentUser?.role !== UserRole.BRANCH_ADMIN || branch.id === currentUser.branchId
  );

  const totalAccruedAmount = accruals.reduce((sum, a) => sum + a.amount, 0);
  const openReferralRateModal = (rate?: ReferralIncentiveRate) => {
    setEditingReferralRate(rate || null);
    setSelectedRuleTypes([]);
    setIncludeReferralRate(true);
    setFormStaffId("");
    setFormBranchId(selectedBranchId);
    setReferralCustomServiceName(rate?.serviceName || "");
    setReferralFormAmount(rate?.amount ?? 0);
    setReferralFormIsActive(rate?.isActive ?? true);
    setFormError("");
    setShowRuleModal(true);
  };

  const openAssistantRateModal = (rate?: AssistantTreatmentIncentiveRate) => {
    setEditingAssistantRate(rate || null);
    setAssistantRateServiceId(rate?.serviceId || "");
    setAssistantRateAmount(rate?.amount || 0);
    setAssistantRateIsActive(rate?.isActive ?? true);
    setAssistantRateError("");
    setShowAssistantRateModal(true);
  };

  const handleSaveAssistantRate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!assistantRateServiceId || !Number.isSafeInteger(assistantRateAmount) || assistantRateAmount <= 0) {
      setAssistantRateError("Pilih tindakan dan isi nominal insentif berupa Rupiah bulat lebih besar dari nol.");
      return;
    }
    if (currentUser?.role !== UserRole.SUPER_ADMIN) {
      setAssistantRateError("Hanya Super Admin yang dapat mengatur insentif tindakan bersama untuk asisten.");
      return;
    }
    setIsSavingAssistantRate(true);
    try {
      await compRepo.saveAssistantTreatmentIncentiveRate({
        id: editingAssistantRate?.id,
        serviceId: assistantRateServiceId,
        amount: assistantRateAmount,
        isActive: assistantRateIsActive
      }, currentUser.role);
      setShowAssistantRateModal(false);
      setEditingAssistantRate(null);
      await loadData();
      setFeedbackMessage("Tarif insentif tindakan bersama untuk asisten berhasil disimpan.");
    } catch (err) {
      setAssistantRateError(err instanceof Error ? err.message : "Gagal menyimpan tarif insentif tindakan asisten.");
    } finally {
      setIsSavingAssistantRate(false);
    }
  };

  return (
    <div className="space-y-6" id="compensation-page">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Award className="w-6 h-6 text-emerald-600" />
            {isEmployeePortal ? "Insentif Saya" : "Pengaturan Penggajian per Cabang"}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isEmployeePortal
              ? "Rincian insentif dan komisi yang tercatat untuk akun Anda."
              : "Pilih cabang untuk mengatur gaji pokok, sharing dokter, serta insentif admin cabang dan asisten. Setiap cabang menerbitkan slip payrollnya sendiri."}
          </p>
        </div>

        {(currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN) && (
          <button
            onClick={() => {
              const defaultStaff = availableDoctorsFirst();
              setFormStaffId(defaultStaff);
              setSelectedRuleTypes(["BASE_SALARY"]);
              setEditingRule(null);
              setIncludeReferralRate(false);
              setEditingReferralRate(null);
              setFormValues({
                PERCENTAGE: 30,
                FIXED_PER_TREATMENT: 50000,
                BASE_SALARY: 2500000,
                TAX_PERCENTAGE: 2.5
              });
              setFormServiceIds({ PERCENTAGE: "", FIXED_PER_TREATMENT: "" });
              setFormBranchId(currentUser?.role === UserRole.BRANCH_ADMIN ? currentUser.branchId || "" : selectedBranchId);
              setReferralCustomServiceName("");
              setReferralFormAmount(0);
              setReferralFormIsActive(true);
              setFormError("");
              setShowRuleModal(true);
            }}
            className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Aturan Penggajian
          </button>
        )}
      </div>

      {/* Feedback & Error Banners */}
      {feedbackMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackMessage}</span>
          </div>
          <button
            onClick={() => setFeedbackMessage(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold ml-3 text-xs"
          >
            ✕
          </button>
        </div>
      )}
      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-700 hover:text-rose-900 font-bold ml-3 text-xs"
          >
            ✕
          </button>
        </div>
      )}

      {!isEmployeePortal && (
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Kebijakan Penggajian Cabang</h2>
            <p className="mt-1 text-xs text-slate-500">
              Pilih cabang untuk melihat dan mengatur aturan gaji seluruh karyawan yang bekerja di cabang tersebut.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleBranches.map((branch) => {
              const activeRuleCount = rules.filter(
                (rule) => rule.branchId === branch.id && rule.isActive
              ).length;
              const staffCount = getBranchStaffCount(branch.id);
              const isSelected = selectedBranchId === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => setSelectedBranchId(branch.id)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    isSelected
                      ? "border-emerald-500 bg-emerald-50/70 shadow-sm ring-1 ring-emerald-200"
                      : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{branch.name}</div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        Pengaturan payroll khusus cabang
                      </div>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                      isSelected ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                    }`}>
                      {isSelected ? "Dipilih" : "Pilih cabang"}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-5 border-t border-slate-200/70 pt-3">
                    <div>
                      <div className="text-base font-bold text-slate-900">{staffCount}</div>
                      <div className="text-[10px] text-slate-500">dokter & staf</div>
                    </div>
                    <div>
                      <div className="text-base font-bold text-emerald-700">{activeRuleCount}</div>
                      <div className="text-[10px] text-slate-500">aturan aktif</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {!isEmployeePortal && (
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Aturan Kompensasi Aktif</div>
              <div className="text-base font-bold text-slate-900 mt-0.5">
                {rules.filter((r) => r.isActive).length} Skema Terdaftar
              </div>
            </div>
          </div>
        )}

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              {isEmployeePortal ? "Total Transaksi Insentif" : "Total Akrual Tercatat"}
            </div>
            <div className="text-base font-bold text-teal-700 mt-0.5">
              {accruals.length} Transaksi Tindakan
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              {isEmployeePortal ? "Akumulasi Insentif Saya" : "Akumulasi Nilai Komisi"}
            </div>
            <div className="text-base font-bold text-blue-700 mt-0.5">
              Rp {totalAccruedAmount.toLocaleString("id-ID")}
            </div>
          </div>
        </div>
      </div>

      {/* Tab Selector */}
      {!isEmployeePortal && (
        <div className="flex border-b border-slate-200">
          <button
            onClick={() => setActiveTab("RULES")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition-colors ${
              activeTab === "RULES"
                ? "border-emerald-600 text-emerald-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Master Aturan Kompensasi & Gaji Pokok ({rules.length})
          </button>
          <button
            onClick={() => setActiveTab("ACCRUALS")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition-colors ${
              activeTab === "ACCRUALS"
                ? "border-emerald-600 text-emerald-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Log Akrual Tindakan Selesai ({accruals.length})
          </button>
        </div>
      )}

      {/* Tab: RULES */}
      {activeTab === "RULES" && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Cari skema, nama staff, kode karyawan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs text-slate-500 font-medium">Tipe:</span>
              <select
                value={ruleTypeFilter}
                onChange={(e) => setRuleTypeFilter(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="ALL">Semua Tipe Aturan</option>
                <option value="BASE_SALARY">Gaji Pokok (Base Salary)</option>
                <option value="PERCENTAGE">Persentase (%)</option>
                <option value="FIXED_PER_TREATMENT">Flat Fee (Rp)</option>
                <option value="TAX_PERCENTAGE">Pajak Payroll (%)</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Nama Skema / Aturan</th>
                  <th className="py-3 px-4">Karyawan / Dokter Penerima</th>
                  <th className="py-3 px-4">Cakupan Layanan</th>
                  <th className="py-3 px-4">Tipe Aturan</th>
                  <th className="py-3 px-4 text-right">Nilai / Nominal</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  {(currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN) && (
                    <th className="py-3 px-4 text-center">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN ? 7 : 6} className="py-8 text-center text-slate-400">
                      Memuat data aturan kompensasi...
                    </td>
                  </tr>
                ) : filteredRules.length === 0 ? (
                  <tr>
                    <td colSpan={currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN ? 7 : 6} className="py-8 text-center text-slate-400">
                      {rules.length === 0
                        ? "Belum ada aturan kompensasi. Tambahkan skema untuk mulai menghitung fee dokter dan staf."
                        : "Tidak ada aturan kompensasi yang sesuai filter."}
                    </td>
                  </tr>
                ) : (
                  filteredRules.map((r) => {
                    const info = getStaffInfo(r.staffId);
                    const canManageRule =
                      currentUser?.role === UserRole.SUPER_ADMIN ||
                      (currentUser?.role === UserRole.BRANCH_ADMIN && r.branchId === currentUser.branchId);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-slate-900">
                          <div>{r.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">{r.id}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                            {info.isDoctor ? (
                              <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
                            ) : (
                              <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            {info.name}
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span className="font-mono bg-slate-100 px-1.5 py-0.2 rounded text-[10px]">
                              {info.code}
                            </span>
                            <span>{info.role}</span>
                            {(getBranchName(r.branchId) || info.branch) && (
                              <span className="text-slate-400">• {getBranchName(r.branchId) || info.branch}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {r.ruleTypeSnapshot === "TAX_PERCENTAGE" ? (
                            <span className="text-slate-500 text-[11px] italic">Seluruh penghasilan bruto</span>
                          ) : r.serviceId ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] border border-emerald-100">
                              <Tag className="w-3 h-3" />
                              {getServiceName(r.serviceId)}
                            </span>
                          ) : (
                            <span className="text-slate-500 text-[11px] italic">
                              Global (Semua Layanan)
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {r.ruleTypeSnapshot === "BASE_SALARY" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded text-[11px] border border-indigo-100">
                              Gaji Pokok (Base Salary)
                            </span>
                          ) : r.ruleTypeSnapshot === "TAX_PERCENTAGE" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded text-[11px] border border-rose-100">
                              Potongan Pajak Payroll
                            </span>
                          ) : r.ruleTypeSnapshot === "PERCENTAGE" ? (
                            <span className="inline-flex items-center gap-1 font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded text-[11px]">
                              Bagi Hasil Persentase
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                              Fee Flat per Tindakan
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold">
                          {r.ruleTypeSnapshot === "PERCENTAGE" || r.ruleTypeSnapshot === "TAX_PERCENTAGE" ? (
                            <span className="text-teal-700 font-mono text-sm">{r.valueSnapshot}%</span>
                          ) : r.ruleTypeSnapshot === "BASE_SALARY" ? (
                            <span className="text-indigo-800 font-mono text-sm">
                              Rp {r.valueSnapshot.toLocaleString("id-ID")} /bln
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-mono text-sm">
                              Rp {r.valueSnapshot.toLocaleString("id-ID")}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                              r.isActive
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {r.isActive ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                        {(currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN) && (
                          <td className="py-3.5 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {canManageRule && (
                                <button
                                  onClick={() => handleEditRule(r)}
                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                                  title="Edit Aturan Kompensasi"
                                  aria-label={`Edit aturan kompensasi ${r.name}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canManageRule && (
                                <button
                                  onClick={() => handleToggleRuleStatus(r)}
                                  className="text-slate-400 hover:text-slate-700 text-[11px] font-medium"
                                  title={r.isActive ? "Nonaktifkan aturan" : "Aktifkan aturan"}
                                >
                                  {r.isActive ? (
                                    <ToggleRight className="w-5 h-5 text-emerald-600 inline" />
                                  ) : (
                                    <ToggleLeft className="w-5 h-5 text-slate-400 inline" />
                                  )}
                                </button>
                              )}
                              {currentUser?.role === UserRole.SUPER_ADMIN && (
                                <button
                                  onClick={() => setRuleToDelete(r)}
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                  title="Hapus Aturan Kompensasi"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {currentUser?.role === UserRole.SUPER_ADMIN && (
            <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Tarif Referral Admin & Asisten</h2>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Admin atau asisten yang dipilih sebagai referral menerima satu tarif insentif tertinggi dari semua tindakan pada kunjungan setelah seluruh tindakan selesai dan invoice lunas. Nilai ini mengikuti tarif di bawah, bukan nominal tagihan pasien.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openReferralRateModal()}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-semibold text-white hover:bg-emerald-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tarif Referral
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Jenis penerima</th>
                      <th className="px-4 py-3">Tindakan</th>
                      <th className="px-4 py-3 text-right">Tarif insentif tindakan</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {sharedReferralRateGroups.map(({ rates, amount, amountsMatch, active, hasBothPositions, statusesMatch }) => (
                      <tr key={normalizeReferralServiceName(rates[0].serviceName)}>
                        <td className="px-4 py-3 font-semibold">Admin & Asisten</td>
                        <td className="px-4 py-3">{rates[0].serviceName || "Tarif dasar — tindakan lain"}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">
                          {amountsMatch ? `Rp ${amount.toLocaleString("id-ID")}` : "Nominal belum seragam"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                            amountsMatch && hasBothPositions && statusesMatch && active
                              ? "bg-emerald-50 text-emerald-700"
                              : amountsMatch && hasBothPositions && statusesMatch
                              ? "bg-slate-100 text-slate-500"
                              : "bg-amber-50 text-amber-700"
                          }`}>
                            {amountsMatch && hasBothPositions && statusesMatch
                              ? active ? "Aktif" : "Nonaktif"
                              : "Perlu disamakan"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => openReferralRateModal(rates[0])}
                            disabled={consultationServiceNames.has(normalizeReferralServiceName(rates[0].serviceName))}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {consultationServiceNames.has(normalizeReferralServiceName(rates[0].serviceName))
                              ? "Dinonaktifkan"
                              : "Ubah"}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {referralRates.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          Belum ada tarif referral. Tambahkan tarif melalui jendela aturan kompensasi.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {currentUser?.role === UserRole.SUPER_ADMIN && (
            <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Master Insentif Tindakan Asisten</h2>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Asisten PIC menerima satu tarif flat tertinggi dari semua tindakan pada kunjungan setelah seluruh tindakan selesai dan invoice lunas. Nilai mengikuti tarif di bawah, bukan nominal tagihan pasien; aturan personal yang aktif tetap menjadi prioritas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAssistantRateModal()}
                  disabled={services
                    .filter((service) => service.code !== "CONSULTATION")
                    .every((service) => assistantTreatmentRates.some((rate) => rate.serviceId === service.id))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tarif Tindakan
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Tindakan</th>
                      <th className="px-4 py-3 text-right">Tarif insentif tindakan</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {assistantTreatmentRates.map((rate) => (
                      <tr key={rate.id}>
                        <td className="px-4 py-3 font-medium">
                          {services.find((service) => service.id === rate.serviceId)?.name || "Layanan tidak ditemukan"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">
                          Rp {rate.amount.toLocaleString("id-ID")}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                            rate.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}>
                            {rate.isActive ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => openAssistantRateModal(rate)}
                            disabled={consultationServiceIds.has(rate.serviceId)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {consultationServiceIds.has(rate.serviceId) ? "Dinonaktifkan" : "Ubah"}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {assistantTreatmentRates.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                          Belum ada tarif insentif tindakan asisten.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Tab: ACCRUALS */}
      {activeTab === "ACCRUALS" && (
        <>
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
          {currentUser?.role === UserRole.SUPER_ADMIN && (
            <div className="flex flex-col gap-3 p-3 border-b border-slate-100 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  Sinkronisasi memeriksa tindakan selesai dengan invoice lunas pada periode yang dipilih. Jika tindakan kunjungan berubah, insentif asisten dihitung ulang; payroll DRAFT ikut diperbarui dan koreksi dicatat.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncCompletedTreatmentAccruals}
                disabled={syncingAccruals || !getAccrualPeriodUtcRange(accrualPeriod, accrualPeriodDate)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAccruals ? "animate-spin" : ""}`} />
                {syncingAccruals
                  ? syncProgress
                    ? `Sinkron ${syncProgress.completed}/${syncProgress.total}...`
                    : "Menyiapkan sinkronisasi..."
                  : "Sinkronkan Periode Dipilih"}
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3 p-3 border-b border-slate-100">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-600">
              Periode
              <select
                value={accrualPeriod}
                onChange={(event) => setAccrualPeriod(event.target.value as AccrualPeriod)}
                className="min-w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
              >
                <option value="DAY">Harian</option>
                <option value="WEEK">Mingguan (Senin–Minggu)</option>
                <option value="MONTH">Bulanan</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-600">
              {accrualPeriod === "MONTH" ? "Bulan" : accrualPeriod === "WEEK" ? "Tanggal dalam minggu" : "Tanggal"}
              <input
                type={accrualPeriod === "MONTH" ? "month" : "date"}
                value={accrualPeriod === "MONTH" ? accrualPeriodDate.slice(0, 7) : accrualPeriodDate}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value) setAccrualPeriodDate(accrualPeriod === "MONTH" ? `${value}-01` : value);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
              />
            </label>
            <span className="pb-2 text-[11px] text-slate-500">
              {periodAccruals.length} akrual pada periode ini
            </span>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Waktu Akrual</th>
                <th className="py-3 px-4">Staff Penerima</th>
                <th className="py-3 px-4">Tindakan & Tanggal</th>
                <th className="py-3 px-4 text-right">Tarif Dasar</th>
                <th className="py-3 px-4 text-right">Skema Snapshot</th>
                <th className="py-3 px-4 text-right">Akrual Komisi</th>
                <th className="py-3 px-4 text-center">{isEmployeePortal ? "Status" : "Jurnal Akuntansi"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Memuat akrual kompensasi...
                  </td>
                </tr>
              ) : accruals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {isEmployeePortal
                      ? "Belum ada insentif tercatat. Insentif referral dan flat tindakan asisten dibukukan setelah semua tindakan kunjungan selesai dan seluruh invoice aktif lunas."
                      : "Belum ada akrual kompensasi tercatat. Akrual hanya dihitung setelah tindakan selesai dan invoice LUNAS; Super Admin dapat menyinkronkan tindakan yang memenuhi syarat."}
                  </td>
                </tr>
              ) : periodAccruals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Tidak ada akrual pada periode yang dipilih.
                  </td>
                </tr>
              ) : (
                periodAccruals.map((a) => {
                  const jrn = getCompensationJournal(a.id);
                  const sourceTreatments = accrualSourceTreatments.get(a.sourceId) || [];
                  const patientId = sourceTreatments[0]?.patientId;
                  const patientName = patientId ? accrualPatientNames.get(patientId) : undefined;
                  const info = isEmployeePortal
                    ? {
                        name: currentUser?.name || "Pegawai",
                        role: isAssistant ? "Asisten Dokter" : "Admin Cabang"
                      }
                    : getStaffInfo(a.staffId);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {new Date(a.accruedAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric"
                        })}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        <div>{info.name}</div>
                        <div className="text-[10px] text-slate-400 font-normal">{info.role}</div>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-700" title={a.sourceId}>
                        {patientName && (
                          <div className="mb-1 font-semibold text-slate-900">
                            Pasien: {patientName}
                          </div>
                        )}
                        {sourceTreatments.length ? (
                          <div className="space-y-1">
                            {sourceTreatments.map((treatment) => (
                              <div key={treatment.id}>
                                <div className="font-semibold text-emerald-800">{treatment.serviceNameSnapshot || "Tindakan"}</div>
                                <div className="text-[10px] font-normal text-slate-500">
                                  {new Date(treatment.completedAt || treatment.handedOverAt || treatment.createdAt || a.accruedAt).toLocaleDateString("id-ID", {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric"
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-slate-500">Detail tindakan tidak tersedia</div>
                        )}
                        <div className="mt-1 max-w-[190px] truncate font-mono text-[9px] font-normal text-slate-400">
                          ID: {a.sourceId}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-medium text-slate-600">
                        {a.ruleIdSnapshot === "STAFF_VISIT_REFERRAL_RP3000_V1" ||
                        a.ruleIdSnapshot === "ASSISTANT_TREATMENT_BASE_V1"
                          ? "—"
                          : `Rp ${(a.baseAmountSnapshot ?? a.amount).toLocaleString("id-ID")}`}
                      </td>
                      <td className="py-3.5 px-4 text-right font-medium text-slate-700">
                        {a.ruleIdSnapshot === "STAFF_VISIT_REFERRAL_RP3000_V1" ||
                        a.ruleIdSnapshot === "ASSISTANT_TREATMENT_BASE_V1"
                          ? `Tarif tertinggi: Rp ${(a.valueSnapshot ?? a.amount).toLocaleString("id-ID")}`
                          : a.ruleTypeSnapshot === "PERCENTAGE"
                            ? `${a.valueSnapshot ?? 0}%`
                            : `Flat Rp ${(a.valueSnapshot ?? a.amount).toLocaleString("id-ID")}`}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-emerald-800">
                        Rp {a.amount.toLocaleString("id-ID")}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {isEmployeePortal ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Tercatat
                            </span>
                          ) : jrn ? (
                            <button
                              onClick={() => navigate("/super-admin/accounting")}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                              title="Buka jurnal di Akuntansi"
                            >
                              <BookOpen className="w-3 h-3" />
                              {jrn.journalNumber}
                            </button>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200"
                              title="Jurnal kompensasi diposting melalui payroll"
                            >
                              Menunggu payroll
                            </span>
                          )}
                          {currentUser?.role === UserRole.SUPER_ADMIN &&
                            canCorrectAccrualDate(a.sourceId, a.ruleIdSnapshot) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAccrualToCorrect(a);
                                  setAccrualCorrectionDate(a.accruedAt.slice(0, 10));
                                  setAccrualCorrectionReason("");
                                  setErrorMessage(null);
                                }}
                                disabled={Boolean(jrn)}
                                className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                title={jrn ? "Akrual dengan jurnal tidak dapat dikoreksi" : "Koreksi tanggal akrual"}
                                aria-label={`Koreksi tanggal akrual ${info.name}`}
                              >
                                <Calendar className="w-3.5 h-3.5" />
                              </button>
                            )}
                          {currentUser?.role === UserRole.SUPER_ADMIN && (
                            <button
                              onClick={() => setAccrualToDelete(a)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                              title="Hapus Akrual Kompensasi"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </div>
        {currentUser?.role === UserRole.SUPER_ADMIN && incentiveAdjustments.length > 0 && (
          <section className="overflow-hidden rounded-xl border border-amber-200 bg-white shadow-sm">
            <div className="border-b border-amber-100 bg-amber-50/70 p-4">
              <h2 className="text-sm font-bold text-amber-900">Peninjauan Selisih Insentif Historis</h2>
              <p className="mt-1 text-[11px] text-amber-800">
                Payroll dan jurnal yang sudah terposting tidak diubah. Selisih positif maupun kelebihan bayar dicatat untuk ditinjau; tidak ada pemotongan otomatis.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Kunjungan</th>
                    <th className="px-4 py-3">Pegawai</th>
                    <th className="px-4 py-3">Jenis insentif</th>
                    <th className="px-4 py-3 text-right">Tercatat</th>
                    <th className="px-4 py-3 text-right">Tarif saat ini</th>
                    <th className="px-4 py-3 text-right">Selisih</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  {incentiveAdjustments
                    .filter((adjustment) => !selectedBranchId || adjustment.branchId === selectedBranchId)
                    .map((adjustment) => (
                      <tr key={adjustment.id}>
                        <td className="px-4 py-3 font-mono text-[10px]" title={adjustment.visitId}>
                          {adjustment.visitId.slice(0, 8)}
                        </td>
                        <td className="px-4 py-3 font-semibold">{getStaffInfo(adjustment.staffId).name}</td>
                        <td className="px-4 py-3">
                          {adjustment.incentiveType === "REFERRAL" ? "Insentif referral" : "Insentif flat tindakan"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          Rp {adjustment.previousAmount.toLocaleString("id-ID")}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          Rp {adjustment.expectedAmount.toLocaleString("id-ID")}
                        </td>
                        <td className={`px-4 py-3 text-right font-mono font-bold ${
                          adjustment.deltaAmount < 0 ? "text-rose-700" : "text-emerald-700"
                        }`}>
                          {adjustment.deltaAmount > 0 ? "+" : ""}
                          Rp {adjustment.deltaAmount.toLocaleString("id-ID")}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-800">
                            {adjustment.status === "REVIEW" ? "Perlu ditinjau" : "Selesai"}
                          </span>
                          <p className="mt-1 max-w-xs text-[10px] text-slate-500">{adjustment.notes}</p>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        </>
      )}

      {/* Modal: Add or edit compensation rule */}
      {showRuleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 max-w-md w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                {editingRule ? (
                  <Pencil className="w-5 h-5 text-emerald-600" />
                ) : (
                  <Plus className="w-5 h-5 text-emerald-600" />
                )}
                {editingRule
                  ? "Edit Aturan Kompensasi"
                  : editingReferralRate
                  ? "Ubah Aturan Kompensasi & Insentif Referral"
                  : "Tambah Aturan Kompensasi & Gaji Pokok"}
              </h3>
              <button
                onClick={() => {
                  setShowRuleModal(false);
                  setEditingRule(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="space-y-4 mt-4">
              {formError && (
                <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-xs flex items-center gap-2 border border-rose-100">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {selectedRuleTypes.length > 0 && (
              <>
              {/* Staff Selector */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Pilih Karyawan / Dokter Penerima *
                </label>
                <select
                  value={formStaffId}
                  onChange={(e) => setFormStaffId(e.target.value)}
                  required
                  disabled={!!editingRule}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <optgroup label="Branch Admin">
                    {availableStaff.branchAdmins.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.employeeCode}) - {getBranchName(s.branchId)}
                      </option>
                    ))}
                  </optgroup>

                  <optgroup label="Dokter Gigi">
                    {availableStaff.doctors.map((d) => (
                      <option key={d.id} value={d.staffId || ""} disabled={!d.staffId}>
                        {d.name} ({d.specialization}) - {getBranchName(d.assignedBranchId)}
                        {!d.staffId ? " - Belum terhubung ke data karyawan" : ""}
                      </option>
                    ))}
                  </optgroup>

                  <optgroup label="Asisten / Perawat Gigi">
                    {availableStaff.assistants.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.employeeCode}) - {getBranchName(s.branchId)}
                      </option>
                    ))}
                  </optgroup>

                  <optgroup label="Office Boy (OB)">
                    {availableStaff.officeBoys.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.employeeCode}) - {getBranchName(s.branchId)}
                      </option>
                    ))}
                  </optgroup>

                  {availableStaff.otherStaff.length > 0 && (
                    <optgroup label="Staf Lainnya">
                      {availableStaff.otherStaff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} ({s.employeeCode}) - {getBranchName(s.branchId)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Cabang *
                </label>
                <select
                  value={formBranchId}
                  required
                  disabled
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:text-slate-500"
                >
                  {branches
                    .filter((branch) => currentUser?.role !== UserRole.BRANCH_ADMIN || branch.id === currentUser.branchId)
                    .map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Cabang mengikuti kartu cabang yang dipilih di halaman ini. Untuk membuat aturan di cabang lain, tutup formulir lalu pilih cabang tersebut.
                </span>
              </div>
              </>
              )}

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold text-slate-700 uppercase">
                  Pilih Komponen Kompensasi
                  </label>
                  <span className="text-[10px] text-slate-400">Komponen tercentang akan disimpan</span>
                </div>
                <div className="space-y-2">
                  {compensationRuleOptions
                    .filter((option) => !editingRule || selectedRuleTypes.includes(option.type))
                    .map((option) => {
                    const checked = selectedRuleTypes.includes(option.type);
                    const isPercentage = option.type === "PERCENTAGE" || option.type === "TAX_PERCENTAGE";
                    const isTreatmentRule = option.type === "PERCENTAGE" || option.type === "FIXED_PER_TREATMENT";
                    const serviceType = option.type === "PERCENTAGE"
                      ? "PERCENTAGE"
                      : "FIXED_PER_TREATMENT";
                    const valueLabel = option.type === "PERCENTAGE"
                      ? "Persentase komisi (%)"
                      : option.type === "TAX_PERCENTAGE"
                      ? "Persentase potongan pajak (%)"
                      : option.type === "BASE_SALARY"
                      ? "Gaji pokok bulanan (Rp)"
                      : "Flat fee per tindakan (Rp)";
                    return (
                      <React.Fragment key={option.type}>
                      {!editingRule && option.type === "BASE_SALARY" && currentUser?.role === UserRole.SUPER_ADMIN && (
                        <fieldset className={`rounded-lg border p-3 transition-colors ${includeReferralRate ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200 bg-white"}`}>
                          <label className="flex cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={includeReferralRate}
                              onChange={(event) => setIncludeReferralRate(event.target.checked)}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>
                              <span className="block text-xs font-semibold text-slate-800">Insentif referral tindakan</span>
                              <span className="mt-0.5 block text-[10px] text-slate-500">
                                Tarif yang sama berlaku untuk Admin maupun Asisten yang dipilih sebagai Referral di booking.
                              </span>
                            </span>
                          </label>
                          {includeReferralRate && (
                            <div className="mt-3 space-y-3 pl-6">
                              <div>
                                <label htmlFor="referral-service-name" className="mb-1 block text-[10px] font-semibold text-slate-600">
                                  Tindakan (kosongkan untuk tarif dasar)
                                </label>
                                <select
                                  id="referral-service-name"
                                  value={referralCustomServiceName}
                                  onChange={(event) => setReferralCustomServiceName(event.target.value)}
                                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                  <option value="">Tarif dasar — tindakan lain</option>
                                  {[...new Set([
                                    ...services
                                      .filter((service) => service.code !== "CONSULTATION")
                                      .map((service) => service.name),
                                    ...referralRates
                                      .map((rate) => rate.serviceName)
                                      .filter((name): name is string =>
                                        Boolean(name) && !consultationServiceNames.has(normalizeReferralServiceName(name))
                                      )
                                  ])].map((name) => (
                                    <option key={name} value={name}>{name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label htmlFor="referral-rate-amount" className="mb-1 block text-[10px] font-semibold text-slate-600">
                                  Nominal referral per tindakan (Rp)
                                </label>
                                <input
                                  id="referral-rate-amount"
                                  type="number"
                                  min="1"
                                  step="1"
                                  required={includeReferralRate}
                                  value={referralFormAmount}
                                  onChange={(event) => setReferralFormAmount(Number(event.target.value))}
                                  className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-sm"
                                />
                              </div>
                              {referralCustomServiceName.trim() && (
                                <label className="flex items-center gap-2 text-[10px] font-medium text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={referralFormIsActive}
                                    onChange={(event) => setReferralFormIsActive(event.target.checked)}
                                    className="rounded border-slate-300 text-emerald-600"
                                  />
                                  Tarif aktif untuk tindakan referral ini
                                </label>
                              )}
                              <p className="text-[10px] text-slate-500">
                                Tarif dasar berlaku untuk tindakan tanpa tarif khusus. Flat fee per tindakan asisten tetap diatur terpisah.
                              </p>
                            </div>
                          )}
                        </fieldset>
                      )}
                      <fieldset
                        className={`rounded-lg border p-3 transition-colors ${checked ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200 bg-white"}`}
                      >
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!!editingRule}
                            onChange={(event) => {
                              setSelectedRuleTypes((current) => event.target.checked
                                ? [...current, option.type]
                                : current.filter((type) => type !== option.type)
                              );
                            }}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>
                            <span className="block text-xs font-semibold text-slate-800">{option.label}</span>
                            <span className="mt-0.5 block text-[10px] text-slate-500">{option.description}</span>
                          </span>
                        </label>
                        {checked && (
                          <div className="mt-3 space-y-3 pl-6">
                            {isTreatmentRule && (
                              <div>
                                <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                                  Cakupan layanan
                                </label>
                                <select
                                  value={formServiceIds[serviceType]}
                                  onChange={(event) => setFormServiceIds((current) => ({
                                    ...current,
                                    [serviceType]: event.target.value
                                  }))}
                                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                  <option value="">Semua layanan tindakan</option>
                                  {editingRule &&
                                    selectedStaffIsAssistantOrBranchAdmin &&
                                    consultationServiceIds.has(formServiceIds[serviceType]) && (
                                      <option value={formServiceIds[serviceType]} disabled>
                                        Konsultasi (insentif dinonaktifkan)
                                      </option>
                                    )}
                                  {ruleFormServices.map((service) => (
                                    <option key={service.id} value={service.id}>
                                      {service.name} (Dasar: Rp {service.basePrice.toLocaleString("id-ID")})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <div>
                              <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                                {valueLabel}
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={option.type === "TAX_PERCENTAGE" ? "0" : "1"}
                                  max={isPercentage ? 100 : undefined}
                                  step={isPercentage ? "0.1" : "1"}
                                  value={formValues[option.type]}
                                  onChange={(event) => setFormValues((current) => ({
                                    ...current,
                                    [option.type]: Number.parseFloat(event.target.value) || 0
                                  }))}
                                  required
                                  className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                                <span className="min-w-8 text-xs text-slate-500">
                                  {isPercentage ? "%" : "Rp"}
                                </span>
                              </div>
                              {option.type === "TAX_PERCENTAGE" && (
                                <span className="mt-1 block text-[10px] text-rose-600">
                                  Dipotong dari penghasilan bruto pegawai pada slip payroll cabang ini.
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </fieldset>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowRuleModal(false);
                    setEditingRule(null);
                  }}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (selectedRuleTypes.length === 0 && !includeReferralRate)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs disabled:opacity-50"
                >
                  {isSubmitting
                    ? "Menyimpan..."
                    : editingRule
                    ? "Simpan Perubahan"
                    : `Simpan ${selectedRuleTypes.length + (includeReferralRate ? 1 : 0)} Komponen`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAssistantRateModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingAssistantRate ? "Ubah Tarif Insentif Asisten" : "Tambah Tarif Insentif Asisten"}
              </h3>
              <p className="mt-1 text-[11px] text-slate-500">
                Tarif flat ini berlaku untuk semua asisten yang menjadi PIC tindakan. Tarif individual yang aktif akan diprioritaskan.
              </p>
            </div>
            {assistantRateError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {assistantRateError}
              </div>
            )}
            <form onSubmit={handleSaveAssistantRate} className="space-y-4">
              <div>
                <label htmlFor="assistant-treatment-rate-service" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Tindakan *
                </label>
                <select
                  id="assistant-treatment-rate-service"
                  required
                  value={assistantRateServiceId}
                  disabled={Boolean(editingAssistantRate) || isSavingAssistantRate}
                  onChange={(event) => {
                    setAssistantRateServiceId(event.target.value);
                    setAssistantRateError("");
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                >
                  <option value="">Pilih tindakan</option>
                  {services
                    .filter((service) => service.code !== "CONSULTATION")
                    .filter((service) => editingAssistantRate?.serviceId === service.id ||
                      !assistantTreatmentRates.some((rate) => rate.serviceId === service.id))
                    .map((service) => (
                      <option key={service.id} value={service.id}>{service.name}</option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="assistant-treatment-rate-amount" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Insentif flat per tindakan (Rp) *
                </label>
                <input
                  id="assistant-treatment-rate-amount"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={assistantRateAmount || ""}
                  disabled={isSavingAssistantRate}
                  onChange={(event) => {
                    setAssistantRateAmount(Number(event.target.value));
                    setAssistantRateError("");
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={assistantRateIsActive}
                  disabled={isSavingAssistantRate}
                  onChange={(event) => setAssistantRateIsActive(event.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                Tarif aktif
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={isSavingAssistantRate}
                  onClick={() => setShowAssistantRateModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingAssistantRate || !assistantRateServiceId || assistantRateAmount <= 0}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isSavingAssistantRate ? "Menyimpan..." : "Simpan Tarif"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Aturan Kompensasi */}
      {ruleToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 text-center">
              Konfirmasi Hapus Skema Kompensasi
            </h3>
            <p className="text-xs text-slate-600 text-center mt-2 leading-relaxed">
              Apakah Anda yakin ingin menghapus aturan kompensasi <strong>{ruleToDelete.name}</strong>? Skema ini akan dihapus secara permanen dari database sistem. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeletingRule}
                onClick={() => setRuleToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingRule}
                onClick={handleConfirmDeleteRule}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isDeletingRule ? "Menghapus..." : "Ya, Hapus Aturan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Akrual Kompensasi */}
      {accrualToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 text-center">
              Konfirmasi Hapus Akrual
            </h3>
            <p className="text-xs text-slate-600 text-center mt-2 leading-relaxed">
              Apakah Anda yakin ingin menghapus catatan akrual kompensasi sebesar{" "}
              <strong>Rp {accrualToDelete.amount.toLocaleString("id-ID")}</strong>? Akrual yang sudah masuk payroll atau memiliki jurnal tidak dapat dihapus.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeletingAccrual}
                onClick={() => setAccrualToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingAccrual}
                onClick={handleConfirmDeleteAccrual}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isDeletingAccrual ? "Menghapus..." : "Ya, Hapus Akrual"}
              </button>
            </div>
          </div>
        </div>
      )}

      {accrualToCorrect && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full p-6">
            <div className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 text-center">Koreksi Periode Akrual</h3>
            <p className="text-xs text-slate-600 text-center mt-2 leading-relaxed">
              Nominal insentif tetap sama. Tanggal pilihan harus sama dengan tanggal pembayaran sukses terakhir pada invoice atau kunjungan terkait.
              Koreksi ditolak jika akrual sudah masuk payroll atau memiliki jurnal; tanggal dan alasan perubahan disimpan untuk audit.
            </p>
            <div className="mt-5 space-y-3">
              <label className="block text-[11px] font-semibold text-slate-700">
                Tanggal akrual
                <input
                  type="date"
                  value={accrualCorrectionDate}
                  onChange={(event) => setAccrualCorrectionDate(event.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
                />
              </label>
              <label className="block text-[11px] font-semibold text-slate-700">
                Alasan koreksi
                <textarea
                  value={accrualCorrectionReason}
                  onChange={(event) => setAccrualCorrectionReason(event.target.value)}
                  minLength={5}
                  maxLength={500}
                  required
                  rows={3}
                  placeholder="Contoh: Pembayaran diterima 29 November, terlambat dicatat; insentif masuk payroll November."
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
                />
              </label>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isCorrectingAccrual}
                onClick={() => setAccrualToCorrect(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isCorrectingAccrual || !accrualCorrectionDate || accrualCorrectionReason.trim().length < 5}
                onClick={handleCorrectAccrualDate}
                className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs disabled:opacity-50"
              >
                {isCorrectingAccrual ? "Menyimpan..." : "Simpan Koreksi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function availableDoctorsFirst(): string {
    const linkedDoctor = availableStaff.doctors.find((doctor) => doctor.staffId);
    if (linkedDoctor?.staffId) return linkedDoctor.staffId;
    if (availableStaff.branchAdmins.length > 0) return availableStaff.branchAdmins[0].id;
    if (availableStaff.assistants.length > 0) return availableStaff.assistants[0].id;
    return "";
  }
};
