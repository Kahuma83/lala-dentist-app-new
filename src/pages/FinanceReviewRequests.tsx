import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, RefreshCw, Send } from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  BranchFinanceReviewRequest,
  BranchFinanceReviewRequestStatus,
  CreateBranchFinanceReviewRequestInput,
  UserRole
} from "../types/domain";

const categoryLabels: Record<CreateBranchFinanceReviewRequestInput["category"], string> = {
  INVOICE: "Invoice",
  PAYMENT: "Pembayaran",
  EXPENSE: "Pengeluaran",
  OTHER: "Lainnya"
};

const statusLabels: Record<BranchFinanceReviewRequestStatus, string> = {
  PENDING: "Menunggu ditinjau",
  IN_REVIEW: "Sedang diperiksa",
  RESOLVED: "Selesai"
};

const statusClasses: Record<BranchFinanceReviewRequestStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  IN_REVIEW: "bg-blue-50 text-blue-700 border-blue-200",
  RESOLVED: "bg-emerald-50 text-emerald-700 border-emerald-200"
};

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(amount);

export const FinanceReviewRequests: React.FC = () => {
  const { currentUser, branches, accountingRepo } = useApp();
  const isSuperAdmin = currentUser?.role === UserRole.SUPER_ADMIN;
  const isBranchAdmin = currentUser?.role === UserRole.BRANCH_ADMIN;
  const userBranchId = currentUser?.assignedBranchId || currentUser?.branchId || null;
  const [requests, setRequests] = useState<BranchFinanceReviewRequest[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [category, setCategory] = useState<CreateBranchFinanceReviewRequestInput["category"]>("INVOICE");
  const [transactionDate, setTransactionDate] = useState("");
  const [reference, setReference] = useState("");
  const [differenceAmount, setDifferenceAmount] = useState("");
  const [description, setDescription] = useState("");
  const [responses, setResponses] = useState<Record<string, string>>({});

  const loadRequests = async () => {
    if (!currentUser) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await accountingRepo.listBranchFinanceReviewRequests(
        currentUser.role,
        userBranchId
      );
      setRequests(result);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Gagal memuat permintaan pengecekan.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRequests();
  }, [currentUser?.role, userBranchId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentUser || !userBranchId) {
      setErrorMessage("Akun admin cabang belum memiliki cabang yang ditetapkan.");
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      await accountingRepo.createBranchFinanceReviewRequest(
        {
          category,
          transactionDate: transactionDate || undefined,
          reference: reference.trim() || undefined,
          differenceAmount: differenceAmount === "" ? undefined : Number(differenceAmount),
          description
        },
        currentUser.name || "Admin Cabang",
        currentUser.role,
        userBranchId
      );
      setCategory("INVOICE");
      setTransactionDate("");
      setReference("");
      setDifferenceAmount("");
      setDescription("");
      setSuccessMessage("Permintaan pengecekan berhasil dikirim ke inbox Super Admin.");
      await loadRequests();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Gagal mengirim permintaan pengecekan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async (
    request: BranchFinanceReviewRequest,
    status: Exclude<BranchFinanceReviewRequestStatus, "PENDING">
  ) => {
    if (!currentUser) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await accountingRepo.updateBranchFinanceReviewRequest(
        request.id,
        status,
        responses[request.id] || "",
        currentUser.name || "Super Admin",
        currentUser.role
      );
      setSuccessMessage("Status permintaan berhasil diperbarui.");
      await loadRequests();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Gagal memperbarui permintaan.");
    }
  };

  if (!isSuperAdmin && !isBranchAdmin) {
    return (
      <div className="p-6 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
        Akses ditolak. Halaman ini hanya untuk admin cabang dan Super Admin.
      </div>
    );
  }

  const getBranchName = (branchId: string) =>
    branches.find((branch) => branch.id === branchId)?.name || branchId;

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <header className="border-b border-slate-200 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          {isSuperAdmin ? "INBOX SUPER ADMIN" : "DUKUNGAN KEUANGAN CABANG"}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {isSuperAdmin ? "Permintaan Pengecekan Selisih" : "Ajukan Pengecekan Selisih"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isSuperAdmin
            ? "Tinjau dan tindak lanjuti permintaan dari admin cabang."
            : "Kirim detail transaksi yang perlu diperiksa. Laporan keuangan tidak ditampilkan di halaman ini."}
        </p>
      </header>

      {errorMessage && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
      {successMessage && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {isBranchAdmin && (
        <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Jenis transaksi
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as CreateBranchFinanceReviewRequestInput["category"])}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal"
              >
                {Object.entries(categoryLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Tanggal transaksi (opsional)
              <input
                type="date"
                value={transactionDate}
                onChange={(event) => setTransactionDate(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              No. referensi (opsional)
              <input
                value={reference}
                maxLength={120}
                onChange={(event) => setReference(event.target.value)}
                placeholder="No. invoice, kwitansi, atau bukti"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Perkiraan selisih (opsional)
              <input
                type="number"
                min="0"
                step="1"
                value={differenceAmount}
                onChange={(event) => setDifferenceAmount(event.target.value)}
                placeholder="Nominal rupiah"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">
            Keterangan
            <textarea
              required
              minLength={5}
              maxLength={2000}
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Jelaskan transaksi dan selisih yang perlu diperiksa."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-normal"
            />
          </label>
          <button
            type="submit"
            disabled={isSubmitting || !userBranchId}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {isSubmitting ? "Mengirim..." : "Kirim ke Super Admin"}
          </button>
        </form>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">
            {isSuperAdmin ? "Inbox Permintaan" : "Riwayat Permintaan Cabang"}
          </h2>
          <button
            type="button"
            onClick={() => void loadRequests()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
        </div>

        {isLoading && requests.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Memuat permintaan...</p>
        ) : requests.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            Belum ada permintaan pengecekan.
          </p>
        ) : (
          requests.map((request) => (
            <article key={request.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {categoryLabels[request.category]}{request.reference ? ` · ${request.reference}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {isSuperAdmin ? `${getBranchName(request.branchId)} · ` : ""}
                    Diajukan {request.submittedByName} · {new Date(request.createdAt).toLocaleString("id-ID")}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusClasses[request.status]}`}>
                  <Clock3 className="h-3 w-3" />
                  {statusLabels[request.status]}
                </span>
              </div>
              <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                {request.transactionDate && <p>Tanggal transaksi: {request.transactionDate}</p>}
                {request.differenceAmount !== null && <p>Perkiraan selisih: {formatRupiah(request.differenceAmount)}</p>}
              </div>
              <p className="whitespace-pre-wrap text-sm text-slate-800">{request.description}</p>
              {request.ownerResponse && (
                <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                  <p className="text-xs font-semibold text-slate-500">
                    Tanggapan {request.reviewedByName || "Super Admin"}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{request.ownerResponse}</p>
                </div>
              )}
              {isSuperAdmin && request.status !== "RESOLVED" && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={responses[request.id] ?? request.ownerResponse ?? ""}
                    onChange={(event) => setResponses((current) => ({ ...current, [request.id]: event.target.value }))}
                    placeholder="Tulis tanggapan untuk admin cabang (opsional)"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    {request.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => void handleUpdate(request, "IN_REVIEW")}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Tandai sedang diperiksa
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleUpdate(request, "RESOLVED")}
                      className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Tandai selesai
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))
        )}
      </section>
    </div>
  );
};
