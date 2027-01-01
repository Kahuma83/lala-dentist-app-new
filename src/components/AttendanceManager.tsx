import React, { useState, useMemo, useEffect } from "react";
import { useApp } from "../context/AppContext";
import {
  UserRole,
  StaffPosition,
  AttendanceStatus,
  AttendanceMethod,
  Attendance
} from "../types/domain";
import {
  Clock,
  UserCheck,
  Calendar,
  Search,
  Filter,
  AlertCircle,
  CheckCircle2,
  X,
  LogOut,
  Camera,
  FileText,
  UserX,
  Building2,
  AlertTriangle
} from "lucide-react";
import { AppClock } from "../utils/clock";
import { formatAttendanceTime } from "../utils/dateUtils";
import { getAttendanceDateRange } from "../utils/attendanceDateRange";

export const AttendanceManager: React.FC = () => {
  const {
    currentUser,
    selectedBranchId,
    branches,
    doctors,
    staff,
    attendances,
    attendanceRepo,
    refreshData
  } = useApp();

  const isSuper = currentUser?.role === UserRole.SUPER_ADMIN;
  const isBranchAdmin = currentUser?.role === UserRole.BRANCH_ADMIN;
  const isDoctor = currentUser?.role === UserRole.DOCTOR;
  const userBranchId = isBranchAdmin ? currentUser?.assignedBranchId : selectedBranchId;

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBranch, setSelectedBranch] = useState<string>(userBranchId || "ALL");
  const [selectedStartDate, setSelectedStartDate] = useState<string>(() => AppClock.todayDateString());
  const [selectedEndDate, setSelectedEndDate] = useState<string>(() => AppClock.todayDateString());
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [attendanceRows, setAttendanceRows] = useState(attendances);
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const selectedDateRange = useMemo(
    () => getAttendanceDateRange(selectedStartDate, selectedEndDate),
    [selectedStartDate, selectedEndDate]
  );
  const dateRangeError = !selectedStartDate || !selectedEndDate
    ? "Pilih tanggal awal dan akhir untuk memuat data absensi."
    : selectedStartDate > selectedEndDate
      ? "Tanggal akhir tidak boleh sebelum tanggal awal."
      : !selectedDateRange
        ? "Rentang tanggal tidak valid."
        : null;

  // Feedback notifications
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modals
  const [isCheckInModalOpen, setIsCheckInModalOpen] = useState(false);
  const [isCheckOutModalOpen, setIsCheckOutModalOpen] = useState(false);
  const [isScheduleEndCorrectionModalOpen, setIsScheduleEndCorrectionModalOpen] = useState(false);
  const [isAbsenceModalOpen, setIsAbsenceModalOpen] = useState(false);
  const [targetAttendanceForCheckout, setTargetAttendanceForCheckout] = useState<Attendance | null>(null);
  const [targetAttendanceForScheduleCorrection, setTargetAttendanceForScheduleCorrection] = useState<Attendance | null>(null);

  // CheckIn Form
  const [checkInForm, setCheckInForm] = useState({
    staffId: "",
    branchId: userBranchId || "branch-gebang",
    date: AppClock.todayDateString(),
    checkInTime: "07:55",
    method: AttendanceMethod.WEB,
    photoPath: "",
    notes: ""
  });

  // CheckOut Form
  const [checkOutForm, setCheckOutForm] = useState({
    attendanceId: "",
    checkOutTime: "14:00",
    method: AttendanceMethod.WEB,
    photoPath: "",
    notes: ""
  });

  const [scheduleEndCorrectionForm, setScheduleEndCorrectionForm] = useState({
    scheduledEndAt: "19:00",
    reason: ""
  });

  // Absence Form
  const [absenceForm, setAbsenceForm] = useState({
    staffId: "",
    branchId: userBranchId || branches[0]?.id || "",
    date: AppClock.todayDateString(),
    attendanceStatus: AttendanceStatus.SICK as AttendanceStatus.SICK | AttendanceStatus.LEAVE | AttendanceStatus.OFF | AttendanceStatus.ABSENT,
    notes: ""
  });

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setErrorMessage(null);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  const showError = (msg: string) => {
    setErrorMessage(msg);
    setSuccessMessage(null);
  };

  useEffect(() => {
    if (!selectedDateRange) {
      setAttendanceRows([]);
      setIsLoadingRecords(false);
      return;
    }

    let active = true;
    setIsLoadingRecords(true);
    attendanceRepo.list(
      {
        dateRange: selectedDateRange,
        branchId: selectedBranch === "ALL" ? undefined : selectedBranch
      },
      currentUser?.role,
      userBranchId,
      currentUser?.staffId
    ).then((rows) => {
      if (active) setAttendanceRows(rows);
    }).catch((loadError: unknown) => {
      if (active) showError(loadError instanceof Error ? loadError.message : "Gagal memuat data absensi.");
    }).finally(() => {
      if (active) setIsLoadingRecords(false);
    });

    return () => {
      active = false;
    };
  }, [
    attendanceRepo,
    attendances,
    currentUser?.role,
    currentUser?.staffId,
    selectedBranch,
    selectedDateRange,
    userBranchId
  ]);

  // Find active staff accessible to current user
  const accessibleStaff = useMemo(() => {
    let list = staff.filter((s) => s.active);
    if (isBranchAdmin && userBranchId) {
      list = list.filter((s) => !s.branchId || s.branchId === userBranchId);
    }
    return list;
  }, [staff, isBranchAdmin, userBranchId]);

  // Filtered attendances
  const filteredAttendances = useMemo(() => {
    let items = [...attendanceRows];

    // Branch isolation
    if (isBranchAdmin && userBranchId) {
      items = items.filter((a) => a.branchId === userBranchId);
    } else if (selectedBranch !== "ALL") {
      items = items.filter((a) => a.branchId === selectedBranch);
    }

    // Doctor isolation
    if (isDoctor && currentUser?.staffId) {
      items = items.filter((a) => a.staffId === currentUser.staffId);
    }

    // Date filter
    if (selectedDateRange) {
      items = items.filter((a) =>
        a.date >= selectedDateRange.startDate && a.date <= selectedDateRange.endDate
      );
    }

    // Status filter
    if (selectedStatus !== "ALL") {
      items = items.filter((a) => a.attendanceStatus === selectedStatus);
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter((a) => {
        const stf = staff.find((s) => s.id === a.staffId);
        const name = stf ? stf.fullName.toLowerCase() : "";
        const code = stf ? stf.employeeCode.toLowerCase() : "";
        return name.includes(q) || code.includes(q) || a.notes?.toLowerCase().includes(q);
      });
    }

    return items.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.actualCheckInAt || "").localeCompare(a.actualCheckInAt || "");
    });
  }, [attendanceRows, isBranchAdmin, userBranchId, selectedBranch, isDoctor, currentUser, selectedDateRange, selectedStatus, searchQuery, staff]);

  // Handlers
  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInForm.staffId) {
      showError("Pilih staff atau dokter yang akan check-in");
      return;
    }

    try {
      setIsSubmitting(true);
      await attendanceRepo.checkIn(
        {
          staffId: checkInForm.staffId,
          branchId: checkInForm.branchId || undefined,
          date: checkInForm.date,
          checkInTime: checkInForm.checkInTime,
          photoPath: checkInForm.photoPath || null,
          method: checkInForm.method,
          notes: checkInForm.notes || undefined,
          actorRole: currentUser?.role,
          actorBranchId: userBranchId,
          actorId: currentUser?.id
        },
        currentUser?.role,
        userBranchId
      );

      await refreshData();
      showSuccess("Check-in berhasil dicatat sebagai fakta kehadiran!");
      setIsCheckInModalOpen(false);
      setCheckInForm({
        staffId: "",
        branchId: userBranchId || "branch-gebang",
        date: AppClock.todayDateString(),
        checkInTime: "07:55",
        method: AttendanceMethod.WEB,
        photoPath: "",
        notes: ""
      });
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Gagal melakukan check-in");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckOutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkOutForm.attendanceId) {
      showError("Data absensi tidak valid");
      return;
    }
    if (!targetAttendanceForCheckout) {
      showError("Data absensi tidak ditemukan.");
      return;
    }
    const isCheckoutCorrection = targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING"
      || (isSuper && !targetAttendanceForCheckout.actualCheckOutAt);

    try {
      setIsSubmitting(true);
      if (isCheckoutCorrection) {
        if (!isSuper) throw new Error("Hanya Super Admin yang dapat menyetujui koreksi check-out.");
        const checkOutAt = new Date(
          `${targetAttendanceForCheckout.date}T${checkOutForm.checkOutTime}:00+07:00`
        );
        if (Number.isNaN(checkOutAt.getTime())) throw new Error("Waktu check-out koreksi tidak valid.");
        await attendanceRepo.approveCheckOutCorrection({
          attendanceId: checkOutForm.attendanceId,
          checkOutAt: checkOutAt.toISOString(),
          notes: checkOutForm.notes || undefined,
          actorRole: currentUser?.role,
          actorId: currentUser?.id
        });
      } else {
        await attendanceRepo.checkOut(
          {
            attendanceId: checkOutForm.attendanceId,
            checkOutTime: checkOutForm.checkOutTime,
            photoPath: checkOutForm.photoPath || null,
            method: checkOutForm.method,
            notes: checkOutForm.notes || undefined,
            actorRole: currentUser?.role,
            actorBranchId: userBranchId,
            actorId: currentUser?.id
          },
          currentUser?.role,
          userBranchId
        );
      }

      await refreshData();
      showSuccess(isCheckoutCorrection
        ? targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING"
          ? "Koreksi check-out telah disetujui."
          : "Koreksi check-out berhasil disimpan."
        : "Check-out berhasil dicatat!");
      setIsCheckOutModalOpen(false);
      setTargetAttendanceForCheckout(null);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Gagal melakukan check-out");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScheduleEndCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetAttendanceForScheduleCorrection) {
      showError("Pilih catatan absensi yang akan dikoreksi.");
      return;
    }

    const reason = scheduleEndCorrectionForm.reason.trim();
    if (
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduleEndCorrectionForm.scheduledEndAt) ||
      reason.length < 5 ||
      reason.length > 500
    ) {
      showError("Jam selesai format HH:mm dan alasan 5 sampai 500 karakter wajib diisi.");
      return;
    }

    try {
      setIsSubmitting(true);
      await attendanceRepo.correctScheduledEndTime({
        attendanceId: targetAttendanceForScheduleCorrection.id,
        scheduledEndAt: scheduleEndCorrectionForm.scheduledEndAt,
        reason,
        actorRole: currentUser?.role,
        actorId: currentUser?.id
      });
      showSuccess("Snapshot jadwal selesai diperbarui dan lembur terdeteksi dihitung ulang.");
      setIsScheduleEndCorrectionModalOpen(false);
      setTargetAttendanceForScheduleCorrection(null);
      setScheduleEndCorrectionForm({ scheduledEndAt: "19:00", reason: "" });
      try {
        await refreshData();
      } catch (refreshError: unknown) {
        showError(
          `Koreksi tersimpan, tetapi tampilan belum berhasil diperbarui: ${
            refreshError instanceof Error ? refreshError.message : "Gagal memuat ulang data."
          }`
        );
      }
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Gagal mengoreksi snapshot jadwal absensi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAbsenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!absenceForm.staffId) {
      showError("Pilih staff atau dokter");
      return;
    }

    try {
      setIsSubmitting(true);
      await attendanceRepo.createAbsence(
        {
          staffId: absenceForm.staffId,
          date: absenceForm.date,
          attendanceStatus: absenceForm.attendanceStatus,
          branchId: absenceForm.branchId || undefined,
          notes: absenceForm.notes || undefined,
          actorRole: currentUser?.role,
          actorBranchId: userBranchId,
          actorId: currentUser?.id
        },
        currentUser?.role,
        userBranchId
      );

      await refreshData();
      showSuccess(`Pencatatan status ${absenceForm.attendanceStatus} berhasil disimpan!`);
      setIsAbsenceModalOpen(false);
      setAbsenceForm({
        staffId: "",
        branchId: userBranchId || "branch-gebang",
        date: AppClock.todayDateString(),
        attendanceStatus: AttendanceStatus.SICK,
        notes: ""
      });
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : "Gagal mencatat ketidakhadiran");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4" id="attendance-module-container">
      {/* Alerts */}
      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3 text-rose-800 text-xs animate-in fade-in" id="att-error-alert">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMessage}</div>
          <button onClick={() => setErrorMessage(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 text-emerald-800 text-xs animate-in fade-in" id="att-success-alert">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{successMessage}</div>
          <button onClick={() => setSuccessMessage(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Action and Filter Header */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari staff, kode, catatan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              id="att-search-input"
            />
          </div>

          {/* Branch Filter */}
          {isSuper && (
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                id="att-branch-select"
              >
                <option value="ALL">Semua Cabang</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Attendance Date Range Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <label htmlFor="att-start-date-input" className="flex items-center gap-1.5 text-xs text-slate-600">
              Dari
              <input
                type="date"
                value={selectedStartDate}
                onChange={(e) => setSelectedStartDate(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                id="att-start-date-input"
                aria-label="Tanggal awal absensi"
              />
            </label>
            <label htmlFor="att-end-date-input" className="flex items-center gap-1.5 text-xs text-slate-600">
              Sampai
              <input
                type="date"
                value={selectedEndDate}
                min={selectedStartDate || undefined}
                onChange={(e) => setSelectedEndDate(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                id="att-end-date-input"
                aria-label="Tanggal akhir absensi"
              />
            </label>
          </div>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            id="att-status-select"
          >
            <option value="ALL">Semua Status</option>
            <option value={AttendanceStatus.PRESENT}>Hadir (PRESENT)</option>
            <option value={AttendanceStatus.LATE}>Terlambat (LATE)</option>
            <option value={AttendanceStatus.ABSENT}>Alpa (ABSENT)</option>
            <option value={AttendanceStatus.SICK}>Sakit (SICK)</option>
            <option value={AttendanceStatus.LEAVE}>Cuti / Izin (LEAVE)</option>
            <option value={AttendanceStatus.OFF}>Libur (OFF)</option>
          </select>
        </div>

        {/* Buttons */}
        <div className="flex flex-col items-end gap-2">
          <button
            onClick={() => setIsAbsenceModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors"
            id="btn-open-absence-modal"
          >
            <UserX className="w-3.5 h-3.5 text-amber-600" />
            Catat Izin / Sakit / Alpha
          </button>
          <p className="text-[10px] text-slate-500">
            Check-in dan check-out dilakukan mandiri melalui menu Absensi Saya.
          </p>
        </div>
      </div>
      {dateRangeError && (
        <p className="text-[11px] text-rose-600" role="alert" id="att-date-range-error">
          {dateRangeError}
        </p>
      )}

      {/* Attendance SSOT Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700" id="att-table">
            <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Staff / Dokter</th>
                <th className="px-4 py-3">Cabang & Jadwal Snapshot</th>
                <th className="px-4 py-3 text-center">Status Kehadiran</th>
                <th className="px-4 py-3">Waktu Check-In</th>
                <th className="px-4 py-3">Waktu Check-Out</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoadingRecords ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Memuat catatan absensi...
                  </td>
                </tr>
              ) : filteredAttendances.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada catatan kehadiran yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredAttendances.map((att) => {
                  const stf = staff.find((s) => s.id === att.staffId);
                  const br = branches.find((b) => b.id === att.branchId);

                  return (
                    <tr key={att.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {att.date}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{stf?.fullName || att.staffId}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                          <span>{stf?.employeeCode || "-"}</span>
                          <span>•</span>
                          <span>{stf?.position || "Staff"}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{br?.name || att.branchId}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {att.scheduledStartAt} - {att.scheduledEndAt}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {att.attendanceStatus === AttendanceStatus.PRESENT && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            HADIR
                          </span>
                        )}
                        {att.attendanceStatus === AttendanceStatus.LATE && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            TELAT (+{att.lateMinutes}m)
                          </span>
                        )}
                        {att.attendanceStatus === AttendanceStatus.ABSENT && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                            ALPA
                          </span>
                        )}
                        {att.attendanceStatus === AttendanceStatus.SICK && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                            SAKIT
                          </span>
                        )}
                        {att.attendanceStatus === AttendanceStatus.LEAVE && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                            CUTI/IZIN
                          </span>
                        )}
                        {att.attendanceStatus === AttendanceStatus.OFF && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                            LIBUR
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {att.actualCheckInAt ? (
                          <div>
                            <div className="font-semibold text-slate-900 font-mono">
                              {formatAttendanceTime(att.actualCheckInAt)}
                            </div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1">
                              <span>{att.checkInMethod}</span>
                              {att.checkInPhotoPath && <Camera className="w-3 h-3 text-emerald-600" />}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {att.actualCheckOutAt ? (
                          <div>
                            <div className="font-semibold text-slate-900 font-mono">
                              {formatAttendanceTime(att.actualCheckOutAt)}
                            </div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1">
                              <span>{att.checkOutMethod || "WEB"}</span>
                              {att.earlyCheckoutMinutes > 0 && (
                                <span className="text-amber-600 font-medium">
                                  (pulang cepat -{att.earlyCheckoutMinutes}m)
                                </span>
                              )}
                              {att.checkOutPhotoPath && <Camera className="w-3 h-3 text-emerald-600" />}
                            </div>
                            {att.checkOutCorrectionPreviousAt && (
                              <div className="text-[10px] font-medium text-emerald-700">
                                Dikoreksi dari {formatAttendanceTime(att.checkOutCorrectionPreviousAt)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Belum checkout</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">
                        <div className="truncate">{att.notes || "-"}</div>
                        {att.checkOutCorrectionReason && (
                          <div className="mt-1 text-[10px] font-medium text-amber-700">
                            {att.checkOutCorrectionReason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1">
                          {att.checkOutCorrectionStatus === "PENDING" ? (
                            <>
                              <span className="text-[11px] font-semibold text-amber-700">Perlu koreksi pulang</span>
                              {isSuper && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTargetAttendanceForCheckout(att);
                                    setCheckOutForm({
                                      attendanceId: att.id,
                                      checkOutTime: att.checkOutCorrectionRequestedCheckOutAt
                                        ? formatAttendanceTime(att.checkOutCorrectionRequestedCheckOutAt)
                                        : att.scheduledEndAt || "17:00",
                                      method: AttendanceMethod.WEB,
                                      photoPath: "",
                                      notes: ""
                                    });
                                    setIsCheckOutModalOpen(true);
                                  }}
                                  className="rounded-md bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-blue-700"
                                >
                                  Tinjau & setujui
                                </button>
                              )}
                            </>
                          ) : att.checkOutCorrectionStatus === "APPROVED" ? (
                            <span className="text-[11px] font-semibold text-emerald-700">Koreksi disetujui Super Admin</span>
                          ) : att.checkOutCorrectionStatus === "RESOLVED" ? (
                            <span className="text-[11px] text-slate-500">Pulang tercatat langsung di cabang</span>
                          ) : att.actualCheckInAt && !att.actualCheckOutAt
                            ? (
                                <>
                                  <span className="text-[11px] text-amber-700">Menunggu check-out mandiri</span>
                                  {isSuper && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setTargetAttendanceForCheckout(att);
                                        setCheckOutForm({
                                          attendanceId: att.id,
                                          checkOutTime: att.scheduledEndAt || "17:00",
                                          method: AttendanceMethod.WEB,
                                          photoPath: "",
                                          notes: "Staff lupa absen pulang; diverifikasi oleh Super Admin."
                                        });
                                        setIsCheckOutModalOpen(true);
                                      }}
                                      className="rounded-md bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-700"
                                      title="Catat waktu pulang aktual setelah memverifikasi dengan staff"
                                    >
                                      Koreksi pulang
                                    </button>
                                  )}
                                </>
                              )
                            : <span className="text-[11px] text-slate-400">Selesai</span>}
                          {isSuper && att.actualCheckOutAt && att.checkOutCorrectionStatus !== "PENDING" && (
                            <button
                              type="button"
                              onClick={() => {
                                setTargetAttendanceForScheduleCorrection(att);
                                setScheduleEndCorrectionForm({
                                  scheduledEndAt: att.scheduledEndAt.slice(0, 5),
                                  reason: ""
                                });
                                setIsScheduleEndCorrectionModalOpen(true);
                              }}
                              className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              Koreksi jadwal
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

      {/* =========================================================================
          MODAL 1: CHECK-IN
      ========================================================================= */}
      {isCheckInModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" />
                Pencatatan Check-In Kehadiran
              </h3>
              <button
                onClick={() => setIsCheckInModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCheckInSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih Staff / Dokter *
                </label>
                <select
                  required
                  value={checkInForm.staffId}
                  onChange={(e) => setCheckInForm({ ...checkInForm, staffId: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-emerald-500/20"
                  id="checkin-staff-select"
                >
                  <option value="">-- Pilih Staff --</option>
                  {accessibleStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.position} - {s.employeeCode})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Jadwal shift / doctor schedule akan otomatis di-snapshot sebagai SSOT.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={checkInForm.date}
                    onChange={(e) => setCheckInForm({ ...checkInForm, date: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500/20"
                    id="checkin-date-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Waktu Check-In *</label>
                  <input
                    type="text"
                    required
                    placeholder="HH:mm (misal 07:55)"
                    value={checkInForm.checkInTime}
                    onChange={(e) => setCheckInForm({ ...checkInForm, checkInTime: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500/20 font-mono"
                    id="checkin-time-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang Check-In</label>
                <select
                  value={checkInForm.branchId}
                  onChange={(e) => setCheckInForm({ ...checkInForm, branchId: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-emerald-500/20"
                  disabled={isBranchAdmin}
                  id="checkin-branch-select"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Path Foto Metadata (Simulasi Kamera)
                </label>
                <input
                  type="text"
                  placeholder="uploads/attendance/checkin.jpg"
                  value={checkInForm.photoPath}
                  onChange={(e) => setCheckInForm({ ...checkInForm, photoPath: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500/20"
                  id="checkin-photo-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  placeholder="Catatan tambahan (misal: izin ganti jadwal, dsb)"
                  value={checkInForm.notes}
                  onChange={(e) => setCheckInForm({ ...checkInForm, notes: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500/20"
                  id="checkin-notes-input"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCheckInModalOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm disabled:opacity-50"
                  id="btn-submit-checkin"
                >
                  {isSubmitting ? "Menyimpan..." : "Simpan Check-In"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: CHECK-OUT
      ========================================================================= */}
      {isCheckOutModalOpen && targetAttendanceForCheckout && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <LogOut className="w-4 h-4 text-amber-600" />
                {targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING"
                  ? "Tinjau Koreksi Check-Out"
                  : isSuper && !targetAttendanceForCheckout.actualCheckOutAt
                    ? "Koreksi Check-Out Super Admin"
                  : "Catat Check-Out Kehadiran"}
              </h3>
              <button
                onClick={() => setIsCheckOutModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCheckOutSubmit} className="mt-4 space-y-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <div className="font-semibold text-slate-800">
                  {staff.find((s) => s.id === targetAttendanceForCheckout.staffId)?.fullName}
                </div>
                <div className="text-slate-500 mt-0.5">
                  Tanggal: {targetAttendanceForCheckout.date} • Jadwal:{" "}
                  {targetAttendanceForCheckout.scheduledStartAt} - {targetAttendanceForCheckout.scheduledEndAt}
                </div>
                <div className="text-slate-500">
                  Waktu Check-In: {targetAttendanceForCheckout.actualCheckInAt}
                </div>
                {targetAttendanceForCheckout.actualCheckOutAt && (
                  <div className="mt-1 text-slate-500">
                    Waktu pulang tercatat: {formatAttendanceTime(targetAttendanceForCheckout.actualCheckOutAt)}
                  </div>
                )}
                {targetAttendanceForCheckout.checkOutCorrectionRequestedCheckOutAt && (
                  <div className="mt-1 font-semibold text-blue-700">
                    Waktu pulang yang diajukan:{" "}
                    {formatAttendanceTime(targetAttendanceForCheckout.checkOutCorrectionRequestedCheckOutAt)}
                  </div>
                )}
                {targetAttendanceForCheckout.checkOutCorrectionReason && (
                  <div className="mt-2 text-amber-700">
                    Permintaan: {targetAttendanceForCheckout.checkOutCorrectionReason}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING" || isSuper
                    ? "Waktu Pulang Koreksi (WIB) *"
                    : "Waktu Check-Out *"}
                </label>
                <input
                  type="text"
                  required
                  placeholder="HH:mm (misal 14:05)"
                  value={checkOutForm.checkOutTime}
                  onChange={(e) => setCheckOutForm({ ...checkOutForm, checkOutTime: e.target.value })}
                  readOnly={Boolean(targetAttendanceForCheckout.checkOutCorrectionRequestedCheckOutAt)}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-amber-500/20 font-mono"
                  id="checkout-time-input"
                />
              </div>

              {targetAttendanceForCheckout.checkOutCorrectionStatus !== "PENDING" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Path Foto Metadata (Simulasi Kamera)
                  </label>
                  <input
                    type="text"
                    placeholder="uploads/attendance/checkout.jpg"
                    value={checkOutForm.photoPath}
                    onChange={(e) => setCheckOutForm({ ...checkOutForm, photoPath: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-amber-500/20"
                    id="checkout-photo-input"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING"
                    ? "Catatan Persetujuan (opsional)"
                    : "Catatan Tambahan"}
                </label>
                <textarea
                  rows={2}
                  value={checkOutForm.notes}
                  onChange={(e) => setCheckOutForm({ ...checkOutForm, notes: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-amber-500/20"
                  id="checkout-notes-input"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCheckOutModalOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`px-4 py-2 text-xs font-semibold ${targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING" ? "bg-blue-600 hover:bg-blue-700" : "bg-amber-600 hover:bg-amber-700"} text-white rounded-lg shadow-sm disabled:opacity-50`}
                  id="btn-submit-checkout"
                >
                  {isSubmitting
                    ? "Menyimpan..."
                    : targetAttendanceForCheckout.checkOutCorrectionStatus === "PENDING"
                      ? "Setujui Koreksi"
                      : isSuper && !targetAttendanceForCheckout.actualCheckOutAt
                        ? "Simpan Koreksi Pulang"
                        : "Simpan Check-Out"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: KOREKSI SNAPSHOT JADWAL
      ========================================================================= */}
      {isScheduleEndCorrectionModalOpen && targetAttendanceForScheduleCorrection && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                Koreksi Jadwal Selesai Absensi
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsScheduleEndCorrectionModalOpen(false);
                  setTargetAttendanceForScheduleCorrection(null);
                }}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup koreksi jadwal"
                disabled={isSubmitting}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleScheduleEndCorrectionSubmit} className="mt-4 space-y-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <div className="font-semibold text-slate-800">
                  {staff.find((s) => s.id === targetAttendanceForScheduleCorrection.staffId)?.fullName}
                </div>
                <div className="text-slate-500 mt-0.5">
                  {targetAttendanceForScheduleCorrection.date} ·{" "}
                  {branches.find((branch) => branch.id === targetAttendanceForScheduleCorrection.branchId)?.name}
                </div>
                <div className="mt-2 text-slate-600">
                  Jadwal tersimpan: {targetAttendanceForScheduleCorrection.scheduledStartAt} -{" "}
                  {targetAttendanceForScheduleCorrection.scheduledEndAt}
                </div>
                <div className="text-slate-600">
                  Jam aktual pulang: {formatAttendanceTime(targetAttendanceForScheduleCorrection.actualCheckOutAt)}
                </div>
              </div>

              <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-[11px] leading-relaxed text-blue-800">
                Hanya jadwal pada catatan absensi ini yang berubah. Jam aktual pulang tetap. Lembur berstatus
                DETECTED dihitung ulang otomatis; lembur yang sudah diajukan atau diproses tidak dapat dikoreksi.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jadwal selesai yang benar (WIB) *
                </label>
                <input
                  type="time"
                  required
                  value={scheduleEndCorrectionForm.scheduledEndAt}
                  onChange={(event) => setScheduleEndCorrectionForm({
                    ...scheduleEndCorrectionForm,
                    scheduledEndAt: event.target.value
                  })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-amber-500/20 font-mono"
                  id="scheduled-end-correction-time"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan koreksi (5–500 karakter) *
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  value={scheduleEndCorrectionForm.reason}
                  onChange={(event) => setScheduleEndCorrectionForm({
                    ...scheduleEndCorrectionForm,
                    reason: event.target.value
                  })}
                  placeholder="Contoh: Jadwal selesai Lengkong seharusnya 19:00, bukan 17:00."
                  className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-amber-500/20"
                  id="scheduled-end-correction-reason"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsScheduleEndCorrectionModalOpen(false);
                    setTargetAttendanceForScheduleCorrection(null);
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                  disabled={isSubmitting}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg shadow-sm disabled:opacity-50"
                  id="btn-correct-scheduled-end"
                >
                  {isSubmitting ? "Menyimpan..." : "Simpan & hitung ulang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: KETIDAKHADIRAN (SICK / LEAVE / OFF / ABSENT)
      ========================================================================= */}
      {isAbsenceModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <UserX className="w-4 h-4 text-purple-600" />
                Pencatatan Ketidakhadiran Staff
              </h3>
              <button
                onClick={() => setIsAbsenceModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAbsenceSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih Staff / Dokter *
                </label>
                <select
                  required
                  value={absenceForm.staffId}
                  onChange={(e) => setAbsenceForm({ ...absenceForm, staffId: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-purple-500/20"
                  id="absence-staff-select"
                >
                  <option value="">-- Pilih Staff --</option>
                  {accessibleStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.position} - {s.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              {isSuper && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cabang *</label>
                  <select
                    required
                    value={absenceForm.branchId}
                    onChange={(e) => setAbsenceForm({ ...absenceForm, branchId: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:ring-2 focus:ring-purple-500/20"
                    id="absence-branch-select"
                  >
                    <option value="">-- Pilih Cabang --</option>
                    {branches.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={absenceForm.date}
                    onChange={(e) => setAbsenceForm({ ...absenceForm, date: e.target.value })}
                    className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-purple-500/20"
                    id="absence-date-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status *</label>
                  <select
                    value={absenceForm.attendanceStatus}
                    onChange={(e) =>
                      setAbsenceForm({
                        ...absenceForm,
                        attendanceStatus: e.target.value as
                          | AttendanceStatus.SICK
                          | AttendanceStatus.LEAVE
                          | AttendanceStatus.OFF
                          | AttendanceStatus.ABSENT
                      })
                    }
                    className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-purple-500/20"
                    id="absence-status-select"
                  >
                    <option value={AttendanceStatus.SICK}>Sakit (SICK)</option>
                    <option value={AttendanceStatus.LEAVE}>Cuti / Izin (LEAVE)</option>
                    <option value={AttendanceStatus.OFF}>Hari Libur (OFF)</option>
                    <option value={AttendanceStatus.ABSENT}>Alpa / Mangkir (ABSENT)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan / Catatan</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Keterangan surat dokter, persetujuan cuti, dsb..."
                  value={absenceForm.notes}
                  onChange={(e) => setAbsenceForm({ ...absenceForm, notes: e.target.value })}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-purple-500/20"
                  id="absence-notes-input"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAbsenceModalOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-lg shadow-sm disabled:opacity-50"
                  id="btn-submit-absence"
                >
                  {isSubmitting ? "Menyimpan..." : "Simpan Ketidakhadiran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
