import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Pencil, Search } from "lucide-react";
import { useApp } from "../context/AppContext";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
  Booking,
  PatientVisit,
  StaffPosition,
  TreatmentJob,
  TreatmentPicStaffCandidate,
  UserRole
} from "../types/domain";
import { getOperationalDateString } from "../utils/dateUtils";

type CorrectionMode = "REFERRAL" | "PIC";

interface ReferralStaffOption {
  id: string;
  fullName: string;
  position: StaffPosition;
  branchId: string | null;
}

interface VisitCorrectionRow {
  visit: PatientVisit;
  treatments: TreatmentJob[];
}

interface SuperAdminRecapCorrectionsProps {
  startMonth: string;
  endMonth: string;
  branchFilter: string;
  reloadKey: number;
  onRefresh: () => void;
}

const PAGE_SIZE = 20;
const PATIENT_NAME_BATCH_SIZE = 200;

function isInMonthRange(value: string | undefined, startMonth: string, endMonth: string): boolean {
  const operationalDate = getOperationalDateString(value);
  const month = operationalDate.slice(0, 7);
  return Boolean(month && month >= startMonth && month <= endMonth);
}

function isReferralStaffOption(value: unknown): value is {
  id: string;
  full_name: string;
  staff_position: StaffPosition;
  branch_id: string | null;
} {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string"
    && typeof row.full_name === "string"
    && (row.staff_position === StaffPosition.ASSISTANT || row.staff_position === StaffPosition.BRANCH_ADMIN)
    && (typeof row.branch_id === "string" || row.branch_id === null);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function getPage<T>(rows: T[], page: number): T[] {
  return rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

export const SuperAdminRecapCorrections: React.FC<SuperAdminRecapCorrectionsProps> = ({
  startMonth,
  endMonth,
  branchFilter,
  reloadKey,
  onRefresh
}) => {
  const { currentUser, branches, patients, staff, repos } = useApp();
  const [mode, setMode] = useState<CorrectionMode>("REFERRAL");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [visits, setVisits] = useState<PatientVisit[]>([]);
  const [treatments, setTreatments] = useState<TreatmentJob[]>([]);
  const [visitPatientNames, setVisitPatientNames] = useState<Map<string, string>>(new Map());
  const [referralStaff, setReferralStaff] = useState<ReferralStaffOption[]>([]);
  const [picCandidates, setPicCandidates] = useState<TreatmentPicStaffCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [referralDraft, setReferralDraft] = useState("");
  const [referralReason, setReferralReason] = useState("");
  const [editingVisit, setEditingVisit] = useState<VisitCorrectionRow | null>(null);
  const [picDraft, setPicDraft] = useState("");
  const [picReason, setPicReason] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      if (!isSupabaseConfigured || !supabase || currentUser?.role !== UserRole.SUPER_ADMIN) {
        setError("Koreksi referral dan PIC hanya tersedia untuk Super Admin dengan koneksi Supabase.");
        setLoading(false);
        return;
      }
      if (!startMonth || !endMonth || startMonth > endMonth) {
        setError("Rentang bulan tidak valid. Pastikan bulan awal tidak melewati bulan akhir.");
        setLoading(false);
        return;
      }

      try {
        const [allBookings, allVisits, allTreatments, referralResult, candidates] = await Promise.all([
          repos.booking.getAllBookingsPaged(currentUser.role),
          repos.visit.getAllVisitsPaged(undefined, currentUser.role),
          repos.treatment.listTreatments(currentUser.role),
          supabase.rpc("get_booking_referral_staff"),
          repos.staff.getTreatmentPicStaffCandidates()
        ]);
        if (referralResult.error) {
          throw new Error(`Gagal memuat kandidat referral: ${referralResult.error.message}`);
        }
        if (!Array.isArray(referralResult.data) || !referralResult.data.every(isReferralStaffOption)) {
          throw new Error("Format daftar staf referral dari server tidak valid.");
        }
        const patientIds = Array.from(new Set(allVisits
          .filter((visit) =>
            isInMonthRange(visit.visitDateTime, startMonth, endMonth)
            && (branchFilter === "ALL" || visit.branchId === branchFilter)
          )
          .map((visit) => visit.patientId)
          .filter(Boolean)));
        const patientNameBatches = await Promise.all(
          Array.from(
            { length: Math.ceil(patientIds.length / PATIENT_NAME_BATCH_SIZE) },
            (_, index) => patientIds.slice(
              index * PATIENT_NAME_BATCH_SIZE,
              (index + 1) * PATIENT_NAME_BATCH_SIZE
            )
          ).map((batch) => repos.patient.getPatientNamesByIds(batch, currentUser.role))
        );
        const patientNames = new Map<string, string>();
        for (const patient of patientNameBatches.flat()) {
          const name = patient.fullName?.trim() || patient.name?.trim();
          if (name) patientNames.set(patient.id, name);
        }
        if (!active) return;
        setBookings(allBookings);
        setVisits(allVisits);
        setTreatments(allTreatments);
        setVisitPatientNames(patientNames);
        setReferralStaff(referralResult.data.map((row) => ({
          id: row.id,
          fullName: row.full_name,
          position: row.staff_position,
          branchId: row.branch_id
        })));
        setPicCandidates(candidates.filter((candidate) =>
          candidate.active && candidate.employmentStatus === "ACTIVE"
        ));
      } catch (loadError: unknown) {
        if (!active) return;
        setError(loadError instanceof Error ? loadError.message : "Gagal memuat data koreksi.");
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [currentUser, endMonth, reloadKey, repos, startMonth]);

  useEffect(() => {
    setPage(1);
    setEditingBooking(null);
    setEditingVisit(null);
    setError(null);
    setSuccess(null);
  }, [mode, search, startMonth, endMonth, branchFilter]);

  const branchNameById = useMemo(() => new Map(branches.map((branch) => [branch.id, branch.name])), [branches]);
  const staffNameById = useMemo(() => new Map(staff.map((person) => [person.id, person.fullName])), [staff]);
  const patientNameById = useMemo(() => {
    const names = new Map(patients.map((patient) => [
      patient.id,
      patient.fullName || patient.name
    ]));
    visitPatientNames.forEach((name, id) => names.set(id, name));
    return names;
  }, [patients, visitPatientNames]);

  const referralRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("id-ID");
    return bookings
      .filter((booking) =>
        isInMonthRange(booking.createdAt || booking.bookingDateTime, startMonth, endMonth)
        && (branchFilter === "ALL" || booking.branchId === branchFilter)
      )
      .filter((booking) => {
        if (!query) return true;
        const patientName = patientNameById.get(booking.patientId) || booking.patientNameSnapshot || "";
        const referrerName = staffNameById.get(booking.referringStaffId || "") || "";
        return [patientName, referrerName, booking.id]
          .some((value) => value.toLocaleLowerCase("id-ID").includes(query));
      })
      .sort((a, b) => b.bookingDateTime.localeCompare(a.bookingDateTime));
  }, [bookings, branchFilter, endMonth, patientNameById, search, staffNameById, startMonth]);

  const visitRows = useMemo(() => {
    const jobsByVisit = new Map<string, TreatmentJob[]>();
    for (const treatment of treatments) {
      if (treatment.status === "DIBATALKAN") continue;
      const rows = jobsByVisit.get(treatment.visitId) || [];
      rows.push(treatment);
      jobsByVisit.set(treatment.visitId, rows);
    }
    const query = search.trim().toLocaleLowerCase("id-ID");
    return visits
      .filter((visit) =>
        isInMonthRange(visit.visitDateTime, startMonth, endMonth)
        && (branchFilter === "ALL" || visit.branchId === branchFilter)
      )
      .flatMap((visit) => {
        const visitTreatments = jobsByVisit.get(visit.id) || [];
        if (visitTreatments.length === 0) return [];
        const patientName = patientNameById.get(visit.patientId) || visit.patientId;
        const treatmentNames = visitTreatments.map((item) => item.serviceNameSnapshot).join(" ");
        if (query && ![patientName, visit.id, treatmentNames]
          .some((value) => value.toLocaleLowerCase("id-ID").includes(query))) return [];
        return [{ visit, treatments: visitTreatments }];
      })
      .sort((a, b) => b.visit.visitDateTime.localeCompare(a.visit.visitDateTime));
  }, [branchFilter, endMonth, patientNameById, search, startMonth, treatments, visits]);

  const rows = mode === "REFERRAL" ? referralRows : visitRows;
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visiblePage = Math.min(page, pageCount);
  const visibleReferralRows = getPage(referralRows, visiblePage);
  const visibleVisitRows = getPage(visitRows, visiblePage);

  const submitReferralCorrection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingBooking || currentUser?.role !== UserRole.SUPER_ADMIN || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await repos.booking.updateBookingReferral(
        editingBooking.id,
        referralDraft || null,
        currentUser.role,
        referralReason
      );
      setSuccess(
        `Referral booking diperbarui. ${result.transferredAccrualCount} insentif dipindahkan, `
        + `${result.createdReferralAccrualCount} insentif baru dicatat, `
        + `${result.updatedDraftPayrollCount} payroll DRAFT diperbarui.`
      );
      setEditingBooking(null);
      setReferralReason("");
      onRefresh();
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : "Gagal mengoreksi referral booking.");
    } finally {
      setSaving(false);
    }
  };

  const submitPicCorrection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingVisit || !picDraft || currentUser?.role !== UserRole.SUPER_ADMIN || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await repos.treatment.correctVisitAssistantPic(
        editingVisit.visit.id,
        picDraft,
        picReason,
        currentUser.role
      );
      const accrualErrors: string[] = [];
      let completedTreatments: TreatmentJob[] = [];
      try {
        const refreshedTreatments = await repos.treatment.getTreatmentsByVisit(editingVisit.visit.id);
        completedTreatments = refreshedTreatments.filter((treatment) =>
          treatment.status === "SELESAI" || treatment.status === "DISERAHKAN"
        );
      } catch (accrualError: unknown) {
        accrualErrors.push(
          `Gagal memuat ulang tindakan untuk menghitung insentif: ${
            accrualError instanceof Error ? accrualError.message : String(accrualError)
          }`
        );
      }
      for (const treatment of completedTreatments) {
        try {
          await repos.compensation.calculateAndAccrueForTreatment(treatment.id);
        } catch (accrualError: unknown) {
          accrualErrors.push(accrualError instanceof Error ? accrualError.message : String(accrualError));
        }
      }

      const summary = `PIC dikoreksi untuk ${result.updatedTreatmentCount} tindakan; `
        + `${result.removedAccrualCount} akrual PIC lama dihapus.`;
      setEditingVisit(null);
      setPicReason("");
      onRefresh();
      if (accrualErrors.length > 0) {
        setSuccess(summary);
        setError(`PIC sudah dikoreksi, tetapi perhitungan ulang insentif gagal: ${accrualErrors.join("; ")}.`);
      } else {
        setSuccess(`${summary} Insentif yang memenuhi syarat dihitung ulang.`);
      }
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : "Gagal mengoreksi PIC tindakan.");
    } finally {
      setSaving(false);
    }
  };

  const changeMode = (nextMode: CorrectionMode) => {
    setMode(nextMode);
    setSearch("");
    setError(null);
    setSuccess(null);
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
        Referral dikoreksi pada tingkat booking, sedangkan PIC dikoreksi untuk seluruh tindakan aktif dalam satu kunjungan.
        Sistem akan menolak koreksi jika melewati batas periode atau sudah terhubung ke jurnal/payroll yang terkunci.
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => changeMode("REFERRAL")}
          aria-pressed={mode === "REFERRAL"}
          className={`rounded-lg px-3 py-2 text-xs font-semibold ${mode === "REFERRAL" ? "bg-emerald-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
        >
          Koreksi Referral
        </button>
        <button
          type="button"
          onClick={() => changeMode("PIC")}
          aria-pressed={mode === "PIC"}
          className={`rounded-lg px-3 py-2 text-xs font-semibold ${mode === "PIC" ? "bg-emerald-700 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
        >
          Koreksi PIC Tindakan
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={mode === "REFERRAL" ? "Cari pasien, staf referral, atau ID booking..." : "Cari pasien, tindakan, atau ID kunjungan..."}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
        />
      </div>

      {loading ? (
        <div role="status" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">
          Memuat data koreksi...
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Tidak ada data dalam periode dan cabang yang dipilih.
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {mode === "REFERRAL"
              ? visibleReferralRows.map((booking) => {
                const patientName = patientNameById.get(booking.patientId) || booking.patientNameSnapshot || "Pasien";
                const currentReferrer = staffNameById.get(booking.referringStaffId || "") || "Belum ada referral";
                return (
                  <article key={booking.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{patientName}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDateTime(booking.bookingDateTime)} · {branchNameById.get(booking.branchId) || "Cabang"}
                        </p>
                        <p className="mt-1 text-xs text-slate-700">Referral saat ini: <strong>{currentReferrer}</strong></p>
                        <p className="mt-1 break-all font-mono text-[10px] text-slate-400">{booking.id}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBooking(booking);
                          setReferralDraft(booking.referringStaffId || "");
                          setReferralReason("");
                          setError(null);
                          setSuccess(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Koreksi
                      </button>
                    </div>
                    {editingBooking?.id === booking.id && (
                      <form onSubmit={submitReferralCorrection} className="mt-4 grid gap-3 border-t border-slate-100 pt-4">
                        <label className="text-xs font-semibold text-slate-600">
                          Staf referral baru
                          <select
                            value={referralDraft}
                            onChange={(event) => setReferralDraft(event.target.value)}
                            disabled={saving}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                          >
                            <option value="">Tanpa referral</option>
                            {referralStaff.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.fullName} · {option.position === StaffPosition.ASSISTANT ? "Asisten" : "Admin"}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Alasan koreksi (5–500 karakter)
                          <textarea
                            value={referralReason}
                            onChange={(event) => setReferralReason(event.target.value)}
                            minLength={5}
                            maxLength={500}
                            required
                            rows={2}
                            disabled={saving}
                            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                          />
                        </label>
                        <p className="text-[11px] text-slate-500">
                          Akrual referral yang memenuhi syarat akan dipindahkan atau dibuat otomatis saat disimpan; tidak perlu sinkronisasi periode terpisah.
                        </p>
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setEditingBooking(null)} disabled={saving} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Batal</button>
                          <button type="submit" disabled={saving || referralDraft === (booking.referringStaffId || "") || referralReason.trim().length < 5} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                            {saving ? "Menyimpan..." : "Simpan koreksi"}
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })
              : visibleVisitRows.map((row) => {
                const patientName = patientNameById.get(row.visit.patientId) || row.visit.patientId;
                const picIds = [...new Set(row.treatments.map((treatment) => treatment.picAssistantId).filter(Boolean))] as string[];
                const currentPic = picIds.length === 0
                  ? "Belum ditentukan"
                  : picIds.length > 1
                    ? "PIC tidak seragam"
                    : staffNameById.get(picIds[0]) || "Staf tidak ditemukan";
                const treatmentNames = [...new Set(row.treatments.map((treatment) => treatment.serviceNameSnapshot))].join(", ");
                return (
                  <article key={row.visit.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{patientName}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDateTime(row.visit.visitDateTime)} · {branchNameById.get(row.visit.branchId) || "Cabang"}
                        </p>
                        <p className="mt-1 text-xs text-slate-700">PIC saat ini: <strong>{currentPic}</strong> · {row.treatments.length} tindakan</p>
                        <p className="mt-1 text-xs text-slate-500">{treatmentNames}</p>
                        <p className="mt-1 break-all font-mono text-[10px] text-slate-400">{row.visit.id}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVisit(row);
                          setPicDraft("");
                          setPicReason("");
                          setError(null);
                          setSuccess(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Koreksi
                      </button>
                    </div>
                    {editingVisit?.visit.id === row.visit.id && (
                      <form onSubmit={submitPicCorrection} className="mt-4 grid gap-3 border-t border-slate-100 pt-4">
                        <label className="text-xs font-semibold text-slate-600">
                          PIC tindakan baru
                          <select
                            value={picDraft}
                            onChange={(event) => setPicDraft(event.target.value)}
                            required
                            disabled={saving}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                          >
                            <option value="">Pilih PIC</option>
                            {picCandidates.map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>{candidate.fullName}</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Alasan koreksi (5–500 karakter)
                          <textarea
                            value={picReason}
                            onChange={(event) => setPicReason(event.target.value)}
                            minLength={5}
                            maxLength={500}
                            required
                            rows={2}
                            disabled={saving}
                            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                          />
                        </label>
                        <p className="text-[11px] text-slate-500">
                          Setelah disimpan, insentif tindakan yang memenuhi syarat akan dihitung ulang otomatis. Sinkronisasi periode terpisah tidak diperlukan.
                        </p>
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setEditingVisit(null)} disabled={saving} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Batal</button>
                          <button type="submit" disabled={saving || !picDraft || (picIds.length === 1 && picDraft === picIds[0]) || picReason.trim().length < 5} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                            {saving ? "Menyimpan..." : "Simpan koreksi"}
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{rows.length.toLocaleString("id-ID")} data · halaman {Math.min(page, pageCount)} dari {pageCount}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="rounded border border-slate-200 px-3 py-1.5 disabled:opacity-40">Sebelumnya</button>
              <button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount} className="rounded border border-slate-200 px-3 py-1.5 disabled:opacity-40">Berikutnya</button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
