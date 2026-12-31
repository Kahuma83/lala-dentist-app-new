import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, CheckCircle2, RefreshCw, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { useApp } from "../context/AppContext";
import { supabase } from "../lib/supabase";
import { EmploymentStatus, StaffPosition, UserRole } from "../types/domain";

type AbsenceRequest = {
  id: string;
  staff_id: string;
  branch_id: string | null;
  request_type: "SICK" | "LEAVE" | "PERMISSION";
  start_date: string;
  end_date: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewer_note: string | null;
  created_at: string;
  proposed_replacement_staff_id: string | null;
  replacement_response_status: "NOT_REQUIRED" | "PENDING" | "ACCEPTED" | "DECLINED";
  replacement_responded_at: string | null;
  replacement_selection_finalized: boolean;
};

type ReplacementAssignment = {
  id: string;
  absence_request_id: string;
  covered_date: string;
  branch_id: string;
  absent_staff_id: string;
  replacement_staff_id: string;
  absent_base_salary_snapshot: number;
  amount_snapshot: number;
  work_confirmed_at: string | null;
};

type ExternalReplacementAssignment = {
  id: string;
  absence_request_id: string;
  covered_date: string;
  branch_id: string;
  external_doctor_id: string;
};

type ApprovedCorrectionSchedule = {
  covered_date: string;
  branch_id: string;
  branch_name: string;
  start_time: string | null;
  end_time: string | null;
};

const requestTypeLabel: Record<AbsenceRequest["request_type"], string> = {
  SICK: "Sakit",
  LEAVE: "Cuti",
  PERMISSION: "Izin"
};

type ExternalDoctorRecipient = {
  id: string;
  full_name: string;
  phone: string;
  active: boolean;
};

type ExternalDoctorPayrollEntry = {
  id: string;
  external_doctor_id: string;
  branch_id: string;
  absence_request_id: string;
  staff_absence_requests: { start_date: string; end_date: string }[];
  payroll_month: number;
  payroll_year: number;
  covered_days: number;
  action_count: number | null;
  amount_snapshot: number;
  status: "PENDING_ACTION_COUNT" | "DRAFT" | "APPROVED" | "PAID";
};

const money = (amount: number) => `Rp${Math.round(amount).toLocaleString("id-ID")}`;
const consentTime = (value: string) => new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "medium",
  timeStyle: "short"
}).format(new Date(value));

const isApprovedCorrectionSchedule = (value: unknown): value is ApprovedCorrectionSchedule => {
  if (!value || typeof value !== "object") return false;
  return "covered_date" in value
    && typeof value.covered_date === "string"
    && "branch_id" in value
    && typeof value.branch_id === "string"
    && "branch_name" in value
    && typeof value.branch_name === "string"
    && "start_time" in value
    && (typeof value.start_time === "string" || value.start_time === null)
    && "end_time" in value
    && (typeof value.end_time === "string" || value.end_time === null);
};

export const AbsenceRequestManager: React.FC = () => {
  const { currentUser, staff, doctors, branches, doctorBranchAssignments, doctorSchedules } = useApp();
  const [requests, setRequests] = useState<AbsenceRequest[]>([]);
  const [assignments, setAssignments] = useState<ReplacementAssignment[]>([]);
  const [externalReplacementAssignments, setExternalReplacementAssignments] = useState<ExternalReplacementAssignment[]>([]);
  const [externalDoctors, setExternalDoctors] = useState<ExternalDoctorRecipient[]>([]);
  const [externalPayrollEntries, setExternalPayrollEntries] = useState<ExternalDoctorPayrollEntry[]>([]);
  const [replacementByRequest, setReplacementByRequest] = useState<Record<string, string>>({});
  const [doctorReplacementByRequest, setDoctorReplacementByRequest] = useState<Record<string, string>>({});
  const [legacyBranchByRequest, setLegacyBranchByRequest] = useState<Record<string, string>>({});
  const [reviewNoteByRequest, setReviewNoteByRequest] = useState<Record<string, string>>({});
  const [actionCountByEntry, setActionCountByEntry] = useState<Record<string, string>>({});
  const [newExternalDoctorName, setNewExternalDoctorName] = useState("");
  const [newExternalDoctorPhone, setNewExternalDoctorPhone] = useState("");
  const [editingExternalDoctor, setEditingExternalDoctor] = useState<ExternalDoctorRecipient | null>(null);
  const [externalDoctorEditName, setExternalDoctorEditName] = useState("");
  const [externalDoctorEditPhone, setExternalDoctorEditPhone] = useState("");
  const [correctionRequestId, setCorrectionRequestId] = useState<string | null>(null);
  const [correctionExternalDoctorId, setCorrectionExternalDoctorId] = useState("");
  const [correctionNote, setCorrectionNote] = useState("");
  const [correctionSchedules, setCorrectionSchedules] = useState<ApprovedCorrectionSchedule[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [
        requestsResult,
        assignmentsResult,
        externalAssignmentsResult,
        externalDoctorsResult,
        externalPayrollResult
      ] = await Promise.all([
        supabase.from("staff_absence_requests")
          .select("id,staff_id,branch_id,request_type,start_date,end_date,reason,status,reviewer_note,created_at,proposed_replacement_staff_id,replacement_response_status,replacement_responded_at,replacement_selection_finalized")
          .order("created_at", { ascending: false }).limit(100),
        supabase.from("staff_replacement_assignments")
          .select("id,absence_request_id,covered_date,branch_id,absent_staff_id,replacement_staff_id,absent_base_salary_snapshot,amount_snapshot,work_confirmed_at")
          .order("covered_date", { ascending: false }).limit(100),
        supabase.from("external_doctor_replacement_assignments")
          .select("id,absence_request_id,covered_date,branch_id,external_doctor_id")
          .order("covered_date", { ascending: false }).limit(200),
        supabase.from("external_doctor_recipients")
          .select("id,full_name,phone,active")
          .order("full_name", { ascending: true }),
        supabase.from("external_doctor_payroll_entries")
          .select("id,absence_request_id,external_doctor_id,branch_id,payroll_month,payroll_year,covered_days,action_count,amount_snapshot,status,staff_absence_requests(start_date,end_date)")
          .order("created_at", { ascending: false }).limit(100)
      ]);
      if (requestsResult.error) throw new Error(`Gagal memuat pengajuan: ${requestsResult.error.message}`);
      if (assignmentsResult.error) throw new Error(`Gagal memuat penugasan pengganti: ${assignmentsResult.error.message}`);
      if (externalAssignmentsResult.error) throw new Error(`Gagal memuat penugasan dokter eksternal: ${externalAssignmentsResult.error.message}`);
      if (externalDoctorsResult.error) throw new Error(`Gagal memuat daftar dokter eksternal: ${externalDoctorsResult.error.message}`);
      if (externalPayrollResult.error) throw new Error(`Gagal memuat honor dokter eksternal: ${externalPayrollResult.error.message}`);
      setRequests((requestsResult.data || []) as AbsenceRequest[]);
      setAssignments((assignmentsResult.data || []) as ReplacementAssignment[]);
      setExternalReplacementAssignments((externalAssignmentsResult.data || []) as ExternalReplacementAssignment[]);
      setExternalDoctors((externalDoctorsResult.data || []) as ExternalDoctorRecipient[]);
      setExternalPayrollEntries((externalPayrollResult.data || []) as ExternalDoctorPayrollEntry[]);
    } catch (loadError: unknown) {
      setErrorMessage(loadError instanceof Error ? loadError.message : "Gagal memuat pengajuan ketidakhadiran.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const staffById = useMemo(() => new Map(staff.map((person) => [person.id, person])), [staff]);
  const branchById = useMemo(() => new Map(branches.map((branch) => [branch.id, branch.name])), [branches]);

  if (currentUser?.role !== UserRole.SUPER_ADMIN) {
    return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">Hanya Super Admin yang dapat meninjau pengajuan dan penugasan pengganti.</div>;
  }

  const eligibleReplacements = (request: AbsenceRequest) => {
    const absent = staffById.get(request.staff_id);
    if (!absent || !absent.branchId || ![StaffPosition.BRANCH_ADMIN, StaffPosition.ASSISTANT].includes(absent.position)) return [];
    return staff.filter((candidate) =>
      candidate.active &&
      candidate.id !== absent.id &&
      candidate.branchId === (request.branch_id || absent.branchId) &&
      candidate.position === absent.position
    );
  };

  const eligibleDoctorReplacements = (request: AbsenceRequest) => {
    const absent = staffById.get(request.staff_id);
    if (!absent || absent.position !== StaffPosition.DOCTOR) return [];
    return doctors.filter((candidate) =>
      candidate.active &&
      candidate.staffId !== absent.id &&
      candidate.staffId &&
      staffById.get(candidate.staffId)?.active &&
      staffById.get(candidate.staffId)?.employmentStatus === EmploymentStatus.ACTIVE &&
      !assignments.some((assignment) =>
        assignment.replacement_staff_id === candidate.staffId &&
        assignment.covered_date >= request.start_date &&
        assignment.covered_date <= request.end_date
      ) &&
      (!request.branch_id ||
        candidate.assignedBranchId === request.branch_id ||
        doctorBranchAssignments.some((assignment) =>
          assignment.doctorId === candidate.id &&
          assignment.branchId === request.branch_id &&
          assignment.active &&
          assignment.startDate <= request.end_date &&
          (!assignment.endDate || assignment.endDate >= request.start_date)
        ) ||
        doctorSchedules.some((schedule) =>
          schedule.doctorId === candidate.id &&
          schedule.branchId === request.branch_id &&
          schedule.status === "ACTIVE" &&
          schedule.date >= request.start_date &&
          schedule.date <= request.end_date
        ))
    );
  };

  const addExternalDoctor = async () => {
    const fullName = newExternalDoctorName.trim();
    const phone = newExternalDoctorPhone.trim();
    if (fullName.length < 3 || phone.length < 6) {
      setErrorMessage("Nama minimal 3 karakter dan nomor telepon minimal 6 karakter.");
      return;
    }
    setBusyId("external-doctor");
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.from("external_doctor_recipients").insert({
        full_name: fullName,
        phone
      });
      if (error) throw new Error(`Gagal menyimpan dokter eksternal: ${error.message}`);
      setNewExternalDoctorName("");
      setNewExternalDoctorPhone("");
      setSuccessMessage("Dokter eksternal berhasil ditambahkan.");
      await loadData();
    } catch (saveError: unknown) {
      setErrorMessage(saveError instanceof Error ? saveError.message : "Gagal menyimpan dokter eksternal.");
    } finally {
      setBusyId(null);
    }
  };

  const startEditingExternalDoctor = (doctor: ExternalDoctorRecipient) => {
    setEditingExternalDoctor(doctor);
    setExternalDoctorEditName(doctor.full_name);
    setExternalDoctorEditPhone(doctor.phone);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const cancelEditingExternalDoctor = () => {
    setEditingExternalDoctor(null);
    setExternalDoctorEditName("");
    setExternalDoctorEditPhone("");
  };

  const saveExternalDoctor = async () => {
    if (!editingExternalDoctor) return;
    const fullName = externalDoctorEditName.trim();
    const phone = externalDoctorEditPhone.trim();
    if (fullName.length < 3 || fullName.length > 150 || phone.length < 6 || phone.length > 30) {
      setErrorMessage("Nama harus 3–150 karakter dan nomor telepon 6–30 karakter.");
      return;
    }

    setBusyId(editingExternalDoctor.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase
        .from("external_doctor_recipients")
        .update({ full_name: fullName, phone, updated_at: new Date().toISOString() })
        .eq("id", editingExternalDoctor.id)
        .select("id")
        .single();
      if (error) throw new Error(`Gagal memperbarui data dokter eksternal: ${error.message}`);
      setSuccessMessage("Data dokter eksternal berhasil diperbarui.");
      cancelEditingExternalDoctor();
      await loadData();
    } catch (updateError: unknown) {
      setErrorMessage(updateError instanceof Error ? updateError.message : "Gagal memperbarui data dokter eksternal.");
    } finally {
      setBusyId(null);
    }
  };

  const setExternalDoctorActive = async (doctor: ExternalDoctorRecipient) => {
    setBusyId(doctor.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase
        .from("external_doctor_recipients")
        .update({ active: !doctor.active, updated_at: new Date().toISOString() })
        .eq("id", doctor.id);
      if (error) throw new Error(`Gagal memperbarui dokter eksternal: ${error.message}`);
      setSuccessMessage(doctor.active ? "Dokter eksternal dinonaktifkan." : "Dokter eksternal diaktifkan.");
      await loadData();
    } catch (updateError: unknown) {
      setErrorMessage(updateError instanceof Error ? updateError.message : "Gagal memperbarui dokter eksternal.");
    } finally {
      setBusyId(null);
    }
  };

  const reviewRequest = async (request: AbsenceRequest, approve: boolean) => {
    const reviewerNote = (reviewNoteByRequest[request.id] || "").trim();
    if (!approve && reviewerNote.length < 3) {
      setErrorMessage("Alasan penolakan wajib diisi (minimal 3 karakter).");
      return;
    }
    if (
      approve &&
      request.replacement_selection_finalized &&
      request.proposed_replacement_staff_id &&
      request.replacement_response_status !== "ACCEPTED" &&
      !doctorReplacementByRequest[request.id]?.startsWith("EXTERNAL|")
    ) {
      setErrorMessage("Pengganti yang dipilih pemohon harus menyetujui sebelum pengajuan dapat disetujui.");
      return;
    }
    setBusyId(request.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const isDoctorRequest = staffById.get(request.staff_id)?.position === StaffPosition.DOCTOR;
      const doctorReplacement = doctorReplacementByRequest[request.id] || "";
      const externalOverrideSelected = doctorReplacement.startsWith("EXTERNAL|");
      const selectedReplacement = request.replacement_selection_finalized && !externalOverrideSelected
        ? request.proposed_replacement_staff_id || ""
        : "";
      const [replacementType, replacementId] = selectedReplacement
        ? ["INTERNAL", doctors.find((doctor) => doctor.staffId === selectedReplacement)?.id || ""]
        : doctorReplacement.split("|");
      if (approve && isDoctorRequest && request.replacement_selection_finalized && selectedReplacement && !replacementId) {
        throw new Error("Data dokter yang dipilih sebagai pengganti tidak ditemukan.");
      }
      const { error } = isDoctorRequest
        ? await supabase.rpc("review_doctor_absence_request_with_external_override", {
          p_request_id: request.id,
          p_approve: approve,
          p_reviewer_note: reviewerNote || null,
          p_replacement_doctor_id: approve && replacementType === "INTERNAL" ? replacementId : null,
          p_external_doctor_id: approve && replacementType === "EXTERNAL" ? replacementId : null
        })
        : await supabase.rpc("review_staff_absence_request", {
          p_request_id: request.id,
          p_approve: approve,
          p_reviewer_note: reviewerNote || null,
          p_replacement_staff_id: approve
            ? request.replacement_selection_finalized
              ? request.proposed_replacement_staff_id
              : replacementByRequest[request.id] || null
            : null
        });
      if (error) throw new Error(`Gagal memproses pengajuan: ${error.message}`);
      setSuccessMessage(approve
        ? isDoctorRequest
            ? replacementType === "EXTERNAL"
              ? "Pengajuan dokter disetujui; dokter eksternal ditugaskan sesuai cabang dan jadwal."
              : "Pengajuan dokter disetujui; persetujuan pengganti dan penugasan dicatat sesuai jadwal."
            : "Pengajuan disetujui; absensi dan persetujuan pengganti dicatat sesuai jadwal."
        : "Pengajuan ditolak.");
      await loadData();
    } catch (reviewError: unknown) {
      setErrorMessage(reviewError instanceof Error ? reviewError.message : "Gagal memproses pengajuan.");
    } finally {
      setBusyId(null);
    }
  };

  const startApprovedReplacementCorrection = async (request: AbsenceRequest) => {
    setBusyId(request.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { data, error } = await supabase.rpc(
        "get_approved_doctor_replacement_correction_schedule",
        { p_request_id: request.id }
      );
      if (error) throw new Error(`Gagal memuat jadwal yang akan dikoreksi: ${error.message}`);
      if (!Array.isArray(data) || data.length === 0 || !data.every(isApprovedCorrectionSchedule)) {
        throw new Error("Sistem tidak mengembalikan jadwal cabang yang valid untuk koreksi.");
      }
      setCorrectionRequestId(request.id);
      setCorrectionExternalDoctorId("");
      setCorrectionNote("");
      setCorrectionSchedules(data);
    } catch (correctionError: unknown) {
      setErrorMessage(correctionError instanceof Error
        ? correctionError.message
        : "Gagal memuat jadwal koreksi pengganti.");
    } finally {
      setBusyId(null);
    }
  };

  const cancelApprovedReplacementCorrection = () => {
    setCorrectionRequestId(null);
    setCorrectionExternalDoctorId("");
    setCorrectionNote("");
    setCorrectionSchedules([]);
  };

  const applyApprovedReplacementCorrection = async (request: AbsenceRequest) => {
    if (!correctionExternalDoctorId) {
      setErrorMessage("Pilih dokter eksternal pengganti.");
      return;
    }
    if (correctionNote.trim().length < 3) {
      setErrorMessage("Alasan koreksi wajib diisi (minimal 3 karakter).");
      return;
    }

    setBusyId(request.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { data, error } = await supabase.rpc(
        "correct_approved_doctor_external_replacement",
        {
          p_request_id: request.id,
          p_external_doctor_id: correctionExternalDoctorId,
          p_correction_note: correctionNote.trim()
        }
      );
      if (error) throw new Error(`Gagal mengoreksi penugasan pengganti: ${error.message}`);
      if (typeof data !== "number" || !Number.isInteger(data) || data < 1) {
        throw new Error("Koreksi selesai tanpa jumlah jadwal yang valid.");
      }
      setSuccessMessage(
        `Dokter eksternal ditugaskan pada ${data} jadwal cabang untuk pengajuan cuti tersebut.`
      );
      cancelApprovedReplacementCorrection();
      await loadData();
    } catch (correctionError: unknown) {
      setErrorMessage(correctionError instanceof Error
        ? correctionError.message
        : "Gagal mengoreksi penugasan pengganti.");
    } finally {
      setBusyId(null);
    }
  };

  const assignLegacyRequestBranch = async (request: AbsenceRequest) => {
    const branchId = legacyBranchByRequest[request.id];
    if (!branchId) {
      setErrorMessage("Pilih cabang untuk pengajuan lama ini.");
      return;
    }
    setBusyId(request.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.rpc("assign_staff_absence_request_branch", {
        p_request_id: request.id,
        p_branch_id: branchId
      });
      if (error) throw new Error(`Gagal menetapkan cabang pengajuan: ${error.message}`);
      setSuccessMessage("Cabang pengajuan lama berhasil ditetapkan.");
      await loadData();
    } catch (assignError: unknown) {
      setErrorMessage(assignError instanceof Error ? assignError.message : "Gagal menetapkan cabang pengajuan.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmExternalActionCount = async (entry: ExternalDoctorPayrollEntry) => {
    const rawCount = actionCountByEntry[entry.id] ?? "";
    if (!/^\d+$/.test(rawCount)) {
      setErrorMessage("Masukkan jumlah tindakan sebagai bilangan bulat nol atau lebih.");
      return;
    }
    const actionCount = Number(rawCount);
    if (!Number.isSafeInteger(actionCount) || actionCount > 2147483647) {
      setErrorMessage("Jumlah tindakan terlalu besar.");
      return;
    }
    setBusyId(entry.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.rpc("confirm_external_doctor_action_count", {
        p_entry_id: entry.id,
        p_action_count: actionCount
      });
      if (error) throw new Error(`Gagal mengonfirmasi jumlah tindakan: ${error.message}`);
      setSuccessMessage("Jumlah tindakan dan honor dokter eksternal berhasil dikonfirmasi untuk pemeriksaan payroll.");
      await loadData();
    } catch (confirmError: unknown) {
      setErrorMessage(confirmError instanceof Error ? confirmError.message : "Gagal mengonfirmasi jumlah tindakan.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmReplacementWork = async (assignment: ReplacementAssignment) => {
    if (!window.confirm("Pastikan pegawai benar-benar telah menyelesaikan tugas pada tanggal ini. Konfirmasi tidak dapat dibatalkan dan akan memasukkan earning ke payroll.")) {
      return;
    }
    setBusyId(assignment.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { error } = await supabase.rpc("confirm_staff_replacement_work", { p_assignment_id: assignment.id });
      if (error) throw new Error(`Gagal mengonfirmasi tugas pengganti: ${error.message}`);
      setSuccessMessage("Tugas pengganti dikonfirmasi; earning akan masuk pada payroll periode tanggal tugas.");
      await loadData();
    } catch (confirmError: unknown) {
      setErrorMessage(confirmError instanceof Error ? confirmError.message : "Gagal mengonfirmasi tugas pengganti.");
    } finally {
      setBusyId(null);
    }
  };

  const pending = requests.filter((request) => request.status === "PENDING");

  return (
    <section className="space-y-5" id="absence-request-manager">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><CalendarDays className="h-5 w-5 text-blue-600" />Pengajuan Cuti, Izin & Sakit</h2>
          <p className="mt-1 text-xs text-slate-500">Semua pengajuan diputuskan Super Admin. Absensi disimpan hanya untuk hari kerja terjadwal.</p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={isLoading} className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 disabled:opacity-50" aria-label="Muat ulang pengajuan">
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </div>
      {errorMessage && <div role="alert" className="flex gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="h-4 w-4 shrink-0" />{errorMessage}</div>}
      {successMessage && <div role="status" className="flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4 shrink-0" />{successMessage}</div>}

      {isLoading ? <div className="py-8 text-center text-xs text-slate-500"><RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin" />Memuat data...</div> : pending.length === 0
        ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Tidak ada pengajuan yang menunggu persetujuan.</div>
        : <div className="grid gap-3">
          {pending.map((request) => {
            const person = staffById.get(request.staff_id);
            const replacements = eligibleReplacements(request);
            const doctorReplacements = eligibleDoctorReplacements(request);
            const currentReplacement = replacementByRequest[request.id] || "";
            const nominatedStaff = request.proposed_replacement_staff_id
              ? staffById.get(request.proposed_replacement_staff_id)
              : null;
            const nominatedDoctor = request.proposed_replacement_staff_id
              ? doctors.find((doctor) => doctor.staffId === request.proposed_replacement_staff_id)
              : null;
            const canApprove = Boolean(request.branch_id) && (
              !request.replacement_selection_finalized ||
              !request.proposed_replacement_staff_id ||
              request.replacement_response_status === "ACCEPTED" ||
              doctorReplacementByRequest[request.id]?.startsWith("EXTERNAL|")
            );
            return (
              <article key={request.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><UserRound className="h-4 w-4 text-slate-400" />{person?.fullName || request.staff_id}</p>
                    <p className="mt-1 text-xs text-slate-600">{requestTypeLabel[request.request_type]} · {request.start_date}{request.end_date !== request.start_date ? ` – ${request.end_date}` : ""}</p>
                    <p className="mt-1 text-xs font-semibold text-blue-700">{request.branch_id ? branchById.get(request.branch_id) || "Cabang" : "Cabang belum ditentukan (pengajuan lama)"}</p>
                    <p className="mt-2 whitespace-pre-wrap text-xs text-slate-700">{request.reason}</p>
                  </div>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">Menunggu</span>
                </div>
                {!request.branch_id && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <label className="grid min-w-48 flex-1 gap-1 text-xs font-semibold text-slate-700">
                      Cabang pengajuan lama
                      <select
                        value={legacyBranchByRequest[request.id] || ""}
                        onChange={(event) => setLegacyBranchByRequest((current) => ({ ...current, [request.id]: event.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
                      >
                        <option value="">Pilih cabang dari jadwal pemohon</option>
                        {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busyId === request.id || !legacyBranchByRequest[request.id]}
                      onClick={() => void assignLegacyRequestBranch(request)}
                      className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Tetapkan cabang
                    </button>
                    <span className="basis-full text-xs text-amber-800">Pengajuan dibuat sebelum pilihan cabang tersedia. Cabang wajib ditetapkan sebelum dapat disetujui.</span>
                  </div>
                )}
                <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  {request.replacement_selection_finalized && request.proposed_replacement_staff_id ? (
                    person?.position === StaffPosition.DOCTOR ? (
                      <div className="grid content-start gap-2 text-xs text-slate-700">
                        <div className="grid gap-1">
                          <strong>Pengganti pilihan pemohon</strong>
                          <span>{nominatedDoctor?.name || nominatedStaff?.fullName || "Dokter tidak ditemukan"}</span>
                          <span className="text-slate-500">
                            {request.replacement_response_status === "ACCEPTED"
                              ? `Sudah menyetujui${request.replacement_responded_at ? ` pada ${consentTime(request.replacement_responded_at)}` : ""}.`
                              : request.replacement_response_status === "DECLINED"
                                ? "Menolak menjadi pengganti."
                                : "Menunggu persetujuan calon pengganti."}
                          </span>
                        </div>
                        <label className="grid gap-1 font-semibold text-slate-700">
                          Pilihan penugasan Super Admin
                          <select
                            value={doctorReplacementByRequest[request.id] || "NOMINATED"}
                            onChange={(event) => setDoctorReplacementByRequest((current) => ({ ...current, [request.id]: event.target.value }))}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
                          >
                            <option value="NOMINATED">Tetap gunakan pilihan pemohon</option>
                            <optgroup label={doctorReplacements.length > 0 ? "Dokter eksternal (pilihan Super Admin)" : "Dokter eksternal"}>
                              {externalDoctors.filter((candidate) => candidate.active).map((candidate) => (
                                <option key={candidate.id} value={`EXTERNAL|${candidate.id}`}>{candidate.full_name} · {candidate.phone}</option>
                              ))}
                            </optgroup>
                          </select>
                          <span className="font-normal text-amber-700">
                            Memilih dokter eksternal menggantikan pilihan pemohon. Penugasan berlaku untuk semua tanggal pada rentang ini; pisahkan pengajuan jika penggantinya berbeda per hari.
                          </span>
                        </label>
                      </div>
                    ) : (
                      <div className="grid content-start gap-1 text-xs text-slate-700">
                        <strong>Pengganti pilihan pemohon</strong>
                        <span>{nominatedStaff?.fullName || "Pegawai tidak ditemukan"}</span>
                        <span className="text-slate-500">
                          {request.replacement_response_status === "ACCEPTED"
                            ? `Sudah menyetujui${request.replacement_responded_at ? ` pada ${consentTime(request.replacement_responded_at)}` : ""}.`
                            : request.replacement_response_status === "DECLINED"
                              ? "Menolak menjadi pengganti."
                              : "Menunggu persetujuan calon pengganti."}
                        </span>
                      </div>
                    )
                  ) : person?.position === StaffPosition.DOCTOR ? (
                    <label className="grid gap-1 text-xs font-semibold text-slate-700">
                      Dokter pengganti (opsional)
                      <select
                        value={doctorReplacementByRequest[request.id] || ""}
                        onChange={(event) => setDoctorReplacementByRequest((current) => ({ ...current, [request.id]: event.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
                      >
                        <option value="">Tanpa pengganti</option>
                        <optgroup label="Dokter internal">
                          {doctorReplacements.map((candidate) => (
                            <option key={candidate.id} value={`INTERNAL|${candidate.id}`}>{candidate.name}</option>
                          ))}
                        </optgroup>
                        <optgroup label={doctorReplacements.length > 0 ? "Dokter eksternal (pilihan Super Admin)" : "Dokter eksternal"}>
                          {externalDoctors.filter((candidate) => candidate.active).map((candidate) => (
                            <option key={candidate.id} value={`EXTERNAL|${candidate.id}`}>{candidate.full_name} · {candidate.phone}</option>
                          ))}
                        </optgroup>
                      </select>
                      <span className="font-normal text-slate-500">
                        Internal: tambahan Rp60.000 per hari praktik yang digantikan. Eksternal: Rp100.000 per hari; jumlah tindakan dicatat saat penyiapan payroll. Dokter yang dipilih berlaku untuk semua tanggal dalam rentang pengajuan.
                      </span>
                    </label>
                  ) : request.replacement_selection_finalized ? (
                    <div className="grid content-start gap-1 text-xs text-slate-700">
                      <strong>Pengganti pilihan pemohon</strong>
                      <span className="text-slate-500">Pemohon tidak memilih pengganti.</span>
                    </div>
                  ) : (
                    <label className="grid gap-1 text-xs font-semibold text-slate-700">
                      Pengganti (opsional)
                      <select
                        value={currentReplacement}
                        onChange={(event) => setReplacementByRequest((current) => ({ ...current, [request.id]: event.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
                      >
                        <option value="">Tanpa pengganti</option>
                        {replacements.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.fullName} · {branchById.get(candidate.branchId || "") || "Cabang"}</option>)}
                      </select>
                      <span className="font-normal text-slate-500">
                        {replacements.length
                          ? "Upah per hari = gaji pokok pegawai yang digantikan ÷ 25; Super Admin perlu mengonfirmasi hari kerja untuk membayarkannya."
                          : "Pengganti hanya dapat dipilih untuk Admin Cabang/Asisten dengan jabatan dan cabang yang sama."}
                      </span>
                    </label>
                  )}
                  <label className="grid gap-1 text-xs font-semibold text-slate-700">
                    Catatan keputusan
                    <textarea
                      rows={2}
                      value={reviewNoteByRequest[request.id] || ""}
                      onChange={(event) => setReviewNoteByRequest((current) => ({ ...current, [request.id]: event.target.value }))}
                      placeholder="Wajib diisi jika menolak"
                      className="rounded-lg border border-slate-200 px-3 py-2 font-normal"
                    />
                  </label>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" disabled={busyId === request.id} onClick={() => void reviewRequest(request, false)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"><XCircle className="h-4 w-4" />Tolak</button>
                  <button type="button" disabled={busyId === request.id || !canApprove} onClick={() => void reviewRequest(request, true)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><ShieldCheck className="h-4 w-4" />Setujui</button>
                </div>
              </article>
            );
          })}
        </div>}

      <div className="border-t border-slate-200 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Dokter Eksternal</h3>
        <p className="mt-1 text-xs text-slate-500">Daftar penerima honor eksternal, terpisah dari dokter klinik dan akun pegawai.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input value={newExternalDoctorName} onChange={(event) => setNewExternalDoctorName(event.target.value)} placeholder="Nama dokter" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <input value={newExternalDoctorPhone} onChange={(event) => setNewExternalDoctorPhone(event.target.value)} placeholder="Nomor telepon" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <button type="button" onClick={() => void addExternalDoctor()} disabled={busyId === "external-doctor"} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Tambah dokter</button>
        </div>
        {externalDoctors.length > 0 && <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {externalDoctors.map((doctor) => (
            <div key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
              {editingExternalDoctor?.id === doctor.id ? (
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <label className="grid gap-1 font-semibold text-slate-600">
                    Nama dokter
                    <input
                      value={externalDoctorEditName}
                      maxLength={150}
                      onChange={(event) => setExternalDoctorEditName(event.target.value)}
                      className="rounded border border-slate-200 px-2 py-1.5 font-normal text-slate-900"
                    />
                  </label>
                  <label className="grid gap-1 font-semibold text-slate-600">
                    Nomor telepon
                    <input
                      value={externalDoctorEditPhone}
                      maxLength={30}
                      onChange={(event) => setExternalDoctorEditPhone(event.target.value)}
                      className="rounded border border-slate-200 px-2 py-1.5 font-normal text-slate-900"
                    />
                  </label>
                </div>
              ) : (
                <span><strong>{doctor.full_name}</strong><span className="ml-2 text-slate-500">{doctor.phone}</span><span className={`ml-2 font-semibold ${doctor.active ? "text-emerald-700" : "text-slate-400"}`}>{doctor.active ? "Aktif" : "Nonaktif"}</span></span>
              )}
              <div className="flex items-center gap-2">
                {editingExternalDoctor?.id === doctor.id ? (
                  <>
                    <button type="button" disabled={busyId === doctor.id} onClick={() => void saveExternalDoctor()} className="rounded border border-emerald-200 px-2 py-1 text-[11px] font-semibold text-emerald-700 disabled:opacity-50">Simpan</button>
                    <button type="button" disabled={busyId === doctor.id} onClick={cancelEditingExternalDoctor} className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 disabled:opacity-50">Batal</button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={Boolean(busyId)} onClick={() => startEditingExternalDoctor(doctor)} className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 disabled:opacity-50">Edit</button>
                    <button type="button" disabled={busyId === doctor.id} onClick={() => void setExternalDoctorActive(doctor)} className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 disabled:opacity-50">{doctor.active ? "Nonaktifkan" : "Aktifkan"}</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>}
      </div>

      <div className="border-t border-slate-200 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Honor Dokter Eksternal · Konfirmasi Tindakan</h3>
        <p className="mt-1 text-xs text-slate-500">Masukkan jumlah tindakan selesai untuk cabang dan periode yang tercantum di setiap entri. Honor dan insentif dicatat sebagai beban pada cabang tersebut.</p>
        {externalPayrollEntries.length === 0 ? <p className="py-5 text-center text-xs text-slate-500">Belum ada honor dokter eksternal.</p> : (
          <div className="mt-3 grid gap-2">
            {externalPayrollEntries.map((entry) => {
              const doctor = externalDoctors.find((item) => item.id === entry.external_doctor_id);
              return (
                <article key={entry.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                  <div>
                    <strong>{doctor?.full_name || "Dokter eksternal"}</strong>
                    <div className="mt-1 text-slate-600">
                      {entry.staff_absence_requests?.[0]?.start_date || "Tanggal tidak tersedia"}{entry.staff_absence_requests?.[0]?.end_date && entry.staff_absence_requests[0].end_date !== entry.staff_absence_requests[0].start_date ? ` – ${entry.staff_absence_requests[0].end_date}` : ""}
                      {" · "}{entry.covered_days} hari · {branchById.get(entry.branch_id) || "Cabang"} · Periode {entry.payroll_month}/{entry.payroll_year} · {entry.action_count ?? "—"} tindakan · {money(Number(entry.amount_snapshot))}
                    </div>
                    <span className="mt-1 inline-block font-semibold text-slate-500">{entry.status}</span>
                  </div>
                  {entry.status === "PENDING_ACTION_COUNT" && (
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-slate-600">Jumlah tindakan
                        <input type="number" min="0" step="1" value={actionCountByEntry[entry.id] || ""} onChange={(event) => setActionCountByEntry((current) => ({ ...current, [entry.id]: event.target.value }))} className="ml-2 w-24 rounded border border-slate-200 px-2 py-1.5" />
                      </label>
                      <button type="button" disabled={busyId === entry.id} onClick={() => void confirmExternalActionCount(entry)} className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Konfirmasi</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Penugasan Pengganti</h3>
        <p className="mt-1 text-xs text-slate-500">Tugas harus dikonfirmasi selesai sebelum earning ditambahkan ke payroll pengganti.</p>
        {assignments.length === 0 ? <p className="py-6 text-center text-xs text-slate-500">Belum ada penugasan pengganti.</p> : (
          <div className="mt-3 grid gap-2">
            {assignments.map((assignment) => {
              const isDoctorReplacement = staffById.get(assignment.absent_staff_id)?.position === StaffPosition.DOCTOR;
              return (
                <article key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="text-xs">
                    <strong>{staffById.get(assignment.replacement_staff_id)?.fullName || assignment.replacement_staff_id}</strong>
                    <span className="ml-2 text-slate-500">menggantikan {staffById.get(assignment.absent_staff_id)?.fullName || assignment.absent_staff_id}</span>
                    <div className="mt-1 text-slate-600">
                      {assignment.covered_date} · {branchById.get(assignment.branch_id) || "Cabang"} · {isDoctorReplacement
                        ? `Insentif dokter pengganti ${money(assignment.amount_snapshot)}`
                        : `Tarif harian ${money(assignment.amount_snapshot)} (gaji snapshot ${money(assignment.absent_base_salary_snapshot)} ÷ 25)`}
                    </div>
                  </div>
                  {assignment.work_confirmed_at
                    ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">Dikonfirmasi bekerja</span>
                    : <button type="button" disabled={busyId === assignment.id} onClick={() => void confirmReplacementWork(assignment)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Konfirmasi bekerja</button>}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Riwayat Pengajuan</h3>
        <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {requests.filter((request) => request.status !== "PENDING").length === 0
            ? <p className="p-5 text-center text-xs text-slate-500">Belum ada pengajuan yang diputuskan.</p>
            : requests.filter((request) => request.status !== "PENDING").map((request) => {
              const absentStaff = staffById.get(request.staff_id);
              const isApprovedDoctorRequest = request.status === "APPROVED"
                && absentStaff?.position === StaffPosition.DOCTOR;
              const requestExternalAssignments = externalReplacementAssignments.filter(
                (assignment) => assignment.absence_request_id === request.id
              );
              const requestStaffAssignments = assignments.filter(
                (assignment) => assignment.absence_request_id === request.id
              );
              const hasExternalPayrollEntry = externalPayrollEntries.some(
                (entry) => entry.absence_request_id === request.id
              );
              const canCorrectReplacement = isApprovedDoctorRequest
                && requestExternalAssignments.length === 0
                && requestStaffAssignments.length === 0
                && !hasExternalPayrollEntry;
              return (
                <div key={request.id} className="p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>{absentStaff?.fullName || request.staff_id}</strong>
                      {" · "}{requestTypeLabel[request.request_type]}
                      {" · "}{request.start_date}
                      {request.end_date !== request.start_date ? ` – ${request.end_date}` : ""}
                    </span>
                    <span className={request.status === "APPROVED" ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                      {request.status === "APPROVED" ? "Disetujui" : "Ditolak"}
                      {request.reviewer_note ? ` · ${request.reviewer_note}` : ""}
                    </span>
                  </div>
                  {requestExternalAssignments.length > 0 && (
                    <p className="mt-1 text-slate-600">
                      Pengganti eksternal: {requestExternalAssignments.map((assignment) => {
                        const externalDoctor = externalDoctors.find((doctor) => doctor.id === assignment.external_doctor_id);
                        return `${externalDoctor?.full_name || "Dokter eksternal"} · ${branchById.get(assignment.branch_id) || "Cabang"} · ${assignment.covered_date}`;
                      }).join("; ")}
                    </p>
                  )}
                  {requestStaffAssignments.length > 0 && (
                    <p className="mt-1 text-slate-600">
                      Pengganti internal: {requestStaffAssignments.map((assignment) =>
                        `${staffById.get(assignment.replacement_staff_id)?.fullName || "Pegawai"} · ${branchById.get(assignment.branch_id) || "Cabang"} · ${assignment.covered_date}`
                      ).join("; ")}
                    </p>
                  )}
                  {canCorrectReplacement && (
                    <button
                      type="button"
                      disabled={busyId === request.id || externalDoctors.every((doctor) => !doctor.active)}
                      onClick={() => void startApprovedReplacementCorrection(request)}
                      className="mt-2 rounded-lg border border-amber-300 px-3 py-1.5 font-semibold text-amber-800 disabled:opacity-50"
                    >
                      Koreksi penugasan dokter pengganti
                    </button>
                  )}
                  {correctionRequestId === request.id && (
                    <div className="mt-3 grid gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <div>
                        <p className="font-semibold text-amber-900">Jadwal yang akan dikoreksi</p>
                        <p className="mt-1 text-amber-800">
                          Koreksi hanya mencakup jadwal drg. {absentStaff?.fullName || "yang mengajukan"} pada cabang yang tercatat di pengajuan ini.
                        </p>
                        <ul className="mt-2 grid gap-1 text-slate-700">
                          {correctionSchedules.map((schedule) => (
                            <li key={`${schedule.covered_date}-${schedule.branch_id}`}>
                              {schedule.covered_date} · {schedule.branch_name}
                              {schedule.start_time || schedule.end_time
                                ? ` · ${schedule.start_time?.slice(0, 5) || "--:--"}–${schedule.end_time?.slice(0, 5) || "--:--"}`
                                : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <label className="grid gap-1 font-semibold text-slate-700">
                        Dokter eksternal pengganti
                        <select
                          value={correctionExternalDoctorId}
                          onChange={(event) => setCorrectionExternalDoctorId(event.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
                        >
                          <option value="">Pilih dokter eksternal</option>
                          {externalDoctors.filter((doctor) => doctor.active).map((doctor) => (
                            <option key={doctor.id} value={doctor.id}>{doctor.full_name} · {doctor.phone}</option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1 font-semibold text-slate-700">
                        Alasan koreksi
                        <textarea
                          rows={2}
                          value={correctionNote}
                          onChange={(event) => setCorrectionNote(event.target.value)}
                          placeholder="Contoh: Pengganti terlewat saat persetujuan cuti."
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
                        />
                      </label>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyId === request.id}
                          onClick={cancelApprovedReplacementCorrection}
                          className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700 disabled:opacity-50"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={busyId === request.id || !correctionExternalDoctorId || correctionNote.trim().length < 3}
                          onClick={() => void applyApprovedReplacementCorrection(request)}
                          className="rounded-lg bg-amber-700 px-3 py-2 font-semibold text-white disabled:opacity-50"
                        >
                          Simpan koreksi
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </section>
  );
};
