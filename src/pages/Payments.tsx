import React, { useState, useEffect } from "react";
import { useApp } from "../context/AppContext";
import { useRouter } from "../components/Router";
import {
  PaymentTransaction,
  PaymentMethod,
  UserRole,
  Invoice,
  JournalEntry,
  JournalSourceType,
  JournalStatus,
  ClinicBranding,
  TreatmentJob
} from "../types/domain";
import { DEFAULT_CLINIC_BRANDING } from "../data/mockData";
import {
  CreditCard,
  Search,
  CheckCircle2,
  Building2,
  DollarSign,
  QrCode,
  Smartphone,
  Landmark,
  TrendingUp,
  BookOpen,
  RefreshCw,
  Printer,
  Undo2,
  AlertTriangle,
  Pencil
} from "lucide-react";
import { ReceiptDocumentModal } from "../components/documents/ReceiptDocumentModal";
import { getInvoiceDoctorName } from "../utils/receiptUtils";

import { OperationalHubTabs } from "../components/common/OperationalHubTabs";
import { getOperationalDateString } from "../utils/dateUtils";

export const Payments: React.FC = () => {
  const {
    currentUser,
    doctors,
    paymentRepo,
    invoiceRepo,
    patientRepo,
    branchRepo,
    treatmentRepo,
    configRepo,
    accountingRepo,
    accountingPostingService,
    refreshData
  } = useApp();
  const { navigate } = useRouter();

  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [patientNamesById, setPatientNamesById] = useState<Record<string, string>>({});
  const [patientLookupError, setPatientLookupError] = useState<string | null>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [treatments, setTreatments] = useState<TreatmentJob[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [branding, setBranding] = useState<ClinicBranding>(DEFAULT_CLINIC_BRANDING);
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<{ paymentId: string; text: string; isError: boolean } | null>(null);

  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<PaymentTransaction | null>(null);
  const [paymentToReverse, setPaymentToReverse] = useState<PaymentTransaction | null>(null);
  const [reversalReason, setReversalReason] = useState("");
  const [isReversing, setIsReversing] = useState(false);
  const [reversalError, setReversalError] = useState<string | null>(null);
  const [paymentToCorrect, setPaymentToCorrect] = useState<PaymentTransaction | null>(null);
  const [correctionMethod, setCorrectionMethod] = useState<PaymentMethod>(PaymentMethod.QRIS);
  const [correctionReference, setCorrectionReference] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [isCorrecting, setIsCorrecting] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");

  const loadData = async () => {
    setLoading(true);
    setPatientNamesById({});
    setPatientLookupError(null);
    try {
      const results = await Promise.allSettled([
        paymentRepo.getPayments(currentUser?.role, currentUser?.branchId),
        invoiceRepo.getInvoices(currentUser?.role, currentUser?.branchId),
        patientRepo.getPatients(currentUser?.role, currentUser?.assignedBranchId),
        branchRepo.getBranches(),
        accountingRepo.getJournals(
          currentUser?.role === UserRole.BRANCH_ADMIN && currentUser.branchId
            ? { branchId: currentUser.branchId }
            : undefined
        ),
        configRepo.getClinicBranding(),
        treatmentRepo.listTreatments(currentUser?.role, currentUser?.branchId)
      ]);

      const [pmtRes, invRes, patRes, bRes, jRes, brandRes, trRes] = results;
      if (pmtRes.status === "fulfilled") setPayments(pmtRes.value);
      if (invRes.status === "fulfilled") setInvoices(invRes.value);
      if (pmtRes.status === "fulfilled" && invRes.status === "fulfilled") {
        const paymentInvoiceIds = new Set(pmtRes.value.map((payment) => payment.invoiceId));
        const patientIds = Array.from(new Set(
          invRes.value
            .filter((invoice) => paymentInvoiceIds.has(invoice.id))
            .map((invoice) => invoice.patientId)
            .filter(Boolean)
        ));

        try {
          const batchSize = 100;
          const patientNameBatches = await Promise.all(
            Array.from({ length: Math.ceil(patientIds.length / batchSize) }, (_, index) =>
              patientRepo.getPatientNamesByIds(
                patientIds.slice(index * batchSize, (index + 1) * batchSize),
                currentUser?.role
              )
            )
          );
          const patientNames = patientNameBatches.flat().flatMap((patient) => {
            const name = patient.fullName?.trim() || patient.name?.trim();
            return name ? [[patient.id, name] as const] : [];
          });
          setPatientNamesById(Object.fromEntries(patientNames));
        } catch (error) {
          const detail = error instanceof Error ? ` ${error.message}` : "";
          setPatientLookupError(`Gagal memuat nama pasien pembayaran.${detail}`);
          console.error("[Payments] Failed to load patient names for payments:", error);
        }
      }
      if (patRes.status === "fulfilled") setPatients(patRes.value);
      if (bRes.status === "fulfilled") setBranches(bRes.value);
      if (jRes.status === "fulfilled") setJournals(jRes.value);
      if (brandRes.status === "fulfilled" && brandRes.value) setBranding(brandRes.value);
      if (trRes.status === "fulfilled" && trRes.value) setTreatments(trRes.value);
    } catch (err: any) {
      console.error("Error loading payments:", err);
    } finally {
      setLoading(false);
    }
  };

  const getDoctorNameForInvoice = (invoiceId?: string) => {
    if (!invoiceId) return undefined;
    const inv = invoices.find((i) => i.id === invoiceId);
    return getInvoiceDoctorName(inv, treatments, doctors);
  };

  const getPaymentJournal = (paymentId: string) => {
    const journal = journals.find(
      (j) => j.sourceType === JournalSourceType.PAYMENT && j.sourceId === paymentId
    );
    if (!journal) return undefined;
    const correction = journals.find(
      (entry) => entry.correctsJournalId === journal.id && entry.status === JournalStatus.POSTED
    );
    if (correction) return correction;
    return journals.find((entry) => entry.reversalOfJournalId === journal.id) || journal;
  };

  const handleSyncPayment = async (paymentId: string) => {
    setSyncingId(paymentId);
    setSyncMessage(null);
    try {
      const journal = await accountingPostingService.postPayment(
        paymentId,
        currentUser?.role,
        currentUser?.branchId,
        currentUser?.name || "Kasir"
      );
      await loadData();
      await refreshData();
      setSyncMessage({
        paymentId,
        text: `Pembayaran berhasil disinkronkan ke jurnal ${journal.journalNumber}.`,
        isError: false
      });
    } catch (err: any) {
      const message = err.message || "Gagal memposting pembayaran ke akuntansi";
      console.error(message);
      setSyncMessage({ paymentId, text: message, isError: true });
    } finally {
      setSyncingId(null);
    }
  };

  const handleConfirmReversePayment = async () => {
    if (!paymentToReverse) return;
    if (reversalReason.trim().length < 5 || reversalReason.trim().length > 500) {
      setReversalError("Alasan pembatalan wajib diisi 5 sampai 500 karakter.");
      return;
    }
    setIsReversing(true);
    setReversalError(null);
    try {
      await paymentRepo.reversePayment(
        paymentToReverse.id,
        reversalReason.trim(),
        currentUser?.name || "Admin",
        currentUser?.role,
        currentUser?.branchId
      );
      await loadData();
      await refreshData();
      setPaymentToReverse(null);
      setReversalReason("");
    } catch (err: any) {
      setReversalError(err.message || "Gagal membatalkan pembayaran.");
    } finally {
      setIsReversing(false);
    }
  };

  const handleConfirmCorrectPaymentMethod = async () => {
    if (!paymentToCorrect) return;
    if (correctionReason.trim().length < 5 || correctionReason.trim().length > 500) {
      setCorrectionError("Alasan koreksi wajib diisi 5 sampai 500 karakter.");
      return;
    }
    if (correctionReference.trim().length > 100) {
      setCorrectionError("Nomor referensi maksimal 100 karakter.");
      return;
    }

    setIsCorrecting(true);
    setCorrectionError(null);
    try {
      await paymentRepo.correctPaymentMethod(
        paymentToCorrect.id,
        correctionMethod,
        correctionReference.trim() || undefined,
        correctionReason.trim(),
        currentUser?.role,
        currentUser?.branchId
      );

      const sourceJournal = journals.find(
        (journal) =>
          journal.sourceType === JournalSourceType.PAYMENT &&
          journal.sourceId === paymentToCorrect.id
      );
      let postingWarning = "";
      if (!sourceJournal || sourceJournal.status !== JournalStatus.POSTED) {
        try {
          const journal = await accountingPostingService.postPayment(
            paymentToCorrect.id,
            currentUser?.role,
            currentUser?.branchId,
            currentUser?.name || "Admin"
          );
          postingWarning = ` Jurnal ${journal.journalNumber} sudah tersinkronisasi.`;
        } catch (error: any) {
          postingWarning = ` Koreksi tersimpan, tetapi jurnal belum tersinkronisasi: ${error.message || "gagal memposting jurnal"}.`;
        }
      } else {
        postingWarning = " Jurnal transaksi telah diperiksa dan penyesuaian akun yang diperlukan sudah dibuat.";
      }

      await loadData();
      await refreshData();
      setPaymentToCorrect(null);
      setCorrectionReason("");
      setCorrectionReference("");
      setSyncMessage({
        paymentId: paymentToCorrect.id,
        text: `Metode pembayaran dikoreksi dari ${paymentToCorrect.paymentMethod} ke ${correctionMethod}.${postingWarning}`,
        isError: postingWarning.includes("belum tersinkronisasi")
      });
    } catch (error: any) {
      setCorrectionError(error.message || "Gagal mengoreksi metode pembayaran.");
    } finally {
      setIsCorrecting(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser]);

  const getInvoice = (invoiceId: string) => {
    return invoices.find((inv) => inv.id === invoiceId);
  };

  const getPatientForInvoice = (invoiceId: string) => {
    const inv = getInvoice(invoiceId);
    if (!inv) return null;
    return patients.find((p) => p.id === inv.patientId) || null;
  };

  const getPatientNameForInvoice = (invoiceId: string) => {
    const invoice = getInvoice(invoiceId);
    if (!invoice) return "Pasien";
    const patientName = patientNamesById[invoice.patientId];
    if (patientName) return patientName;
    const patient = getPatientForInvoice(invoiceId);
    return patient?.fullName || patient?.name || "Pasien";
  };

  const getBranchForInvoice = (invoiceId: string) => {
    const inv = getInvoice(invoiceId);
    if (!inv) return null;
    return branches.find((b) => b.id === inv.branchId) || null;
  };

  const getBranchNameForInvoice = (invoiceId: string) => {
    const b = getBranchForInvoice(invoiceId);
    return b ? b.name : "Klinik";
  };

  // Metrics
  const successfulPayments = payments.filter((payment) => payment.status === "SUCCESS");
  const totalCollected = successfulPayments.reduce((sum, p) => sum + p.amount, 0);
  const qrisCollected = successfulPayments
    .filter((p) => p.paymentMethod === PaymentMethod.QRIS)
    .reduce((sum, p) => sum + p.amount, 0);
  const cashCollected = successfulPayments
    .filter((p) => p.paymentMethod === PaymentMethod.CASH)
    .reduce((sum, p) => sum + p.amount, 0);
  const transferCollected = successfulPayments
    .filter((p) => p.paymentMethod === PaymentMethod.TRANSFER)
    .reduce((sum, p) => sum + p.amount, 0);
  const edcCollected = successfulPayments
    .filter(
      (p) => p.paymentMethod === PaymentMethod.OTHER
    )
    .reduce((sum, p) => sum + p.amount, 0);

  const filteredPayments = payments.filter((p) => {
    const inv = getInvoice(p.invoiceId);
    const patName = getPatientNameForInvoice(p.invoiceId).toLowerCase();
    const matchesSearch =
      p.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.receiptNumber && p.receiptNumber.toLowerCase().includes(searchQuery.toLowerCase())) ||
      p.invoiceId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (inv?.invoiceNumber && inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase())) ||
      patName.includes(searchQuery.toLowerCase()) ||
      (p.referenceNumber && p.referenceNumber.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesMethod = methodFilter === "ALL" || p.paymentMethod === methodFilter;
    const matchesBranch =
      branchFilter === "ALL" || (inv && inv.branchId === branchFilter);

    return matchesSearch && matchesMethod && matchesBranch;
  });

  const handleOpenReceipt = (payment: PaymentTransaction) => {
    setSelectedPayment(payment);
    setShowReceiptModal(true);
  };

  const getMethodIcon = (method: PaymentMethod) => {
    switch (method) {
      case PaymentMethod.QRIS:
        return <QrCode className="w-3.5 h-3.5 text-emerald-600" />;
      case PaymentMethod.CASH:
        return <DollarSign className="w-3.5 h-3.5 text-amber-600" />;
      case PaymentMethod.TRANSFER:
        return <Landmark className="w-3.5 h-3.5 text-purple-600" />;
      default:
        return <Smartphone className="w-3.5 h-3.5 text-teal-600" />;
    }
  };

  return (
    <div className="space-y-6" id="payments-page">
      <OperationalHubTabs hub="cashier" />

      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <CreditCard className="w-6 h-6 text-emerald-600" />
          Penerimaan Kasir & Transaksi Pembayaran
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Rekapitulasi log pembayaran real-time dari seluruh kanal kasir (Tunai, QRIS, Debit, Transfer) & Kwitansi Resmi
        </p>
      </div>

      {syncMessage && (
        <div
          role={syncMessage.isError ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            syncMessage.isError
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span>{syncMessage.text}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="ml-3 font-semibold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Total Kas Diterima</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              Rp {totalCollected.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">QRIS Digital</div>
            <div className="text-base font-bold text-teal-700 mt-0.5">
              Rp {qrisCollected.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Tunai (Cash Fisik)</div>
            <div className="text-base font-bold text-amber-700 mt-0.5">
              Rp {cashCollected.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Transfer Bank</div>
            <div className="text-base font-bold text-blue-700 mt-0.5">
              Rp {transferCollected.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center font-bold">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">EDC</div>
            <div className="text-base font-bold text-violet-700 mt-0.5">
              Rp {edcCollected.toLocaleString("id-ID")}
            </div>
          </div>
        </div>
      </div>

      {patientLookupError && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {patientLookupError}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari transaksi, no kwitansi, no faktur, ref, atau pasien..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentUser?.role === UserRole.SUPER_ADMIN && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">Semua Cabang Klinik</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Metode Bayar</option>
            <option value={PaymentMethod.CASH}>Tunai (Cash)</option>
            <option value={PaymentMethod.QRIS}>QRIS</option>
            <option value={PaymentMethod.TRANSFER}>Transfer Bank</option>
            <option value={PaymentMethod.OTHER}>EDC</option>
          </select>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Waktu Transaksi</th>
                <th className="py-3 px-4">No. Kwitansi / Transaksi</th>
                <th className="py-3 px-4">Rujukan No. Faktur</th>
                <th className="py-3 px-4">Pasien & Cabang</th>
                <th className="py-3 px-4">Metode & Ref</th>
                <th className="py-3 px-4 text-right">Nominal</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Jurnal</th>
                <th className="py-3 px-4 text-center">Aksi Kwitansi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Memuat data kasir...
                  </td>
                </tr>
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Belum ada transaksi pembayaran yang cocok.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((p) => {
                  const jrn = getPaymentJournal(p.id);
                  const linkedInv = getInvoice(p.invoiceId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        <div>
                          {new Date(`${p.paymentDate || getOperationalDateString(p.transactionDateTime)}T12:00:00+07:00`).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            timeZone: "Asia/Jakarta"
                          })}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Dicatat {new Date(p.transactionDateTime).toLocaleString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Asia/Jakarta"
                          })}
                        </div>
                        {p.notes && (
                          <div className="mt-1 max-w-48 text-[10px] text-slate-500">
                            Catatan: {p.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-slate-900">
                        <div className="text-slate-900 font-bold">{p.receiptNumber || "Nomor kwitansi belum tersedia"}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-emerald-700">
                        <div>{linkedInv?.invoiceNumber || "Nomor invoice belum tersedia"}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {getPatientNameForInvoice(p.invoiceId)}
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          {getBranchNameForInvoice(p.invoiceId)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          {getMethodIcon(p.paymentMethod)}
                          {p.paymentMethod}
                        </span>
                        {p.referenceNumber && (
                          <div className="text-[10px] font-mono text-slate-400">
                            Ref: {p.referenceNumber}
                          </div>
                        )}
                        {p.methodCorrectedAt && p.previousPaymentMethod && (
                          <div
                            className="mt-1 max-w-48 text-[10px] text-amber-700"
                            title={p.methodCorrectionReason}
                          >
                            Dikoreksi dari {p.previousPaymentMethod}
                            {p.previousReferenceNumber ? ` (Ref: ${p.previousReferenceNumber})` : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                        Rp {p.amount.toLocaleString("id-ID")}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                          p.status === "SUCCESS"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}>
                          {p.status === "SUCCESS" && <CheckCircle2 className="w-3 h-3" />}
                          {p.status}
                        </span>
                        {p.reversalReason && (
                          <div className="mt-1 max-w-40 text-left text-[10px] text-rose-700" title={p.reversalReason}>
                            Alasan: {p.reversalReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {jrn ? (
                          <button
                            onClick={() => navigate("/accounting")}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                            title="Buka jurnal di Akuntansi"
                          >
                            <BookOpen className="w-3 h-3" />
                            {jrn.journalNumber}
                          </button>
                        ) : p.status === "SUCCESS" ? (
                          <button
                            onClick={() => handleSyncPayment(p.id)}
                            disabled={syncingId === p.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors disabled:opacity-50"
                            title="Post settlement ke akuntansi"
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingId === p.id ? "animate-spin" : ""}`} />
                            Sync
                          </button>
                        ) : (
                          <span className="text-[10px] font-medium text-slate-400">Tidak ada jurnal aktif</span>
                        )}
                        {syncMessage?.paymentId === p.id && syncMessage.isError && (
                          <div role="alert" className="mt-1 max-w-48 text-left text-[10px] text-rose-700">
                            {syncMessage.text}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {p.status === "SUCCESS"
                            && !p.methodCorrectedAt
                            && (currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN) && (
                            <button
                              onClick={() => {
                                setCorrectionError(null);
                                setCorrectionMethod(p.paymentMethod === PaymentMethod.CASH ? PaymentMethod.QRIS : PaymentMethod.CASH);
                                setCorrectionReference("");
                                setCorrectionReason("");
                                setPaymentToCorrect(p);
                              }}
                              className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                              title="Koreksi metode pembayaran"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenReceipt(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 transition-colors"
                            title="Cetak Kwitansi / PDF / WhatsApp"
                          >
                            <Printer className="w-3.5 h-3.5 text-teal-600" />
                            <span>Kwitansi</span>
                          </button>
                          {p.status === "SUCCESS" && (currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN) && (
                            <button
                              onClick={() => {
                                setReversalError(null);
                                setReversalReason("");
                                setPaymentToReverse(p);
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                              title="Batalkan / balikkan pembayaran"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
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

      {/* Modal: Receipt Document Presentation / Print / PDF / WhatsApp */}
      {showReceiptModal && selectedPayment && (
        <ReceiptDocumentModal
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
          payment={selectedPayment}
          invoice={getInvoice(selectedPayment.invoiceId)}
          patient={getPatientForInvoice(selectedPayment.invoiceId)}
          branch={getBranchForInvoice(selectedPayment.invoiceId)}
          branding={branding}
          cashierName={currentUser?.name || selectedPayment.staffId || "Petugas Kasir"}
          doctorName={getDoctorNameForInvoice(selectedPayment.invoiceId)}
        />
      )}

      {/* Modal: Reverse Payment Confirmation */}
      {paymentToReverse && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-50 rounded-xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Konfirmasi Pembatalan Pembayaran</h3>
                <p className="text-xs text-slate-500">Pembalikan saldo invoice dan jurnal keuangan</p>
              </div>
            </div>

            {reversalError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-medium">
                {reversalError}
              </div>
            )}

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">No. Kwitansi:</span>
                <span className="font-mono font-bold text-slate-900">{paymentToReverse.receiptNumber || "Nomor kwitansi belum tersedia"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nominal:</span>
                <span className="font-bold text-slate-900">Rp {paymentToReverse.amount.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Metode Bayar:</span>
                <span className="font-medium text-slate-800">{paymentToReverse.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Pasien:</span>
                <span className="font-medium text-slate-800">{getPatientNameForInvoice(paymentToReverse.invoiceId)}</span>
              </div>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Alasan pembatalan
              <textarea
                value={reversalReason}
                onChange={(event) => setReversalReason(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Tuliskan alasan pembatalan, minimal 5 karakter"
                className="mt-1 w-full resize-y rounded-xl border border-slate-200 p-3 text-xs font-normal text-slate-800 focus:border-rose-400 focus:outline-hidden focus:ring-2 focus:ring-rose-100"
              />
              <span className="mt-1 block text-right text-[10px] font-normal text-slate-400">
                {reversalReason.trim().length}/500
              </span>
            </label>

            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Gunakan hanya setelah pengembalian dana benar-benar dilakukan. Transaksi akan tetap tersimpan sebagai REFUNDED, saldo invoice dihitung ulang, dan jurnal POSTED dibalik dengan jurnal baru. Kwitansi lama tidak dihapus.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentToReverse(null);
                  setReversalReason("");
                }}
                disabled={isReversing}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmReversePayment}
                disabled={isReversing || reversalReason.trim().length < 5 || reversalReason.trim().length > 500}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>{isReversing ? "Memproses pembatalan..." : "Batalkan & Balikkan Pembayaran"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {paymentToCorrect && (
        <div className="fixed inset-0 z-[71] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 text-indigo-600">
              <div className="p-2.5 bg-indigo-50 rounded-xl">
                <Pencil className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Koreksi Metode Pembayaran</h3>
                <p className="text-xs text-slate-500">Untuk kesalahan pencatatan metode, bukan pengembalian dana</p>
              </div>
            </div>

            {correctionError && (
              <div role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-medium">
                {correctionError}
              </div>
            )}

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-xs space-y-2">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">No. Kwitansi:</span>
                <span className="font-mono font-bold text-slate-900">{paymentToCorrect.receiptNumber || "Belum tersedia"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nominal:</span>
                <span className="font-bold text-slate-900">Rp {paymentToCorrect.amount.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Metode saat ini:</span>
                <span className="font-medium text-slate-800">{paymentToCorrect.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Pasien:</span>
                <span className="font-medium text-slate-800">{getPatientNameForInvoice(paymentToCorrect.invoiceId)}</span>
              </div>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Metode yang benar
              <select
                value={correctionMethod}
                onChange={(event) => setCorrectionMethod(event.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-normal text-slate-800 focus:border-indigo-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-100"
              >
                {[
                  [PaymentMethod.CASH, "Tunai (Cash)"],
                  [PaymentMethod.QRIS, "QRIS"],
                  [PaymentMethod.TRANSFER, "Transfer Bank"],
                  [PaymentMethod.OTHER, "EDC"]
                ]
                  .filter(([method]) => method !== paymentToCorrect.paymentMethod)
                  .map(([method, label]) => (
                    <option key={method} value={method}>{label}</option>
                  ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Nomor referensi QRIS / bank (opsional)
              <input
                value={correctionReference}
                onChange={(event) => setCorrectionReference(event.target.value)}
                maxLength={100}
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal text-slate-800 focus:border-indigo-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-100"
                placeholder="Masukkan nomor referensi transaksi bila tersedia"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Alasan koreksi
              <textarea
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Contoh: Salah pilih Cash; pembayaran sebenarnya diterima melalui QRIS"
                className="mt-1 w-full resize-y rounded-xl border border-slate-200 p-3 text-xs font-normal text-slate-800 focus:border-indigo-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-100"
              />
              <span className="mt-1 block text-right text-[10px] font-normal text-slate-400">
                {correctionReason.trim().length}/500
              </span>
            </label>

            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Pembayaran tidak dibatalkan atau ditandai REFUNDED. Metode lama dan alasan tersimpan sebagai jejak koreksi; jika jurnal sudah diposting, sistem membuat jurnal penyesuaian akun.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentToCorrect(null);
                  setCorrectionReason("");
                  setCorrectionReference("");
                }}
                disabled={isCorrecting}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmCorrectPaymentMethod}
                disabled={isCorrecting || correctionReason.trim().length < 5 || correctionReason.trim().length > 500}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{isCorrecting ? "Menyimpan koreksi..." : "Simpan Koreksi"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
