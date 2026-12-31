import React, { useState, useEffect, useMemo } from "react";
import { useApp } from "../context/AppContext";
import { useRouter } from "../components/Router";
import {
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  PaymentMethod,
  UserRole,
  PaymentTransaction,
  JournalEntry,
  JournalSourceType,
  JournalStatus,
  ClinicBranding,
  TreatmentJob,
  TreatmentJobStatus,
  PatientProfile,
  GipalCase
} from "../types/domain";
import { DEFAULT_CLINIC_BRANDING } from "../data/mockData";
import {
  Receipt,
  Search,
  Filter,
  CreditCard,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Eye,
  DollarSign,
  Printer,
  ChevronRight,
  ShieldAlert,
  Building2,
  Calendar,
  User,
  FileText,
  BookOpen,
  ArrowUpRight,
  MessageSquare,
  Download,
  Trash2,
  AlertTriangle,
  Undo2
} from "lucide-react";
import { InvoiceDocumentModal } from "../components/documents/InvoiceDocumentModal";
import { accrueCompensationForPaidInvoice } from "../services/paidInvoiceCompensation";
import { getTreatmentInvoiceUnitPrice } from "../utils/treatmentPricing";
import {
  getGipalPackageInvoicePrices,
  getGipalInsertionService,
  isGipalInsertionService,
  isGipalPrintService
} from "../utils/gipal";

import { OperationalHubTabs } from "../components/common/OperationalHubTabs";
import { getInvoiceDoctorName } from "../utils/receiptUtils";
import { getOperationalDateString, getTodayDateString } from "../utils/dateUtils";

const isInvoiceableTreatment = (treatment: TreatmentJob): boolean =>
  treatment.status === TreatmentJobStatus.SELESAI
  || treatment.status === TreatmentJobStatus.DISERAHKAN
  || treatment.status === TreatmentJobStatus.MENUNGGU_LAB;

const isClosedTreatmentPlan = (treatment: TreatmentJob): boolean =>
  isInvoiceableTreatment(treatment)
  || treatment.status === TreatmentJobStatus.DIBATALKAN;

const getInvoiceableTreatmentTimestamp = (treatment: TreatmentJob): string | undefined =>
  treatment.status === TreatmentJobStatus.MENUNGGU_LAB
    ? treatment.updatedAt || treatment.createdAt
    : treatment.completedAt || treatment.handedOverAt || treatment.updatedAt || treatment.createdAt;

const formatInvoiceableTreatmentDateTime = (treatment: TreatmentJob): string => {
  const timestamp = getInvoiceableTreatmentTimestamp(treatment);
  if (!timestamp) return "Waktu tindakan tidak tercatat";

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Waktu tindakan tidak valid";

  return `${new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(date)} WIB`;
};

export const Invoices: React.FC = () => {
  const {
    currentUser,
    doctors,
    invoiceRepo,
    paymentRepo,
    compRepo,
    patientRepo,
    branchRepo,
    treatmentRepo,
    configRepo,
    repos,
    accountingRepo,
    accountingPostingService,
    refreshData
  } = useApp();
  const { navigate } = useRouter();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [patients, setPatients] = useState<PatientProfile[]>([]);
  const [invoicePatientNames, setInvoicePatientNames] = useState<Record<string, string>>({});
  const [branches, setBranches] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [treatments, setTreatments] = useState<TreatmentJob[]>([]);
  const [gipalCases, setGipalCases] = useState<GipalCase[]>([]);
  const [gipalCasesLoaded, setGipalCasesLoaded] = useState(false);
  const [branding, setBranding] = useState<ClinicBranding>(DEFAULT_CLINIC_BRANDING);
  const [supportingDataLoading, setSupportingDataLoading] = useState(true);
  const [invoicePageLoading, setInvoicePageLoading] = useState(true);
  const loading = supportingDataLoading || invoicePageLoading;
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState<"TODAY" | "DATE" | "ALL">("TODAY");
  const [selectedInvoiceDate, setSelectedInvoiceDate] = useState(getTodayDateString());
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");
  const [invoicePageIndex, setInvoicePageIndex] = useState(0);
  const [invoiceTotalCount, setInvoiceTotalCount] = useState(0);
  const [invoiceSummary, setInvoiceSummary] = useState({
    totalInvoiced: 0,
    totalPaid: 0,
    totalOutstanding: 0,
    openCount: 0
  });
  const [invoiceListError, setInvoiceListError] = useState("");
  const [supportingDataError, setSupportingDataError] = useState("");
  const [activeInvoiceVisitIds, setActiveInvoiceVisitIds] = useState<Set<string>>(new Set());
  const [invoiceRefreshKey, setInvoiceRefreshKey] = useState(0);
  const [showPreviousMonthReadyVisits, setShowPreviousMonthReadyVisits] = useState(false);
  const invoicePageSize = 50;

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showDocumentModal, setShowDocumentModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [selectedInvoiceItems, setSelectedInvoiceItems] = useState<InvoiceItem[]>([]);
  const [invoicePayments, setInvoicePayments] = useState<PaymentTransaction[]>([]);
  const [invoiceJournal, setInvoiceJournal] = useState<JournalEntry | null>(null);
  const [isSyncingAccounting, setIsSyncingAccounting] = useState(false);

  // Invoice Deletion & Cancellation State
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null);
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);
  const [deleteInvoiceError, setDeleteInvoiceError] = useState<string | null>(null);
  const [invoiceToCancel, setInvoiceToCancel] = useState<Invoice | null>(null);
  const [isCancellingInvoice, setIsCancellingInvoice] = useState(false);
  const [cancelInvoiceReason, setCancelInvoiceReason] = useState("");
  const [cancelInvoiceError, setCancelInvoiceError] = useState("");
  const [treatmentToReturn, setTreatmentToReturn] = useState<TreatmentJob | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnTreatmentError, setReturnTreatmentError] = useState("");
  const [isReturningTreatment, setIsReturningTreatment] = useState(false);

  // Create Form State
  const [formPatientId, setFormPatientId] = useState("");
  const [formVisitId, setFormVisitId] = useState("");
  const [formBranchId, setFormBranchId] = useState(
    currentUser?.role === UserRole.BRANCH_ADMIN && currentUser?.branchId
      ? currentUser.branchId
      : "branch-gebang"
  );
  const [formItems, setFormItems] = useState<
    Array<{
      serviceId: string;
      treatmentJobId?: string;
      descriptionSnapshot: string;
      unitPriceSnapshot: number;
      quantity: number;
      gipalPrintTreatmentJobId?: string;
    }>
  >([
    { serviceId: "service-scaling", descriptionSnapshot: "Scaling & Polishing", unitPriceSnapshot: 150000, quantity: 1 }
  ]);
  const [formDiscount, setFormDiscount] = useState<number>(0);
  const [formTax, setFormTax] = useState<number>(0);
  const [formInvoiceDate, setFormInvoiceDate] = useState(getTodayDateString());
  const [formError, setFormError] = useState("");
  const [treatmentInvoiceError, setTreatmentInvoiceError] = useState("");

  // Payment Form State
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [payRef, setPayRef] = useState("");
  const [payDate, setPayDate] = useState(getTodayDateString());
  const [payDateReason, setPayDateReason] = useState("");
  const [payError, setPayError] = useState("");
  const [patientLookupError, setPatientLookupError] = useState("");
  const [paymentPostingWarning, setPaymentPostingWarning] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    setSupportingDataLoading(true);
    setSupportingDataError("");
    try {
      const results = await Promise.allSettled([
        patientRepo.getPatients(currentUser?.role, currentUser?.assignedBranchId),
        branchRepo.getBranches(),
        configRepo.getServices(),
        configRepo.getClinicBranding(),
        treatmentRepo.listTreatments(currentUser?.role, currentUser?.branchId),
        repos.lab.getGipalCases(currentUser?.assignedBranchId || currentUser?.branchId)
      ]);

      const [patRes, bRes, sRes, brandRes, trRes, gipalRes] = results;
      const loadedPatients = patRes.status === "fulfilled" ? patRes.value : [];
      const loadedTreatments = trRes.status === "fulfilled" ? trRes.value : [];
      if (patRes.status === "fulfilled") setPatients(loadedPatients);
      if (bRes.status === "fulfilled") setBranches(bRes.value);
      if (sRes.status === "fulfilled") setServices(sRes.value);
      if (brandRes.status === "fulfilled" && brandRes.value) setBranding(brandRes.value);
      if (trRes.status === "fulfilled" && trRes.value) setTreatments(trRes.value);
      if (gipalRes.status === "fulfilled") {
        setGipalCases(gipalRes.value);
        setGipalCasesLoaded(true);
      } else {
        setGipalCasesLoaded(false);
        throw gipalRes.reason;
      }

      const billableVisitIds = Array.from(new Set(loadedTreatments
        .filter(isInvoiceableTreatment)
        .map((treatment) => treatment.visitId)));
      const activeVisitIds = await invoiceRepo.getActiveInvoiceVisitIds(
        billableVisitIds,
        currentUser?.role,
        currentUser?.branchId
      );
      const activeVisitIdSet = new Set(activeVisitIds);
      setActiveInvoiceVisitIds(activeVisitIdSet);

      const knownPatientIds = new Set(loadedPatients.map((patient) => patient.id));
      const treatmentGroups = loadedTreatments.reduce((groups, treatment) => {
        const group = groups.get(treatment.visitId) || [];
        group.push(treatment);
        groups.set(treatment.visitId, group);
        return groups;
      }, new Map<string, TreatmentJob[]>());
      const billablePatientIds = Array.from(treatmentGroups.entries())
        .filter(([visitId, visitTreatments]) =>
          !activeVisitIdSet.has(visitId)
          && visitTreatments.some(isInvoiceableTreatment)
          && visitTreatments.every(isClosedTreatmentPlan)
        )
        .flatMap(([, visitTreatments]) =>
          visitTreatments
            .filter(isInvoiceableTreatment)
            .map((treatment) => treatment.patientId)
        );
      const missingPatientIds = Array.from(new Set([
        ...billablePatientIds,
        ...loadedTreatments
          .filter((treatment) =>
            treatment.status === TreatmentJobStatus.PERLU_REVISI
          )
          .map((treatment) => treatment.patientId)
      ])).filter((patientId) => patientId && !knownPatientIds.has(patientId));

      if (missingPatientIds.length > 0) {
        const patientResults = await Promise.allSettled(missingPatientIds.map((patientId) =>
          patientRepo.getPatientById(
            patientId,
            currentUser?.role,
            currentUser?.assignedBranchId || currentUser?.branchId
          )
        ));
        const recoveredPatients = patientResults.flatMap((result) =>
          result.status === "fulfilled" && result.value ? [result.value] : []
        );
        if (recoveredPatients.length > 0) {
          setPatients((currentPatients) => {
            const currentIds = new Set(currentPatients.map((patient) => patient.id));
            return [
              ...currentPatients,
              ...recoveredPatients.filter((patient) => !currentIds.has(patient.id))
            ];
          });
        }

        const failedLookups = patientResults.filter((result) =>
          result.status === "rejected" || (result.status === "fulfilled" && !result.value)
        ).length;
        if (failedLookups > 0) {
          const message = `Tidak dapat memuat nama untuk ${failedLookups} pasien terkait faktur atau tindakan.`;
          setPatientLookupError(message);
          console.warn("[Invoices] Some invoice/treatment patient profiles could not be loaded:", {
            patientIds: missingPatientIds,
            failedLookups
          });
        } else {
          setPatientLookupError("");
        }
      } else {
        setPatientLookupError("");
      }
    } catch (err: any) {
      const message = err instanceof Error ? err.message : "Gagal memuat data pendukung invoice.";
      setSupportingDataError(message);
      console.error("Error loading invoice supporting data:", err);
    } finally {
      setSupportingDataLoading(false);
    }
  };

  const refreshInvoiceData = async () => {
    await loadData();
    setInvoiceRefreshKey((key) => key + 1);
  };

  const getDoctorNameForInvoice = (inv: Invoice | null) => {
    return getInvoiceDoctorName(inv, treatments, doctors);
  };

  const handleConfirmDeleteInvoice = async () => {
    if (!invoiceToDelete) return;
    setIsDeletingInvoice(true);
    setDeleteInvoiceError(null);
    try {
      await invoiceRepo.deleteInvoice(invoiceToDelete.id, currentUser?.role, currentUser?.branchId);
      await refreshInvoiceData();
      if (selectedInvoice?.id === invoiceToDelete.id) {
        setShowDetailModal(false);
        setSelectedInvoice(null);
      }
      setInvoiceToDelete(null);
    } catch (err: any) {
      setDeleteInvoiceError(err.message || "Gagal menghapus invoice");
    } finally {
      setIsDeletingInvoice(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const unpaidAllDates = statusFilter === "UNPAID";
    const startDate = unpaidAllDates
      ? null
      : dateFilter === "TODAY"
        ? getTodayDateString()
        : dateFilter === "DATE"
          ? selectedInvoiceDate || getTodayDateString()
          : null;
    const endDate = startDate;

    setInvoicePageLoading(true);
    setInvoiceListError("");
    invoiceRepo.getInvoicePage({
      startDate,
      endDate,
      status: statusFilter as InvoiceStatus | "ALL" | "UNPAID",
      branchId: branchFilter === "ALL" ? null : branchFilter,
      search: debouncedSearchQuery,
      offset: invoicePageIndex * invoicePageSize,
      limit: invoicePageSize
    }, currentUser.role, currentUser.branchId)
      .then(async (page) => {
        let patientNames: Array<{ id: string; name?: string; fullName?: string }> = [];
        try {
          patientNames = await patientRepo.getPatientNamesByIds(
            page.invoices.map((invoice) => invoice.patientId),
            currentUser.role
          );
        } catch (error) {
          const detail = error instanceof Error ? ` ${error.message}` : "";
          setPatientLookupError(`Gagal memuat nama pasien pada halaman invoice.${detail}`);
          console.error("[Invoices] Failed to load patient names for invoice page:", error);
        }
        if (cancelled) return;
        setInvoices(page.invoices);
        setInvoicePatientNames(Object.fromEntries(patientNames.map((patient) => [
          patient.id,
          patient.fullName || patient.name || ""
        ])));
        setInvoiceTotalCount(page.totalCount);
        setInvoiceSummary(page.summary);
        if (invoicePageIndex > 0 && invoicePageIndex * invoicePageSize >= page.totalCount) {
          setInvoicePageIndex(Math.max(0, Math.ceil(page.totalCount / invoicePageSize) - 1));
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "Gagal memuat daftar invoice.";
        setInvoiceListError(message);
        setInvoices([]);
        setInvoiceTotalCount(0);
        setInvoiceSummary({
          totalInvoiced: 0,
          totalPaid: 0,
          totalOutstanding: 0,
          openCount: 0
        });
        console.error("[Invoices] Failed to load invoice page:", error);
      })
      .finally(() => {
        if (!cancelled) setInvoicePageLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentUser,
    invoiceRepo,
    patientRepo,
    dateFilter,
    selectedInvoiceDate,
    statusFilter,
    branchFilter,
    debouncedSearchQuery,
    invoicePageIndex,
    invoiceRefreshKey
  ]);

  const getPatientName = (patientId: string) => {
    if (invoicePatientNames[patientId]) return invoicePatientNames[patientId];
    const p = patients.find((pat) => pat.id === patientId);
    if (p?.fullName || p?.name) return p.fullName || p.name;
    return loading ? "Memuat nama pasien..." : "Nama pasien tidak tersedia";
  };

  const getPatient = (patientId: string) => {
    return patients.find((pat) => pat.id === patientId);
  };

  const ensureInvoicePatientLoaded = async (invoice: Invoice) => {
    if (patients.some((patient) => patient.id === invoice.patientId)) {
      setPatientLookupError("");
      return;
    }

    setPatientLookupError("");
    try {
      const patient = await patientRepo.getPatientById(
        invoice.patientId,
        currentUser?.role,
        currentUser?.assignedBranchId || currentUser?.branchId
      );
      if (!patient) {
        setPatientLookupError("Profil pasien tidak ditemukan atau akun Anda tidak memiliki akses.");
        console.warn("[Invoices] Patient profile unavailable for invoice:", invoice.id);
        return;
      }

      setPatients((currentPatients) =>
        currentPatients.some((currentPatient) => currentPatient.id === patient.id)
          ? currentPatients
          : [...currentPatients, patient]
      );
    } catch (error) {
      const detail = error instanceof Error ? ` ${error.message}` : "";
      setPatientLookupError(`Gagal memuat profil pasien.${detail}`);
      console.error("[Invoices] Failed to load patient profile for invoice:", invoice.id, error);
    }
  };

  const getBranch = (branchId: string) => {
    return branches.find((br) => br.id === branchId);
  };

  const getBranchName = (branchId: string) => {
    const b = branches.find((br) => br.id === branchId);
    return b ? b.name : branchId;
  };

  const gipalInsertionTreatmentIds = useMemo(
    () => new Set(gipalCases
      .map((gipalCase) => gipalCase.insertionTreatmentJobId)
      .filter((id): id is string => Boolean(id))),
    [gipalCases]
  );
  const allInvoiceReadyVisits = Array.from(
    treatments.reduce((grouped, treatment) => {
      const current = grouped.get(treatment.visitId) || [];
      current.push(treatment);
      grouped.set(treatment.visitId, current);
      return grouped;
    }, new Map<string, TreatmentJob[]>()).entries()
  ).flatMap(([visitId, visitTreatments]) => {
    const billableTreatments = visitTreatments.filter(
      (treatment) => !gipalInsertionTreatmentIds.has(treatment.id)
    );
    if (
      billableTreatments.length === 0
      || !billableTreatments.some(isInvoiceableTreatment)
      || !billableTreatments.every(isClosedTreatmentPlan)
      || activeInvoiceVisitIds.has(visitId)
    ) return [];
    return [[visitId, billableTreatments] as [string, TreatmentJob[]]];
  });
  const currentMonthStart = `${getTodayDateString().slice(0, 7)}-01`;
  const previousMonthReadyVisits = allInvoiceReadyVisits.filter(([, visitTreatments]) =>
    visitTreatments.some((treatment) =>
      isInvoiceableTreatment(treatment)
      && getOperationalDateString(getInvoiceableTreatmentTimestamp(treatment)) < currentMonthStart
    )
  );
  const invoiceReadyVisits = showPreviousMonthReadyVisits
    ? allInvoiceReadyVisits
    : allInvoiceReadyVisits.filter(([, visitTreatments]) =>
      visitTreatments.every((treatment) =>
        !isInvoiceableTreatment(treatment)
        || getOperationalDateString(getInvoiceableTreatmentTimestamp(treatment)) >= currentMonthStart
      )
    );
  const formInvoiceDateMax = treatments
    .filter((treatment) => treatment.visitId === formVisitId && isInvoiceableTreatment(treatment))
    .map((treatment) => getOperationalDateString(getInvoiceableTreatmentTimestamp(treatment)))
    .filter(Boolean)
    .sort()
    .at(-1) || getTodayDateString();

  const handlePrepareTreatmentInvoice = (visitId: string, visitTreatments: TreatmentJob[]) => {
    if (!gipalCasesLoaded) {
      setTreatmentInvoiceError("Data kasus GIPAL belum berhasil dimuat. Muat ulang data sebelum menyiapkan invoice.");
      return;
    }
    const isReadyVisit = invoiceReadyVisits.some(([readyVisitId]) => readyVisitId === visitId);
    if (!isReadyVisit || visitTreatments.length === 0) {
      setTreatmentInvoiceError("Invoice hanya dapat dibuat setelah seluruh tindakan selesai, menunggu lab, atau dibatalkan.");
      return;
    }

    const invoiceableTreatments = visitTreatments.filter(isInvoiceableTreatment);
    const gipalPrintItems = invoiceableTreatments.filter((treatment) => {
      const service = services.find((item) => item.id === treatment.serviceId);
      return isGipalPrintService(treatment.serviceNameSnapshot || service?.name || "");
    });
    const insertionService = gipalPrintItems.length > 0
      ? getGipalInsertionService(services)
      : undefined;
    if (gipalPrintItems.length > 0 && !insertionService) {
      setTreatmentInvoiceError("Invoice paket GIPAL tidak dapat disiapkan karena layanan Insersi GIPAL belum tersedia di master layanan.");
      return;
    }

    const invoiceItems: Array<{
      serviceId: string;
      treatmentJobId?: string;
      descriptionSnapshot: string;
      unitPriceSnapshot: number;
      quantity: number;
      gipalPrintTreatmentJobId?: string;
    }> = [];
    const gipalPackagePricesByTreatment = new Map<
      string,
      ReturnType<typeof getGipalPackageInvoicePrices>
    >();
    for (const treatment of invoiceableTreatments) {
      const service = services.find((item) => item.id === treatment.serviceId);
      if (!service) {
        setTreatmentInvoiceError("Invoice belum dapat disiapkan karena ada layanan tindakan yang tidak ditemukan di katalog. Periksa master layanan terlebih dahulu.");
        return;
      }

      const serviceName = treatment.serviceNameSnapshot || service.name;
      let unitPriceSnapshot = getTreatmentInvoiceUnitPrice(treatment, service);
      if (isGipalPrintService(serviceName)) {
        if (!insertionService) {
          setTreatmentInvoiceError("Invoice paket GIPAL tidak dapat disiapkan karena layanan Insersi GIPAL belum tersedia di master layanan.");
          return;
        }
        const packagePrices = getGipalPackageInvoicePrices(
          treatment.priceSnapshot,
          service.basePrice,
          insertionService.basePrice
        );
        gipalPackagePricesByTreatment.set(treatment.id, packagePrices);
        if (packagePrices.printPrice <= 0) {
          setTreatmentInvoiceError("Harga final paket GIPAL pada tindakan Cetak harus lebih besar dari Rp0.");
          return;
        }
        unitPriceSnapshot = packagePrices.printPrice;
      }

      invoiceItems.push({
        serviceId: service.id,
        treatmentJobId: treatment.id,
        descriptionSnapshot: serviceName,
        unitPriceSnapshot,
        quantity: 1
      });
    }

    if (gipalPrintItems.length > 0) {
      if (!insertionService) {
        setTreatmentInvoiceError("Invoice paket GIPAL tidak dapat disiapkan karena layanan Insersi GIPAL belum tersedia di master layanan.");
        return;
      }
      for (const treatment of gipalPrintItems) {
        const packagePrices = gipalPackagePricesByTreatment.get(treatment.id);
        if (!packagePrices) {
          setTreatmentInvoiceError("Harga paket GIPAL tidak berhasil disiapkan. Muat ulang data sebelum membuat invoice.");
          return;
        }
        invoiceItems.push({
          serviceId: insertionService.id,
          descriptionSnapshot: `${insertionService.name} (termasuk paket)`,
          unitPriceSnapshot: packagePrices.insertionPrice,
          quantity: 1,
          gipalPrintTreatmentJobId: treatment.id
        });
      }
    }

    setTreatmentInvoiceError("");
    setFormPatientId(invoiceableTreatments[0]?.patientId || "");
    setFormBranchId(invoiceableTreatments[0]?.branchId || formBranchId);
    setFormVisitId(visitId);
    const invoiceableDates = invoiceableTreatments
      .map((treatment) => getOperationalDateString(getInvoiceableTreatmentTimestamp(treatment)))
      .filter(Boolean)
      .sort();
    setFormInvoiceDate(invoiceableDates.at(-1) || getTodayDateString());
    setFormItems(invoiceItems);
    setFormDiscount(0);
    setFormTax(0);
    setFormError("");
    setShowCreateModal(true);
  };

  const handleReturnTreatment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!treatmentToReturn || !currentUser) return;
    setIsReturningTreatment(true);
    setReturnTreatmentError("");
    try {
      await treatmentRepo.returnTreatmentToDoctor(
        treatmentToReturn.id,
        returnReason,
        currentUser.role,
        currentUser.assignedBranchId,
        currentUser.id,
        {
          actorId: currentUser.id,
          actorRole: currentUser.role,
          actorNameSnapshot: currentUser.name || "Kasir"
        }
      );
      setTreatmentToReturn(null);
      setReturnReason("");
      await refreshInvoiceData();
    } catch (err: any) {
      setReturnTreatmentError(err.message || "Gagal mengembalikan tindakan ke dokter");
    } finally {
      setIsReturningTreatment(false);
    }
  };

  const handleOpenPayment = async (inv: Invoice) => {
    setSelectedInvoice(inv);
    await ensureInvoicePatientLoaded(inv);
    setPayAmount(inv.outstandingAmount);
    setPayMethod(PaymentMethod.CASH);
    setPayRef("");
    setPayDate(getTodayDateString());
    setPayDateReason("");
    setPayError("");
    setShowPaymentModal(true);
  };

  const handleOpenDocument = async (inv: Invoice) => {
    setSelectedInvoice(inv);
    await ensureInvoicePatientLoaded(inv);
    try {
      const items = await invoiceRepo.getInvoiceItems(inv.id);
      setSelectedInvoiceItems(items);
    } catch {
      setSelectedInvoiceItems([]);
    }
    setShowDocumentModal(true);
  };

  const handleOpenDetail = async (inv: Invoice) => {
    setSelectedInvoice(inv);
    await ensureInvoicePatientLoaded(inv);
    try {
      const [pmts, jrn, items] = await Promise.all([
        paymentRepo.getPaymentsByInvoice(
          inv.id,
          currentUser?.role,
          currentUser?.branchId
        ),
        accountingRepo.findBySource(JournalSourceType.INVOICE, inv.id),
        invoiceRepo.getInvoiceItems(inv.id)
      ]);
      setInvoicePayments(pmts);
      setInvoiceJournal(jrn);
      setSelectedInvoiceItems(items);
    } catch {
      setInvoicePayments([]);
      setInvoiceJournal(null);
      setSelectedInvoiceItems([]);
    }
    setShowDetailModal(true);
  };

  const handleSyncInvoiceAccounting = async (inv: Invoice) => {
    setIsSyncingAccounting(true);
    try {
      const journal = await accountingPostingService.postInvoice(
        inv.id,
        currentUser?.role,
        currentUser?.branchId,
        currentUser?.name || "Kasir"
      );
      setInvoiceJournal(journal);
      await refreshData();
    } catch (err: any) {
      console.error(err.message || "Gagal memposting invoice ke akuntansi");
    } finally {
      setIsSyncingAccounting(false);
    }
  };

  const calculateFormTotal = () => {
    const subtotal = formItems.reduce((sum, item) => sum + item.quantity * item.unitPriceSnapshot, 0);
    return Math.max(0, subtotal - Number(formDiscount || 0) + Number(formTax || 0));
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const readyVisit = invoiceReadyVisits.find(([visitId]) => visitId === formVisitId);
    if (!readyVisit || !formVisitId || readyVisit[1][0]?.patientId !== formPatientId) {
      setFormError("Kunjungan ini tidak lagi siap ditagihkan. Perbarui data dan pastikan setiap tindakan selesai, menunggu lab, atau dibatalkan.");
      return;
    }
    if (formItems.length === 0) {
      setFormError("Minimal harus ada 1 item tindakan");
      return;
    }

    setIsSubmitting(true);
    setFormError("");
    setPaymentPostingWarning("");
    try {
      const createdInv = await invoiceRepo.createInvoice(
        {
          visitId: formVisitId,
          patientId: formPatientId,
          branchId: formBranchId,
          invoiceDate: formInvoiceDate,
          items: formItems,
          discountAmount: Number(formDiscount || 0),
          taxAmount: Number(formTax || 0)
        },
        currentUser?.role,
        currentUser?.branchId
      );
      const createdItems = createdInv.items || [];

      const postingWarnings: string[] = [];
      const gipalPackages = formItems
        .map((item, index) => ({ item, invoiceItem: createdItems[index] }))
        .filter((entry) => Boolean(entry.item.gipalPrintTreatmentJobId));
      for (const { item, invoiceItem } of gipalPackages) {
        const printInvoiceItemId = createdItems.find(
          (createdItem) => createdItem.treatmentJobId === item.gipalPrintTreatmentJobId
        )?.id;
        if (!item.gipalPrintTreatmentJobId || !invoiceItem?.id || !printInvoiceItemId) {
          postingWarnings.push("Invoice berhasil dibuat, tetapi data item paket GIPAL tidak lengkap dan kasus belum terhubung.");
          continue;
        }
        try {
          await repos.lab.createGipalCase({
            invoiceId: createdInv.id,
            printTreatmentJobId: item.gipalPrintTreatmentJobId,
            printInvoiceItemId,
            insertionInvoiceItemId: invoiceItem.id
          });
        } catch (caseError) {
          const message = caseError instanceof Error ? caseError.message : String(caseError);
          postingWarnings.push(`Invoice berhasil dibuat, tetapi kasus GIPAL gagal didaftarkan: ${message}`);
        }
      }

      // Automatic Journal Posting
      try {
        await accountingPostingService.postInvoice(
          createdInv.id,
          currentUser?.role,
          currentUser?.branchId,
          currentUser?.name || "Kasir"
        );
      } catch (postErr) {
        console.warn("Auto-posting invoice journal:", postErr);
      }

      try {
        const accruedCount = await accrueCompensationForPaidInvoice(
          createdInv.id,
          invoiceRepo,
          compRepo,
          treatmentRepo,
          currentUser?.role,
          currentUser?.branchId
        );
        if (accruedCount > 0) {
          postingWarnings.push(`${accruedCount} akrual kompensasi tindakan otomatis dicatat untuk invoice lunas.`);
        }
      } catch (accrualErr) {
        const message = accrualErr instanceof Error ? accrualErr.message : String(accrualErr);
        postingWarnings.push(`Invoice berhasil dibuat, tetapi kompensasi otomatis gagal dicatat: ${message}. Gunakan sinkronisasi kompensasi setelah masalah diperbaiki.`);
      }

      setPaymentPostingWarning(postingWarnings.join(" "));
      setShowCreateModal(false);
      setFormVisitId("");
      await refreshInvoiceData();
      await refreshData();
    } catch (err: any) {
      setFormError(err.message || "Gagal membuat invoice");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProcessPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    if (!currentUser?.staffId) {
      setPayError("Akun kasir belum tertaut ke data staf. Minta Super Admin menghubungkan akun ke staf melalui Manajemen SDM sebelum mencatat pembayaran.");
      return;
    }
    if (payAmount <= 0) {
      setPayError("Nominal pembayaran harus lebih dari 0");
      return;
    }
    if (payAmount > selectedInvoice.outstandingAmount) {
      setPayError(`Nominal tidak boleh melebihi sisa tagihan Rp ${selectedInvoice.outstandingAmount.toLocaleString("id-ID")}`);
      return;
    }

    setIsSubmitting(true);
    setPayError("");
    setPaymentPostingWarning("");
    try {
      const newPayment = await paymentRepo.createPayment(
        {
          invoiceId: selectedInvoice.id,
          amount: Number(payAmount),
          paymentMethod: payMethod,
          referenceNumber: payRef || undefined,
          paymentDate: payDate,
          notes: payDate < getTodayDateString() ? payDateReason : undefined,
          staffId: currentUser.staffId
        },
        currentUser?.role,
        currentUser?.branchId
      );

      const postingErrors: string[] = [];

      // 1. Ensure Invoice Revenue Journal exists so AR balance matches
      try {
        const existingInvJournal = await accountingRepo.findBySource(JournalSourceType.INVOICE, selectedInvoice.id);
        if (!existingInvJournal) {
          await accountingPostingService.postInvoice(
            selectedInvoice.id,
            currentUser?.role,
            currentUser?.branchId,
            currentUser?.name || "Kasir"
          );
        }
      } catch (invPostErr) {
        console.warn("Auto-posting invoice journal before payment settlement:", invPostErr);
        postingErrors.push(invPostErr instanceof Error ? invPostErr.message : String(invPostErr));
      }

      // 2. Automatic Journal Posting for Payment Settlement (Dr Cash/Bank, Cr AR)
      try {
        await accountingPostingService.postPayment(
          newPayment.id,
          currentUser?.role,
          currentUser?.branchId,
          currentUser?.name || "Kasir"
        );
      } catch (postErr) {
        console.warn("Auto-posting payment settlement journal:", postErr);
        postingErrors.push(postErr instanceof Error ? postErr.message : String(postErr));
      }

      try {
        await accrueCompensationForPaidInvoice(
          selectedInvoice.id,
          invoiceRepo,
          compRepo,
          treatmentRepo,
          currentUser?.role,
          currentUser?.branchId
        );
      } catch (accrualErr) {
        const message = accrualErr instanceof Error ? accrualErr.message : String(accrualErr);
        postingErrors.push(`kompensasi otomatis gagal dicatat: ${message}`);
      }

      if (postingErrors.length > 0) {
        setPaymentPostingWarning(
          `Pembayaran berhasil dicatat, tetapi proses otomatis gagal: ${postingErrors.join("; ")}. Periksa masalah tersebut lalu sinkronkan ulang data terkait.`
        );
      }
      setShowPaymentModal(false);
      await refreshInvoiceData();
      await refreshData();
    } catch (err: any) {
      setPayError(err.message || "Gagal memproses pembayaran");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelInvoice = (inv: Invoice) => {
    setCancelInvoiceReason("");
    setCancelInvoiceError("");
    setInvoiceToCancel(inv);
  };

  const handleConfirmCancelInvoice = async () => {
    if (!invoiceToCancel) return;
    if (cancelInvoiceReason.trim().length < 5 || cancelInvoiceReason.trim().length > 500) {
      setCancelInvoiceError("Alasan pembatalan wajib diisi 5 sampai 500 karakter.");
      return;
    }
    setIsCancellingInvoice(true);
    try {
      await invoiceRepo.cancelInvoice(
        invoiceToCancel.id,
        cancelInvoiceReason,
        currentUser?.role,
        currentUser?.branchId,
        currentUser?.id
      );
      await refreshInvoiceData();
      setInvoiceToCancel(null);
      setShowDetailModal(false);
    } catch (err: any) {
      setCancelInvoiceError(err.message || "Gagal membatalkan invoice.");
    } finally {
      setIsCancellingInvoice(false);
    }
  };

  return (
    <div className="space-y-6" id="invoices-page">
      <OperationalHubTabs hub="cashier" />
      {paymentPostingWarning && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {paymentPostingWarning}
        </div>
      )}
      {patientLookupError && (
        <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {patientLookupError}
        </div>
      )}
      {supportingDataError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          Gagal memuat data tindakan/pasien: {supportingDataError}
        </div>
      )}
      {invoiceListError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          Gagal memuat daftar invoice: {invoiceListError}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-6 h-6 text-emerald-600" />
            Billing & Faktur Pembayaran Pasien
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manajemen invoice tindakan, status pelunasan kasir, dan penagihan piutang pasien
          </p>
        </div>

      </div>

      {treatmentInvoiceError && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs">
          {treatmentInvoiceError}
        </div>
      )}

      {treatments.some((treatment) => treatment.status === TreatmentJobStatus.PERLU_REVISI) && (
        <section className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-rose-900">Menunggu Revisi Dokter</h2>
            <p className="mt-1 text-xs text-rose-800">
              Tindakan yang dikembalikan belum dapat ditagihkan. Dokter perlu memperbaiki catatan hingga tindakan siap ditagihkan kembali.
            </p>
          </div>
          <div className="space-y-2">
            {treatments
              .filter((treatment) => treatment.status === TreatmentJobStatus.PERLU_REVISI)
              .map((treatment) => (
                <div key={treatment.id} className="rounded-lg border border-rose-100 bg-white px-3 py-2 text-xs">
                  <div className="font-semibold text-slate-800">
                    {getPatientName(treatment.patientId)} · {treatment.serviceNameSnapshot}
                  </div>
                  <div className="mt-0.5 text-slate-600">Dokter: {treatment.doctorNameSnapshot}</div>
                  <div className="mt-1 text-rose-700">Alasan: {treatment.returnReason || "Tidak ada alasan tercatat"}</div>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-amber-900">Tindakan Selesai / Menunggu Lab — Siap Ditagihkan</h2>
              <p className="text-xs text-amber-800 mt-1">
                Harga final yang disepakati pasien sebelum status Menunggu Lab menjadi dasar invoice. Admin dapat membuat invoice dan menerima DP selama menunggu hasil lab; rencana yang dibatalkan tidak ditagihkan.
              </p>
            </div>
            {previousMonthReadyVisits.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPreviousMonthReadyVisits((shown) => !shown)}
                className="self-start rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                {showPreviousMonthReadyVisits
                  ? "Sembunyikan tindakan bulan sebelumnya"
                  : `Tampilkan tindakan bulan sebelumnya (${previousMonthReadyVisits.length})`}
              </button>
            )}
          </div>
          {!showPreviousMonthReadyVisits && previousMonthReadyVisits.length > 0 && (
            <p className="text-[11px] text-amber-800">
              {previousMonthReadyVisits.length} kunjungan lama disembunyikan dari daftar ini. Riwayatnya tetap tersimpan dan tidak dibuatkan invoice.
            </p>
          )}
          {invoiceReadyVisits.length === 0 ? (
            <div className="bg-white border border-amber-100 rounded-lg px-3 py-3 text-xs text-slate-500">
              {allInvoiceReadyVisits.length > 0
                ? "Tidak ada tindakan bulan ini yang menunggu invoice."
                : "Belum ada tindakan selesai atau menunggu lab yang menunggu invoice."}
            </div>
          ) : (
            <div className="space-y-2">
              {invoiceReadyVisits.map(([visitId, visitTreatments]) => (
                <div key={visitId} className="bg-white border border-amber-100 rounded-lg px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs">
                    <div className="font-semibold text-slate-800">
                      {getPatientName(visitTreatments.find(isInvoiceableTreatment)?.patientId || "")}
                      <span className="font-normal text-slate-500"> · {getBranchName(visitTreatments.find(isInvoiceableTreatment)?.branchId || "")}</span>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {visitTreatments
                        .filter(isInvoiceableTreatment)
                        .map((treatment) => (
                        <div key={treatment.id} className="mt-1 flex flex-wrap items-center gap-2">
                          <span>
                            {treatment.serviceNameSnapshot}
                            <span className="ml-1 text-[10px] text-slate-500">
                              · {treatment.status === TreatmentJobStatus.MENUNGGU_LAB ? "Menunggu lab sejak" : "Selesai"} {formatInvoiceableTreatmentDateTime(treatment)}
                            </span>
                          </span>
                          {(treatment.status === TreatmentJobStatus.SELESAI || treatment.status === TreatmentJobStatus.DISERAHKAN)
                            && (currentUser?.role === UserRole.BRANCH_ADMIN || currentUser?.role === UserRole.SUPER_ADMIN)
                            && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTreatmentToReturn(treatment);
                                  setReturnReason("");
                                  setReturnTreatmentError("");
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <Undo2 className="h-3 w-3" />
                                Kembalikan ke Dokter
                              </button>
                            )}
                        </div>
                      ))}
                      {visitTreatments.some((treatment) => treatment.status === TreatmentJobStatus.DIBATALKAN) && (
                        <div className="mt-1 text-[10px] text-slate-400">
                          {visitTreatments.filter((treatment) => treatment.status === TreatmentJobStatus.DIBATALKAN).length} rencana dibatalkan dan tidak ditagihkan.
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePrepareTreatmentInvoice(visitId, visitTreatments)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Buat Invoice
                  </button>
                </div>
              ))}
            </div>
          )}
      </section>

      {treatmentToReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-100 bg-white p-6 shadow-xl">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Undo2 className="h-4 w-4 text-rose-600" />
              Kembalikan Tindakan ke Dokter
            </h3>
            <p className="mt-2 text-xs text-slate-600">
              {treatmentToReturn.serviceNameSnapshot} · {getPatientName(treatmentToReturn.patientId)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Pengembalian hanya dapat dilakukan sebelum invoice diterbitkan atau pembayaran dicatat.
            </p>
            <form onSubmit={handleReturnTreatment} className="mt-4 space-y-3">
              {returnTreatmentError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  {returnTreatmentError}
                </div>
              )}
              <label htmlFor="treatment-return-reason" className="block text-[11px] font-semibold text-slate-700">
                Alasan koreksi <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="treatment-return-reason"
                required
                minLength={3}
                maxLength={1000}
                rows={4}
                value={returnReason}
                onChange={(event) => setReturnReason(event.target.value)}
                placeholder="Jelaskan bagian catatan yang perlu diperbaiki"
                className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTreatmentToReturn(null)}
                  disabled={isReturningTreatment}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isReturningTreatment || returnReason.trim().length < 3}
                  className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {isReturningTreatment ? "Mengembalikan..." : "Kirim ke Dokter"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Total Tagihan (Net)</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              Rp {invoiceSummary.totalInvoiced.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Total Terbayar</div>
            <div className="text-base font-bold text-teal-700 mt-0.5">
              Rp {invoiceSummary.totalPaid.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Sisa Piutang Pasien</div>
            <div className="text-base font-bold text-amber-700 mt-0.5">
              Rp {invoiceSummary.totalOutstanding.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Invoice Belum Lunas</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              {invoiceSummary.openCount} Faktur
            </div>
          </div>
        </div>
      </div>
      <p className="-mt-4 text-xs text-slate-500">
        Ringkasan mengikuti filter yang dipilih. Daftar dibuka pada invoice hari ini dan ditampilkan maksimal 50 baris per halaman.
      </p>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari no invoice atau nama pasien..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setInvoicePageIndex(0);
            }}
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter tanggal invoice"
            value={dateFilter}
            disabled={statusFilter === "UNPAID"}
            onChange={(e) => {
              setDateFilter(e.target.value as "TODAY" | "DATE" | "ALL");
              setInvoicePageIndex(0);
            }}
            className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
          >
            <option value="TODAY">Hari ini</option>
            <option value="DATE">Pilih tanggal</option>
            <option value="ALL">Semua tanggal</option>
          </select>
          {dateFilter === "DATE" && statusFilter !== "UNPAID" && (
            <input
              aria-label="Tanggal invoice"
              type="date"
              value={selectedInvoiceDate}
              max={getTodayDateString()}
              onChange={(e) => {
                setSelectedInvoiceDate(e.target.value);
                setInvoicePageIndex(0);
              }}
              className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          )}
          {currentUser?.role === UserRole.SUPER_ADMIN && (
            <select
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setInvoicePageIndex(0);
              }}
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
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setInvoicePageIndex(0);
            }}
            className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Status</option>
            <option value="UNPAID">Belum lunas (semua tanggal)</option>
            <option value={InvoiceStatus.OPEN}>OPEN (Belum Bayar)</option>
            <option value={InvoiceStatus.PARTIALLY_PAID}>PARTIALLY PAID (Cicil)</option>
            <option value={InvoiceStatus.PAID}>PAID (Lunas)</option>
            <option value={InvoiceStatus.CANCELLED}>CANCELLED (Batal)</option>
          </select>
        </div>
      </div>

      {/* Invoice Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">No. Faktur</th>
                <th className="py-3 px-4">Pasien</th>
                <th className="py-3 px-4">Cabang</th>
                <th className="py-3 px-4 text-right">Total Netto</th>
                <th className="py-3 px-4 text-right">Sudah Dibayar</th>
                <th className="py-3 px-4 text-right">Sisa Tagihan</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Aksi Kasir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Memuat daftar faktur...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Tidak ada faktur invoice yang cocok dengan kriteria filter.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-900">
                      <div>{inv.invoiceNumber || "Nomor belum tersedia"}</div>
                      <div className="text-[10px] text-slate-400 font-sans">
                        {new Date(`${inv.invoiceDate || getOperationalDateString(inv.createdAt)}T12:00:00`).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric"
                        })}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{getPatientName(inv.patientId)}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{inv.patientId}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 text-slate-600">
                        <Building2 className="w-3 h-3 text-slate-400" />
                        {getBranchName(inv.branchId)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-medium text-slate-900">
                      Rp {inv.netAmount.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3.5 px-4 text-right font-medium text-emerald-700">
                      Rp {inv.paidAmount.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-amber-700">
                      Rp {inv.outstandingAmount.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          inv.status === InvoiceStatus.PAID
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : inv.status === InvoiceStatus.PARTIALLY_PAID
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : inv.status === InvoiceStatus.CANCELLED
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleOpenDocument(inv)}
                          className="p-1.5 text-teal-700 hover:text-teal-900 hover:bg-teal-50 rounded transition-colors border border-teal-200/60"
                          title="Cetak Faktur / PDF / WhatsApp"
                        >
                          <Printer className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleOpenDetail(inv)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                          title="Lihat Rincian / Riwayat"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {(currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.BRANCH_ADMIN) && (
                          <button
                            onClick={() => {
                              setDeleteInvoiceError(null);
                              setInvoiceToDelete(inv);
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                            title="Hapus Invoice (Koreksi Admin)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}

                        {inv.status !== InvoiceStatus.PAID && inv.status !== InvoiceStatus.CANCELLED && (
                          <button
                            onClick={() => handleOpenPayment(inv)}
                            className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded text-[11px] font-semibold transition-colors shadow-xs"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Bayar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Menampilkan {invoiceTotalCount === 0 ? 0 : invoicePageIndex * invoicePageSize + 1}
            {"–"}
            {Math.min((invoicePageIndex + 1) * invoicePageSize, invoiceTotalCount)}
            {" dari "}
            {invoiceTotalCount} invoice
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInvoicePageIndex((page) => Math.max(0, page - 1))}
              disabled={invoicePageIndex === 0 || invoicePageLoading}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span>Halaman {invoicePageIndex + 1} dari {Math.max(1, Math.ceil(invoiceTotalCount / invoicePageSize))}</span>
            <button
              type="button"
              onClick={() => setInvoicePageIndex((page) => page + 1)}
              disabled={(invoicePageIndex + 1) * invoicePageSize >= invoiceTotalCount || invoicePageLoading}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Create Invoice */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 max-w-xl w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-600" />
                Terbitkan Faktur Invoice Pasien
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateInvoice} className="space-y-4 mt-4">
              {formError && (
                <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-xs flex items-center gap-2 border border-rose-100">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                    Pasien
                  </label>
                  <div className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-slate-100 text-slate-700">
                    {getPatientName(formPatientId)}
                  </div>
                </div>

                <div>
                  <label htmlFor="invoice-date" className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                    Tanggal Invoice
                  </label>
                  <input
                    id="invoice-date"
                    type="date"
                    value={formInvoiceDate}
                    max={formInvoiceDateMax}
                    onChange={(event) => setFormInvoiceDate(event.target.value)}
                    required
                    disabled={currentUser?.role !== UserRole.SUPER_ADMIN && currentUser?.role !== UserRole.BRANCH_ADMIN}
                    className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-white disabled:bg-slate-100"
                  />
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                    Default mengikuti tanggal tindakan terakhir. Tanggal dokumen dapat disesuaikan sampai tanggal tindakan selesai; waktu pembuatan aktual tetap tercatat untuk audit.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                    Cabang Pelayanan
                  </label>
                  <div className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-slate-100 text-slate-700">
                    {getBranchName(formBranchId)}
                  </div>
                </div>
              </div>

              {/* Items Section */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[11px] font-semibold text-slate-700 uppercase">
                    Rincian Tindakan & Layanan
                  </label>
                </div>

                {formItems.some((item) => item.gipalPrintTreatmentJobId) && (
                  <p className="mb-2 rounded-lg border border-violet-200 bg-violet-50 p-2.5 text-[11px] leading-5 text-violet-900">
                    Harga paket mengikuti harga final dokter saat Cetak GIPAL. DP dapat dibayar saat Cetak dan sisanya dilunasi saat Insersi melalui invoice yang sama; jangan buat invoice baru. Insersi tidak ditagih ulang. Jaspel dokter Cetak dihitung satu kali setelah kedua tahap selesai dan nota lab tersedia.
                  </p>
                )}

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {formItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 flex items-center gap-2"
                    >
                      <div className="flex-1 text-xs text-slate-700">{item.descriptionSnapshot}</div>
                      <div className="w-16 text-center text-xs text-slate-600">x {item.quantity}</div>

                      <div className="w-24 text-right text-xs font-semibold text-slate-800">
                        Rp {(item.quantity * item.unitPriceSnapshot).toLocaleString("id-ID")}
                      </div>

                    </div>
                  ))}
                </div>
              </div>

              {/* Discount & Tax */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                    Diskon (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formDiscount}
                    onChange={(e) => setFormDiscount(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full text-xs border border-slate-200 rounded p-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">
                    Pajak / Biaya Admin (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formTax}
                    onChange={(e) => setFormTax(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full text-xs border border-slate-200 rounded p-1.5"
                  />
                </div>
              </div>

              {/* Grand Total Preview */}
              <div className="bg-emerald-50 p-3 rounded-lg flex items-center justify-between border border-emerald-100">
                <span className="text-xs font-bold text-emerald-900">Total Akhir Faktur (Netto):</span>
                <span className="text-base font-extrabold text-emerald-800 font-mono">
                  Rp {calculateFormTotal().toLocaleString("id-ID")}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? "Menyimpan..." : "Terbitkan Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Process Cashier Payment */}
      {showPaymentModal && selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                Penerimaan Pembayaran Kasir
              </h3>
              <button
                onClick={() => setShowPaymentModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleProcessPayment} className="space-y-4 mt-4">
              {payError && (
                <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-xs flex items-center gap-2 border border-rose-100">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{payError}</span>
                </div>
              )}

              <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 space-y-1">
                <div className="text-xs text-slate-500">
                  No. Faktur: <span className="font-mono font-bold text-slate-800">{selectedInvoice.invoiceNumber || "Nomor belum tersedia"}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Pasien: <span className="font-semibold text-slate-800">{getPatientName(selectedInvoice.patientId)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200/60 text-xs">
                  <span className="text-slate-500">Sisa Tagihan:</span>
                  <span className="font-bold text-amber-700">
                    Rp {selectedInvoice.outstandingAmount.toLocaleString("id-ID")}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Metode Pembayaran
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                >
                  <option value={PaymentMethod.CASH}>Tunai (Cash)</option>
                  <option value={PaymentMethod.QRIS}>QRIS Statis / Dinamis</option>
                  <option value={PaymentMethod.TRANSFER}>Transfer Bank</option>
                  <option value={PaymentMethod.OTHER}>EDC</option>
                </select>
              </div>

              <div>
                <label htmlFor="payment-date" className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Tanggal Pembayaran
                </label>
                <input
                  id="payment-date"
                  type="date"
                  value={payDate}
                  min={selectedInvoice.invoiceDate || getOperationalDateString(selectedInvoice.createdAt)}
                  max={getTodayDateString()}
                  onChange={(event) => {
                    setPayDate(event.target.value);
                    setPayDateReason("");
                  }}
                  required
                  disabled={currentUser?.role !== UserRole.SUPER_ADMIN && currentUser?.role !== UserRole.BRANCH_ADMIN}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 bg-white disabled:bg-slate-100"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  Tanggal dokumen pembayaran. Waktu pencatatan aktual tetap disimpan untuk audit.
                </p>
              </div>

              {payDate < getTodayDateString() && (
                <div>
                  <label htmlFor="payment-date-reason" className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                    Alasan Pencatatan Mundur
                  </label>
                  <textarea
                    id="payment-date-reason"
                    value={payDateReason}
                    onChange={(event) => setPayDateReason(event.target.value)}
                    minLength={5}
                    maxLength={500}
                    required
                    rows={2}
                    placeholder="Contoh: Pembayaran diterima 31 Oktober, terlambat dicatat."
                    className="w-full text-xs border border-slate-200 rounded-lg p-2"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Nominal Dibayarkan (Rp)
                </label>
                <input
                  type="number"
                  min="1"
                  max={selectedInvoice.outstandingAmount}
                  value={payAmount}
                  onChange={(e) => setPayAmount(parseInt(e.target.value) || 0)}
                  required
                  className="w-full text-sm font-bold border border-slate-200 rounded-lg p-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex gap-2 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setPayAmount(selectedInvoice.outstandingAmount)}
                    className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-medium"
                  >
                    Bayar Lunas (100%)
                  </button>
                  {selectedInvoice.outstandingAmount > 100000 && (
                    <button
                      type="button"
                      onClick={() => setPayAmount(Math.round(selectedInvoice.outstandingAmount / 2))}
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-medium"
                    >
                      Bayar 50%
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Nomor Referensi / Struk EDC / Approval Code
                </label>
                <input
                  type="text"
                  placeholder="Contoh: QRIS-9921 / TRF-BCA-128"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? "Memproses..." : "Konfirmasi Pembayaran"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Invoice Detail & Payment History */}
      {showDetailModal && selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 max-w-lg w-full p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-600" />
                Rincian Faktur {selectedInvoice.invoiceNumber || "Nomor belum tersedia"}
              </h3>
              <button
                onClick={() => setShowDetailModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                  <div className="text-slate-400 text-[10px]">Pasien</div>
                  <div className="font-semibold text-slate-800">{getPatientName(selectedInvoice.patientId)}</div>
                </div>
                <div>
                  <div className="text-slate-400 text-[10px]">Cabang</div>
                  <div className="font-semibold text-slate-800">{getBranchName(selectedInvoice.branchId)}</div>
                </div>
                <div>
                  <div className="text-slate-400 text-[10px]">Tanggal Invoice</div>
                  <div className="font-medium text-slate-700">
                    {new Date(`${selectedInvoice.invoiceDate || getOperationalDateString(selectedInvoice.createdAt)}T12:00:00`).toLocaleDateString("id-ID")}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[10px]">Dibuat Sistem</div>
                  <div className="font-medium text-slate-700">
                    {new Date(selectedInvoice.createdAt).toLocaleString("id-ID")}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[10px]">Status</div>
                  <div className="font-bold text-emerald-700">{selectedInvoice.status}</div>
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal Tindakan:</span>
                  <span>Rp {selectedInvoice.totalAmount.toLocaleString("id-ID")}</span>
                </div>
                {selectedInvoice.discountAmount > 0 && (
                  <div className="flex justify-between text-rose-600">
                    <span>Diskon:</span>
                    <span>- Rp {selectedInvoice.discountAmount.toLocaleString("id-ID")}</span>
                  </div>
                )}
                {selectedInvoice.taxAmount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Pajak / Biaya:</span>
                    <span>+ Rp {selectedInvoice.taxAmount.toLocaleString("id-ID")}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-100">
                  <span>Total Netto:</span>
                  <span>Rp {selectedInvoice.netAmount.toLocaleString("id-ID")}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Sudah Dibayar:</span>
                  <span>Rp {selectedInvoice.paidAmount.toLocaleString("id-ID")}</span>
                </div>
                <div className="flex justify-between text-amber-700 font-bold text-sm pt-1 border-t border-slate-100">
                  <span>Sisa Piutang:</span>
                  <span>Rp {selectedInvoice.outstandingAmount.toLocaleString("id-ID")}</span>
                </div>
              </div>

              {/* Accounting Journal Integration */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                    <BookOpen className="w-4 h-4 text-indigo-600" />
                    Status Jurnal Akuntansi (Double-Entry)
                  </h4>
                  {invoiceJournal ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      <CheckCircle2 className="w-3 h-3" />
                      {invoiceJournal.journalNumber} ({invoiceJournal.status})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                      <Clock className="w-3 h-3" />
                      Belum Terposting
                    </span>
                  )}
                </div>

                {invoiceJournal ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] text-slate-600 flex justify-between">
                      <span>Keterangan:</span>
                      <span className="font-medium text-slate-900">{invoiceJournal.description}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 flex justify-between">
                      <span>Total Debit / Kredit:</span>
                      <span className="font-mono font-bold text-slate-900">
                        Rp {invoiceJournal.totalDebit.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDetailModal(false);
                          navigate("/accounting");
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        Buka di Buku Besar / Jurnal
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500 italic">
                      Jurnal pengakuan pendapatan belum dibentuk.
                    </span>
                    {selectedInvoice.status !== InvoiceStatus.CANCELLED && selectedInvoice.netAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSyncInvoiceAccounting(selectedInvoice)}
                        disabled={isSyncingAccounting}
                        className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded text-[11px] font-semibold transition-colors disabled:opacity-50"
                      >
                        <BookOpen className="w-3 h-3" />
                        {isSyncingAccounting ? "Memposting..." : "Posting Jurnal"}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Payment History */}
              <div>
                <h4 className="font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-slate-500" />
                  Riwayat Pembayaran Kasir ({invoicePayments.length})
                </h4>
                {invoicePayments.length === 0 ? (
                  <p className="text-slate-400 italic">Belum ada transaksi pembayaran untuk faktur ini.</p>
                ) : (
                  <div className="space-y-1.5">
                    {invoicePayments.map((p) => (
                      <div
                        key={p.id}
                        className="p-2 bg-slate-50 rounded border border-slate-100 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-slate-800">
                            Rp {p.amount.toLocaleString("id-ID")} ({p.paymentMethod})
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Tgl bayar {p.paymentDate || getOperationalDateString(p.transactionDateTime)} · Dicatat {new Date(p.transactionDateTime).toLocaleString("id-ID")} • Ref: {p.referenceNumber || "-"}
                          </div>
                          {p.notes && (
                            <div className="mt-0.5 text-[10px] text-slate-500">Catatan: {p.notes}</div>
                          )}
                        </div>
                        <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px] font-bold">
                          {p.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                {selectedInvoice.paidAmount === 0 && selectedInvoice.status !== InvoiceStatus.CANCELLED && (
                  <button
                    onClick={() => handleCancelInvoice(selectedInvoice)}
                    className="text-xs text-rose-600 hover:text-rose-700 font-semibold"
                  >
                    Batalkan Invoice
                  </button>
                )}
                <div className="flex gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDetailModal(false);
                      setShowDocumentModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold shadow-xs"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak / PDF / WhatsApp</span>
                  </button>
                  <button
                    onClick={() => setShowDetailModal(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Document Invoice Presentation / Print / PDF / WhatsApp */}
      {showDocumentModal && selectedInvoice && (
        <InvoiceDocumentModal
          isOpen={showDocumentModal}
          onClose={() => setShowDocumentModal(false)}
          invoice={selectedInvoice}
          items={selectedInvoiceItems}
          patient={getPatient(selectedInvoice.patientId)}
          branch={getBranch(selectedInvoice.branchId)}
          branding={branding}
          cashierName={currentUser?.name || "Petugas Kasir"}
          doctorName={getDoctorNameForInvoice(selectedInvoice)}
        />
      )}

      {/* Modal: Delete Invoice Confirmation */}
      {invoiceToDelete && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-50 rounded-xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Konfirmasi Hapus Invoice</h3>
                <p className="text-xs text-slate-500">Koreksi Tagihan & Pembukuan Admin</p>
              </div>
            </div>

            {deleteInvoiceError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-medium">
                {deleteInvoiceError}
              </div>
            )}

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">No. Faktur:</span>
                <span className="font-mono font-bold text-slate-900">{invoiceToDelete.invoiceNumber || "Nomor belum tersedia"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Pasien:</span>
                <span className="font-medium text-slate-800">{getPatientName(invoiceToDelete.patientId)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Netto:</span>
                <span className="font-bold text-slate-900">Rp {invoiceToDelete.netAmount.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sudah Dibayar:</span>
                <span className="font-medium text-emerald-700">Rp {invoiceToDelete.paidAmount.toLocaleString("id-ID")}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600">
              Apakah Anda yakin ingin menghapus invoice ini? Semua rincian item tagihan dan log transaksi pembayaran terkait akan ikut dihapus dari sistem.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setInvoiceToDelete(null)}
                disabled={isDeletingInvoice}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteInvoice}
                disabled={isDeletingInvoice}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingInvoice ? "Menghapus..." : "Ya, Hapus Invoice"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Batalkan Invoice */}
      {invoiceToCancel && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-slate-100">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-50 rounded-xl">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Batalkan Invoice</h3>
            </div>

            <p className="text-xs text-slate-600">
              Invoice <strong>{invoiceToCancel.invoiceNumber || "Nomor belum tersedia"}</strong> hanya dapat dibatalkan setelah seluruh pembayaran dibalik. Jika jurnal pendapatan sudah terposting, sistem akan membuat jurnal pembalik secara otomatis.
            </p>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">Alasan pembatalan (wajib)</span>
              <textarea
                value={cancelInvoiceReason}
                onChange={(event) => {
                  setCancelInvoiceReason(event.target.value);
                  setCancelInvoiceError("");
                }}
                maxLength={500}
                rows={3}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
                placeholder="Jelaskan alasan pembatalan invoice"
                disabled={isCancellingInvoice}
              />
            </label>

            {cancelInvoiceError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {cancelInvoiceError}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setInvoiceToCancel(null)}
                disabled={isCancellingInvoice}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelInvoice}
                disabled={isCancellingInvoice || cancelInvoiceReason.trim().length < 5}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <span>{isCancellingInvoice ? "Membatalkan..." : "Ya, Batalkan Invoice"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
