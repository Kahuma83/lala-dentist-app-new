import React, { useState, useEffect, useRef } from "react";
import { useApp } from "../context/AppContext";
import { useRouter } from "../components/Router";
import { isBranchMatch } from "../utils/branchUtils";
import { isLabOrderCandidateService } from "../utils/labOrderEligibility";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { isValidUUID } from "../repositories/supabaseRepositories";
import { getTreatmentLabOrderBranchIds } from "../utils/treatmentLabOrderBranchScope";
import {
  TreatmentJob,
  TreatmentJobStatus,
  LabOrder,
  TreatmentActivity,
  TreatmentActivityType,
  UserRole,
  PatientVisit,
  QueueItem,
  MasterService,
  DentalDoctor,
  DentalBranch,
  StaffPosition,
  TreatmentPicStaffCandidate,
  VisitAssistantAssignment
} from "../types/domain";
import {
  Stethoscope,
  Plus,
  Play,
  CheckCircle2,
  Send,
  Clock,
  Search,
  Filter,
  User,
  Building2,
  FileText,
  AlertCircle,
  X,
  Sparkles,
  ChevronRight,
  PackageMinus,
  Pencil,
  FlaskConical
} from "lucide-react";
import { TreatmentPicker } from "../components/TreatmentPicker";
import { OperationalHubTabs } from "../components/common/OperationalHubTabs";
import { getActiveDoctorsForSchedule } from "../utils/doctorScheduleUtils";
import { getOperationalDateString } from "../utils/dateUtils";
import { getPatientMedicalRecordNumber } from "../utils/rmUtils";
import { isActiveQueueStatus, isCompletedQueueVisitWithoutTreatment } from "../utils/bookingQueueGuards";
import { isGipalInsertionService, isGipalPrintService } from "../utils/gipal";
import {
  getVisitAssistantCandidates,
  resolveDefaultVisitAssistantId,
  VisitAssistantCandidate
} from "../utils/treatmentAssistantAssignment";
import {
  InventoryItem,
  InventoryTreatmentStockShortage,
  listInventoryItems,
  recordTreatmentInventoryUsage
} from "../services/inventoryService";
import { InventoryRecipeLine, getInventoryTreatmentRecipe } from "../utils/inventoryTreatmentRecipes";
import { getApprovedInventoryTreatmentRecipe } from "../services/inventoryRecipeService";

interface TreatmentManagementProps {
  embeddedVisitId?: string;
  onVisitFinished?: (message: string, error?: string) => void;
}

export const TreatmentManagement: React.FC<TreatmentManagementProps> = ({
  embeddedVisitId,
  onVisitFinished
}) => {
  const {
    currentUser,
    repos,
    branches,
    services,
    patients,
    bookings,
    doctorSchedules,
    staff,
    staffShiftAssignments,
    workShifts,
    attendances
  } = useApp();
  const { navigate } = useRouter();
  const processedVisitQuery = useRef<string | null>(null);
  const plannedTariffRequestId = useRef(0);
  const labLoadRequestId = useRef(0);

  const [treatments, setTreatments] = useState<TreatmentJob[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrder[]>([]);
  const [visits, setVisits] = useState<PatientVisit[]>([]);
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [doctorsList, setDoctorsList] = useState<DentalDoctor[]>([]);
  const [externalDoctors, setExternalDoctors] = useState<{ id: string; full_name: string }[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [labLoadWarning, setLabLoadWarning] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Create Modal state
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [selectedVisitId, setSelectedVisitId] = useState<string>("");
  const [lockedVisitId, setLockedVisitId] = useState<string | null>(null);
  const [isAdditionalTreatmentForRevision, setIsAdditionalTreatmentForRevision] = useState(false);
  const [selectedTreatmentServices, setSelectedTreatmentServices] = useState<MasterService[]>([]);
  const [officialTreatmentPrices, setOfficialTreatmentPrices] = useState<Record<string, number>>({});
  const [treatmentPrices, setTreatmentPrices] = useState<Record<string, number>>({});
  const [treatmentDurations, setTreatmentDurations] = useState<Record<string, number>>({});
  const [treatmentDoctorIds, setTreatmentDoctorIds] = useState<Record<string, string>>({});
  const [loadingPlannedTariffs, setLoadingPlannedTariffs] = useState(false);
  const [plannedTariffError, setPlannedTariffError] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");
  const [treatmentNotes, setTreatmentNotes] = useState<string>("");
  const [patientApprovalConfirmed, setPatientApprovalConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [startingTreatmentId, setStartingTreatmentId] = useState<string | null>(null);
  const [processingVisitId, setProcessingVisitId] = useState<string | null>(null);
  const [visitAssistantAssignments, setVisitAssistantAssignments] = useState<Record<string, VisitAssistantAssignment>>({});
  const [treatmentPicStaff, setTreatmentPicStaff] = useState<TreatmentPicStaffCandidate[]>([]);
  const [assistantEdit, setAssistantEdit] = useState<{
    visitId: string;
    selectedAssistantId: string;
    candidates: VisitAssistantCandidate[];
  } | null>(null);
  const [isPicCorrectionOpen, setIsPicCorrectionOpen] = useState(false);
  const [picCorrectionAssistantId, setPicCorrectionAssistantId] = useState("");
  const [picCorrectionReason, setPicCorrectionReason] = useState("");
  const [isCorrectingPic, setIsCorrectingPic] = useState(false);
  const [isFinishVisitConfirmOpen, setIsFinishVisitConfirmOpen] = useState(false);
  const [planAwaitingCompletion, setPlanAwaitingCompletion] = useState<{
    visitId: string;
    treatments: TreatmentJob[];
  } | null>(null);
  const [finalTreatmentPrices, setFinalTreatmentPrices] = useState<Record<string, string>>({});
  const [finalPricePatientApprovalConfirmed, setFinalPricePatientApprovalConfirmed] = useState(false);
  const [confirmingWorkflowAction, setConfirmingWorkflowAction] = useState(false);

  // Detail Modal & Activity state
  const [selectedTreatment, setSelectedTreatment] = useState<TreatmentJob | null>(null);
  const [activities, setActivities] = useState<TreatmentActivity[]>([]);
  const [activityType, setActivityType] = useState<TreatmentActivityType>(TreatmentActivityType.PROGRESS);
  const [activityNotes, setActivityNotes] = useState<string>("");
  const [addingActivity, setAddingActivity] = useState<boolean>(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationNotPerformedConfirmed, setCancellationNotPerformedConfirmed] = useState(false);
  const [correctedTreatmentNotes, setCorrectedTreatmentNotes] = useState("");
  const [revisedServiceId, setRevisedServiceId] = useState("");
  const [revisedTreatmentPrice, setRevisedTreatmentPrice] = useState(0);
  const [revisionPatientApprovalConfirmed, setRevisionPatientApprovalConfirmed] = useState(false);
  const [loadingRevisionTariff, setLoadingRevisionTariff] = useState(false);
  const [submittingRevision, setSubmittingRevision] = useState(false);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [completingTreatment, setCompletingTreatment] = useState(false);
  const [treatmentAwaitingLab, setTreatmentAwaitingLab] = useState<TreatmentJob | null>(null);
  const [waitingLabFinalPrice, setWaitingLabFinalPrice] = useState("");
  const [waitingLabPatientApprovalConfirmed, setWaitingLabPatientApprovalConfirmed] = useState(false);
  const [approvedRecipeMaterials, setApprovedRecipeMaterials] = useState<InventoryRecipeLine[] | null>(null);
  const canManageTreatment = currentUser?.role === UserRole.DOCTOR
    || currentUser?.role === UserRole.DOCTOR_ASSISTANT;
  const canCreateTreatment = canManageTreatment || currentUser?.role === UserRole.SUPER_ADMIN;
  const canStartTreatment = (treatment: TreatmentJob) =>
    currentUser?.role === UserRole.DOCTOR
    || (Boolean(treatment.externalDoctorId)
      && (currentUser?.role === UserRole.DOCTOR_ASSISTANT || currentUser?.role === UserRole.SUPER_ADMIN));
  const canCancelTreatment = (treatment: TreatmentJob) =>
    (treatment.status === TreatmentJobStatus.BELUM_DIMULAI
      || treatment.status === TreatmentJobStatus.DALAM_PROSES)
    && (
      (currentUser?.role === UserRole.DOCTOR
        && Boolean(currentUser.doctorId)
        && (treatment.assignedDoctorId || treatment.doctorId) === currentUser.doctorId)
      || (currentUser?.role === UserRole.DOCTOR_ASSISTANT
        && isBranchMatch(currentUser.assignedBranchId, treatment.branchId, branches))
      || (currentUser?.role === UserRole.SUPER_ADMIN && Boolean(treatment.externalDoctorId))
    );
  const canFinalizeTreatment = (treatment: TreatmentJob) =>
    currentUser?.role === UserRole.DOCTOR
    && Boolean(currentUser.doctorId)
    && (treatment.assignedDoctorId || treatment.doctorId) === currentUser.doctorId;
  const canCompleteTreatment = (treatment: TreatmentJob) =>
    canFinalizeTreatment(treatment)
    || (Boolean(treatment.externalDoctorId)
      && (currentUser?.role === UserRole.DOCTOR_ASSISTANT || currentUser?.role === UserRole.SUPER_ADMIN));
  const canRecordFinalTreatmentPrice = (treatment: TreatmentJob) =>
    treatment.status === TreatmentJobStatus.DALAM_PROSES
    && (treatment.externalDoctorId
      ? canFinalizeTreatment(treatment)
        || currentUser?.role === UserRole.SUPER_ADMIN
        || (currentUser?.role === UserRole.DOCTOR_ASSISTANT
          && isBranchMatch(currentUser.assignedBranchId, treatment.branchId, branches))
      : canFinalizeTreatment(treatment));
  const canAssignVisitPic = (visitTreatments: TreatmentJob[]) => {
    if (currentUser?.role === UserRole.DOCTOR) return true;
    const externalTreatment = visitTreatments.find((treatment) => treatment.externalDoctorId);
    if (!externalTreatment) return false;
    return currentUser?.role === UserRole.SUPER_ADMIN
      || (currentUser?.role === UserRole.DOCTOR_ASSISTANT
        && isBranchMatch(currentUser.assignedBranchId, externalTreatment.branchId, branches));
  };
  const canRequestLabOrder = (treatment: TreatmentJob) => {
    const service = services.find((item) => item.id === treatment.serviceId);
    return currentUser?.role === UserRole.DOCTOR
      && treatment.status === TreatmentJobStatus.DALAM_PROSES
      && canFinalizeTreatment(treatment)
      && Boolean(service && isLabOrderCandidateService(service));
  };
  const canViewLabOrderStatus = (treatment: TreatmentJob) => {
    const service = services.find((item) => item.id === treatment.serviceId);
    return currentUser?.role === UserRole.DOCTOR
      && (
        treatment.status === TreatmentJobStatus.DALAM_PROSES
        || treatment.status === TreatmentJobStatus.MENUNGGU_LAB
      )
      && canFinalizeTreatment(treatment)
      && Boolean(service && isLabOrderCandidateService(service));
  };
  const hasActiveLabOrder = (treatment: TreatmentJob) => labOrders.some((order) =>
    order.treatmentJobId === treatment.id && order.status !== "CANCELLED"
  );
  const hasReceivedLabInvoice = (treatment: TreatmentJob) => labOrders.some((order) =>
    order.treatmentJobId === treatment.id
    && order.status === "RECEIVED"
    && Boolean(order.invoiceReceivedAt)
    && Number.isSafeInteger(order.invoiceAmount)
    && Number(order.invoiceAmount) > 0
  );
  const requiresLabBeforeDoctorCompletion = (treatment: TreatmentJob) =>
    currentUser?.role === UserRole.DOCTOR
    && isGipalPrintService(
      treatment.serviceNameSnapshot
      || services.find((service) => service.id === treatment.serviceId)?.name
      || ""
    );
  const canCompleteNow = (treatment: TreatmentJob) =>
    (treatment.status === TreatmentJobStatus.DALAM_PROSES
      && !requiresLabBeforeDoctorCompletion(treatment))
    || (treatment.status === TreatmentJobStatus.MENUNGGU_LAB && hasReceivedLabInvoice(treatment));
  const closesVisitForQueue = (treatment: TreatmentJob) =>
    treatment.status === TreatmentJobStatus.SELESAI
    || treatment.status === TreatmentJobStatus.DISERAHKAN
    || treatment.status === TreatmentJobStatus.MENUNGGU_LAB
    || treatment.status === TreatmentJobStatus.DIBATALKAN;
  const canReviseTreatment = (treatment: TreatmentJob) =>
    treatment.status === TreatmentJobStatus.PERLU_REVISI && canFinalizeTreatment(treatment);

  const getTreatmentDoctorId = (serviceId: string) =>
    treatmentDoctorIds[serviceId] || selectedDoctorId;

  const canMarkTreatmentWaitingForLab = (treatment: TreatmentJob) => {
    const service = services.find((item) => item.id === treatment.serviceId);
    return Boolean(
      service
      && isLabOrderCandidateService(service)
      && treatment.status !== TreatmentJobStatus.MENUNGGU_LAB
      && treatment.status !== TreatmentJobStatus.DIBATALKAN
      && !labOrders.some((order) => order.treatmentJobId === treatment.id)
    );
  };

  const treatmentRepo = repos.treatment;
  const visitRepo = repos.visit;
  const activityRepo = repos.treatmentActivity;

  const getAssistantCandidatesForVisit = (visitId: string, visitTreatments: TreatmentJob[]) => {
    const visit = visits.find((item) => item.id === visitId);
    const booking = bookings.find((item) => item.id === visit?.bookingId);
    return getVisitAssistantCandidates({
      branchId: visit?.branchId || visitTreatments[0]?.branchId || "",
      scheduledAt: booking?.bookingDateTime || visit?.visitDateTime || visitTreatments[0]?.createdAt || "",
      actionStartedAt: new Date().toISOString(),
      staff: currentUser?.role === UserRole.DOCTOR ? treatmentPicStaff : staff,
      assignments: staffShiftAssignments,
      shifts: workShifts,
      attendances
    });
  };

  const getDefaultAssistantId = (visitId: string, visitTreatments: TreatmentJob[]): string | null => {
    const queueAssistantId = queueItems.find((item) =>
      item.visitId === visitId && item.assistantStaffId
    )?.assistantStaffId;
    const treatmentAssistantId = visitTreatments.find((item) => item.picAssistantId)?.picAssistantId;
    return resolveDefaultVisitAssistantId({
      assignment: visitAssistantAssignments[visitId],
      treatmentAssistantId,
      queueAssistantId,
      scheduledDefaultStaffId: getAssistantCandidatesForVisit(visitId, visitTreatments).defaultStaffId
    });
  };

  const handleEditVisitAssistant = (visitId: string, visitTreatments: TreatmentJob[]) => {
    if (!canAssignVisitPic(visitTreatments)) return;
    const { candidates } = getAssistantCandidatesForVisit(visitId, visitTreatments);
    setAssistantEdit({
      visitId,
      selectedAssistantId: getDefaultAssistantId(visitId, visitTreatments) || "",
      candidates
    });
  };

  const handleSaveVisitAssistant = async () => {
    if (!assistantEdit || !currentUser || startingTreatmentId || processingVisitId) return;
    const visitTreatments = treatments.filter((item) => item.visitId === assistantEdit.visitId);
    if (!canAssignVisitPic(visitTreatments)) return;
    if (
      !assistantEdit.selectedAssistantId
      || !assistantEdit.candidates.some((candidate) => candidate.staffId === assistantEdit.selectedAssistantId)
    ) {
      setError("PIC wajib dipilih sebelum disimpan.");
      return;
    }
    setProcessingVisitId(assistantEdit.visitId);
    setError(null);
    try {
      const selectedAssistantId = assistantEdit.selectedAssistantId;
      await treatmentRepo.assignAssistantToVisit(
        assistantEdit.visitId,
        selectedAssistantId,
        currentUser.role,
        currentUser.assignedBranchId,
        currentUser.doctorId
      );
      setVisitAssistantAssignments((current) => ({
        ...current,
        [assistantEdit.visitId]: {
          assistantStaffId: selectedAssistantId,
          confirmedBy: currentUser.id
        }
      }));
      setTreatments((current) => current.map((item) =>
        item.visitId === assistantEdit.visitId && item.status !== TreatmentJobStatus.DIBATALKAN
          ? { ...item, picAssistantId: selectedAssistantId || undefined }
          : item
      ));
      setAssistantEdit(null);
      setSuccessMsg("PIC tindakan berhasil diperbarui.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah PIC tindakan.");
    } finally {
      setProcessingVisitId(null);
    }
  };

  const handleCorrectVisitAssistantPic = async (treatment: TreatmentJob) => {
    if (currentUser?.role !== UserRole.SUPER_ADMIN || isCorrectingPic) return;
    const reason = picCorrectionReason.trim();
    if (reason.length < 5 || reason.length > 500) {
      setError("Alasan koreksi PIC wajib diisi 5 sampai 500 karakter.");
      return;
    }
    if (!picCorrectionAssistantId) {
      setError("Pilih PIC pengganti sebelum menyimpan koreksi.");
      return;
    }

    const completedTreatments = treatments.filter((item) =>
      item.visitId === treatment.visitId
      && (item.status === TreatmentJobStatus.SELESAI || item.status === TreatmentJobStatus.DISERAHKAN)
    );
    setIsCorrectingPic(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const result = await treatmentRepo.correctVisitAssistantPic(
        treatment.visitId,
        picCorrectionAssistantId,
        reason,
        currentUser.role
      );
      setVisitAssistantAssignments((current) => ({
        ...current,
        [treatment.visitId]: {
          assistantStaffId: result.assistantStaffId,
          confirmedBy: currentUser.id
        }
      }));
      setTreatments((current) => current.map((item) =>
        item.visitId === treatment.visitId && item.status !== TreatmentJobStatus.DIBATALKAN
          ? { ...item, picAssistantId: result.assistantStaffId }
          : item
      ));
      setSelectedTreatment((current) => current
        ? { ...current, picAssistantId: result.assistantStaffId }
        : null);

      const accrualErrors: string[] = [];
      for (const completedTreatment of completedTreatments) {
        try {
          await repos.compensation.calculateAndAccrueForTreatment(completedTreatment.id);
        } catch (accrualError) {
          accrualErrors.push(accrualError instanceof Error ? accrualError.message : String(accrualError));
        }
      }

      setIsPicCorrectionOpen(false);
      setPicCorrectionReason("");
      await loadData();
      const summary = `PIC berhasil dikoreksi untuk ${result.updatedTreatmentCount} tindakan; ${result.removedAccrualCount} akrual PIC lama dihapus untuk dihitung ulang.`;
      if (accrualErrors.length > 0) {
        setSuccessMsg(summary);
        setError(`PIC sudah dikoreksi, tetapi perhitungan ulang insentif gagal: ${accrualErrors.join("; ")}. Sinkronkan kembali dari menu Kompensasi.`);
      } else {
        setSuccessMsg(`${summary} Insentif yang memenuhi syarat sudah dihitung ulang.`);
      }
    } catch (correctionError) {
      setError(correctionError instanceof Error ? correctionError.message : "Gagal mengoreksi PIC tindakan.");
    } finally {
      setIsCorrectingPic(false);
    }
  };

  const loadActivities = async (treatmentId: string) => {
    try {
      if (!currentUser) return;
      const list = await activityRepo.listActivitiesByTreatment(
        treatmentId,
        currentUser.role,
        currentUser.assignedBranchId,
        currentUser.role === UserRole.DOCTOR ? currentUser.doctorId : currentUser.id
      );
      setActivities(list);
    } catch (err: any) {
      console.error("Gagal memuat activity timeline:", err.message);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError(null);
    setLabLoadWarning(null);
    setLabOrders([]);
    const labRequestId = ++labLoadRequestId.current;
    try {
      if (!currentUser) return;
      if (currentUser.role === UserRole.DOCTOR && !currentUser.doctorId) {
        throw new Error("Akun dokter belum terhubung ke data dokter di Supabase.");
      }

      const branchId = currentUser.assignedBranchId
        || (currentUser.role === UserRole.DOCTOR ? "" : "branch-gebang");
      const [trList, docList, queueList, externalDoctorResult, picStaffList] = await Promise.all([
        treatmentRepo.listTreatments(
          currentUser.role,
          currentUser.assignedBranchId,
          currentUser.doctorId
        ),
        repos.doctor.getDoctors(),
        currentUser.role === UserRole.DOCTOR && currentUser.doctorId
          ? repos.queue.getQueueByDoctor(
              currentUser.doctorId,
              currentUser.role,
              currentUser.assignedBranchId,
              currentUser.doctorId
            )
          : currentUser.role === UserRole.SUPER_ADMIN
            ? repos.queue.getQueueItems()
            : repos.queue.getQueueByBranch(branchId, currentUser.role, currentUser.assignedBranchId),
        currentUser.role === UserRole.SUPER_ADMIN
          ? supabase.from("external_doctor_recipients").select("id,full_name").eq("active", true)
          : Promise.resolve({ data: [], error: null }),
        (currentUser.role === UserRole.DOCTOR || currentUser.role === UserRole.SUPER_ADMIN)
          ? repos.staff.getTreatmentPicStaffCandidates()
          : Promise.resolve<TreatmentPicStaffCandidate[]>([])
      ]);
      if (externalDoctorResult.error) {
        throw new Error(`Gagal memuat dokter eksternal: ${externalDoctorResult.error.message}`);
      }
      const vList = currentUser.role === UserRole.DOCTOR
        ? await visitRepo.getVisitsByIds([...new Set([
            ...queueList.map((item) => item.visitId),
            ...trList
              .filter((treatment) =>
                (treatment.status === TreatmentJobStatus.PERLU_REVISI
                  || treatment.status === TreatmentJobStatus.MENUNGGU_LAB)
                && !treatment.externalDoctorId
                && (treatment.assignedDoctorId || treatment.doctorId) === currentUser.doctorId
              )
              .map((treatment) => treatment.visitId)
          ])])
        : currentUser.role === UserRole.SUPER_ADMIN
          ? await visitRepo.getVisitsByIds([...new Set([
              ...queueList.map((item) => item.visitId),
              ...trList.map((treatment) => treatment.visitId)
            ])])
          : await visitRepo.getVisitsByBranch(
              branchId,
              currentUser.role,
              currentUser.assignedBranchId
            );
      const assistantAssignments = await treatmentRepo.getAssistantAssignmentsForVisits(
        [...new Set(trList.map((item) => item.visitId))]
      );

      setDoctorsList(docList);
      setTreatmentPicStaff(picStaffList);
      setExternalDoctors(externalDoctorResult.data || []);
      setTreatments(trList);
      setVisits(vList);
      setQueueItems(queueList);
      setVisitAssistantAssignments(assistantAssignments);

      const labBranchIds = currentUser.role === UserRole.SUPER_ADMIN
        ? []
        : getTreatmentLabOrderBranchIds({
            accountBranchId: currentUser.assignedBranchId,
            queueItems: queueList,
            treatments: trList,
            visits: vList,
            requireUuid: isSupabaseConfigured
          });
      const labOrderRequests = currentUser.role === UserRole.SUPER_ADMIN
        ? [repos.lab.getLabOrders()]
        : labBranchIds.map((id) => repos.lab.getLabOrders(id));
      if (labOrderRequests.length === 0) {
        if (
          currentUser.role === UserRole.DOCTOR
          && (queueList.length > 0 || trList.length > 0)
        ) {
          setLabLoadWarning("Status order lab belum dimuat karena kunjungan dokter tidak memiliki ID cabang yang valid.");
        }
      } else {
        void Promise.allSettled(labOrderRequests).then((results) => {
          if (labRequestId !== labLoadRequestId.current) return;

          const loadedOrders = results.flatMap((result) =>
            result.status === "fulfilled" ? result.value : []
          );
          const failedLoads = results
            .filter((result): result is PromiseRejectedResult => result.status === "rejected")
            .map((result) => result.reason instanceof Error ? result.reason.message : String(result.reason));

          setLabOrders([...new Map(loadedOrders.map((order) => [order.id, order])).values()]);
          setLabLoadWarning(failedLoads.length > 0
            ? `Data tindakan berhasil dimuat, tetapi sebagian status order lab gagal dimuat: ${failedLoads.join("; ")}`
            : null);
        });
      }

      if (selectedTreatment) {
        await loadActivities(selectedTreatment.id);
      }
    } catch (err: any) {
      setError(err.message || "Gagal memuat data tindakan medis");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser]);

  useEffect(() => {
    const handleDemoDatabaseUpdate = () => void loadData();
    window.addEventListener("demo-database-updated", handleDemoDatabaseUpdate);
    return () => window.removeEventListener("demo-database-updated", handleDemoDatabaseUpdate);
  }, [currentUser]);

  useEffect(() => {
    if (selectedTreatment) {
      setIsPicCorrectionOpen(false);
      setPicCorrectionAssistantId(
        selectedTreatment.picAssistantId
        || visitAssistantAssignments[selectedTreatment.visitId]?.assistantStaffId
        || ""
      );
      setPicCorrectionReason("");
      setCorrectedTreatmentNotes(selectedTreatment.notes || "");
      setRevisedServiceId(selectedTreatment.serviceId);
      setRevisedTreatmentPrice(selectedTreatment.priceSnapshot ?? 0);
      setRevisionPatientApprovalConfirmed(false);
      setApprovedRecipeMaterials(null);
      loadActivities(selectedTreatment.id);
      void listInventoryItems(selectedTreatment.branchId)
        .then(setInventoryItems)
        .catch((inventoryError: unknown) => {
          setError(inventoryError instanceof Error ? inventoryError.message : "Gagal memuat stok bahan tindakan.");
        });
      const treatmentServiceCode = services.find((service) => service.id === selectedTreatment.serviceId)?.code
        || selectedTreatment.serviceNameSnapshot;
      void getApprovedInventoryTreatmentRecipe(selectedTreatment.branchId, treatmentServiceCode)
        .then(setApprovedRecipeMaterials)
        .catch((recipeError: unknown) => {
          setError(recipeError instanceof Error ? recipeError.message : "Gagal memuat resep bahan cabang.");
        });
    } else {
      setActivities([]);
      setInventoryItems([]);
      setApprovedRecipeMaterials(null);
    }
  }, [selectedTreatment, services]);

  const handleCreateTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVisitId || selectedTreatmentServices.length === 0) {
      setError("Pilih kunjungan dan minimal satu tindakan.");
      return;
    }
    if (!patientApprovalConfirmed) {
      setError("Catat persetujuan pasien atas rencana tindakan dan harga sebelum menyimpan.");
      return;
    }
    const visitBooking = bookings.find((booking) => booking.id === selectedVisit?.bookingId);
    if (visitBooking?.gipalCaseId) {
      const insertionPlan = selectedVisitPlannedTreatments.find((planned) =>
        isGipalInsertionService(planned.serviceNameSnapshot)
      );
      if (!insertionPlan) {
        setError("Booking kasus GIPAL tidak memuat rencana tindakan Insersi GIPAL. Hubungi Admin sebelum mencatat tindakan.");
        return;
      }
      if (!selectedTreatmentServices.some((service) =>
        service.id === insertionPlan.serviceId && isGipalInsertionService(service.name)
      )) {
        setError("Tindakan Insersi GIPAL dari booking kasus ini wajib dicatat agar tertaut ke invoice paket.");
        return;
      }
      if (treatments.some((treatment) =>
        treatment.visitId === selectedVisitId
        && isGipalInsertionService(treatment.serviceNameSnapshot)
        && treatment.status !== TreatmentJobStatus.DIBATALKAN
      )) {
        setError("Tindakan Insersi GIPAL untuk booking ini sudah dicatat. Buka tindakan yang ada, jangan membuat duplikat.");
        return;
      }
    }
    if (loadingPlannedTariffs || plannedTariffError) {
      setError("Tunggu pemuatan tarif cabang selesai dan pastikan tarif dapat dimuat sebelum menyimpan rencana.");
      return;
    }
    const visitHasExternalDoctor = selectedVisit?.externalDoctorId != null;
    const assignedDoctorIds = selectedTreatmentServices.map((service) => getTreatmentDoctorId(service.id));
    if (!visitHasExternalDoctor && assignedDoctorIds.some((doctorId) =>
      !doctorId || !doctorsForVisit.some((doctor) => doctor.id === doctorId)
    )) {
      setError("Pilih dokter pelaksana yang terjadwal untuk setiap tindakan.");
      return;
    }
    if (currentUser?.role === UserRole.DOCTOR
      && assignedDoctorIds.some((doctorId) => doctorId !== currentUser.doctorId)) {
      setError("Dokter hanya dapat membuat tindakan yang ditugaskan kepada dirinya sendiri.");
      return;
    }
    if (visitHasExternalDoctor && currentUser?.role !== UserRole.SUPER_ADMIN) {
      setError("Hanya Super Admin yang dapat mencatat tindakan atas nama dokter eksternal.");
      return;
    }
    if (!visitHasExternalDoctor && currentUser?.role === UserRole.SUPER_ADMIN) {
      setError("Super Admin hanya dapat membuat tindakan untuk kunjungan yang ditugaskan kepada dokter eksternal.");
      return;
    }
    if (selectedTreatmentServices.some((service) => {
      const duration = treatmentDurations[service.id] ?? service.estimatedDurationMinutes ?? 30;
      return !Number.isSafeInteger(duration) || duration < 5 || duration > 300;
    })) {
      setError("Durasi setiap tindakan harus antara 5 sampai 300 menit.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    const createdTreatments: TreatmentJob[] = [];
    try {
      for (const service of selectedTreatmentServices) {
        const createdTreatment = await treatmentRepo.createTreatmentJob(
          {
            visitId: selectedVisitId,
            serviceId: service.id,
            doctorId: getTreatmentDoctorId(service.id),
            externalDoctorId: selectedVisit?.externalDoctorId ?? null,
            patientApprovalConfirmed: true,
            estimatedDurationMinutes: treatmentDurations[service.id] ?? service.estimatedDurationMinutes ?? 30,
            notes: treatmentNotes
          },
          currentUser?.role,
          currentUser?.assignedBranchId,
          currentUser?.id
        );
        createdTreatments.push(createdTreatment);
      }

      setTreatments((current) => [...createdTreatments, ...current]);
      setSuccessMsg(
        isAdditionalTreatmentForRevision
          ? `${createdTreatments.length} tindakan tambahan tersimpan sebagai BELUM DIMULAI. Mulai setelah persetujuan pasien; invoice menunggu tindakan ini selesai atau dibatalkan.`
            : `${createdTreatments.length} rencana tindakan tersimpan. Mulai tindakan setelah pasien menyetujui rencana dan estimasi biaya; harga final dicatat saat tindakan diselesaikan.`
      );
      setIsCreateOpen(false);
      setLockedVisitId(null);
      setIsAdditionalTreatmentForRevision(false);
      if (!embeddedVisitId) setSelectedVisitId("");
      setSelectedTreatmentServices([]);
      setOfficialTreatmentPrices({});
      setTreatmentPrices({});
      setTreatmentDurations({});
      setTreatmentDoctorIds({});
      setSelectedDoctorId("");
      setTreatmentNotes("");
      setPatientApprovalConfirmed(false);
    } catch (err: any) {
      if (createdTreatments.length > 0) {
        const createdIds = new Set(createdTreatments.map((treatment) => treatment.serviceId));
        setTreatments((current) => [...createdTreatments, ...current]);
        setSelectedTreatmentServices((current) =>
          current.filter((service) => !createdIds.has(service.id))
        );
        setTreatmentPrices((current) =>
          Object.fromEntries(Object.entries(current).filter(([serviceId]) => !createdIds.has(serviceId)))
        );
        setOfficialTreatmentPrices((current) =>
          Object.fromEntries(Object.entries(current).filter(([serviceId]) => !createdIds.has(serviceId)))
        );
        setTreatmentDurations((current) =>
          Object.fromEntries(Object.entries(current).filter(([serviceId]) => !createdIds.has(serviceId)))
        );
        const detail = err instanceof Error ? err.message : String(err);
        setError(
          `${createdTreatments.length} dari ${selectedTreatmentServices.length} tindakan berhasil dicatat. Tindakan lainnya gagal: ${detail}. Periksa daftar treatment sebelum mencoba lagi.`
        );
      } else {
        setError(err instanceof Error ? err.message : "Gagal membuat tindakan medis.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartTreatment = async (id: string, assignedAssistantId?: string | null) => {
    const treatment = treatments.find((item) => item.id === id);
    if (!treatment || !canStartTreatment(treatment) || startingTreatmentId) return false;
    if (!treatment.picAssistantId && !assignedAssistantId) {
      setError("PIC wajib ditetapkan sebelum tindakan dapat dimulai.");
      return false;
    }
    setStartingTreatmentId(id);
    setError(null);
    try {
      await treatmentRepo.startTreatmentJob(
        id,
        currentUser?.role,
        currentUser?.assignedBranchId,
        currentUser?.role === UserRole.DOCTOR ? currentUser.doctorId : currentUser?.id,
        {
          actorId: currentUser?.id,
          actorRole: currentUser?.role,
          actorNameSnapshot: currentUser?.name || "User Klinik",
          notes: "Memulai tindakan medis"
        }
      );
      setSuccessMsg("Status tindakan diubah ke DALAM PROSES");
      await loadData();
      return true;
    } catch (err: any) {
      setError(err.message || "Gagal memulai tindakan medis");
      return false;
    } finally {
      setStartingTreatmentId(null);
    }
  };

  const handleStartVisitPlan = async (visitId: string, visitTreatments: TreatmentJob[]) => {
    const startedTreatment = visitTreatments.find((treatment) =>
      Boolean(treatment.startedAt)
      || (treatment.status !== TreatmentJobStatus.BELUM_DIMULAI
        && treatment.status !== TreatmentJobStatus.DIBATALKAN)
    );
    const assigningUser = currentUser;
    if (!assigningUser || processingVisitId) return;
    const pending = visitTreatments.filter((treatment) =>
      treatment.status === TreatmentJobStatus.BELUM_DIMULAI
    );
    if (!pending.length || pending.some((treatment) => !canStartTreatment(treatment))) return;
    let assistantStaffId = visitAssistantAssignments[visitId]?.assistantStaffId
      || visitTreatments.find((treatment) => treatment.picAssistantId)?.picAssistantId
      || null;
    const canSetPicBeforeStart = !startedTreatment && canAssignVisitPic(visitTreatments);
    if (canSetPicBeforeStart) {
      assistantStaffId = getDefaultAssistantId(visitId, visitTreatments);
      if (!assistantStaffId) {
        const { candidates } = getAssistantCandidatesForVisit(visitId, visitTreatments);
        setAssistantEdit({
          visitId,
          selectedAssistantId: "",
          candidates
        });
        setError(candidates.length
          ? "Pilih PIC tindakan terlebih dahulu; sistem tidak menemukan satu default yang pasti."
          : "PIC wajib ada, tetapi tidak ada Asisten/Admin Cabang yang dapat dipilih. Periksa data staf dan jadwal.");
        return;
      }
    }
    if (!assistantStaffId) {
      setError("PIC wajib ditetapkan sebelum tindakan dapat dimulai.");
      return;
    }
    if (!canSetPicBeforeStart && pending.some((treatment) => !treatment.picAssistantId)) {
      setError("PIC belum tersimpan pada semua tindakan. Minta Dokter atau petugas berwenang pada tindakan eksternal memperbarui PIC sebelum memulai.");
      return;
    }
    setProcessingVisitId(visitId);
    setError(null);
    let startedCount = 0;
    try {
      if (canSetPicBeforeStart) {
        await treatmentRepo.assignAssistantToVisit(
          visitId,
          assistantStaffId,
          assigningUser.role,
          assigningUser.assignedBranchId,
          assigningUser.doctorId
        );
        setVisitAssistantAssignments((current) => ({
          ...current,
          [visitId]: {
            assistantStaffId,
            confirmedBy: assigningUser.id
          }
        }));
        setTreatments((current) => current.map((treatment) =>
          treatment.visitId === visitId && treatment.status !== TreatmentJobStatus.DIBATALKAN
            ? { ...treatment, picAssistantId: assistantStaffId }
            : treatment
        ));
      }
      for (const treatment of pending) {
        const started = await handleStartTreatment(treatment.id, assistantStaffId);
        if (!started) {
          setError(`Rencana baru dimulai sebagian (${startedCount} dari ${pending.length} tindakan). Periksa status tiap tindakan sebelum mencoba lagi.`);
          return;
        }
        startedCount += 1;
      }
      setSuccessMsg(`${startedCount} tindakan dalam rencana kunjungan mulai diproses bersama.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menetapkan Asisten dan memulai rencana tindakan.");
    } finally {
      setProcessingVisitId(null);
    }
  };

  const handleCancelTreatment = async (treatment: TreatmentJob) => {
    if (!canCancelTreatment(treatment) || !currentUser || submitting) return;
    const reason = cancellationReason.trim();
    if (!reason) {
      setError("Alasan pembatalan wajib diisi.");
      return;
    }
    if (treatment.status === TreatmentJobStatus.DALAM_PROSES && !cancellationNotPerformedConfirmed) {
      setError("Konfirmasi bahwa tindakan belum dikerjakan dan belum memakai bahan wajib diisi.");
      return;
    }
    setSubmitting(true);
    setError(null);
    let cancellationSaved = false;
    try {
      const cancelledTreatment = await treatmentRepo.cancelTreatmentJob(
        treatment.id,
        reason,
        currentUser.role,
        currentUser.assignedBranchId,
        currentUser.role === UserRole.DOCTOR ? currentUser.doctorId : currentUser.id,
        {
          actorId: currentUser.id,
          actorRole: currentUser.role,
          actorNameSnapshot: currentUser.name || "Petugas Klinik"
        },
        cancellationNotPerformedConfirmed
      );
      cancellationSaved = true;
      setTreatments((current) => current.map((item) =>
        item.id === cancelledTreatment.id ? cancelledTreatment : item
      ));
      setSelectedTreatment(cancelledTreatment);
      setCancellationReason("");
      setCancellationNotPerformedConfirmed(false);

      const visitTreatments = await treatmentRepo.getTreatmentsByVisit(cancelledTreatment.visitId);
      const allPlansClosed = visitTreatments.every(closesVisitForQueue);
      if (allPlansClosed) {
        const freshQueueItems = await repos.queue.getQueueByBranch(
          cancelledTreatment.branchId,
          currentUser.role,
          currentUser.assignedBranchId,
          currentUser.role === UserRole.DOCTOR ? currentUser.doctorId : null
        );
        const visitQueue = freshQueueItems.find((item) =>
          item.visitId === cancelledTreatment.visitId
        );
        const activeQueue = visitQueue?.status === "IN_CONSULTATION" ? visitQueue : undefined;
        if (activeQueue) {
          await repos.queue.finishService(
            activeQueue.id,
            currentUser.role,
            currentUser.assignedBranchId,
            currentUser.id
          );
        } else if (visitQueue?.status !== "COMPLETED") {
          throw new Error("Rencana berhasil dibatalkan, tetapi antrean kunjungan aktif tidak ditemukan.");
        }
        setSuccessMsg("Rencana dibatalkan, antrean ditutup, dan tindakan ini tidak akan ditagihkan.");
      } else {
        setSuccessMsg("Rencana tindakan dibatalkan dan tidak akan masuk invoice. Lanjutkan rencana lain pada kunjungan ini.");
      }
      await loadData();
      if (allPlansClosed) {
        onVisitFinished?.("Rencana tindakan ditutup dan kunjungan selesai. Tagihan dapat diproses Admin/Kasir.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal membatalkan rencana tindakan.";
      if (cancellationSaved) {
        await loadData();
        setError(`${message} Rencana sudah dibatalkan; periksa status antrean kunjungan.`);
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkTreatmentWaitingForLab = async (treatment: TreatmentJob) => {
    if (
      !currentUser
      || treatment.status !== TreatmentJobStatus.DALAM_PROSES
      || !canCompleteTreatment(treatment)
      || submitting
    ) return;
    const finalPriceSnapshot = Number(waitingLabFinalPrice);
    if (waitingLabFinalPrice.trim() === ""
      || !Number.isSafeInteger(finalPriceSnapshot)
      || finalPriceSnapshot < 0
      || finalPriceSnapshot > Number.MAX_SAFE_INTEGER) {
      setError("Masukkan harga final tindakan dalam Rupiah bulat dan tidak boleh negatif.");
      return;
    }
    if (!waitingLabPatientApprovalConfirmed) {
      setError("Konfirmasi bahwa pasien telah menyetujui harga final sebelum tindakan menunggu lab.");
      return;
    }
    if (!queueItems.some((item) =>
      item.visitId === treatment.visitId && item.status === "IN_CONSULTATION"
    )) {
      setError("Tindakan hanya dapat ditandai Menunggu Lab saat kunjungan ini sedang berlangsung di ruang konsultasi.");
      setTreatmentAwaitingLab(null);
      return;
    }
    setSubmitting(true);
    setTreatmentAwaitingLab(null);
    setError(null);
    let statusSaved = false;
    let requestSaved = false;
    try {
      if (!treatment.labRequestedAt && !hasActiveLabOrder(treatment)) {
        if (!canRequestLabOrder(treatment)) {
          throw new Error("Dokter penanggung jawab harus mengajukan permintaan order laboratorium terlebih dahulu.");
        }
        const requestedTreatment = await treatmentRepo.requestTreatmentLabOrder(
          treatment.id,
          currentUser.role,
          currentUser.assignedBranchId,
          currentUser.doctorId
        );
        requestSaved = true;
        setTreatments((current) => current.map((item) =>
          item.id === requestedTreatment.id ? requestedTreatment : item
        ));
        setSelectedTreatment(requestedTreatment);
      }
      const waitingTreatment = await treatmentRepo.markTreatmentWaitingForLab(
        treatment.id,
        { finalPriceSnapshot, patientApprovalConfirmed: true },
        currentUser.role,
        currentUser.assignedBranchId,
        currentUser.role === UserRole.DOCTOR ? currentUser.doctorId : currentUser.id,
        {
          actorId: currentUser.id,
          actorRole: currentUser.role,
          actorNameSnapshot: currentUser.name || "Petugas Klinik",
          notes: "Sesi klinis selesai; tindakan menunggu hasil laboratorium."
        }
      );
      statusSaved = true;
      setTreatments((current) => current.map((item) =>
        item.id === waitingTreatment.id ? waitingTreatment : item
      ));
      setSelectedTreatment(waitingTreatment);

      const visitTreatments = await treatmentRepo.getTreatmentsByVisit(waitingTreatment.visitId);
      const allPlansClosed = visitTreatments.every(closesVisitForQueue);
      if (allPlansClosed) {
        const freshQueueItems = await repos.queue.getQueueByBranch(
          waitingTreatment.branchId,
          currentUser.role,
          currentUser.assignedBranchId
        );
        const visitQueue = freshQueueItems.find((item) =>
          item.visitId === waitingTreatment.visitId
        );
        if (visitQueue?.status === "IN_CONSULTATION") {
          await repos.queue.finishService(
            visitQueue.id,
            currentUser.role,
            currentUser.assignedBranchId,
            currentUser.id
          );
        } else if (visitQueue?.status !== "COMPLETED") {
          throw new Error("Status Menunggu Lab tersimpan, tetapi antrean kunjungan aktif tidak ditemukan.");
        }
      }

      const message = allPlansClosed
        ? "Sesi ditutup dan tindakan menunggu lab. Admin dapat membuat invoice dan menerima DP selama menunggu hasil."
        : "Tindakan menunggu lab dengan harga final yang telah disetujui. Selesaikan tindakan lain pada kunjungan ini sebelum memanggil pasien berikutnya.";
      setSuccessMsg(message);
      await loadData();
      if (allPlansClosed) onVisitFinished?.(message);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal menandai tindakan menunggu lab.";
      setError(statusSaved
        ? `${message} Status Menunggu Lab sudah tersimpan; periksa atau akhiri antrean kunjungan.`
        : requestSaved
          ? `Permintaan order tersimpan, tetapi status Menunggu Lab gagal diperbarui: ${message}`
          : message);
      if (statusSaved || requestSaved) await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteTreatment = async (
    treatment: TreatmentJob,
    finalPriceSnapshot?: number
  ): Promise<boolean> => {
    if (!canCompleteTreatment(treatment) || !canCompleteNow(treatment) || completingTreatment) return false;
    const completingLabWait = treatment.status === TreatmentJobStatus.MENUNGGU_LAB;
    setCompletingTreatment(true);
    setError(null);
    let treatmentCompleted = false;
    let inventoryRecorded = false;
    let stockShortages: InventoryTreatmentStockShortage[] = [];
    const inventoryWarnings: string[] = [];
    let accrualCount = 0;
    let accrualError: string | null = null;
    try {
      const serviceCode = services.find((service) => service.id === treatment.serviceId)?.code
        || treatment.serviceNameSnapshot;
      const recipe = getInventoryTreatmentRecipe(serviceCode);
      if (!recipe) {
        inventoryWarnings.push(`Resep stok untuk layanan "${treatment.serviceNameSnapshot}" belum tersedia; tindakan tetap diselesaikan tanpa pencatatan stok otomatis.`);
      } else if (recipe.lines.length > 0) {
        let approvedMaterials: InventoryRecipeLine[] | null = null;
        try {
          approvedMaterials = await getApprovedInventoryTreatmentRecipe(treatment.branchId, serviceCode || "");
        } catch (recipeError: unknown) {
          const message = recipeError instanceof Error ? recipeError.message : String(recipeError);
          inventoryWarnings.push(`Resep khusus cabang gagal dimuat; resep standar digunakan. ${message}`);
        }
        if (!approvedMaterials && recipe.requiresBraceMaterialChoice) {
          inventoryWarnings.push("Resep khusus cabang belum disetujui; resep standar digunakan untuk tindakan ini.");
        }
        const materials = [...(approvedMaterials || recipe.lines)];
        const result = await recordTreatmentInventoryUsage({
          treatmentJobId: treatment.id,
          patientVisitId: treatment.visitId,
          branchId: treatment.branchId,
          serviceName: treatment.serviceNameSnapshot,
          materials,
          userName: currentUser?.name || "Dokter"
        });
        inventoryRecorded = true;
        stockShortages = result.shortages;
        try {
          setInventoryItems(await listInventoryItems(treatment.branchId));
        } catch (inventoryRefreshError: unknown) {
          const message = inventoryRefreshError instanceof Error ? inventoryRefreshError.message : String(inventoryRefreshError);
          inventoryWarnings.push(`Pemakaian tercatat, tetapi stok terbaru gagal dimuat: ${message}`);
        }
      }
    } catch (inventoryError: unknown) {
      const message = inventoryError instanceof Error ? inventoryError.message : String(inventoryError);
      inventoryWarnings.push(`Pemakaian bahan otomatis gagal dicatat; tindakan tetap diselesaikan dan stok perlu diperiksa: ${message}`);
    }

    const inventoryWarning = inventoryWarnings.length
      ? ` Peringatan stok: ${inventoryWarnings.join(" ")}`
      : "";
    try {
      const completedTreatment = await treatmentRepo.completeTreatmentJob(
        treatment.id,
        currentUser?.role,
        currentUser?.assignedBranchId,
        currentUser?.role === UserRole.DOCTOR ? currentUser.doctorId : currentUser?.id,
        {
          actorId: currentUser?.id,
          actorRole: currentUser?.role,
          actorNameSnapshot: currentUser?.name || "User Klinik",
          notes: finalPriceSnapshot === undefined
            ? "Menyelesaikan tindakan medis"
            : "Menyelesaikan tindakan dokter eksternal dan mencatat harga final"
        },
        finalPriceSnapshot === undefined
          ? undefined
          : { finalPriceSnapshot, patientApprovalConfirmed: true }
      );
      treatmentCompleted = true;
      setSelectedTreatment(null);
      try {
        if (!completedTreatment.externalDoctorId) {
          const createdAccruals = await repos.compensation.calculateAndAccrueForTreatment(completedTreatment.id);
          accrualCount = createdAccruals.length;
        }
      } catch (err: any) {
        accrualError = err.message || "Gagal mencatat akrual kompensasi.";
      }
      const visitTreatments = await treatmentRepo.getTreatmentsByVisit(completedTreatment.visitId);
      let unfinishedTreatments = visitTreatments.filter((item) => !closesVisitForQueue(item));
      const activeVisitQueue = queueItems.find((item) =>
        item.status === "IN_CONSULTATION"
        && (item.visitId === completedTreatment.visitId
          || (completingLabWait
            && item.patientId === completedTreatment.patientId
            && item.branchId === completedTreatment.branchId
            && item.doctorId === (completedTreatment.assignedDoctorId || completedTreatment.doctorId)))
      );
      let queueFinished = false;
      if (activeVisitQueue) {
        const currentVisitTreatments = activeVisitQueue.visitId === completedTreatment.visitId
          ? visitTreatments
          : await treatmentRepo.getTreatmentsByVisit(activeVisitQueue.visitId);
        const unfinishedInVisit = currentVisitTreatments.filter((item) => !closesVisitForQueue(item));
        const queueDoctorId = activeVisitQueue.doctorId
          || completedTreatment.assignedDoctorId
          || completedTreatment.doctorId;
        const readyLabTreatments = treatments.filter((item) =>
          item.id !== completedTreatment.id
          && item.patientId === activeVisitQueue.patientId
          && item.branchId === activeVisitQueue.branchId
          && item.status === TreatmentJobStatus.MENUNGGU_LAB
          && (item.assignedDoctorId || item.doctorId) === queueDoctorId
          && canCompleteTreatment(item)
          && hasReceivedLabInvoice(item)
        );
        unfinishedTreatments = [
          ...unfinishedInVisit,
          ...readyLabTreatments.filter((item) =>
            !unfinishedInVisit.some((unfinished) => unfinished.id === item.id)
          )
        ];
        if (unfinishedTreatments.length === 0) {
          await repos.queue.finishService(
            activeVisitQueue.id,
            currentUser?.role,
            currentUser?.assignedBranchId,
            currentUser?.id
          );
          queueFinished = true;
        }
      } else if (
        !completingLabWait
        && unfinishedTreatments.length === 0
        && !queueItems.some((item) =>
          item.visitId === completedTreatment.visitId && item.status === "COMPLETED"
        )
      ) {
        throw new Error("Antrean aktif untuk kunjungan ini tidak ditemukan.");
      }
      const shortageWarning = stockShortages.length
        ? ` Peringatan: stok resep kurang — ${stockShortages.map((shortage) =>
          `${shortage.itemCode} ${shortage.stockDeficit
            ? `minus ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(shortage.stockDeficit)}`
            : `belum terdaftar, kurang ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(shortage.shortage)}`}` +
          ` ${inventoryItems.find((item) => item.itemCode.toUpperCase() === shortage.itemCode.toUpperCase())?.unit || ""}`.trim()
        ).join(", ")}.`
        : "";
      const visitQueueAlreadyCompleted = queueItems.some((item) =>
        item.visitId === completedTreatment.visitId && item.status === "COMPLETED"
      );
      const visitFinished = unfinishedTreatments.length === 0
        && (queueFinished || visitQueueAlreadyCompleted);
      const completionMessage = visitFinished
        ? `Treatment selesai dan antrean ditutup. ${accrualCount} akrual kompensasi dicatat. Tagihan dapat diproses admin.${shortageWarning}${inventoryWarning}`
        : `Treatment selesai. ${accrualCount} akrual kompensasi dicatat. ${unfinishedTreatments.length > 0 ? "Selesaikan tindakan lain yang siap dituntaskan sebelum antrean ditutup." : "Tagihan dapat diproses admin."}${shortageWarning}${inventoryWarning}`;
      setSuccessMsg(completionMessage);
      await loadData();
      if (accrualError) {
        const compensationError = `Treatment selesai, tetapi akrual kompensasi gagal dicatat: ${accrualError}. Admin dapat mencoba sinkronisasi ulang di menu Kompensasi Dokter.`;
        setError(compensationError);
        if (visitFinished) onVisitFinished?.(completionMessage, compensationError);
      } else if (visitFinished) {
        onVisitFinished?.(completionMessage);
      }
      return true;
    } catch (err: any) {
      const shortageWarning = stockShortages.length
        ? ` Stok resep kurang: ${stockShortages.map((shortage) =>
          `${shortage.itemCode} ${shortage.stockDeficit
            ? `minus ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(shortage.stockDeficit)}`
            : `belum terdaftar, kurang ${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(shortage.shortage)}`}` +
          ` ${inventoryItems.find((item) => item.itemCode.toUpperCase() === shortage.itemCode.toUpperCase())?.unit || ""}`.trim()
        ).join(", ")}.`
        : "";
      setError(treatmentCompleted
        ? `Treatment sudah tersimpan selesai, tetapi antrean belum berhasil ditutup: ${err.message || "kesalahan tidak diketahui"}.${shortageWarning}${inventoryWarning} Silakan muat ulang dan periksa status kunjungan.`
        : inventoryRecorded
          ? `Stok bahan sudah dicatat, tetapi tindakan belum berhasil diselesaikan: ${err.message || "kesalahan tidak diketahui"}.${shortageWarning}${inventoryWarning} Coba Selesaikan kembali; stok tidak akan dipotong ulang.`
          : `${err.message || "Gagal menyelesaikan tindakan medis"}${shortageWarning}${inventoryWarning}`);
      return treatmentCompleted;
    } finally {
      setCompletingTreatment(false);
    }
  };

  const handleCompleteVisitPlan = (visitId: string, visitTreatments: TreatmentJob[]) => {
    if (processingVisitId || completingTreatment) return;
    const completable = visitTreatments.filter(canCompleteNow);
    const canFinishTogether = visitTreatments.every((treatment) =>
      canCompleteNow(treatment) || closesVisitForQueue(treatment)
    );
    if (!completable.length || !canFinishTogether || completable.some((treatment) => !canCompleteTreatment(treatment))) return;
    setError(null);
    setFinalTreatmentPrices(Object.fromEntries(completable
      .filter(canRecordFinalTreatmentPrice)
      .map((treatment) => [treatment.id, String(treatment.priceSnapshot ?? 0)])));
    setFinalPricePatientApprovalConfirmed(false);
    setPlanAwaitingCompletion({ visitId, treatments: visitTreatments });
  };

  const requestCompleteTreatment = (treatment: TreatmentJob) => {
    if (!canCompleteTreatment(treatment) || !canCompleteNow(treatment)) return;
    setError(null);
    setFinalTreatmentPrices(canRecordFinalTreatmentPrice(treatment)
      ? { [treatment.id]: String(treatment.priceSnapshot ?? 0) }
      : {});
    setFinalPricePatientApprovalConfirmed(false);
    setPlanAwaitingCompletion({ visitId: treatment.visitId, treatments: [treatment] });
  };

  const confirmCompleteVisitPlan = async () => {
    if (!planAwaitingCompletion || processingVisitId || completingTreatment) return;
    const { visitId, treatments: visitTreatments } = planAwaitingCompletion;
    const completable = visitTreatments.filter(canCompleteNow);
    const priceFinalizedTreatments = completable.filter(canRecordFinalTreatmentPrice);
    if (priceFinalizedTreatments.length > 0 && !finalPricePatientApprovalConfirmed) {
      setError("Konfirmasi persetujuan pasien atas harga final sebelum tindakan wajib dicatat.");
      return;
    }
    const finalPrices = new Map<string, number>();
    for (const treatment of priceFinalizedTreatments) {
      const price = Number(finalTreatmentPrices[treatment.id]);
      if (finalTreatmentPrices[treatment.id]?.trim() === ""
        || !Number.isSafeInteger(price)
        || price < 0
        || price > Number.MAX_SAFE_INTEGER) {
        setError(`Masukkan harga final yang valid untuk tindakan "${treatment.serviceNameSnapshot}".`);
        return;
      }
      finalPrices.set(treatment.id, price);
    }
    setPlanAwaitingCompletion(null);
    setProcessingVisitId(visitId);
    let completedCount = 0;
    try {
      for (const treatment of completable) {
        const completed = await handleCompleteTreatment(treatment, finalPrices.get(treatment.id));
        if (!completed) {
          setError(`Tindakan selesai sebagian (${completedCount} dari ${completable.length}). Periksa status dan stok tiap tindakan sebelum mencoba lagi.`);
          return;
        }
        completedCount += 1;
      }
      setSuccessMsg(`${completedCount} tindakan dalam rencana kunjungan berhasil diselesaikan bersama.`);
      await loadData();
    } finally {
      setProcessingVisitId(null);
    }
  };

  const handleFinishEmbeddedVisit = async () => {
    if (!embeddedVisitId || currentUser?.role !== UserRole.DOCTOR || processingVisitId) return;
    setIsFinishVisitConfirmOpen(false);
    setProcessingVisitId(embeddedVisitId);
    setError(null);
    try {
      const visitTreatments = await treatmentRepo.getTreatmentsByVisit(embeddedVisitId);
      const unfinishedTreatments = visitTreatments.filter((treatment) => !closesVisitForQueue(treatment));
      if (unfinishedTreatments.length > 0) {
        throw new Error("Selesaikan, batalkan, atau tandai Menunggu Lab untuk semua tindakan sebelum mengakhiri pemeriksaan.");
      }

      const activeQueueItem = queueItems.find((item) =>
        item.visitId === embeddedVisitId && item.status === "IN_CONSULTATION"
      );
      if (activeQueueItem) {
        await repos.queue.finishService(
          activeQueueItem.id,
          currentUser.role,
          currentUser.assignedBranchId,
          currentUser.id
        );
      } else if (!queueItems.some((item) =>
        item.visitId === embeddedVisitId && item.status === "COMPLETED"
      )) {
        throw new Error("Antrean aktif untuk kunjungan ini tidak ditemukan.");
      }

      setSuccessMsg("Pemeriksaan selesai. Tagihan dapat diproses Admin/Kasir.");
      await loadData();
      onVisitFinished?.("Pemeriksaan selesai. Tagihan dapat diproses Admin/Kasir.");
    } catch (finishError: unknown) {
      setError(finishError instanceof Error ? finishError.message : "Gagal mengakhiri pemeriksaan.");
    } finally {
      setProcessingVisitId(null);
    }
  };

  const handleResubmitTreatment = async (treatment: TreatmentJob) => {
    if (!canReviseTreatment(treatment) || submittingRevision) return;
    if (!revisedServiceId) {
      setError("Pilih jenis tindakan hasil koreksi.");
      return;
    }
    if (!Number.isSafeInteger(revisedTreatmentPrice) || revisedTreatmentPrice < 0) {
      setError("Harga tindakan harus berupa angka Rupiah bulat dan tidak boleh negatif.");
      return;
    }
    if (!revisionPatientApprovalConfirmed) {
      setError("Jelaskan harga hasil koreksi dan catat persetujuan lisan pasien sebelum mengirim ulang.");
      return;
    }
    setSubmittingRevision(true);
    setError(null);
    try {
      const updatedTreatment = await treatmentRepo.resubmitTreatmentToCashier(
        treatment.id,
        correctedTreatmentNotes,
        revisedServiceId,
        revisedTreatmentPrice,
        revisionPatientApprovalConfirmed,
        currentUser?.role,
        currentUser?.assignedBranchId,
        currentUser?.doctorId,
        {
          actorId: currentUser?.id,
          actorRole: currentUser?.role,
          actorNameSnapshot: currentUser?.name || "Dokter"
        }
      );
      setSelectedTreatment(updatedTreatment);
      setSuccessMsg("Koreksi tindakan berhasil disimpan. Tindakan kembali siap ditagihkan.");
      await loadData();
    } catch (err: any) {
      setError(err.message || "Gagal mengirim ulang koreksi tindakan");
    } finally {
      setSubmittingRevision(false);
    }
  };

  const handleAddTreatmentForRevision = async (treatment: TreatmentJob) => {
    if (!canReviseTreatment(treatment)) return;
    const visit = visits.find((item) => item.id === treatment.visitId);
    if (!visit) {
      setError("Data kunjungan untuk tindakan yang dikoreksi tidak ditemukan. Muat ulang halaman lalu coba kembali.");
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setSelectedTreatment(null);
    setIsAdditionalTreatmentForRevision(true);
    setLockedVisitId(visit.id);
    setSelectedVisitId(visit.id);
    setSelectedDoctorId(currentUser?.doctorId || "");
    setTreatmentDoctorIds({});
    setTreatmentNotes("");
    setPatientApprovalConfirmed(false);
    setIsCreateOpen(true);
    await prefillVisitTreatmentPlan(visit);
  };

  const handleRevisionServiceChange = async (serviceId: string) => {
    setRevisedServiceId(serviceId);
    setRevisionPatientApprovalConfirmed(false);
    const service = services.find((item) => item.id === serviceId);
    if (!selectedTreatment || !service) return;
    if (serviceId === selectedTreatment.serviceId) {
      setRevisedTreatmentPrice(selectedTreatment.priceSnapshot ?? service.basePrice);
      return;
    }

    setLoadingRevisionTariff(true);
    setError(null);
    try {
      const tariffs = await repos.config.getBranchTariffs(selectedTreatment.branchId);
      const branchTariff = tariffs.find((tariff) =>
        tariff.serviceId === serviceId && tariff.isActive !== false
      );
      setRevisedTreatmentPrice(branchTariff?.customPrice ?? service.basePrice);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat tarif cabang untuk tindakan koreksi.");
    } finally {
      setLoadingRevisionTariff(false);
    }
  };

  const handleAddManualActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTreatment || !currentUser) return;
    setAddingActivity(true);
    setError(null);
    try {
      await activityRepo.addActivity(
        {
          treatmentId: selectedTreatment.id,
          actorId: currentUser.id,
          actorRole: currentUser.role,
          actorNameSnapshot: currentUser.name || "Staff",
          activityType,
          branchId: selectedTreatment.branchId,
          notes: activityNotes
        },
        currentUser.role,
        currentUser.assignedBranchId,
        currentUser.role === UserRole.DOCTOR ? currentUser.doctorId : currentUser.id
      );
      setSuccessMsg(`Catatan Activity (${activityType}) berhasil ditambahkan`);
      setActivityNotes("");
      await loadActivities(selectedTreatment.id);
    } catch (err: any) {
      setError(err.message || "Gagal menambahkan Activity");
    } finally {
      setAddingActivity(false);
    }
  };

  const getVisitPlannedTreatments = (visit: PatientVisit) => {
    if (visit.plannedTreatments?.length) return visit.plannedTreatments;
    const booking = bookings.find((item) => item.id === visit.bookingId);
    if (booking?.plannedTreatments?.length) return booking.plannedTreatments;
    if (!booking?.serviceId) return [];
    const service = services.find((item) => item.id === booking.serviceId);
    return [{
      serviceId: booking.serviceId,
      serviceNameSnapshot: service?.name || booking.serviceId,
      estimatedDurationMinutes: service?.estimatedDurationMinutes
    }];
  };

  const prefillVisitTreatmentPlan = async (visit: PatientVisit) => {
    const requestId = ++plannedTariffRequestId.current;
    const plannedTreatments = getVisitPlannedTreatments(visit).filter((planned) =>
      !treatments.some((treatment) =>
        treatment.visitId === visit.id
        && treatment.serviceId === planned.serviceId
        && treatment.status !== TreatmentJobStatus.DIBATALKAN
      )
    );
    const matchedServices = plannedTreatments
      .map((planned) => services.find((service) =>
        service.id === planned.serviceId && service.isActive !== false
      ) || services.find((service) =>
        service.isActive !== false
        && service.name.trim().toLocaleLowerCase() === planned.serviceNameSnapshot.trim().toLocaleLowerCase()
      ))
      .filter((service): service is MasterService => Boolean(service));
    const uniqueServices = [...new Map(matchedServices.map((service) => [service.id, service])).values()];

    setSelectedTreatmentServices(uniqueServices);
    setTreatmentDurations(Object.fromEntries(plannedTreatments.flatMap((planned) => {
      const service = uniqueServices.find((item) => item.id === planned.serviceId);
      if (!service) return [];
      const duration = Number(planned.estimatedDurationMinutes);
      return [[service.id, Number.isFinite(duration) && duration > 0
        ? Math.min(300, Math.max(5, Math.round(duration)))
        : service.estimatedDurationMinutes ?? 30]];
    })));
    setPatientApprovalConfirmed(false);
    setError(null);
    setPlannedTariffError(false);

    if (uniqueServices.length === 0) {
      setOfficialTreatmentPrices({});
      setTreatmentPrices({});
      setLoadingPlannedTariffs(false);
      return;
    }

    setLoadingPlannedTariffs(true);
    try {
      const tariffs = await repos.config.getBranchTariffs(visit.branchId);
      if (requestId !== plannedTariffRequestId.current) return;
      const prices = Object.fromEntries(uniqueServices.map((service) => {
        const tariff = tariffs.find((item) => item.serviceId === service.id && item.isActive !== false);
        return [service.id, tariff?.customPrice ?? service.basePrice];
      }));
      setOfficialTreatmentPrices(prices);
      setTreatmentPrices(prices);
    } catch (tariffError: unknown) {
      if (requestId !== plannedTariffRequestId.current) return;
      setPlannedTariffError(true);
      setError(tariffError instanceof Error
        ? `Rencana tindakan terisi, tetapi tarif cabang gagal dimuat: ${tariffError.message}`
        : "Rencana tindakan terisi, tetapi tarif cabang gagal dimuat.");
      const prices = Object.fromEntries(uniqueServices.map((service) => [service.id, service.basePrice]));
      setOfficialTreatmentPrices(prices);
      setTreatmentPrices(prices);
    } finally {
      if (requestId === plannedTariffRequestId.current) setLoadingPlannedTariffs(false);
    }
  };

  // Filtered treatments
  const activeQueueVisitIds = new Set(
    queueItems.filter((item) => isActiveQueueStatus(item.status)).map((item) => item.visitId)
  );
  const revisionVisitIds = currentUser?.role === UserRole.DOCTOR
    ? new Set(treatments
        .filter((treatment) =>
          treatment.status === TreatmentJobStatus.PERLU_REVISI
          && !treatment.externalDoctorId
          && (treatment.assignedDoctorId || treatment.doctorId) === currentUser.doctorId
        )
        .map((treatment) => treatment.visitId))
    : new Set<string>();
  const eligibleVisits = visits.filter((visit) =>
    activeQueueVisitIds.has(visit.id)
    || revisionVisitIds.has(visit.id)
    || (
      isCompletedQueueVisitWithoutTreatment(queueItems, treatments, visit.id)
      && getVisitPlannedTreatments(visit).length > 0
    )
  );
  const selectedVisit = eligibleVisits.find((visit) => visit.id === selectedVisitId);
  const selectedVisitPlannedTreatments = selectedVisit ? getVisitPlannedTreatments(selectedVisit) : [];
  const selectedVisitBooking = bookings.find((booking) => booking.id === selectedVisit?.bookingId);
  const treatmentVisitDate = getOperationalDateString(selectedVisit?.visitDateTime);
  const scheduledDoctorsForVisit = selectedVisit
    ? getActiveDoctorsForSchedule(
        doctorsList,
        doctorSchedules || [],
        selectedVisit.branchId,
        treatmentVisitDate,
        branches
      )
    : [];
  const visitQueueItem = queueItems.find((item) => item.visitId === selectedVisitId);
  const assignedDoctorId = selectedVisit?.doctorId || visitQueueItem?.doctorId;
  const normalizeDoctorIdentifier = (identifier: string) =>
    identifier.trim().toLowerCase().replace(/^doc-/, "");
  const resolveDoctor = (identifier?: string | null) => {
    if (!identifier) return undefined;
    const normalizedId = normalizeDoctorIdentifier(identifier);
    return doctorsList.find((doctor) =>
      normalizeDoctorIdentifier(doctor.id) === normalizedId
      || (!!doctor.doctorCode && normalizeDoctorIdentifier(doctor.doctorCode) === normalizedId)
    );
  };
  const visitAssignedDoctor = resolveDoctor(assignedDoctorId);
  const returnedTreatmentDoctor = revisionVisitIds.has(selectedVisitId)
    ? resolveDoctor(currentUser?.doctorId)
    : undefined;
  const doctorsForVisit = [...new Map(
    [...scheduledDoctorsForVisit, visitAssignedDoctor, returnedTreatmentDoctor]
      .filter((doctor): doctor is DentalDoctor => Boolean(doctor))
      .map((doctor) => [doctor.id, doctor])
  ).values()];

  useEffect(() => {
    if (loading || !currentUser) return;
    const requestedVisitId = embeddedVisitId || new URLSearchParams(window.location.search).get("visitId");
    if (!requestedVisitId || processedVisitQuery.current === requestedVisitId) return;
    if (!eligibleVisits.some((visit) => visit.id === requestedVisitId)) return;

    processedVisitQuery.current = requestedVisitId;
    setLockedVisitId(requestedVisitId);
    setSelectedVisitId(requestedVisitId);
    const queueItem = queueItems.find((item) => item.visitId === requestedVisitId);
    const visit = eligibleVisits.find((item) => item.id === requestedVisitId);
    if (visit) void prefillVisitTreatmentPlan(visit);
    const requestedDoctor = resolveDoctor(
      currentUser.role === UserRole.DOCTOR
        ? currentUser.doctorId
        : visit?.doctorId || queueItem?.doctorId || currentUser.doctorId
    );
    setSelectedDoctorId(
      requestedDoctor?.id || ""
    );

    if (treatments.some((treatment) => treatment.visitId === requestedVisitId)) {
      setStatusFilter("ALL");
      setSearchQuery(requestedVisitId);
      setSuccessMsg("Treatment untuk kunjungan ini sudah tersedia. Tinjau atau tambahkan tindakan dari halaman ini.");
      return;
    }

    if (!embeddedVisitId) setIsCreateOpen(true);
  }, [currentUser, eligibleVisits, embeddedVisitId, loading, queueItems, treatments, services, bookings]);

  useEffect(() => {
    if (!selectedDoctorId || !selectedVisitId) return;
    if (!doctorsForVisit.some((doctor) => doctor.id === selectedDoctorId)) {
      setSelectedDoctorId("");
    }
  }, [selectedVisitId, selectedDoctorId, treatmentVisitDate, selectedVisit?.branchId, doctorSchedules, doctorsForVisit]);

  const getTreatmentPatientName = (treatment: TreatmentJob) => {
    const patient = patients.find((item) => item.id === treatment.patientId);
    if (patient?.fullName || patient?.name) return patient.fullName || patient.name;

    const visit = visits.find((item) => item.id === treatment.visitId);
    const bookingName = bookings.find((item) => item.id === visit?.bookingId)?.patientNameSnapshot;
    const queueName = queueItems.find((item) => item.visitId === treatment.visitId)?.patientNameSnapshot;
    return bookingName || queueName || "Nama pasien tidak tersedia";
  };

  const getVisitPatientName = (visit: PatientVisit) => {
    const patient = patients.find((item) => item.id === visit.patientId);
    if (patient?.fullName || patient?.name) return patient.fullName || patient.name;

    const bookingName = bookings.find((item) => item.id === visit.bookingId)?.patientNameSnapshot;
    const queueName = queueItems.find((item) => item.visitId === visit.id)?.patientNameSnapshot;
    return bookingName || queueName || "Nama pasien tidak tersedia";
  };

  const filteredTreatments = treatments.filter((tr) => {
    const isActive = tr.status === TreatmentJobStatus.BELUM_DIMULAI
      || tr.status === TreatmentJobStatus.DALAM_PROSES;
    const matchStatus = statusFilter === "ACTIVE"
      ? isActive
      : statusFilter === "ALL"
        || tr.status === statusFilter
        || (statusFilter === TreatmentJobStatus.SELESAI && tr.status === TreatmentJobStatus.DISERAHKAN);
    const q = searchQuery.toLowerCase();
    const matchQuery =
      !q ||
      tr.serviceNameSnapshot.toLowerCase().includes(q) ||
      tr.doctorNameSnapshot.toLowerCase().includes(q) ||
      tr.visitId.toLowerCase().includes(q) ||
      getTreatmentPatientName(tr).toLowerCase().includes(q) ||
      (tr.notes && tr.notes.toLowerCase().includes(q));

    const embeddedPatientId = visits.find((visit) => visit.id === embeddedVisitId)?.patientId;
    const matchesEmbeddedVisit = !embeddedVisitId
      || tr.visitId === embeddedVisitId
      || (tr.status === TreatmentJobStatus.MENUNGGU_LAB && tr.patientId === embeddedPatientId);
    return matchStatus && matchQuery && matchesEmbeddedVisit;
  });
  const matchedTreatmentIds = new Set(filteredTreatments.map((treatment) => treatment.id));
  const filteredTreatmentGroups = Array.from(
    treatments.reduce((groups, treatment) => {
      const current = groups.get(treatment.visitId) || [];
      current.push(treatment);
      groups.set(treatment.visitId, current);
      return groups;
    }, new Map<string, TreatmentJob[]>()).entries()
  )
    .map(([visitId, visitTreatments]) => ({ visitId, treatments: visitTreatments }))
    .filter((group) => group.treatments.some((treatment) => matchedTreatmentIds.has(treatment.id)));

  const countByStatus = (status: string) =>
    treatments.filter((t) =>
      t.status === status ||
      (status === TreatmentJobStatus.SELESAI && t.status === TreatmentJobStatus.DISERAHKAN)
    ).length;

  const formatActivityDateTime = (value?: string) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Jakarta"
    }).format(date);
  };

  const getStatusBadge = (status: TreatmentJobStatus | string) => {
    switch (status) {
      case TreatmentJobStatus.BELUM_DIMULAI:
      case "BELUM_DIMULAI":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <Clock className="w-3 h-3 mr-1 text-slate-500" />
            BELUM DIMULAI
          </span>
        );
      case TreatmentJobStatus.DALAM_PROSES:
      case "DALAM_PROSES":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Play className="w-3 h-3 mr-1 text-amber-600 animate-pulse" />
            DALAM PROSES
          </span>
        );
      case TreatmentJobStatus.MENUNGGU_LAB:
      case "MENUNGGU_LAB":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
            <Clock className="w-3 h-3 mr-1 text-violet-600" />
            MENUNGGU LAB
          </span>
        );
      case TreatmentJobStatus.SELESAI:
      case "SELESAI":
      case TreatmentJobStatus.DISERAHKAN:
      case "DISERAHKAN":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
            SELESAI
          </span>
        );
      case TreatmentJobStatus.PERLU_REVISI:
      case "PERLU_REVISI":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <AlertCircle className="w-3 h-3 mr-1 text-rose-600" />
            PERLU REVISI
          </span>
        );
      case TreatmentJobStatus.DIBATALKAN:
      case "DIBATALKAN":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            DIBATALKAN
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
            {status}
          </span>
        );
    }
  };

  const selectedTreatmentPatient = selectedTreatment
    ? patients.find((patient) => patient.id === selectedTreatment.patientId)
    : undefined;
  const selectedTreatmentVisit = selectedTreatment
    ? visits.find((visit) => visit.id === selectedTreatment.visitId)
    : undefined;
  const selectedTreatmentBranch = selectedTreatment
    ? branches.find((branch) => isBranchMatch(branch.id, selectedTreatment.branchId, branches))
    : undefined;
  const selectedTreatmentServiceCode = selectedTreatment
    ? services.find((service) => service.id === selectedTreatment.serviceId)?.code || selectedTreatment.serviceNameSnapshot
    : undefined;
  const selectedTreatmentRecipe = getInventoryTreatmentRecipe(selectedTreatmentServiceCode);
  const selectedTreatmentRecipeLines = approvedRecipeMaterials || selectedTreatmentRecipe?.lines || [];

  return (
    <div className={`${embeddedVisitId ? "p-3 sm:p-4 space-y-4" : "p-6 max-w-7xl mx-auto space-y-6"}`}>
      {!isCreateOpen && (
        <>
      {!embeddedVisitId && <OperationalHubTabs hub="queue_treatment" />}

      {/* Page Title & Controls Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-9 h-9 bg-teal-50 text-teal-600 rounded-xl flex items-center justify-center font-bold">
              <Stethoscope className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {embeddedVisitId ? "Rencana Tindakan Pasien" : "Daftar Tindakan Medis"}
            </h1>
            {!embeddedVisitId && (
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase bg-teal-100 text-teal-800">
                Phase 4A
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {embeddedVisitId
              ? "Rencana dari booking ditampilkan sebagai draft. Tinjau dan konfirmasi sebelum memulai tindakan; catat harga final setelah tindakan selesai."
              : "Catat beberapa tindakan dalam satu kunjungan. Dokter memulai tindakan dari daftar ini; setelah semuanya selesai, admin memproses satu invoice."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canCreateTreatment
            && (canManageTreatment || eligibleVisits.some((visit) => Boolean(visit.externalDoctorId)))
            && <button
            onClick={() => {
              setIsCreateOpen(true);
              setPatientApprovalConfirmed(false);
              if (selectedVisit) void prefillVisitTreatmentPlan(selectedVisit);
              if (currentUser?.role === UserRole.DOCTOR) {
                setSelectedDoctorId(currentUser.doctorId || "");
              }
            }}
            className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {embeddedVisitId ? "Tambah Tindakan" : "Catat Tindakan Kunjungan"}
          </button>}
        </div>
      </div>

      {currentUser?.role === UserRole.DOCTOR_ASSISTANT && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
          Asisten dapat memulai treatment dan mencatat aktivitas. Treatment dokter internal hanya dapat diselesaikan oleh dokter penanggung jawab. Untuk treatment dokter eksternal, asisten cabang berwenang dapat menyelesaikannya; stok resep dipotong saat treatment berhasil diselesaikan.
        </div>
      )}

      {/* Messages */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {labLoadWarning && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          {labLoadWarning}
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-4 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {embeddedVisitId && selectedVisitPlannedTreatments.length > 0 && (
        <section className="rounded-xl border border-sky-200 bg-sky-50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-xs font-bold text-sky-950">Rencana tindakan dari booking</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-sky-800">
                Ini masih rencana, belum menjadi tindakan atau tagihan. Tinjau dan koreksi sebelum meminta persetujuan pasien.
              </p>
            </div>
            {canCreateTreatment && (
              <button
                type="button"
                onClick={() => {
                  if (selectedVisit) void prefillVisitTreatmentPlan(selectedVisit);
                  if (currentUser?.role === UserRole.DOCTOR) {
                    setSelectedDoctorId(currentUser.doctorId || "");
                  }
                  setIsCreateOpen(true);
                }}
                className="inline-flex shrink-0 items-center justify-center rounded-lg bg-sky-700 px-3 py-2 text-[11px] font-bold text-white transition hover:bg-sky-800"
              >
                Tinjau & Koreksi Rencana
              </button>
            )}
          </div>
          <ul className="mt-3 space-y-1.5">
            {selectedVisitPlannedTreatments.map((planned, index) => {
              const serviceAvailable = services.some((service) =>
                service.id === planned.serviceId && service.isActive !== false
              );
              const alreadyRecorded = treatments.some((treatment) =>
                treatment.visitId === embeddedVisitId
                && treatment.serviceId === planned.serviceId
                && treatment.status !== TreatmentJobStatus.DIBATALKAN
              );
              return (
                <li
                  key={`${planned.serviceId}-${index}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-100 bg-white px-3 py-2 text-[11px]"
                >
                  <span className="font-semibold text-slate-800">{planned.serviceNameSnapshot}</span>
                  <span className={alreadyRecorded ? "text-emerald-700" : serviceAvailable ? "text-sky-700" : "text-amber-700"}>
                    {alreadyRecorded
                      ? "Sudah dicatat"
                      : serviceAvailable
                        ? "Belum dikonfirmasi dokter"
                        : "Layanan tidak tersedia di katalog aktif"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!embeddedVisitId && <>
      {/* Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div
          onClick={() => setStatusFilter("ALL")}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            statusFilter === "ALL"
              ? "bg-slate-900 text-white border-slate-900 shadow-md"
              : "bg-white text-slate-800 border-slate-100 hover:border-slate-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider block opacity-70">
            Total Tindakan
          </span>
          <span className="text-2xl font-black mt-1 block">
            {treatments.length}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter(TreatmentJobStatus.BELUM_DIMULAI)}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            statusFilter === TreatmentJobStatus.BELUM_DIMULAI
              ? "bg-slate-800 text-white border-slate-800 shadow-md"
              : "bg-white text-slate-800 border-slate-100 hover:border-slate-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider block text-slate-500">
            Belum Dimulai
          </span>
          <span className="text-2xl font-black mt-1 block text-slate-700">
            {countByStatus(TreatmentJobStatus.BELUM_DIMULAI)}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter(TreatmentJobStatus.DALAM_PROSES)}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            statusFilter === TreatmentJobStatus.DALAM_PROSES
              ? "bg-amber-600 text-white border-amber-600 shadow-md"
              : "bg-white text-slate-800 border-slate-100 hover:border-slate-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider block text-amber-600">
            Dalam Proses
          </span>
          <span className="text-2xl font-black mt-1 block text-amber-700">
            {countByStatus(TreatmentJobStatus.DALAM_PROSES)}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter(TreatmentJobStatus.SELESAI)}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            statusFilter === TreatmentJobStatus.SELESAI
              ? "bg-emerald-600 text-white border-emerald-600 shadow-md"
              : "bg-white text-slate-800 border-slate-100 hover:border-slate-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider block text-emerald-600">
            Selesai
          </span>
          <span className="text-2xl font-black mt-1 block text-emerald-700">
            {countByStatus(TreatmentJobStatus.SELESAI)}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter(TreatmentJobStatus.PERLU_REVISI)}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            statusFilter === TreatmentJobStatus.PERLU_REVISI
              ? "bg-rose-600 text-white border-rose-600 shadow-md"
              : "bg-white text-slate-800 border-slate-100 hover:border-slate-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider block text-rose-600">
            Perlu Revisi
          </span>
          <span className="text-2xl font-black mt-1 block text-rose-700">
            {countByStatus(TreatmentJobStatus.PERLU_REVISI)}
          </span>
        </div>

        <div
          onClick={() => setStatusFilter(TreatmentJobStatus.DIBATALKAN)}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            statusFilter === TreatmentJobStatus.DIBATALKAN
              ? "bg-slate-600 text-white border-slate-600 shadow-md"
              : "bg-white text-slate-800 border-slate-100 hover:border-slate-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider block text-slate-500">
            Dibatalkan
          </span>
          <span className="text-2xl font-black mt-1 block text-slate-600">
            {countByStatus(TreatmentJobStatus.DIBATALKAN)}
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nama tindakan, dokter, visit ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-slate-50/50"
          />
        </div>
        <div className="flex items-center gap-2 text-xs w-full sm:w-auto justify-end">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-500 font-medium">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Tindakan Aktif</option>
            <option value={TreatmentJobStatus.BELUM_DIMULAI}>BELUM DIMULAI</option>
            <option value={TreatmentJobStatus.DALAM_PROSES}>DALAM PROSES</option>
            <option value={TreatmentJobStatus.MENUNGGU_LAB}>MENUNGGU LAB</option>
            <option value={TreatmentJobStatus.SELESAI}>SELESAI</option>
            <option value={TreatmentJobStatus.PERLU_REVISI}>PERLU REVISI</option>
            <option value={TreatmentJobStatus.DIBATALKAN}>DIBATALKAN</option>
          </select>
        </div>
      </div>
      </>}

      {/* Treatment Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs font-medium">
            Memuat data tindakan medis...
          </div>
        ) : filteredTreatmentGroups.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            <Stethoscope className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            {treatments.length === 0
              ? "Belum ada tindakan yang dicatat. Pilih Catat Tindakan Kunjungan setelah pasien check-in untuk memilih tindakan."
              : statusFilter === "ACTIVE"
                ? "Tidak ada tindakan aktif. Pilih Semua Status untuk melihat tindakan yang sudah selesai."
                : searchQuery
                  ? "Tidak ada tindakan yang cocok dengan pencarian."
                  : "Tidak ada tindakan dengan status ini."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-3.5 px-4">Rencana Tindakan Kunjungan</th>
                  <th className="py-3.5 px-4">Status Rencana</th>
                  <th className="py-3.5 px-4 text-right">Aksi Bersama</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredTreatmentGroups.map(({ visitId, treatments: visitTreatments }) => {
                  const firstTreatment = visitTreatments[0];
                  const visit = visits.find((item) => item.id === visitId);
                  const visitBooking = bookings.find((booking) => booking.id === visit?.bookingId);
                  const pending = visitTreatments.filter((treatment) =>
                    treatment.status === TreatmentJobStatus.BELUM_DIMULAI
                  );
                  const inProgress = visitTreatments.filter((treatment) =>
                    treatment.status === TreatmentJobStatus.DALAM_PROSES
                  );
                  const canStartTogether = pending.length > 0
                    && visitTreatments.every((treatment) =>
                      treatment.status === TreatmentJobStatus.BELUM_DIMULAI
                      || treatment.status === TreatmentJobStatus.DALAM_PROSES
                      || treatment.status === TreatmentJobStatus.MENUNGGU_LAB
                      || treatment.status === TreatmentJobStatus.SELESAI
                      || treatment.status === TreatmentJobStatus.DISERAHKAN
                      || treatment.status === TreatmentJobStatus.DIBATALKAN
                    )
                    && pending.every(canStartTreatment);
                  const canFinishTogether = inProgress.length > 0
                    && visitTreatments.every((treatment) =>
                      treatment.status === TreatmentJobStatus.DALAM_PROSES
                      || treatment.status === TreatmentJobStatus.SELESAI
                      || treatment.status === TreatmentJobStatus.DISERAHKAN
                      || treatment.status === TreatmentJobStatus.MENUNGGU_LAB
                      || treatment.status === TreatmentJobStatus.DIBATALKAN
                    )
                    && inProgress.every(canCompleteNow)
                    && inProgress.every(canCompleteTreatment);
                  const completedCount = visitTreatments.filter((treatment) =>
                    treatment.status === TreatmentJobStatus.SELESAI
                    || treatment.status === TreatmentJobStatus.DISERAHKAN
                  ).length;
                  const cancelledCount = visitTreatments.filter((treatment) =>
                    treatment.status === TreatmentJobStatus.DIBATALKAN
                  ).length;
                  const waitingLabCount = visitTreatments.filter((treatment) =>
                    treatment.status === TreatmentJobStatus.MENUNGGU_LAB
                  ).length;
                  const groupBusy = processingVisitId === visitId;
                  const visitHasStarted = visitTreatments.some((treatment) =>
                    Boolean(treatment.startedAt)
                    || (treatment.status !== TreatmentJobStatus.BELUM_DIMULAI
                      && treatment.status !== TreatmentJobStatus.DIBATALKAN)
                  );
                  const assistantId = visitHasStarted
                    ? visitTreatments.find((treatment) => treatment.startedAt)?.picAssistantId
                      || visitTreatments.find((treatment) => treatment.picAssistantId)?.picAssistantId
                    : getDefaultAssistantId(visitId, visitTreatments);
                  const assistantName = (currentUser?.role === UserRole.DOCTOR ? treatmentPicStaff : staff)
                    .find((item) => item.id === assistantId)?.fullName;

                  return (
                    <tr key={visitId}>
                      <td colSpan={3} className="p-3 sm:p-4">
                        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                          <header className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/80 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                                <FileText className="h-4 w-4 text-teal-600" />
                                <span>{getTreatmentPatientName(firstTreatment)}</span>
                                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                                  {visitTreatments.length} tindakan dalam satu rencana
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                                <span>Kunjungan: {formatActivityDateTime(visit?.visitDateTime)}</span>
                                <span>{branches.find((branch) => isBranchMatch(branch.id, firstTreatment.branchId, branches))?.name || "Cabang"}</span>
                                <span>{firstTreatment.doctorNameSnapshot}</span>
                                {visitBooking?.gipalCaseId && (
                                  <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">
                                    Kasus GIPAL · Insersi
                                  </span>
                                )}
                                <span>{completedCount} selesai{waitingLabCount ? ` · ${waitingLabCount} menunggu lab` : ""}{cancelledCount ? ` · ${cancelledCount} batal` : ""}</span>
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="font-semibold text-slate-600">PIC Tindakan:</span>
                                {assistantEdit?.visitId === visitId ? (
                                  <>
                                    <select
                                      value={assistantEdit.selectedAssistantId}
                                      onChange={(event) => setAssistantEdit((current) => current
                                        ? { ...current, selectedAssistantId: event.target.value }
                                        : current)}
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                                    >
                                      <option value="" disabled>Pilih Asisten/PIC</option>
                                      {assistantEdit.candidates.map((candidate) => (
                                        <option key={candidate.staffId} value={candidate.staffId}>
                                          {candidate.fullName} · {candidate.position === StaffPosition.BRANCH_ADMIN ? "Admin Cabang" : "Asisten"}
                                          {candidate.isScheduledForBooking
                                            ? " · shift cabang"
                                            : candidate.attendanceState === "PRESENT"
                                              ? " · hadir"
                                              : ""}
                                        </option>
                                      ))}
                                    </select>
                                    {assistantEdit.candidates.length === 0 && (
                                      <span role="status" className="text-rose-700">
                                        Tidak ada Asisten/Admin Cabang aktif yang tersedia untuk cabang ini.
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      disabled={Boolean(processingVisitId || startingTreatmentId || !assistantEdit.selectedAssistantId)}
                                      onClick={() => void handleSaveVisitAssistant()}
                                      className="rounded-md bg-teal-700 px-2 py-1 font-semibold text-white disabled:opacity-50"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setAssistantEdit(null)}
                                      className="rounded-md px-2 py-1 font-medium text-slate-500 hover:bg-slate-100"
                                    >
                                      Batal
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span className={assistantName ? "font-semibold text-teal-800" : "text-slate-500"}>
                                      {assistantName || "Tidak ada default dari jadwal"}
                                    </span>
                                    {canAssignVisitPic(visitTreatments) && !visitHasStarted && (
                                      <button
                                        type="button"
                                        onClick={() => handleEditVisitAssistant(visitId, visitTreatments)}
                                        className="rounded-md px-2 py-1 font-semibold text-teal-700 hover:bg-teal-50"
                                      >
                                        Ubah PIC
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                              {canAssignVisitPic(visitTreatments) && !visitHasStarted && (
                                <p className="mt-1 text-[10px] text-slate-400">
                                  PIC wajib dipilih sebelum tindakan dimulai.
                                </p>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {canStartTogether && (
                                <button
                                  type="button"
                                  disabled={Boolean(processingVisitId || startingTreatmentId)}
                                  onClick={() => void handleStartVisitPlan(visitId, visitTreatments)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                  {groupBusy ? "Memulai..." : `Mulai ${pending.length} tindakan bersama`}
                                </button>
                              )}
                              {canFinishTogether && (
                                <button
                                  type="button"
                                  disabled={Boolean(processingVisitId || completingTreatment)}
                                  onClick={() => void handleCompleteVisitPlan(visitId, visitTreatments)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {groupBusy ? "Menyelesaikan..." : `Selesaikan ${inProgress.length} tindakan bersama`}
                                </button>
                              )}
                            </div>
                          </header>
                          <div className="divide-y divide-slate-100">
                            {visitTreatments.map((treatment) => (
                              <div key={treatment.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-slate-900">{treatment.serviceNameSnapshot}</span>
                                    {isGipalPrintService(treatment.serviceNameSnapshot) && (
                                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-bold text-violet-800">
                                        GIPAL · TAHAP CETAK
                                      </span>
                                    )}
                                    {isGipalInsertionService(treatment.serviceNameSnapshot) && (
                                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-bold text-violet-800">
                                        GIPAL · TAHAP INSERSI
                                      </span>
                                    )}
                                    {getStatusBadge(treatment.status)}
                                    {typeof treatment.priceSnapshot === "number" && (
                                      <span className="text-[10px] font-medium text-slate-500">
                                        {treatment.status === TreatmentJobStatus.SELESAI
                                          || treatment.status === TreatmentJobStatus.DISERAHKAN
                                          || treatment.status === TreatmentJobStatus.MENUNGGU_LAB
                                          ? "Harga final"
                                          : "Estimasi"}: Rp {treatment.priceSnapshot.toLocaleString("id-ID")}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
                                    <span>Estimasi {treatment.estimatedDurationMinutes || 30} menit</span>
                                    <span>Dibuat {formatActivityDateTime(treatment.createdAt)}</span>
                                    {treatment.startedAt && <span>Mulai {formatActivityDateTime(treatment.startedAt)}</span>}
                                    {(treatment.status === TreatmentJobStatus.SELESAI
                                      || treatment.status === TreatmentJobStatus.DISERAHKAN)
                                      && treatment.completedAt && (
                                      <span>Selesai {formatActivityDateTime(treatment.completedAt)}</span>
                                    )}
                                    {treatment.status === TreatmentJobStatus.MENUNGGU_LAB && (
                                      <span>Menunggu lab sejak {formatActivityDateTime(
                                        treatment.labRequestedAt || treatment.updatedAt
                                      )}</span>
                                    )}
                                  </div>
                                  {currentUser?.role === UserRole.DOCTOR
                                    && treatment.status === TreatmentJobStatus.DALAM_PROSES
                                    && requiresLabBeforeDoctorCompletion(treatment) && (
                                    <p className="mt-1 text-[10px] font-semibold text-violet-700">
                                      Cetak GIPAL wajib ditandai Menunggu Lab sebelum dapat diselesaikan.
                                    </p>
                                  )}
                                  {treatment.notes && <p className="mt-1 text-[10px] text-teal-700">{treatment.notes}</p>}
                                  {treatment.returnReason && treatment.status === TreatmentJobStatus.PERLU_REVISI && (
                                    <p className="mt-1 text-[10px] text-rose-700">Koreksi kasir: {treatment.returnReason}</p>
                                  )}
                                  {treatment.cancellationReason && treatment.status === TreatmentJobStatus.DIBATALKAN && (
                                    <p className="mt-1 text-[10px] text-slate-600">Alasan batal: {treatment.cancellationReason}</p>
                                  )}
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                  {canMarkTreatmentWaitingForLab(treatment) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setError(null);
                                        setWaitingLabFinalPrice(String(treatment.priceSnapshot ?? ""));
                                        setWaitingLabPatientApprovalConfirmed(false);
                                        setTreatmentAwaitingLab(treatment);
                                      }}
                                      disabled={submitting || processingVisitId === treatment.visitId}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      <FlaskConical className="h-3.5 w-3.5" />
                                      Tandai Menunggu Lab
                                    </button>
                                  )}
                                  {canReviseTreatment(treatment) && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedTreatment(treatment)}
                                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[10px] font-medium text-white hover:bg-rose-700"
                                    >
                                      Perbaiki catatan
                                    </button>
                                  )}
                                  {canCancelTreatment(treatment) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancellationReason("");
                                        setCancellationNotPerformedConfirmed(false);
                                        setSelectedTreatment(treatment);
                                      }}
                                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                                    >
                                      Batalkan item
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTreatment(treatment)}
                                    className="rounded-lg px-2.5 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                                  >
                                    Detail
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {(isFinishVisitConfirmOpen || planAwaitingCompletion) && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
            <section
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="treatment-confirm-title"
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#d6b96f] bg-[#fffdf8] shadow-2xl"
            >
              <header className="bg-gradient-to-r from-[#9b7625] via-[#bd963e] to-[#dfbd69] px-5 py-4 text-white">
                <h2 id="treatment-confirm-title" className="text-sm font-bold">
                  {planAwaitingCompletion ? "Selesaikan Rencana Tindakan" : "Akhiri Pemeriksaan"}
                </h2>
              </header>
              <div className="space-y-3 p-5 text-xs leading-relaxed text-slate-700">
                {planAwaitingCompletion ? (
                  <>
                    <p>
                      Catat penyelesaian {planAwaitingCompletion.treatments.filter((treatment) =>
                        canCompleteNow(treatment)
                      ).length} tindakan untuk {getTreatmentPatientName(planAwaitingCompletion.treatments[0])}.
                    </p>
                    {planAwaitingCompletion.treatments
                      .filter((treatment) =>
                        canCompleteNow(treatment)
                        && canRecordFinalTreatmentPrice(treatment)
                      )
                      .map((treatment) => (
                        <label key={treatment.id} className="block rounded-lg border border-slate-200 bg-white p-3 font-semibold text-slate-700">
                          {treatment.externalDoctorId ? "Harga final dokter eksternal" : "Harga final"} — {treatment.serviceNameSnapshot} (Rp)
                          <input
                            type="number"
                            min="0"
                            max={Number.MAX_SAFE_INTEGER}
                            step="1"
                            value={finalTreatmentPrices[treatment.id] ?? ""}
                            onChange={(event) => {
                              setFinalTreatmentPrices((current) => ({
                                ...current,
                                [treatment.id]: event.target.value
                              }));
                              setFinalPricePatientApprovalConfirmed(false);
                            }}
                            required
                            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm text-slate-800 focus:ring-2 focus:ring-teal-500"
                          />
                          <span className="mt-1 block font-normal text-slate-500">
                            Estimasi sebelumnya: Rp {(treatment.priceSnapshot ?? 0).toLocaleString("id-ID")}
                          </span>
                        </label>
                      ))}
                    {planAwaitingCompletion.treatments.some((treatment) =>
                      canCompleteNow(treatment)
                      && canRecordFinalTreatmentPrice(treatment)
                    ) && (
                      <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-950">
                        <input
                          type="checkbox"
                          checked={finalPricePatientApprovalConfirmed}
                          onChange={(event) => setFinalPricePatientApprovalConfirmed(event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                        />
                        <span>
                          Saya mengonfirmasi harga final yang ditetapkan dokter telah dijelaskan dan disetujui pasien sebelum tindakan dilakukan. Pencatatan ini dilakukan setelah tindakan selesai.
                        </span>
                      </label>
                    )}
                    <p className="rounded-lg border border-[#eadbb9] bg-[#faf6ec] p-3 text-[#735b20]">
                      Harga final yang disetujui pasien akan menjadi nilai tagihan. Pemakaian stok dan penyelesaian disimpan per tindakan.
                    </p>
                    {error && (
                      <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700">
                        {error}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p>Yakin ingin mengakhiri pemeriksaan pasien ini?</p>
                    <p className="rounded-lg border border-[#eadbb9] bg-[#faf6ec] p-3 text-[#735b20]">
                      Konsultasi tanpa tindakan tetap dapat diakhiri. Tindakan harus selesai, dibatalkan, atau berstatus Menunggu Lab. Tindakan Menunggu Lab belum dapat ditagihkan.
                    </p>
                  </>
                )}
              </div>
              <footer className="flex justify-end gap-2 border-t border-[#eadfc7] bg-[#fcfaf5] px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsFinishVisitConfirmOpen(false);
                    setPlanAwaitingCompletion(null);
                    setFinalPricePatientApprovalConfirmed(false);
                  }}
                  disabled={confirmingWorkflowAction || Boolean(planAwaitingCompletion && (
                    (planAwaitingCompletion.treatments.some((treatment) =>
                      canCompleteNow(treatment)
                      && canRecordFinalTreatmentPrice(treatment)
                    ) && !finalPricePatientApprovalConfirmed)
                    || planAwaitingCompletion.treatments.some((treatment) =>
                      canCompleteNow(treatment)
                      && canRecordFinalTreatmentPrice(treatment)
                      && (finalTreatmentPrices[treatment.id]?.trim() === ""
                        || !Number.isSafeInteger(Number(finalTreatmentPrices[treatment.id]))
                        || Number(finalTreatmentPrices[treatment.id]) < 0
                        || Number(finalTreatmentPrices[treatment.id]) > Number.MAX_SAFE_INTEGER)
                    )
                  ))}
                  className="rounded-lg border border-[#e5d7b8] bg-white px-4 py-2 text-xs font-semibold text-[#735b20] transition hover:bg-[#faf6ec] disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setConfirmingWorkflowAction(true);
                    try {
                      if (planAwaitingCompletion) await confirmCompleteVisitPlan();
                      else await handleFinishEmbeddedVisit();
                    } finally {
                      setConfirmingWorkflowAction(false);
                    }
                  }}
                  disabled={confirmingWorkflowAction || Boolean(planAwaitingCompletion && (
                    (planAwaitingCompletion.treatments.some((treatment) =>
                      canCompleteNow(treatment)
                      && canRecordFinalTreatmentPrice(treatment)
                    ) && !finalPricePatientApprovalConfirmed)
                    || planAwaitingCompletion.treatments.some((treatment) =>
                      canCompleteNow(treatment)
                      && canRecordFinalTreatmentPrice(treatment)
                      && (finalTreatmentPrices[treatment.id]?.trim() === ""
                        || !Number.isSafeInteger(Number(finalTreatmentPrices[treatment.id]))
                        || Number(finalTreatmentPrices[treatment.id]) < 0
                        || Number(finalTreatmentPrices[treatment.id]) > Number.MAX_SAFE_INTEGER)
                    )
                  ))}
                  className="rounded-lg bg-gradient-to-r from-[#9b7625] to-[#c5a059] px-4 py-2 text-xs font-bold text-white transition hover:from-[#80651f] hover:to-[#a98232] disabled:opacity-50"
                >
                  {confirmingWorkflowAction
                    ? "Memproses..."
                    : planAwaitingCompletion
                      ? planAwaitingCompletion.treatments.some((treatment) =>
                        canCompleteNow(treatment)
                        && canRecordFinalTreatmentPrice(treatment)
                      )
                        ? "Catat Harga Final & Selesaikan"
                        : "Selesaikan Tindakan"
                      : "Ya, Akhiri Pemeriksaan"}
                </button>
              </footer>
            </section>
          </div>
        )}
      </div>
      {embeddedVisitId && currentUser?.role === UserRole.DOCTOR && (
        <footer className="flex flex-col gap-3 rounded-2xl border border-[#eadbb9] bg-gradient-to-r from-white via-[#fffdf8] to-[#f7e9c9] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-bold text-slate-800">Pemeriksaan sudah selesai?</h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-slate-600">
              Akhiri kunjungan setelah konsultasi selesai dan semua tindakan selesai, dibatalkan, atau menunggu lab. Kasus yang menunggu lab tetap terbuka dan belum dapat ditagihkan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsFinishVisitConfirmOpen(true)}
            disabled={Boolean(processingVisitId || completingTreatment)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#9b7625] to-[#c5a059] px-5 py-3 text-sm font-bold text-white shadow-md transition hover:from-[#80651f] hover:to-[#a98232] focus:outline-none focus:ring-2 focus:ring-[#c5a059] focus:ring-offset-2 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {processingVisitId === embeddedVisitId ? "Mengakhiri..." : "Akhiri Pemeriksaan"}
          </button>
        </footer>
      )}

        </>
      )}

      {isCreateOpen && (
        <main className="space-y-6">
          {!embeddedVisitId && <OperationalHubTabs hub="queue_treatment" />}
          <section className="mx-auto max-w-7xl space-y-5 overflow-hidden rounded-2xl border border-[#eadbb9] bg-[#fffdf8] p-4 shadow-xl md:p-6">
            <div className="-mx-4 -mt-4 flex items-center justify-between border-b border-[#eadbb9] bg-gradient-to-r from-[#9b7625] via-[#bd963e] to-[#dfbd69] px-4 py-4 text-white md:-mx-6 md:-mt-6 md:px-6">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Stethoscope className="w-4 h-4 text-white" />
                {isAdditionalTreatmentForRevision
                  ? "Tambah Tindakan untuk Kunjungan Koreksi"
                  : "Rencana Tindakan Kunjungan"}
              </h3>
              <button
                onClick={() => {
                  setIsCreateOpen(false);
                  setLockedVisitId(null);
                  setIsAdditionalTreatmentForRevision(false);
                  setPatientApprovalConfirmed(false);
                }}
                className="rounded-lg border border-white/50 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/15"
              >
                Kembali
              </button>
            </div>

            <form onSubmit={handleCreateTreatment} className="space-y-4 text-sm">
              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {successMsg && (
                <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}
              {isAdditionalTreatmentForRevision && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  Tindakan tambahan akan dibuat sebagai tindakan baru berstatus BELUM DIMULAI, bukan mengganti tindakan yang dikembalikan. Jelaskan estimasi biaya dan minta persetujuan pasien. Invoice baru dapat diproses setelah tindakan ini selesai atau dibatalkan.
                </div>
              )}

              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.35fr)] lg:gap-6">
                <div className="bg-gold-card-textured order-2 space-y-3 rounded-2xl border border-amber-300 p-3 shadow-sm md:p-4 lg:order-2">
                  <div>
                    <h4 className="text-sm font-bold text-amber-950">Tindakan Medis</h4>
                    <p className="mt-0.5 text-[11px] text-slate-500">Centang satu atau beberapa tindakan untuk kunjungan ini.</p>
                  </div>
              <div>
                <label className="block text-slate-700 font-semibold mb-1.5 flex items-center justify-between">
                  <span>Pilih Tindakan (bisa lebih dari satu) *</span>
                  {selectedTreatmentServices.length > 0 && (
                    <span className="text-[11px] text-amber-700 font-semibold">
                      {selectedTreatmentServices.length} tindakan dipilih
                    </span>
                  )}
                </label>
                <div className="border border-amber-200 rounded-xl overflow-hidden bg-white shadow-sm max-h-80 overflow-y-auto">
                  <TreatmentPicker
                    multiSelect
                    selectedServiceIds={selectedTreatmentServices.map((service) => service.id)}
                    branchId={
                      visits.find((v) => v.id === selectedVisitId)?.branchId ||
                      currentUser?.assignedBranchId ||
                      "branch-gebang"
                    }
                    onSelectServices={(nextServices, effectivePrices = {}) => {
                      plannedTariffRequestId.current += 1;
                      setLoadingPlannedTariffs(false);
                      setPatientApprovalConfirmed(false);
                      setPlannedTariffError(false);
                      setSelectedTreatmentServices(nextServices);
                      setOfficialTreatmentPrices((current) => Object.fromEntries(
                        nextServices.map((service) => [
                          service.id,
                          current[service.id] ?? effectivePrices[service.id] ?? service.basePrice
                        ])
                      ));
                      setTreatmentPrices((current) => Object.fromEntries(
                        nextServices.map((service) => [
                          service.id,
                          current[service.id] ?? effectivePrices[service.id] ?? service.basePrice
                        ])
                      ));
                      setTreatmentDurations((current) => Object.fromEntries(
                        nextServices.map((service) => [
                          service.id,
                          current[service.id] ?? service.estimatedDurationMinutes ?? 30
                        ])
                      ));
                    }}
                  />
                </div>
                {services.length === 0 && (
                  <p className="mt-1.5 text-[11px] text-amber-700">
                    Belum ada jenis tindakan aktif yang dapat dibaca dari Supabase. Minta admin memeriksa katalog master tindakan.
                  </p>
                )}
              </div>

                </div>

                <div className="bg-gold-card-textured order-1 space-y-4 rounded-2xl border border-amber-300 p-3 shadow-sm md:p-4 lg:order-1">
                  <div>
                    <h4 className="text-sm font-bold text-amber-950">Data Kunjungan</h4>
                    <p className="mt-0.5 text-[11px] text-slate-500">Pastikan pasien dan dokter penanggung jawab sudah benar.</p>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">Pilih Pasien / Kunjungan *</label>
                    <select
                      value={selectedVisitId}
                      onChange={(e) => {
                        setSelectedVisitId(e.target.value);
                        const nextVisit = eligibleVisits.find((visit) => visit.id === e.target.value);
                        const nextQueueItem = queueItems.find((item) => item.visitId === e.target.value);
                        setSelectedDoctorId(
                          currentUser?.role === UserRole.DOCTOR
                            ? currentUser.doctorId || ""
                            : nextVisit?.externalDoctorId
                            ? nextVisit.doctorId || nextQueueItem?.doctorId || ""
                            : nextVisit?.doctorId || nextQueueItem?.doctorId || ""
                        );
                        setTreatmentDoctorIds({});
                        if (nextVisit) {
                          void prefillVisitTreatmentPlan(nextVisit);
                        } else {
                          setSelectedTreatmentServices([]);
                          setOfficialTreatmentPrices({});
                          setTreatmentPrices({});
                          setTreatmentDurations({});
                          setPatientApprovalConfirmed(false);
                        }
                      }}
                      required
                      disabled={Boolean(lockedVisitId)}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-800 focus:ring-2 focus:ring-teal-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                    >
                      <option value="">-- Pilih Pasien / Kunjungan --</option>
                      {eligibleVisits.map((visit) => (
                        <option key={visit.id} value={visit.id}>
                          {getVisitPatientName(visit)} — {visit.visitType} • {branches.find((branch) => isBranchMatch(branch.id, visit.branchId, branches))?.name || "Cabang"}
                        </option>
                      ))}
                    </select>
                    {lockedVisitId && (
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Kunjungan dikunci sesuai pasien dari antrean.
                      </p>
                    )}
                    {(selectedVisit?.plannedTreatments?.length || 0) > 0 && (
                      <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-2.5 text-[11px] text-sky-900">
                        <div className="font-bold">Rencana dari booking — sudah dipilih sebagai draft</div>
                        <div className="mt-1">
                          {selectedVisit?.plannedTreatments?.map((planned) => {
                            const alreadyRecorded = treatments.some((treatment) =>
                              treatment.visitId === selectedVisit.id
                              && treatment.serviceId === planned.serviceId
                              && treatment.status !== TreatmentJobStatus.DIBATALKAN
                            );
                            return `${planned.serviceNameSnapshot}${alreadyRecorded ? " (sudah dicatat)" : ""}`;
                          }).join(", ")}
                        </div>
                        <p className="mt-1 text-sky-800">
                          Dokter dapat mengoreksi pilihan sebelum meminta persetujuan pasien dan memulai tindakan.
                        </p>
                        {(selectedVisit?.plannedTreatments || []).some((planned) =>
                          !services.some((service) => service.id === planned.serviceId && service.isActive !== false)
                        ) && (
                          <p className="mt-1 font-semibold text-amber-800">
                            Sebagian layanan booking tidak tersedia di katalog aktif; pilih layanan pengganti secara manual.
                          </p>
                        )}
                      </div>
                    )}
                    {eligibleVisits.length === 0 && (
                      <p className="mt-1.5 text-[11px] text-amber-700">
                        Belum ada pasien check-in dengan antrean aktif. Pilih pasien setelah check-in di menu Antrean.
                      </p>
                    )}
                  </div>

                  {selectedVisit && (
                    <div className="rounded-xl border border-amber-200 bg-white/80 p-3 text-xs shadow-xs">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Pasien terpilih</div>
                      <div className="mt-1 font-bold text-slate-900">{getVisitPatientName(selectedVisit)}</div>
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        {branches.find((branch) => isBranchMatch(branch.id, selectedVisit.branchId, branches))?.name || "Cabang"} · {selectedVisit.visitType}
                      </div>
                      {selectedVisit.complaint && (
                        <p className="mt-2 border-t border-amber-100 pt-2 text-[11px] leading-relaxed text-slate-600">
                          Keluhan: {selectedVisit.complaint}
                        </p>
                      )}
                      {selectedVisitBooking?.gipalCaseId && (
                        <p className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-2 text-[11px] leading-relaxed text-violet-900">
                          Booking Insersi GIPAL untuk kasus {selectedVisitBooking.gipalCaseId}. Catat tindakan Insersi yang direncanakan agar otomatis tertaut ke invoice paket; jangan buat invoice tindakan kedua.
                        </p>
                      )}
                      {!selectedVisitBooking?.gipalCaseId && selectedTreatmentServices.some((service) =>
                        isGipalPrintService(service.name)
                      ) && (
                        <p className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-2 text-[11px] leading-relaxed text-violet-900">
                          Cetak GIPAL adalah tahap pertama. Setelah cetakan dikirim ke lab, tandai tindakan Menunggu Lab. Harga final dokter saat Cetak menjadi total paket; DP dibayar saat Cetak, lalu sisanya dilunasi saat Insersi pada invoice yang sama. Jangan buat invoice tindakan kedua.
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      {selectedVisit?.externalDoctorId ? "Dokter Eksternal yang Ditugaskan" : "Dokter Default Tindakan *"}
                    </label>
                    {selectedVisit?.externalDoctorId ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {externalDoctors.find((doctor) => doctor.id === selectedVisit.externalDoctorId)?.full_name
                          || "Dokter eksternal"}
                        <div className="mt-1 text-[11px] text-amber-800">
                          Dokter internal pada data tindakan hanya menjadi referensi kunjungan.
                        </div>
                      </div>
                    ) : (
                      <>
                        <select
                          value={selectedDoctorId}
                          onChange={(e) => setSelectedDoctorId(e.target.value)}
                          required
                          disabled={currentUser?.role === UserRole.DOCTOR}
                          className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-800 focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100"
                        >
                          <option value="">-- Pilih Dokter Default --</option>
                          {doctorsForVisit.map((doctor: DentalDoctor) => (
                            <option key={doctor.id} value={doctor.id}>
                              {doctor.name} ({doctor.specialization})
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                          Dokter check-in menjadi pilihan awal. Jika dokter pelaksana berbeda, atur dokter pada masing-masing tindakan di ringkasan.
                        </p>
                      </>
                    )}
                    {selectedVisitId && doctorsForVisit.length === 0 && (
                      <p className="mt-1.5 text-[11px] text-amber-700">
                        Tidak ada dokter yang terjadwal atau terhubung sebagai penanggung jawab kunjungan ini. Periksa data dokter dan jadwal cabang.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">Catatan Klinik / Posisi Gigi (Opsional)</label>
                    <textarea
                      rows={2}
                      placeholder="Contoh: Tambal gigi molar kanan atas #16"
                      value={treatmentNotes}
                      onChange={(e) => setTreatmentNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 p-2.5 text-xs text-slate-800 focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

              {selectedTreatmentServices.length > 0 && (
                <section className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/40 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="text-xs font-bold text-slate-800">Ringkasan tindakan kunjungan</h4>
                    <span className="text-[11px] font-semibold text-teal-700">
                      {selectedTreatmentServices.length} tindakan
                    </span>
                  </div>
                  <div className="space-y-2">
                    {selectedTreatmentServices.map((service) => (
                      <div key={service.id} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-800">{service.name}</div>
                          <div className="text-[10px] font-medium text-amber-700">
                            Estimasi tarif: Rp {(officialTreatmentPrices[service.id] ?? service.basePrice).toLocaleString("id-ID")}
                          </div>
                        </div>
                        {selectedVisit?.externalDoctorId ? (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-900">
                            Pelaksana: {externalDoctors.find((doctor) => doctor.id === selectedVisit.externalDoctorId)?.full_name || "Dokter eksternal"}
                          </div>
                        ) : (
                          <label className="text-[10px] font-semibold text-slate-500">
                            Dokter pelaksana tindakan *
                            <select
                              value={getTreatmentDoctorId(service.id)}
                              onChange={(event) => setTreatmentDoctorIds((current) => ({
                                ...current,
                                [service.id]: event.target.value
                              }))}
                              required
                              disabled={currentUser?.role === UserRole.DOCTOR}
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100"
                            >
                              <option value="">-- Pilih Dokter --</option>
                              {doctorsForVisit.map((doctor: DentalDoctor) => (
                                <option key={doctor.id} value={doctor.id}>
                                  {doctor.name} ({doctor.specialization})
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className="text-[10px] font-semibold text-slate-500">
                          Estimasi durasi (menit)
                          <input
                            type="number"
                            min="5"
                            max="300"
                            step="1"
                            value={treatmentDurations[service.id] ?? service.estimatedDurationMinutes ?? 30}
                            onChange={(event) => setTreatmentDurations((current) => ({
                              ...current,
                              [service.id]: event.target.value === "" ? 0 : Number(event.target.value)
                            }))}
                            required
                            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs text-slate-800 focus:ring-2 focus:ring-teal-500"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 border-t border-teal-100 pt-2 text-[11px] font-semibold text-slate-700">
                    <span>
                      Total estimasi: {selectedTreatmentServices.reduce(
                        (total, service) => total + (treatmentDurations[service.id] ?? service.estimatedDurationMinutes ?? 30),
                        0
                      )} menit
                    </span>
                    <span>
                      Estimasi biaya: Rp {selectedTreatmentServices.reduce(
                        (total, service) => total + (treatmentPrices[service.id] ?? service.basePrice),
                        0
                      ).toLocaleString("id-ID")}
                    </span>
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-500">
                    Pilihan ini adalah rencana awal dan estimasi tarif cabang. Dokter mengoreksi rencana sebelum tindakan; setelah tindakan selesai, dokter mencatat harga final yang telah disetujui pasien. Invoice hanya memuat tindakan yang selesai.
                  </p>
                </section>
              )}

                  <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-white/80 p-3 text-[11px] leading-relaxed text-slate-700">
                    <input
                      type="checkbox"
                      checked={patientApprovalConfirmed}
                      onChange={(event) => setPatientApprovalConfirmed(event.target.checked)}
                      required
                      className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                    />
                    <span>
                      Saya mengonfirmasi rencana tindakan dan estimasi biaya telah dijelaskan kepada pasien, dan pasien menyetujuinya sebelum tindakan dimulai.
                    </span>
                  </label>

                  <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-100 pt-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setLockedVisitId(null);
                    setIsAdditionalTreatmentForRevision(false);
                    setPatientApprovalConfirmed(false);
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || loadingPlannedTariffs || plannedTariffError || !selectedVisitId || selectedTreatmentServices.length === 0 || (!selectedVisit?.externalDoctorId && selectedTreatmentServices.some((service) => !getTreatmentDoctorId(service.id))) || !doctorsForVisit.length || !patientApprovalConfirmed}
                  className="rounded-lg bg-gradient-to-r from-[#9b7625] to-[#c5a059] px-4 py-2 font-semibold text-white shadow-sm transition hover:from-[#80651f] hover:to-[#a98232] disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : loadingPlannedTariffs ? "Memuat tarif..." : "Simpan Rencana Tindakan"}
                </button>
              </div>
                </div>
              </div>
            </form>
          </section>
        </main>
      )}

      {/* Detail Modal */}
      {selectedTreatment && (
        <div className={`fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 ${embeddedVisitId ? "z-[70]" : "z-50"} overflow-y-auto`}>
          <div className="my-8 w-full max-w-2xl space-y-4 overflow-hidden rounded-2xl border border-[#eadbb9] bg-[#fffdf8] p-6 shadow-2xl">
            <div className="-mx-6 -mt-6 flex items-center justify-between border-b border-[#eadbb9] bg-gradient-to-r from-[#9b7625] via-[#bd963e] to-[#dfbd69] px-6 py-4 text-white">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Stethoscope className="h-4 w-4 text-white" />
                Detail Tindakan & Riwayat Aktivitas
              </h3>
              <button
                onClick={() => setSelectedTreatment(null)}
                className="rounded-lg p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700">
              <div className="space-y-3">
                <div className="bg-slate-50 p-3 rounded-xl space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Tindakan Medis</div>
                <div className="font-bold text-slate-900 text-sm">{selectedTreatment.serviceNameSnapshot}</div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="border border-slate-100 p-2.5 rounded-xl">
                    <div className="text-[10px] uppercase text-slate-400 font-semibold">Dokter (Snapshot)</div>
                    <div className="font-semibold text-slate-800 mt-0.5">{selectedTreatment.doctorNameSnapshot}</div>
                  </div>
                  <div className="border border-slate-100 p-2.5 rounded-xl">
                    <div className="text-[10px] uppercase text-slate-400 font-semibold">Status Saat Ini</div>
                    <div className="mt-1">{getStatusBadge(selectedTreatment.status)}</div>
                  </div>
                </div>

                <div className="border border-slate-100 p-2.5 rounded-xl space-y-1">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Informasi Kunjungan</div>
                  <div className="font-semibold text-slate-800">
                    Pasien: {selectedTreatmentPatient?.fullName || selectedTreatmentPatient?.name || (selectedTreatment ? getTreatmentPatientName(selectedTreatment) : "Nama pasien tidak tersedia")}
                  </div>
                  {selectedTreatmentPatient && getPatientMedicalRecordNumber(selectedTreatmentPatient, selectedTreatment.branchId) && (
                    <div>No. Rekam Medis: {getPatientMedicalRecordNumber(selectedTreatmentPatient, selectedTreatment.branchId)}</div>
                  )}
                  <div>
                    Cabang: {selectedTreatmentBranch?.name || "Cabang tidak tersedia"}
                  </div>
                  <div>
                    Tanggal kunjungan: {formatActivityDateTime(selectedTreatmentVisit?.visitDateTime)}
                  </div>
                  {currentUser?.role === UserRole.DOCTOR && selectedTreatment.patientId && (
                    <button
                      type="button"
                      onClick={() => navigate(`/doctor/patients?patientId=${encodeURIComponent(selectedTreatment.patientId)}`)}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 transition-colors hover:bg-sky-100"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Buka Rekam Medis
                    </button>
                  )}
                </div>

                {currentUser?.role === UserRole.SUPER_ADMIN
                  && (selectedTreatment.status === TreatmentJobStatus.SELESAI
                    || selectedTreatment.status === TreatmentJobStatus.DISERAHKAN) && (
                  <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-bold text-amber-900">Koreksi PIC & insentif</div>
                        <div className="text-[10px] text-amber-800">
                          PIC kunjungan saat ini: {treatmentPicStaff.find((candidate) =>
                            candidate.id === (selectedTreatment.picAssistantId
                              || visitAssistantAssignments[selectedTreatment.visitId]?.assistantStaffId)
                          )?.fullName || staff.find((candidate) =>
                            candidate.id === (selectedTreatment.picAssistantId
                              || visitAssistantAssignments[selectedTreatment.visitId]?.assistantStaffId)
                          )?.fullName || "Belum tercatat"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsPicCorrectionOpen((open) => !open)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Pencil className="h-3 w-3" />
                        {isPicCorrectionOpen ? "Tutup" : "Ubah PIC"}
                      </button>
                    </div>
                    {isPicCorrectionOpen && (
                      <div className="space-y-2 border-t border-amber-200 pt-2">
                        <p className="text-[10px] leading-relaxed text-amber-900">
                          Koreksi berlaku untuk semua tindakan aktif pada kunjungan ini. Sistem menolak perubahan jika insentif sudah masuk rincian payroll atau memiliki jurnal.
                        </p>
                        <label className="block text-[10px] font-semibold text-slate-700">
                          PIC pengganti *
                          <select
                            value={picCorrectionAssistantId}
                            onChange={(event) => setPicCorrectionAssistantId(event.target.value)}
                            disabled={isCorrectingPic}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 disabled:bg-slate-100"
                          >
                            <option value="">Pilih Asisten/Admin Cabang</option>
                            {picCorrectionAssistantId
                              && !treatmentPicStaff.some((candidate) => candidate.id === picCorrectionAssistantId)
                              && (
                                <option value={picCorrectionAssistantId}>
                                  {staff.find((candidate) => candidate.id === picCorrectionAssistantId)?.fullName || "PIC saat ini"} (sudah tidak aktif)
                                </option>
                              )}
                            {treatmentPicStaff.filter((candidate) =>
                              (Boolean(candidate.branchId)
                                && isBranchMatch(candidate.branchId, selectedTreatment.branchId, branches))
                              || staffShiftAssignments.some((assignment) =>
                                assignment.staffId === candidate.id
                                && isBranchMatch(assignment.branchId, selectedTreatment.branchId, branches)
                                && assignment.date === getOperationalDateString(
                                  selectedTreatmentVisit?.visitDateTime || selectedTreatment.createdAt
                                )
                                && assignment.active
                              )
                            ).map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>
                                {candidate.fullName} · {candidate.position === StaffPosition.BRANCH_ADMIN ? "Admin Cabang" : "Asisten"}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-[10px] font-semibold text-slate-700">
                          Alasan koreksi *
                          <textarea
                            value={picCorrectionReason}
                            onChange={(event) => setPicCorrectionReason(event.target.value)}
                            maxLength={500}
                            rows={2}
                            disabled={isCorrectingPic}
                            placeholder="Contoh: PIC salah input, berdasarkan konfirmasi kunjungan."
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 disabled:bg-slate-100"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleCorrectVisitAssistantPic(selectedTreatment)}
                          disabled={
                            isCorrectingPic
                            || !picCorrectionAssistantId
                            || picCorrectionAssistantId === (selectedTreatment.picAssistantId
                              || visitAssistantAssignments[selectedTreatment.visitId]?.assistantStaffId)
                            || picCorrectionReason.trim().length < 5
                          }
                          className="rounded-lg bg-amber-700 px-3 py-2 text-[10px] font-bold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isCorrectingPic ? "Menyimpan koreksi..." : "Simpan Koreksi PIC"}
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {canCancelTreatment(selectedTreatment) && (
                  <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                    <div className="text-[11px] font-bold text-rose-800">Batalkan item tindakan</div>
                    <p className="text-[10px] leading-relaxed text-rose-700">
                      Item yang dibatalkan tidak masuk invoice. Tindakan yang sudah dikerjakan atau sudah memakai bahan tidak dapat dibatalkan.
                    </p>
                    {selectedTreatment.status === TreatmentJobStatus.DALAM_PROSES && (
                      <label className="flex items-start gap-2 rounded-lg border border-rose-200 bg-white p-2 text-[10px] leading-relaxed text-rose-800">
                        <input
                          type="checkbox"
                          checked={cancellationNotPerformedConfirmed}
                          onChange={(event) => setCancellationNotPerformedConfirmed(event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-rose-600"
                        />
                        <span>Saya memastikan item ini belum dikerjakan dan belum ada bahan yang dipakai.</span>
                      </label>
                    )}
                    <textarea
                      value={cancellationReason}
                      onChange={(event) => setCancellationReason(event.target.value)}
                      rows={2}
                      required
                      aria-label="Alasan pembatalan rencana tindakan"
                      placeholder="Alasan pembatalan wajib diisi"
                      className="w-full rounded-lg border border-rose-200 bg-white p-2 text-xs text-slate-800 focus:ring-2 focus:ring-rose-400"
                    />
                    <button
                      type="button"
                      disabled={submitting || !cancellationReason.trim()
                        || (selectedTreatment.status === TreatmentJobStatus.DALAM_PROSES && !cancellationNotPerformedConfirmed)}
                      onClick={() => void handleCancelTreatment(selectedTreatment)}
                      className="rounded-lg bg-rose-600 px-3 py-2 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? "Menyimpan..." : "Konfirmasi Pembatalan"}
                    </button>
                  </div>
                )}

                {selectedTreatment.status === TreatmentJobStatus.DIBATALKAN && selectedTreatment.cancellationReason && (
                  <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
                    <div className="font-bold">Alasan pembatalan rencana</div>
                    <div>{selectedTreatment.cancellationReason}</div>
                    {selectedTreatment.cancelledAt && (
                      <div className="text-[10px] text-slate-500">
                        Dibatalkan: {formatActivityDateTime(selectedTreatment.cancelledAt)}
                      </div>
                    )}
                  </div>
                )}

                {selectedTreatment.status === TreatmentJobStatus.MENUNGGU_LAB && (
                  <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/70 p-3 text-[11px] text-violet-900">
                    <div className="font-bold">Kasus menunggu hasil laboratorium</div>
                    <p>
                      Kunjungan awal sudah dapat ditutup. Tagihan mengikuti harga tindakan yang telah disetujui;
                      penyelesaian klinis menunggu hasil laboratorium dan pencatatan nota oleh Admin Cabang.
                    </p>
                    {!hasReceivedLabInvoice(selectedTreatment) && (
                      <p className="text-violet-700">Penyelesaian tersedia setelah order diterima dan biaya nota lab dicatat.</p>
                    )}
                  </div>
                )}

                {canViewLabOrderStatus(selectedTreatment) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    <div className="text-[11px] font-bold text-amber-950">Permintaan order laboratorium</div>
                    {selectedTreatment.labRequestedAt ? (
                      <p className="mt-1 text-[10px] leading-relaxed text-amber-900">
                        {hasActiveLabOrder(selectedTreatment)
                          ? "Order laboratorium sudah dibuat oleh Admin Cabang."
                          : `Permintaan dikirim ${formatActivityDateTime(selectedTreatment.labRequestedAt)} dan menunggu Admin Cabang membuat order setelah tindakan berstatus Menunggu Lab.`}
                      </p>
                    ) : hasActiveLabOrder(selectedTreatment) ? (
                      <p className="mt-1 text-[10px] leading-relaxed text-amber-900">
                        Order laboratorium sudah tersedia untuk tindakan ini.
                      </p>
                    ) : (
                      <p className="mt-1 text-[10px] leading-relaxed text-amber-900">
                        Tandai tindakan Menunggu Lab untuk mengirim permintaan ke Admin Cabang.
                      </p>
                    )}
                  </div>
                )}

                {(
                  canRequestLabOrder(selectedTreatment)
                  || (
                    Boolean(selectedTreatment.externalDoctorId)
                    && (currentUser?.role === UserRole.DOCTOR_ASSISTANT || currentUser?.role === UserRole.SUPER_ADMIN)
                  )
                ) && canCompleteTreatment(selectedTreatment) && (
                  <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3">
                    <div className="text-[11px] font-bold text-violet-900">Tindakan dikirim ke laboratorium?</div>
                    <p className="mt-1 text-[10px] leading-relaxed text-violet-800">
                      Tandai Menunggu Lab untuk mengirim permintaan order ke Admin Cabang dan menutup sesi setelah tindakan lain pada kunjungan selesai.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setWaitingLabFinalPrice(String(selectedTreatment.priceSnapshot ?? ""));
                        setWaitingLabPatientApprovalConfirmed(false);
                        setTreatmentAwaitingLab(selectedTreatment);
                      }}
                      disabled={submitting || processingVisitId === selectedTreatment.visitId}
                      className="mt-2 rounded-lg border border-violet-300 bg-white px-3 py-2 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
                    >
                      Tandai Menunggu Lab
                    </button>
                  </div>
                )}

                {selectedTreatment.patientApprovedAt && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-800">
                    Persetujuan lisan pasien dicatat pada {formatActivityDateTime(selectedTreatment.patientApprovedAt)}.
                  </div>
                )}

                {currentUser?.role === UserRole.DOCTOR_ASSISTANT && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-[11px] leading-relaxed text-blue-800">
                    {selectedTreatment.externalDoctorId
                      ? "Tindakan ini ditugaskan kepada dokter eksternal. Asisten cabang berwenang dapat menyelesaikannya; stok resep dipotong saat berhasil diselesaikan."
                      : "Tindakan dokter internal hanya dapat diselesaikan oleh dokter penanggung jawab. Asisten tetap dapat menambahkan catatan aktivitas."}
                  </div>
                )}

                <div className="border border-amber-100 bg-amber-50/50 p-3 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-amber-800 tracking-wider">Durasi Pelayanan</span>
                    <span className="text-xs font-bold text-amber-900 bg-amber-100/80 px-2.5 py-0.5 rounded-full">
                      {selectedTreatment.estimatedDurationMinutes || 30} Menit
                    </span>
                  </div>
                  
                  {canManageTreatment &&
                   selectedTreatment.status === TreatmentJobStatus.DALAM_PROSES && (
                    <div className="pt-1.5 border-t border-amber-200/50 space-y-1.5">
                      <div className="text-[10px] font-semibold text-amber-800">Tambah Waktu Tindakan:</div>
                      <div className="flex gap-1.5">
                        {[15, 30, 45].map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={submitting}
                            onClick={async () => {
                              try {
                                setSubmitting(true);
                                const qItems = await repos.queue.getQueueByBranch(selectedTreatment.branchId);
                                const qItem = qItems.find((q) => q.visitId === selectedTreatment.visitId || q.patientId === selectedTreatment.patientId);
                                const qId = qItem ? qItem.id : `q-${selectedTreatment.id}`;
                                const prevM = selectedTreatment.estimatedDurationMinutes || 30;
                                const newM = prevM + m;

                                await repos.queue.updateEstimatedDuration(
                                  qId,
                                  newM,
                                  currentUser.role,
                                  currentUser.assignedBranchId,
                                  currentUser.id,
                                  {
                                    reason: "Tindakan membutuhkan waktu tambahan",
                                    addedMinutes: m,
                                    previousDurationMinutes: prevM,
                                    actorNameSnapshot: currentUser.name || "User Klinik",
                                    treatmentId: selectedTreatment.id
                                  }
                                );
                                setSuccessMsg(`Berhasil menambah +${m} menit.`);
                                setSelectedTreatment((prev) => prev ? { ...prev, estimatedDurationMinutes: newM } : null);
                                await loadActivities(selectedTreatment.id);
                                await loadData();
                              } catch (err: any) {
                                setError(err.message || "Gagal memperbarui durasi");
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                            className="flex-1 py-1 px-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-bold shadow-2xs transition-all disabled:opacity-50"
                          >
                            +{m}m
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {selectedTreatment.notes && !canReviseTreatment(selectedTreatment) && (
                  <div className="bg-teal-50 border border-teal-100 p-2.5 rounded-xl text-teal-800">
                    <div className="text-[10px] uppercase text-teal-600 font-bold">Catatan Clinical</div>
                    <div className="mt-0.5">{selectedTreatment.notes}</div>
                  </div>
                )}
                {selectedTreatment.status === TreatmentJobStatus.PERLU_REVISI && selectedTreatment.returnReason && (
                  <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl text-rose-800 space-y-1">
                    <div className="text-[10px] uppercase font-bold">Alasan dikembalikan kasir</div>
                    <div>{selectedTreatment.returnReason}</div>
                  </div>
                )}
                {canReviseTreatment(selectedTreatment) && (
                  <div className="rounded-xl border border-rose-200 bg-white p-3 space-y-2">
                    <label htmlFor="treatment-revision-service" className="block text-[10px] uppercase text-rose-800 font-bold">
                      Jenis tindakan hasil koreksi
                    </label>
                    <select
                      id="treatment-revision-service"
                      value={revisedServiceId}
                      onChange={(event) => void handleRevisionServiceChange(event.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                    >
                      {services
                        .filter((service) => service.isActive || service.id === selectedTreatment.serviceId)
                        .map((service) => (
                          <option key={service.id} value={service.id}>
                            {service.name}{service.isActive ? "" : " (nonaktif)"}
                          </option>
                        ))}
                    </select>
                    <label htmlFor="treatment-revision-price" className="block text-[10px] uppercase text-rose-800 font-bold">
                      Harga tindakan hasil koreksi (Rp)
                    </label>
                    <input
                      id="treatment-revision-price"
                      type="number"
                      min="0"
                      max={Number.MAX_SAFE_INTEGER}
                      step="1"
                      value={revisedTreatmentPrice}
                      disabled={loadingRevisionTariff}
                      onChange={(event) => {
                        setRevisedTreatmentPrice(event.target.value === "" ? 0 : Number(event.target.value));
                        setRevisionPatientApprovalConfirmed(false);
                      }}
                      required
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                    />
                    <p className="text-[10px] text-slate-500">
                      Saat jenis tindakan diganti, nilai awal mengikuti tarif cabang. Dokter dapat menyesuaikannya sesuai kondisi tindakan.
                    </p>
                    <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-2 text-[10px] leading-relaxed text-slate-700">
                      <input
                        type="checkbox"
                        checked={revisionPatientApprovalConfirmed}
                        onChange={(event) => setRevisionPatientApprovalConfirmed(event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-600"
                      />
                      <span>Harga hasil koreksi telah dijelaskan kepada pasien dan disetujui secara lisan.</span>
                    </label>
                    <label htmlFor="treatment-revision-notes" className="text-[10px] uppercase text-rose-800 font-bold">
                      Perbaiki catatan tindakan
                    </label>
                    <textarea
                      id="treatment-revision-notes"
                      value={correctedTreatmentNotes}
                      onChange={(event) => setCorrectedTreatmentNotes(event.target.value)}
                      rows={3}
                      required
                      className="w-full rounded-lg border border-slate-200 p-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                      placeholder="Tulis catatan tindakan yang sudah dikoreksi"
                    />
                  </div>
                )}

                {selectedTreatment.status === TreatmentJobStatus.DALAM_PROSES && canCompleteTreatment(selectedTreatment) && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                      <PackageMinus className="h-4 w-4" /> Resep Bahan Otomatis
                    </div>
                    {!selectedTreatmentRecipe ? (
                      <p className="text-[10px] leading-relaxed text-red-700">
                        Kode layanan belum memiliki resep stok. Tindakan tidak dapat diselesaikan otomatis.
                      </p>
                    ) : selectedTreatmentRecipeLines.length === 0 ? (
                      <p className="text-[10px] leading-relaxed text-slate-600">
                        Tidak ada bahan yang dipotong untuk layanan ini.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedTreatmentRecipeLines.map((line) => {
                            const item = inventoryItems.find((row) => row.itemCode.toUpperCase() === line.itemCode);
                            return (
                              <span key={line.itemCode} className="rounded-md bg-white px-2 py-1 text-[10px] text-slate-700">
                                {line.itemCode}: {line.quantity} {item?.unit || ""}
                              </span>
                            );
                          })}
                        </div>
                        {!approvedRecipeMaterials && selectedTreatmentRecipe.requiresBraceMaterialChoice && (
                          <p className="text-[10px] leading-relaxed text-amber-800">
                            Resep khusus cabang belum disetujui. Resep standar digunakan saat tindakan diselesaikan; stok dapat menjadi minus jika persediaan kurang.
                          </p>
                        )}
                        <p className="text-[10px] leading-relaxed text-emerald-800">
                          Stok resep dipotong ketika tindakan diselesaikan. Bahan yang sudah dicatat manual untuk tindakan ini tidak dipotong dua kali.
                        </p>
                      </>
                    )}
                  </div>
                )}

              </div>

              {/* Activity Timeline Section */}
              <div className="border border-slate-100 p-3.5 rounded-xl space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    Activity Audit Trail ({activities.length})
                  </h4>
                </div>

                {/* Timeline list */}
                <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                  {activities.length === 0 ? (
                    <div className="text-[11px] text-slate-400 italic py-2 text-center">
                      Belum ada activity audit trail.
                    </div>
                  ) : (
                    activities.map((act) => (
                      <div key={act.id} className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs space-y-1 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800 px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 text-[10px]">
                            {act.activityType}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {formatActivityDateTime(act.activityAt || act.timestamp || act.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-700 font-medium">
                          <span>{act.actorNameSnapshot}</span>
                          <span className="text-[9px] font-bold uppercase text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {act.actorRole}
                          </span>
                        </div>
                        {act.notes && (
                          <div className="text-slate-500 text-[10px] italic border-t border-slate-100 pt-1 mt-1">
                            "{act.notes}"
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Form Add Activity */}
                {canManageTreatment && <form onSubmit={handleAddManualActivity} className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="font-semibold text-[11px] text-slate-800">Tambah Catatan Activity</div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value as TreatmentActivityType)}
                      className="border border-slate-200 bg-white rounded-lg p-1.5 text-[11px] focus:ring-1 focus:ring-teal-500"
                    >
                      <option value={TreatmentActivityType.PROGRESS}>PROGRESS</option>
                      <option value={TreatmentActivityType.OTHER}>OTHER</option>
                    </select>
                    <button
                      type="submit"
                      disabled={addingActivity}
                      className="bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-medium text-[11px] py-1.5 px-3 shadow-2xs disabled:opacity-50"
                    >
                      {addingActivity ? "..." : "+ Activity"}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Catatan aktivitas..."
                    value={activityNotes}
                    onChange={(e) => setActivityNotes(e.target.value)}
                    className="w-full border border-slate-200 bg-white rounded-lg p-1.5 text-[11px] focus:ring-1 focus:ring-teal-500"
                  />
                </form>}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <div className="flex gap-2">
                <button
                  onClick={() => setSelectedTreatment(null)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-xs font-semibold"
                >
                  Tutup
                </button>
                {canCompleteTreatment(selectedTreatment) && canCompleteNow(selectedTreatment) && (
                  <button
                    onClick={() => requestCompleteTreatment(selectedTreatment)}
                      disabled={completingTreatment}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {completingTreatment
                      ? "Menyelesaikan..."
                      : selectedTreatment.status === TreatmentJobStatus.MENUNGGU_LAB
                        ? "Selesaikan Setelah Lab Kembali"
                      : canRecordFinalTreatmentPrice(selectedTreatment)
                        ? "Selesaikan & Catat Harga Final"
                        : "Selesaikan & Kurangi Stok"}
                  </button>
                )}
                {canReviseTreatment(selectedTreatment) && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleAddTreatmentForRevision(selectedTreatment)}
                      disabled={submittingRevision}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Tindakan
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResubmitTreatment(selectedTreatment)}
                      disabled={
                        submittingRevision
                        || loadingRevisionTariff
                        || !correctedTreatmentNotes.trim()
                        || !revisedServiceId
                        || !revisionPatientApprovalConfirmed
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {submittingRevision ? "Menyimpan..." : "Simpan Koreksi"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {treatmentAwaitingLab && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="waiting-lab-confirm-title"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-2xl"
          >
            <header className="border-b border-violet-100 bg-violet-50 px-5 py-4">
              <h2 id="waiting-lab-confirm-title" className="text-sm font-bold text-violet-950">Tandai Menunggu Lab?</h2>
            </header>
            <div className="space-y-3 p-5 text-xs leading-relaxed text-slate-700">
              <p>
                Sebelum menandai {treatmentAwaitingLab.serviceNameSnapshot} menunggu lab, sepakati harga final tindakan ini dengan pasien. Harga tersebut menjadi dasar invoice dan dapat dibayar DP saat menunggu hasil lab.
              </p>
              <label className="block text-xs font-semibold text-slate-700">
                Harga final yang disetujui pasien (Rp)
                <input
                  type="number"
                  min="0"
                  max={Number.MAX_SAFE_INTEGER}
                  step="1"
                  value={waitingLabFinalPrice}
                  onChange={(event) => {
                    setWaitingLabFinalPrice(event.target.value);
                    setWaitingLabPatientApprovalConfirmed(false);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-800 focus:ring-2 focus:ring-violet-500"
                  required
                />
              </label>
              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                <input
                  type="checkbox"
                  checked={waitingLabPatientApprovalConfirmed}
                  onChange={(event) => setWaitingLabPatientApprovalConfirmed(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-700 focus:ring-violet-500"
                />
                <span>Saya mengonfirmasi harga final telah dijelaskan dan disetujui pasien sebelum tindakan dilanjutkan ke laboratorium.</span>
              </label>
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                Permintaan order akan dikirim ke Admin Cabang setelah harga final disepakati. Status tindakan tetap Menunggu Lab sampai nota laboratorium dicatat.
              </p>
              {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700">{error}</div>}
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setTreatmentAwaitingLab(null);
                }}
                disabled={submitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleMarkTreatmentWaitingForLab(treatmentAwaitingLab)}
                disabled={submitting || !waitingLabPatientApprovalConfirmed}
                className="rounded-lg bg-violet-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Ya, Menunggu Lab"}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
};
