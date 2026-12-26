import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Plus,
  ReceiptText,
  RefreshCw,
  Wallet
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  isLabOrderResolved,
  isLateLabOrderCorrectionCandidate,
  isPendingLabOrderTreatment
} from "../utils/labOrderEligibility";
import {
  AccountCategory,
  AccountType,
  Invoice,
  InvoiceStatus,
  GipalCase,
  LabOrder,
  LabOrderPayment,
  LabOrderStatus,
  PaymentMethod,
  TreatmentJob,
  TreatmentJobStatus,
  UserRole
} from "../types/domain";
import { getLabPatientDisplayName } from "../utils/labPatientDisplayName";
import { isGipalInsertionService } from "../utils/gipal";
import { getOperationalDateString } from "../utils/dateUtils";
import { useRouter } from "../components/Router";

const today = () => new Date().toISOString().slice(0, 10);
const rupiah = (amount: number) => `Rp ${Math.max(0, amount).toLocaleString("id-ID")}`;

const toWibDateTimeInputValue = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
};

const wibDateTimeInputToIso = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Tanggal dan waktu tindakan wajib diisi dengan benar.");
  }
  const date = new Date(`${value}:00+07:00`);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Tanggal dan waktu tindakan tidak valid.");
  }
  return date.toISOString();
};

const STATUS_LABELS: Record<LabOrderStatus, string> = {
  ORDERED: "Order dibuat",
  SENT: "Dikirim ke lab",
  IN_PROGRESS: "Dikerjakan lab",
  RECEIVED: "Diterima klinik",
  CANCELLED: "Dibatalkan"
};

const nextStatus: Partial<Record<LabOrderStatus, LabOrderStatus>> = {
  ORDERED: "SENT",
  SENT: "IN_PROGRESS",
  IN_PROGRESS: "RECEIVED"
};

export const LabManagement: React.FC = () => {
  const { navigate } = useRouter();
  const {
    currentUser,
    selectedBranchId,
    setSelectedBranchId,
    branches,
    patients,
    doctors,
    visits,
    bookings,
    queueItems,
    treatmentJobs,
    invoices: contextInvoices,
    payments: contextPayments,
    services,
    accounts,
    accountingPostingService,
    compRepo,
    repos,
    refreshData
  } = useApp();

  const branchAdminBranchId = currentUser?.role === UserRole.BRANCH_ADMIN
    ? currentUser.assignedBranchId || currentUser.branchId || null
    : null;
  const branchFilter = branchAdminBranchId || selectedBranchId;
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [gipalCases, setGipalCases] = useState<GipalCase[]>([]);
  const [labInvoices, setLabInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<LabOrderPayment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [orderView, setOrderView] = useState<"ACTIVE" | "HISTORY">("ACTIVE");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [gipalCaseToLink, setGipalCaseToLink] = useState<GipalCase | null>(null);
  const [gipalInsertionTreatmentId, setGipalInsertionTreatmentId] = useState("");
  const [gipalCaseToCorrect, setGipalCaseToCorrect] = useState<GipalCase | null>(null);
  const [gipalCorrectionCompletedAt, setGipalCorrectionCompletedAt] = useState("");
  const [gipalCorrectionReason, setGipalCorrectionReason] = useState("");
  const [gipalCorrectionAttested, setGipalCorrectionAttested] = useState(false);

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [selectedTreatmentId, setSelectedTreatmentId] = useState("");
  const [labName, setLabName] = useState("");
  const [expectedAt, setExpectedAt] = useState("");

  const [isLateCorrectionModalOpen, setIsLateCorrectionModalOpen] = useState(false);
  const [lateCorrectionTreatmentId, setLateCorrectionTreatmentId] = useState("");
  const [lateLabName, setLateLabName] = useState("");
  const [lateReceivedDate, setLateReceivedDate] = useState(today());
  const [lateInvoiceNumber, setLateInvoiceNumber] = useState("");
  const [lateInvoiceDate, setLateInvoiceDate] = useState(today());
  const [lateInvoiceAmount, setLateInvoiceAmount] = useState(0);
  const [lateCorrectionReason, setLateCorrectionReason] = useState("");
  const [latePatientTreatmentPrice, setLatePatientTreatmentPrice] = useState(0);
  const [latePriceCorrectionReason, setLatePriceCorrectionReason] = useState("");

  const [isPendingLateOrderModalOpen, setIsPendingLateOrderModalOpen] = useState(false);
  const [pendingLateTreatmentId, setPendingLateTreatmentId] = useState("");
  const [pendingLateLabName, setPendingLateLabName] = useState("");
  const [pendingLateExpectedAt, setPendingLateExpectedAt] = useState("");
  const [pendingLateReason, setPendingLateReason] = useState("");

  const [invoiceOrder, setInvoiceOrder] = useState<LabOrder | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [invoiceAmount, setInvoiceAmount] = useState(0);
  const [invoicePriceOrder, setInvoicePriceOrder] = useState<LabOrder | null>(null);
  const [invoicePriceValue, setInvoicePriceValue] = useState(0);
  const [invoicePriceReason, setInvoicePriceReason] = useState("");

  const [paymentOrder, setPaymentOrder] = useState<LabOrder | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentDate, setPaymentDate] = useState(today());
  const [expenseAccountId, setExpenseAccountId] = useState("");
  const [paymentAccountId, setPaymentAccountId] = useState("");

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setActionError(null);
    try {
      const loadedOrders = await repos.lab.getLabOrders(branchFilter);
      const loadedPayments = await repos.lab.getLabOrderPayments(loadedOrders.map((order) => order.id));
      const loadedGipalCases = await repos.lab.getGipalCases(branchFilter);
      const branchIds = [...new Set(loadedOrders.map((order) => order.branchId))];
      const invoiceGroups = await Promise.all(branchIds.map((branchId) =>
        repos.invoice.getInvoicesByBranch(branchId, currentUser?.role, branchAdminBranchId)
      ));
      setOrders(loadedOrders);
      setGipalCases(loadedGipalCases);
      setLabInvoices(invoiceGroups.flat());
      setPayments(loadedPayments);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal memuat data laboratorium.");
    } finally {
      setIsLoading(false);
    }
  }, [repos.lab, repos.invoice, branchFilter, currentUser?.role, branchAdminBranchId]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders, contextInvoices, contextPayments]);

  const treatmentById = useMemo(
    () => new Map(treatmentJobs.map((treatment) => [treatment.id, treatment])),
    [treatmentJobs]
  );
  const serviceById = useMemo(() => new Map(services.map((service) => [service.id, service])), [services]);
  const findGipalInsertionCandidates = (gipalCase: GipalCase, completedOnly = false) => {
    const printTreatment = treatmentById.get(gipalCase.printTreatmentJobId);
    return treatmentJobs.filter((treatment) =>
      treatment.patientId === gipalCase.patientId
      && treatment.branchId === gipalCase.branchId
      && treatment.id !== gipalCase.printTreatmentJobId
      && treatment.visitId !== printTreatment?.visitId
      && isGipalInsertionService(
        treatment.serviceNameSnapshot || serviceById.get(treatment.serviceId)?.name || ""
      )
      && treatment.status !== TreatmentJobStatus.DIBATALKAN
      && (!completedOnly
        || treatment.status === TreatmentJobStatus.SELESAI
        || treatment.status === TreatmentJobStatus.DISERAHKAN)
      && !gipalCases.some((item) =>
        item.insertionTreatmentJobId === treatment.id && item.id !== gipalCase.id
      )
    );
  };
  const gipalInsertionCandidates = useMemo(() => {
    if (!gipalCaseToLink) return [];
    return findGipalInsertionCandidates(gipalCaseToLink, true);
  }, [gipalCaseToLink, treatmentJobs, treatmentById, serviceById, gipalCases]);
  const findGipalInsertionBooking = (gipalCase: GipalCase) => {
    const directlyLinked = bookings.find((booking) => booking.id === gipalCase.insertionBookingId);
    if (directlyLinked) return directlyLinked;
    const linkedBookings = bookings.filter((booking) => booking.gipalCaseId === gipalCase.id);
    return linkedBookings.length === 1 ? linkedBookings[0] : undefined;
  };
  const gipalCorrectionBooking = gipalCaseToCorrect
    ? findGipalInsertionBooking(gipalCaseToCorrect)
    : undefined;
  const gipalCorrectionVisits = gipalCorrectionBooking
    ? visits.filter((visit) => visit.bookingId === gipalCorrectionBooking.id)
    : [];
  const gipalCorrectionVisit = gipalCorrectionVisits.length === 1
    ? gipalCorrectionVisits[0]
    : undefined;
  const gipalCorrectionDoctor = gipalCorrectionVisit?.doctorId
    ? doctors.find((doctor) => doctor.id === gipalCorrectionVisit.doctorId)
    : undefined;
  const gipalCorrectionPatient = gipalCaseToCorrect
    ? patients.find((patient) => patient.id === gipalCaseToCorrect.patientId)
    : undefined;
  const activeGipalCases = useMemo(
    () => gipalCases.filter((gipalCase) => {
      if (!gipalCase.insertionTreatmentJobId) return true;
      const insertionTreatment = treatmentById.get(gipalCase.insertionTreatmentJobId);
      if (!insertionTreatment) return true;
      return insertionTreatment.status !== TreatmentJobStatus.SELESAI
        && insertionTreatment.status !== TreatmentJobStatus.DISERAHKAN;
    }),
    [gipalCases, treatmentById]
  );
  const orderTreatmentIds = useMemo(
    () => new Set(orders.filter((order) => order.status !== "CANCELLED").map((order) => order.treatmentJobId)),
    [orders]
  );
  const getTreatmentPatientName = useCallback((treatment?: TreatmentJob | null) => {
    if (!treatment) return "Tindakan tidak ditemukan";
    return getLabPatientDisplayName(treatment, { patients, visits, bookings, queueItems });
  }, [patients, visits, bookings, queueItems]);
  const eligibleTreatments = useMemo(
    () => treatmentJobs.filter((treatment) => {
      const service = serviceById.get(treatment.serviceId);
      return isPendingLabOrderTreatment(
        treatment,
        service,
        orderTreatmentIds.has(treatment.id),
        branchFilter
      );
    }),
    [treatmentJobs, serviceById, orderTreatmentIds, branchFilter]
  );
  const lateCorrectionTreatmentIds = useMemo(
    () => new Set(orders.map((order) => order.treatmentJobId)),
    [orders]
  );
  const lateCorrectionTreatments = useMemo(
    () => treatmentJobs.filter((treatment) => isLateLabOrderCorrectionCandidate(
      treatment,
      serviceById.get(treatment.serviceId),
      lateCorrectionTreatmentIds.has(treatment.id),
      branchFilter
    )),
    [treatmentJobs, serviceById, lateCorrectionTreatmentIds, branchFilter]
  );

  const labExpenseAccounts = useMemo(
    () => accounts.filter((account) =>
      account.accountType === AccountType.EXPENSE
      && account.isActive
      && (account.code === "5095" || /lab|laboratorium/i.test(account.name))
    ),
    [accounts]
  );
  const bankAccounts = useMemo(
    () => accounts.filter((account) =>
      account.accountType === AccountType.ASSET
      && account.accountCategory === AccountCategory.BANK
      && account.isActive
    ),
    [accounts]
  );

  const paymentsForOrder = (orderId: string) => payments.filter((payment) => payment.labOrderId === orderId);
  const paymentTotals = (orderId: string) => paymentsForOrder(orderId).reduce(
    (totals, payment) => {
      if (payment.status === "POSTED") totals.posted += payment.amount;
      else totals.pending += payment.amount;
      return totals;
    },
    { posted: 0, pending: 0 }
  );

  const patientOutstandingByVisit = useMemo(() => {
    const balances = new Map<string, number>();
    for (const invoice of labInvoices) {
      if (invoice.status === InvoiceStatus.CANCELLED) continue;
      balances.set(invoice.visitId, (balances.get(invoice.visitId) || 0) + invoice.outstandingAmount);
    }
    return balances;
  }, [labInvoices]);

  const orderGroups = useMemo(() => {
    const active: LabOrder[] = [];
    const history: LabOrder[] = [];
    for (const order of orders) {
      const treatment = treatmentById.get(order.treatmentJobId);
      const patientOutstanding = treatment
        ? patientOutstandingByVisit.get(treatment.visitId) || 0
        : 0;
      const gipalCase = gipalCases.find(
        (item) => item.printTreatmentJobId === order.treatmentJobId
      );
      const insertionTreatment = gipalCase?.insertionTreatmentJobId
        ? treatmentById.get(gipalCase.insertionTreatmentJobId)
        : null;
      const completedGipalInsertion = insertionTreatment?.status === TreatmentJobStatus.SELESAI
        || insertionTreatment?.status === TreatmentJobStatus.DISERAHKAN;
      if (isLabOrderResolved(order, treatment?.status, patientOutstanding, completedGipalInsertion)) {
        history.push(order);
      } else {
        active.push(order);
      }
    }
    return { active, history };
  }, [orders, treatmentById, patientOutstandingByVisit, gipalCases]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("id-ID");
    const visibleOrders = orderView === "ACTIVE" ? orderGroups.active : orderGroups.history;
    if (!query) return visibleOrders;
    return visibleOrders.filter((order) => {
      const treatment = treatmentById.get(order.treatmentJobId);
      return [
        getTreatmentPatientName(treatment),
        treatment?.serviceNameSnapshot,
        treatment?.doctorNameSnapshot,
        order.labName,
        order.invoiceNumber
      ].some((value) => value?.toLocaleLowerCase("id-ID").includes(query));
    });
  }, [orderGroups, orderView, search, treatmentById, getTreatmentPatientName]);

  const openNewOrder = () => {
    setActionError(null);
    setSuccessMessage(null);
    setSelectedTreatmentId(eligibleTreatments[0]?.id || "");
    setLabName("");
    setExpectedAt("");
    setIsOrderModalOpen(true);
  };

  const handleRefresh = async () => {
    try {
      await refreshData();
      await loadOrders();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal memuat ulang permintaan laboratorium.");
    }
  };

  const handleCreateOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    const treatment = treatmentById.get(selectedTreatmentId);
    if (!treatment || !labName.trim()) {
      setActionError("Pilih tindakan gigi palsu dan isi nama laboratorium.");
      return;
    }
    setIsSubmitting(true);
    setActionError(null);
    try {
      await repos.lab.createLabOrder({
        treatmentJobId: treatment.id,
        branchId: treatment.branchId,
        labName,
        expectedAt: expectedAt || null,
        createdBy: currentUser?.id
      });
      setIsOrderModalOpen(false);
      setSuccessMessage("Order laboratorium berhasil dibuat.");
      await loadOrders();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal membuat order laboratorium.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openLateCorrection = () => {
    setActionError(null);
    setSuccessMessage(null);
    setLateCorrectionTreatmentId(lateCorrectionTreatments[0]?.id || "");
    setLateLabName("");
    setLateReceivedDate(today());
    setLateInvoiceNumber("");
    setLateInvoiceDate(today());
    setLateInvoiceAmount(0);
    setLateCorrectionReason("");
    setLatePatientTreatmentPrice(0);
    setLatePriceCorrectionReason("");
    setIsLateCorrectionModalOpen(true);
  };

  const handleCreateLateLabOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    const treatment = treatmentById.get(lateCorrectionTreatmentId);
    if (
      !treatment
      || !lateLabName.trim()
      || !lateReceivedDate
      || !lateInvoiceNumber.trim()
      || !lateInvoiceDate
      || !Number.isSafeInteger(lateInvoiceAmount)
      || lateInvoiceAmount <= 0
      || lateCorrectionReason.trim().length < 5
      || (latePatientTreatmentPrice !== 0
        && (!Number.isSafeInteger(latePatientTreatmentPrice) || latePatientTreatmentPrice <= 0))
      || (latePatientTreatmentPrice > 0 && latePriceCorrectionReason.trim().length < 5)
      || (latePatientTreatmentPrice === 0 && latePriceCorrectionReason.trim().length > 0)
    ) {
      setActionError("Lengkapi tindakan, data laboratorium, nota, nominal, dan alasan koreksi dengan benar.");
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await repos.lab.createLateLabOrder({
        treatmentJobId: treatment.id,
        labName: lateLabName,
        receivedDate: lateReceivedDate,
        invoiceNumber: lateInvoiceNumber,
        invoiceDate: lateInvoiceDate,
        invoiceAmount: lateInvoiceAmount,
        reason: lateCorrectionReason,
        ...(latePatientTreatmentPrice > 0 ? {
          patientTreatmentPrice: latePatientTreatmentPrice,
          priceCorrectionReason: latePriceCorrectionReason
        } : {})
      });
      setIsLateCorrectionModalOpen(false);
      setSuccessMessage(latePatientTreatmentPrice > 0
        ? "Koreksi order lab dan harga invoice pasien tersimpan; pembayaran lama tetap tercatat."
        : "Koreksi order lab tersimpan; status dan tanggal klinis tindakan tidak diubah.");
      await loadOrders();
      try {
        const accruals = await compRepo.calculateAndAccrueForTreatment(treatment.id);
        setSuccessMessage(accruals.length > 0
          ? `Koreksi tersimpan dan ${accruals.length} akrual kompensasi baru dihitung.`
          : "Koreksi tersimpan. Akrual kompensasi baru tidak dibuat; periksa pelunasan invoice pasien dan akrual yang sudah ada.");
      } catch (error) {
        setActionError(
          `Koreksi tersimpan, tetapi kompensasi belum berhasil dihitung: ${
            error instanceof Error ? error.message : "kesalahan tidak diketahui"
          }`
        );
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal mencatat koreksi order laboratorium terlambat.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openInvoicePriceCorrection = (order: LabOrder) => {
    setActionError(null);
    setSuccessMessage(null);
    setInvoicePriceOrder(order);
    setInvoicePriceValue(0);
    setInvoicePriceReason("");
  };

  const handleAdjustLateLabInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !invoicePriceOrder
      || !Number.isSafeInteger(invoicePriceValue)
      || invoicePriceValue <= 0
      || invoicePriceReason.trim().length < 5
    ) {
      setActionError("Harga baru harus berupa Rupiah bulat lebih besar dari nol dan alasan minimal 5 karakter.");
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      const result = await repos.lab.adjustLateLabOrderInvoice(
        invoicePriceOrder.id,
        invoicePriceValue,
        invoicePriceReason
      );
      const statusLabel = result.status === InvoiceStatus.PAID
        ? "LUNAS"
        : result.status === InvoiceStatus.PARTIALLY_PAID
          ? "BELUM LUNAS SEBAGIAN"
          : "BELUM DIBAYAR";
      setInvoicePriceOrder(null);
      setSuccessMessage(
        `Harga invoice ${result.invoiceNumber} dikoreksi. Status: ${statusLabel}; sisa tagihan: ${rupiah(result.outstandingAmount)}.`
      );
      try {
        await refreshData();
        await loadOrders();
        const treatment = treatmentById.get(invoicePriceOrder.treatmentJobId);
        if (treatment) {
          const accruals = await compRepo.calculateAndAccrueForTreatment(treatment.id);
          setSuccessMessage((message) => `${message} ${
            accruals.length > 0
              ? `${accruals.length} akrual kompensasi baru dihitung.`
              : "Akrual kompensasi baru tidak dibuat; periksa pelunasan invoice dan akrual yang sudah ada."
          }`);
        }
      } catch (error) {
        setActionError(
          `Koreksi harga tersimpan, tetapi data atau kompensasi belum berhasil diperbarui: ${
            error instanceof Error ? error.message : "kesalahan tidak diketahui"
          }`
        );
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal mengoreksi harga invoice pasien.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openPendingLateOrder = () => {
    setActionError(null);
    setSuccessMessage(null);
    setPendingLateTreatmentId(lateCorrectionTreatments[0]?.id || "");
    setPendingLateLabName("");
    setPendingLateExpectedAt("");
    setPendingLateReason("");
    setIsPendingLateOrderModalOpen(true);
  };

  const handleCreatePendingLateOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    const treatment = treatmentById.get(pendingLateTreatmentId);
    if (
      !treatment
      || !pendingLateLabName.trim()
      || pendingLateReason.trim().length < 5
    ) {
      setActionError("Pilih tindakan, isi nama laboratorium, dan alasan order susulan minimal 5 karakter.");
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await repos.lab.createPendingLateLabOrder({
        treatmentJobId: treatment.id,
        labName: pendingLateLabName,
        expectedAt: pendingLateExpectedAt || null,
        reason: pendingLateReason
      });
      setIsPendingLateOrderModalOpen(false);
      setSuccessMessage("Order lab susulan dibuat dengan status Order dibuat; hasil, tanggal penerimaan, dan nota belum dicatat.");
      await loadOrders();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal membuat order lab susulan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdvanceStatus = async (order: LabOrder) => {
    const status = nextStatus[order.status];
    if (!status) return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      const now = new Date().toISOString();
      await repos.lab.updateLabOrder(order.id, {
        status,
        ...(status === "SENT" ? { sentAt: now } : {}),
        ...(status === "RECEIVED" ? { receivedAt: now } : {})
      });
      setSuccessMessage(`Status order diperbarui: ${STATUS_LABELS[status]}.`);
      await loadOrders();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal memperbarui status order.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLinkGipalInsertion = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!gipalCaseToLink || !gipalInsertionTreatmentId) {
      setActionError("Pilih tindakan Insersi GIPAL untuk dihubungkan.");
      return;
    }
    setIsSubmitting(true);
    setActionError(null);
    try {
      const linkedCase = await repos.lab.linkGipalInsertion(
        gipalCaseToLink.id,
        gipalInsertionTreatmentId
      );
      setGipalCases((current) => current.map((item) =>
        item.id === linkedCase.id ? linkedCase : item
      ));
      setGipalCaseToLink(null);
      setGipalInsertionTreatmentId("");
      setSuccessMessage("Tindakan Insersi berhasil dihubungkan dengan invoice paket GIPAL.");
      const insertion = treatmentById.get(linkedCase.insertionTreatmentJobId || "");
      if (insertion?.status === "SELESAI" || insertion?.status === "DISERAHKAN") {
        try {
          const accruals = await compRepo.calculateAndAccrueForTreatment(insertion.id);
          if (accruals.length > 0) {
            setSuccessMessage(`Tindakan Insersi terhubung dan ${accruals.length} akrual kompensasi berhasil dihitung.`);
          }
        } catch (error) {
          setActionError(
            `Tindakan Insersi sudah terhubung, tetapi kompensasi belum berhasil dihitung: ${
              error instanceof Error ? error.message : "kesalahan tidak diketahui"
            }`
          );
        }
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal menghubungkan tindakan Insersi GIPAL.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openGipalInsertionCorrection = (gipalCase: GipalCase) => {
    const booking = findGipalInsertionBooking(gipalCase);
    const matchingVisits = booking
      ? visits.filter((visit) => visit.bookingId === booking.id)
      : [];
    if (
      !booking
      || booking.status !== "COMPLETED"
      || matchingVisits.length !== 1
      || matchingVisits[0].visitStatus !== "COMPLETED"
      || !matchingVisits[0].doctorId
      || !doctors.some((doctor) => doctor.id === matchingVisits[0].doctorId)
    ) {
      setActionError("Koreksi memerlukan satu booking Insersi selesai yang tertaut tepat ke satu kunjungan.");
      return;
    }
    setActionError(null);
    setGipalCorrectionCompletedAt(toWibDateTimeInputValue(matchingVisits[0].visitDateTime));
    setGipalCorrectionReason("");
    setGipalCorrectionAttested(false);
    setGipalCaseToCorrect(gipalCase);
  };

  const handleRecordCompletedGipalInsertion = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      currentUser?.role !== UserRole.SUPER_ADMIN
      || !gipalCaseToCorrect
      || !gipalCorrectionVisit?.doctorId
      || !gipalCorrectionDoctor
      || !gipalCorrectionBooking
    ) {
      setActionError("Kunjungan selesai dan dokter yang tercatat harus tersedia untuk koreksi.");
      return;
    }

    const reason = gipalCorrectionReason.trim();
    if (reason.length < 10 || reason.length > 1000) {
      setActionError("Alasan koreksi wajib diisi 10 sampai 1000 karakter.");
      return;
    }
    if (!gipalCorrectionAttested) {
      setActionError("Konfirmasi tindakan dan persetujuan pasien wajib dicentang.");
      return;
    }

    let completedAt: string;
    try {
      completedAt = wibDateTimeInputToIso(gipalCorrectionCompletedAt);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Tanggal tindakan tidak valid.");
      return;
    }
    if (getOperationalDateString(completedAt) !== getOperationalDateString(gipalCorrectionVisit.visitDateTime)) {
      setActionError("Tanggal tindakan harus sama dengan tanggal kunjungan Insersi.");
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    try {
      const correctedCase = await repos.lab.recordCompletedGipalInsertion({
        caseId: gipalCaseToCorrect.id,
        doctorId: gipalCorrectionDoctor.id,
        completedAt,
        reason,
        patientApprovalConfirmed: gipalCorrectionAttested,
        actor: {
          id: currentUser.id,
          name: currentUser.name || "Super Admin",
          role: currentUser.role
        }
      });
      setGipalCases((current) => current.map((item) =>
        item.id === correctedCase.id ? correctedCase : item
      ));
      setGipalCaseToCorrect(null);
      setGipalCorrectionReason("");
      setGipalCorrectionAttested(false);
      setSuccessMessage("Catatan Insersi GIPAL selesai berhasil dibuat dan ditautkan ke invoice paket.");
      try {
        await refreshData();
        await loadOrders();
      } catch (error) {
        setActionError(
          `Catatan Insersi berhasil diperbaiki, tetapi data terbaru gagal dimuat: ${
            error instanceof Error ? error.message : "kesalahan tidak diketahui"
          }`
        );
      }

      if (correctedCase.insertionTreatmentJobId) {
        try {
          const accruals = await compRepo.calculateAndAccrueForTreatment(
            correctedCase.insertionTreatmentJobId
          );
          if (accruals.length > 0) {
            setSuccessMessage(
              `Catatan Insersi berhasil diperbaiki; ${accruals.length} akrual insentif berhasil dihitung.`
            );
          }
        } catch (error) {
          setActionError(
            `Catatan Insersi berhasil diperbaiki, tetapi akrual insentif belum dihitung: ${
              error instanceof Error ? error.message : "kesalahan tidak diketahui"
            }`
          );
        }
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal mencatat koreksi Insersi GIPAL.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openInvoiceForm = (order: LabOrder) => {
    setActionError(null);
    setInvoiceOrder(order);
    setInvoiceNumber("");
    setInvoiceDate(today());
    setInvoiceAmount(0);
  };

  const handleSaveInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!invoiceOrder) return;
    if (!invoiceNumber.trim() || !invoiceDate || !Number.isSafeInteger(invoiceAmount) || invoiceAmount <= 0) {
      setActionError("Nomor nota, tanggal, dan nominal nota lab wajib diisi dengan benar.");
      return;
    }
    setIsSubmitting(true);
    setActionError(null);
    try {
      await repos.lab.updateLabOrder(invoiceOrder.id, {
        invoiceReceivedAt: new Date().toISOString(),
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        invoiceAmount
      });
      setInvoiceOrder(null);
      setSuccessMessage("Nota lab tersimpan. Perhitungan jasa Dokter akan memakai biaya lab aktual.");
      await loadOrders();
      try {
        const treatment = treatmentById.get(invoiceOrder.treatmentJobId);
        if (treatment?.status === "SELESAI" || treatment?.status === "DISERAHKAN") {
          const accruals = await compRepo.calculateAndAccrueForTreatment(invoiceOrder.treatmentJobId);
          if (accruals.length > 0) {
            setSuccessMessage(`Nota lab tersimpan dan ${accruals.length} akrual kompensasi berhasil dihitung.`);
          }
        }
      } catch (error) {
        setActionError(
          `Nota lab tersimpan, tetapi kompensasi belum berhasil dihitung: ${
            error instanceof Error ? error.message : "kesalahan tidak diketahui"
          }`
        );
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal menyimpan nota laboratorium.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecalculateCompensation = async (order: LabOrder) => {
    setIsSubmitting(true);
    setActionError(null);
    try {
      const created = await compRepo.calculateAndAccrueForTreatment(order.treatmentJobId);
      setSuccessMessage(
        created.length > 0
          ? `${created.length} akrual kompensasi baru berhasil dihitung.`
          : "Tidak ada akrual baru. Pastikan tindakan selesai, invoice pasien lunas, atau akrual sudah pernah dibuat."
      );
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal menghitung kompensasi untuk tindakan ini.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openPaymentForm = (order: LabOrder) => {
    if (!order.invoiceAmount) return;
    if (labExpenseAccounts.length === 0) {
      setActionError("Akun Beban Laboratorium belum tersedia. Tambahkan akun beban khusus Lab pada Bagan Akun sebelum mencatat pembayaran.");
      return;
    }
    const totals = paymentTotals(order.id);
    const remaining = Math.max(0, order.invoiceAmount - totals.posted - totals.pending);
    setActionError(null);
    setPaymentOrder(order);
    setPaymentAmount(remaining);
    setPaymentDate(today());
    setExpenseAccountId(
      labExpenseAccounts.find((account) => account.code === "5095")?.id
      || ""
    );
    setPaymentAccountId(
      bankAccounts.find((account) => account.code === "1010")?.id
      || bankAccounts[0]?.id
      || ""
    );
  };

  const postPendingPayment = async (payment: LabOrderPayment) => {
    const order = orders.find((candidate) => candidate.id === payment.labOrderId);
    if (!order) throw new Error("Order lab untuk pembayaran ini tidak ditemukan.");
    const expenseAccount = accounts.find((account) => account.id === payment.expenseAccountId);
    const bankAccount = accounts.find((account) => account.id === payment.paymentAccountId);
    if (!expenseAccount || !bankAccount) {
      throw new Error("Akun beban lab atau rekening bank tidak ditemukan. Periksa Bagan Akun sebelum mencoba kembali.");
    }

    const journal = await accountingPostingService.postBranchExpense(
      {
        branchId: payment.branchId,
        expenseAccountId: payment.expenseAccountId,
        paymentAccountId: payment.paymentAccountId,
        paymentMethod: PaymentMethod.TRANSFER,
        event: "PAYMENT",
        amount: payment.amount,
        date: payment.paidAt,
        description: `Pembayaran nota lab ${order.invoiceNumber || order.id} - ${order.labName}`,
        referenceNumber: `LAB_PAYMENT:${payment.id}`
      },
      currentUser?.role,
      branchAdminBranchId,
      currentUser?.name || "Admin Cabang"
    );
    await repos.lab.markLabOrderPaymentPosted(payment.id, journal.id);
    await refreshData();
    await loadOrders();
  };

  const handleSavePayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentOrder?.invoiceAmount) return;
    const totals = paymentTotals(paymentOrder.id);
    const available = paymentOrder.invoiceAmount - totals.posted - totals.pending;
    if (
      !Number.isSafeInteger(paymentAmount)
      || paymentAmount <= 0
      || paymentAmount > available
      || !expenseAccountId
      || !paymentAccountId
    ) {
      setActionError("Nominal pembayaran harus positif dan tidak melebihi sisa tagihan. Pilih akun beban serta rekening bank.");
      return;
    }

    setIsSubmitting(true);
    setActionError(null);
    try {
      const payment = await repos.lab.createLabOrderPayment({
        labOrderId: paymentOrder.id,
        branchId: paymentOrder.branchId,
        amount: paymentAmount,
        paidAt: paymentDate,
        expenseAccountId,
        paymentAccountId,
        createdBy: currentUser?.id || "unknown"
      });
      setPaymentOrder(null);
      await loadOrders();
      try {
        await postPendingPayment(payment);
        setSuccessMessage("Pembayaran lab dicatat sebagai Pengeluaran dan diposting ke jurnal.");
      } catch (error) {
        setActionError(
          `Pembayaran tersimpan sebagai tertunda, tetapi Pengeluaran belum berhasil diposting. Gunakan tombol coba lagi: ${
            error instanceof Error ? error.message : "kesalahan tidak diketahui"
          }`
        );
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal menyiapkan pembayaran laboratorium.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const patientBalanceTotal = useMemo(() => {
    const visitIds = new Set(orders.map((order) => treatmentById.get(order.treatmentJobId)?.visitId).filter(Boolean));
    return labInvoices
      .filter((invoice) => visitIds.has(invoice.visitId) && invoice.status !== InvoiceStatus.CANCELLED)
      .reduce((total, invoice) => total + invoice.outstandingAmount, 0);
  }, [orders, treatmentById, labInvoices]);

  const labPayableTotal = orders.reduce((total, order) => {
    if (!order.invoiceAmount) return total;
    return total + Math.max(0, order.invoiceAmount - paymentTotals(order.id).posted);
  }, 0);

  return (
    <div className="space-y-5" id="lab-management-page">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
            <FlaskConical className="h-6 w-6 text-amber-600" />
            KONTROL LABORATORIUM
          </h1>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">
            Pantau order gigi palsu, saldo tagihan pasien, nota dan sisa tagihan lab. Pembayaran lab diposting sebagai Pengeluaran dari rekening bank cabang.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {currentUser?.role === UserRole.SUPER_ADMIN && (
            <>
              <select
                aria-label="Filter cabang"
                value={selectedBranchId || "ALL"}
                onChange={(event) => setSelectedBranchId(event.target.value === "ALL" ? null : event.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">Semua Cabang</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              <button
                type="button"
                onClick={openPendingLateOrder}
                disabled={lateCorrectionTreatments.length === 0}
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Buat Order Lab Susulan
              </button>
              <button
                type="button"
                onClick={openLateCorrection}
                disabled={lateCorrectionTreatments.length === 0}
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Koreksi Lab Terlambat
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
          <button
            type="button"
            onClick={openNewOrder}
            disabled={eligibleTreatments.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Buat Order Lab
          </button>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Order Aktif</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{orderGroups.active.length}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">Sisa Tagihan Laboratorium</p>
          <p className="mt-1 text-xl font-bold text-amber-950">{rupiah(labPayableTotal)}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-800">Sisa Tagihan Pasien</p>
          <p className="mt-1 text-xl font-bold text-rose-950">{rupiah(patientBalanceTotal)}</p>
        </div>
      </section>

      {(actionError || successMessage) && (
        <div
          role={actionError ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
            actionError
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {actionError ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{actionError || successMessage}</span>
        </div>
      )}

      {activeGipalCases.length > 0 && (
        <section className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/60 p-4">
          <div>
            <h2 className="text-sm font-bold text-violet-950">Kasus GIPAL</h2>
            <p className="mt-1 text-[11px] text-violet-800">
              Kasus hilang dari daftar ini setelah tindakan Insersi selesai. Order lab selesai tetap tersedia di Riwayat.
            </p>
          </div>
          <div className="space-y-2">
            {activeGipalCases.map((gipalCase) => {
              const printTreatment = treatmentById.get(gipalCase.printTreatmentJobId);
              const insertionTreatment = gipalCase.insertionTreatmentJobId
                ? treatmentById.get(gipalCase.insertionTreatmentJobId)
                : null;
              const invoice = labInvoices.find((item) => item.id === gipalCase.invoiceId);
              const insertionBooking = findGipalInsertionBooking(gipalCase);
              const printOrder = orders.find((order) =>
                order.treatmentJobId === gipalCase.printTreatmentJobId
              );
              const labReady = printOrder?.status === "RECEIVED"
                && Boolean(printOrder.invoiceReceivedAt);
              const activeInsertionBooking = insertionBooking
                && (insertionBooking.status === "PENDING" || insertionBooking.status === "CONFIRMED")
                ? insertionBooking
                : null;
              const completedInsertionCandidates = findGipalInsertionCandidates(gipalCase, true);
              const hasCompletedInsertion = completedInsertionCandidates.length > 0;
              const hasExistingInsertion = findGipalInsertionCandidates(gipalCase).length > 0;
              const insertionBookingCompleted = insertionBooking?.status === "COMPLETED";
              return (
                <div key={gipalCase.id} className="flex flex-col gap-2 rounded-lg border border-violet-100 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900">{getTreatmentPatientName(printTreatment)}</p>
                    <p className="mt-1 text-slate-600">
                      Cetak GIPAL · Invoice {invoice?.invoiceNumber || gipalCase.invoiceId}
                      {invoice ? ` · ${invoice.status === InvoiceStatus.PAID ? "Lunas" : "Belum lunas"}` : ""}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {insertionTreatment
                        ? `Insersi terhubung: ${insertionTreatment.serviceNameSnapshot}`
                        : activeInsertionBooking
                          ? `Sudah dijadwalkan: ${new Intl.DateTimeFormat("id-ID", {
                            timeZone: "Asia/Jakarta",
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            hourCycle: "h23"
                          }).format(new Date(activeInsertionBooking.bookingDateTime))} WIB`
                          : insertionBookingCompleted
                            ? "Kunjungan Insersi selesai · tindakan belum tertaut"
                          : labReady
                            ? "Hasil dan nota lab diterima · menunggu tanggal pasien"
                            : "Menunggu hasil dan nota lab diterima"}
                    </p>
                  </div>
                  {!gipalCase.insertionTreatmentJobId && !activeInsertionBooking && labReady && (
                    hasCompletedInsertion ? (
                      <button
                        type="button"
                        onClick={() => {
                          setGipalInsertionTreatmentId(
                            completedInsertionCandidates.length === 1
                              ? completedInsertionCandidates[0].id
                              : ""
                          );
                          setGipalCaseToLink(gipalCase);
                        }}
                        className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[11px] font-semibold text-violet-800 hover:bg-violet-100"
                      >
                        Hubungkan Insersi Selesai
                      </button>
                    ) : hasExistingInsertion ? (
                      <span className="text-[11px] font-medium text-violet-800">
                        Insersi sudah tercatat · menunggu selesai
                      </span>
                    ) : insertionBookingCompleted ? (
                      currentUser?.role === UserRole.SUPER_ADMIN ? (
                        <button
                          type="button"
                          onClick={() => openGipalInsertionCorrection(gipalCase)}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          Koreksi: Catat Insersi Selesai
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-800">
                          Kunjungan selesai, tetapi tindakan Insersi belum tercatat
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(
                          `${currentUser?.role === UserRole.SUPER_ADMIN ? "/super-admin" : "/branch-admin"}/bookings?gipalCaseId=${encodeURIComponent(gipalCase.id)}`
                        )}
                        className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[11px] font-semibold text-violet-800 hover:bg-violet-100"
                      >
                        Jadwalkan Insersi
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {orderView === "ACTIVE" ? "Daftar Kerja Laboratorium" : "Riwayat Order Laboratorium"}
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">
            {orderView === "ACTIVE"
              ? "Tindak lanjuti order yang belum diterima, belum memiliki nota, tindakan klinisnya belum dituntaskan, atau invoice pasien masih bersaldo."
              : "Order yang lab dan tindakannya sudah dituntaskan serta invoice pasien lunas, atau order yang dibatalkan tanpa sisa tagihan."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="group" aria-label="Tampilan order laboratorium">
            <button
              type="button"
              aria-pressed={orderView === "ACTIVE"}
              onClick={() => setOrderView("ACTIVE")}
              className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${
                orderView === "ACTIVE" ? "bg-amber-100 text-amber-900" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Aktif ({orderGroups.active.length})
            </button>
            <button
              type="button"
              aria-pressed={orderView === "HISTORY"}
              onClick={() => setOrderView("HISTORY")}
              className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${
                orderView === "HISTORY" ? "bg-slate-200 text-slate-900" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Riwayat ({orderGroups.history.length})
            </button>
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari pasien, tindakan, laboratorium..."
            aria-label="Cari order laboratorium"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:max-w-xs"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-[1150px] w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Pasien / Tindakan</th>
              <th className="px-4 py-3">Dokter</th>
              <th className="px-4 py-3">Laboratorium</th>
              <th className="px-4 py-3">Proses</th>
              <th className="px-4 py-3">Nota / Biaya</th>
              <th className="px-4 py-3">Sisa Tagihan Pasien</th>
              <th className="px-4 py-3">Sisa Tagihan Lab</th>
              <th className="px-4 py-3">Waktu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">Memuat order laboratorium...</td></tr>
            ) : filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  {orderView === "ACTIVE"
                    ? "Tidak ada order laboratorium yang memerlukan tindak lanjut."
                    : "Belum ada order selesai atau dibatalkan di riwayat."}
                </td>
              </tr>
            ) : filteredOrders.map((order) => {
              const treatment = treatmentById.get(order.treatmentJobId);
              const totals = paymentTotals(order.id);
              const remainingLab = order.invoiceAmount == null ? null : Math.max(0, order.invoiceAmount - totals.posted);
              const pendingPayments = paymentsForOrder(order.id).filter((payment) => payment.status === "PENDING");
              const branchName = branches.find((branch) => branch.id === order.branchId)?.name || order.branchId;
              const canCorrectPatientInvoice = Boolean(
                currentUser?.role === UserRole.SUPER_ADMIN
                && order.lateCorrectionReason
                && !order.patientInvoicePriceAdjustedAt
                && !gipalCases.some((gipalCase) =>
                  gipalCase.printTreatmentJobId === order.treatmentJobId
                  || gipalCase.insertionTreatmentJobId === order.treatmentJobId
                )
                && order.status !== "CANCELLED"
                && (
                  order.lateCorrectionType === "PENDING_ORDER"
                  || (order.status === "RECEIVED" && order.receivedAt)
                )
              );
              return (
                <tr key={order.id} className="align-top hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{getTreatmentPatientName(treatment)}</p>
                    <p className="mt-1 text-[11px] text-slate-600">{treatment?.serviceNameSnapshot || "Tindakan tidak ditemukan"}</p>
                    <p className="mt-1 text-[10px] text-slate-400">{branchName}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">
                      {treatment?.doctorNameSnapshot || "Dokter tidak ditemukan"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{order.labName}</p>
                    {order.expectedAt && <p className="mt-1 text-[10px] text-slate-500">Target: {order.expectedAt}</p>}
                    {currentUser?.role === UserRole.SUPER_ADMIN && order.lateCorrectionReason && (
                      <p className="mt-1 max-w-xs text-[10px] text-rose-700">
                        {order.lateCorrectionType === "PENDING_ORDER" ? "Order susulan" : "Koreksi terlambat"}: {order.lateCorrectionReason}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${
                      order.status === "RECEIVED" ? "bg-emerald-50 text-emerald-700"
                        : order.status === "CANCELLED" ? "bg-slate-100 text-slate-500"
                          : "bg-sky-50 text-sky-700"
                    }`}>{STATUS_LABELS[order.status]}</span>
                    {order.status !== "RECEIVED" && order.status !== "CANCELLED" && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => void handleAdvanceStatus(order)}
                        className="mt-2 block text-[10px] font-semibold text-sky-700 underline disabled:opacity-50"
                      >
                        Tandai {STATUS_LABELS[nextStatus[order.status] || order.status].toLowerCase()}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {order.invoiceAmount != null ? (
                      <>
                        <p className="font-semibold text-slate-800">{rupiah(order.invoiceAmount)}</p>
                        <p className="mt-1 text-[10px] text-slate-500">{order.invoiceNumber} · {order.invoiceDate}</p>
                        <p className="mt-1 text-[10px] text-emerald-700">Nota diterima</p>
                        {canCorrectPatientInvoice && (
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => openInvoicePriceCorrection(order)}
                              className="mt-2 block text-[10px] font-semibold text-rose-700 underline disabled:opacity-50"
                            >
                              Koreksi harga invoice pasien
                            </button>
                          )}
                        {order.patientInvoicePriceAdjustedAt && order.patientInvoiceNewTreatmentPrice != null && (
                          <p className="mt-1 text-[10px] text-rose-700">
                            Harga tindakan dikoreksi: {rupiah(order.patientInvoiceNewTreatmentPrice)}
                          </p>
                        )}
                        {(treatment?.status === "SELESAI" || treatment?.status === "DISERAHKAN") && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => void handleRecalculateCompensation(order)}
                            className="mt-1 block text-[10px] font-semibold text-sky-700 underline disabled:opacity-50"
                          >
                            Coba hitung kompensasi
                          </button>
                        )}
                      </>
                    ) : order.lateCorrectionType === "PENDING_ORDER" ? (
                      <>
                        {order.status === "CANCELLED" ? (
                          <span className="text-slate-400">Order laboratorium dibatalkan</span>
                        ) : order.status === "RECEIVED" ? (
                          <button
                            type="button"
                            onClick={() => openInvoiceForm(order)}
                            className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:text-amber-900"
                          >
                            <ReceiptText className="h-3.5 w-3.5" />
                            Catat nota lab
                          </button>
                        ) : (
                          <span className="text-slate-400">Nota dicatat setelah hasil diterima</span>
                        )}
                        {canCorrectPatientInvoice && (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => openInvoicePriceCorrection(order)}
                            className="mt-2 block text-[10px] font-semibold text-rose-700 underline disabled:opacity-50"
                          >
                            Koreksi harga invoice pasien
                          </button>
                        )}
                        {order.patientInvoicePriceAdjustedAt && order.patientInvoiceNewTreatmentPrice != null && (
                          <p className="mt-1 text-[10px] text-rose-700">
                            Harga tindakan dikoreksi: {rupiah(order.patientInvoiceNewTreatmentPrice)}
                          </p>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openInvoiceForm(order)}
                        className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:text-amber-900"
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                        Catat nota lab
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {treatment ? rupiah(patientOutstandingByVisit.get(treatment.visitId) || 0) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {remainingLab == null ? (
                      <span className="text-slate-400">Menunggu nota</span>
                    ) : (
                      <>
                        <p className="font-semibold text-slate-800">{rupiah(remainingLab)}</p>
                        <p className="mt-1 text-[10px] text-slate-500">Dibayar: {rupiah(totals.posted)}</p>
                        {totals.pending > 0 && <p className="mt-1 text-[10px] text-amber-700">Pending: {rupiah(totals.pending)}</p>}
                        {remainingLab > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentForm(order)}
                            className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-900"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            Bayar tagihan
                          </button>
                        )}
                        {pendingPayments.map((payment) => (
                          <button
                            key={payment.id}
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => {
                              setIsSubmitting(true);
                              setActionError(null);
                              void postPendingPayment(payment)
                                .then(() => setSuccessMessage("Pengeluaran lab berhasil diposting ke jurnal."))
                                .catch((error: unknown) => setActionError(error instanceof Error ? error.message : "Gagal memposting pembayaran lab."))
                                .finally(() => setIsSubmitting(false));
                            }}
                            className="mt-2 block text-[10px] font-semibold text-amber-700 underline disabled:opacity-50"
                          >
                            Coba lagi posting {rupiah(payment.amount)}
                          </button>
                        ))}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-[10px] text-slate-500">Dibuat {new Date(order.createdAt).toLocaleDateString("id-ID")}</p>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isOrderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={handleCreateOrder} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Buat Order Laboratorium</h3>
              <button type="button" onClick={() => setIsOrderModalOpen(false)} className="text-slate-500">Tutup</button>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Permintaan Dokter yang akan dibuatkan order lab
              <select value={selectedTreatmentId} onChange={(event) => setSelectedTreatmentId(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal">
                {eligibleTreatments.map((treatment) => {
                  return <option key={treatment.id} value={treatment.id}>{getTreatmentPatientName(treatment)} — {treatment.serviceNameSnapshot} — {treatment.doctorNameSnapshot || "Dokter"}</option>;
                })}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Nama laboratorium
              <input value={labName} onChange={(event) => setLabName(event.target.value)} required maxLength={150} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Perkiraan tanggal selesai
              <input type="date" value={expectedAt} onChange={(event) => setExpectedAt(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIsOrderModalOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting || eligibleTreatments.length === 0} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{isSubmitting ? "Menyimpan..." : "Buat Order"}</button>
            </div>
          </form>
        </div>
      )}

      {isLateCorrectionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
          <form onSubmit={handleCreateLateLabOrder} className="my-6 w-full max-w-xl space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Koreksi Order Lab Terlambat</h3>
              <button type="button" onClick={() => setIsLateCorrectionModalOpen(false)} className="text-slate-500">Tutup</button>
            </div>
            <p className="rounded-lg bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
              Gunakan hanya jika tindakan gigi palsu/prostodonti sudah selesai tetapi order lab terlewat. Koreksi ini membuat order berstatus diterima dan menyimpan audit; tidak mengubah status atau tanggal klinis tindakan.
            </p>
            <label className="block text-xs font-semibold text-slate-700">
              Tindakan selesai
              <select
                value={lateCorrectionTreatmentId}
                onChange={(event) => setLateCorrectionTreatmentId(event.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
              >
                {lateCorrectionTreatments.map((treatment) => (
                  <option key={treatment.id} value={treatment.id}>
                    {getTreatmentPatientName(treatment)} — {treatment.serviceNameSnapshot} — {treatment.doctorNameSnapshot || "Dokter"}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Nama laboratorium
                <input value={lateLabName} onChange={(event) => setLateLabName(event.target.value)} required maxLength={150} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Tanggal hasil diterima
                <input type="date" value={lateReceivedDate} onChange={(event) => setLateReceivedDate(event.target.value)} required max={today()} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Nomor nota lab
                <input value={lateInvoiceNumber} onChange={(event) => setLateInvoiceNumber(event.target.value)} required maxLength={100} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Tanggal nota
                <input type="date" value={lateInvoiceDate} onChange={(event) => setLateInvoiceDate(event.target.value)} required max={today()} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Biaya aktual lab (Rp)
                <input type="number" min={1} step={1} value={lateInvoiceAmount || ""} onChange={(event) => setLateInvoiceAmount(Number(event.target.value) || 0)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                Harga tindakan pada invoice pasien (Rp, opsional)
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={latePatientTreatmentPrice || ""}
                  onChange={(event) => setLatePatientTreatmentPrice(Number(event.target.value) || 0)}
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
                />
                <span className="mt-1 block font-normal text-slate-500">
                  Isi hanya jika harga tindakan di invoice pasien perlu dikoreksi; pembayaran yang sudah tercatat tidak diubah.
                </span>
              </label>
              {latePatientTreatmentPrice > 0 && (
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  Alasan koreksi harga invoice
                  <textarea
                    value={latePriceCorrectionReason}
                    onChange={(event) => setLatePriceCorrectionReason(event.target.value)}
                    required
                    minLength={5}
                    maxLength={500}
                    rows={2}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
                  />
                </label>
              )}
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Alasan koreksi
              <textarea value={lateCorrectionReason} onChange={(event) => setLateCorrectionReason(event.target.value)} required minLength={5} maxLength={500} rows={3} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIsLateCorrectionModalOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting || lateCorrectionTreatments.length === 0} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {isSubmitting ? "Menyimpan..." : "Simpan Koreksi"}
              </button>
            </div>
          </form>
        </div>
      )}

      {invoicePriceOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={handleAdjustLateLabInvoice} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Koreksi Harga Invoice Pasien</h3>
              <button type="button" onClick={() => setInvoicePriceOrder(null)} className="text-slate-500">Tutup</button>
            </div>
            <p className="rounded-lg bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
              Koreksi hanya mengubah harga tindakan pada invoice pasien. Riwayat pembayaran tetap, lalu status dan sisa tagihan dihitung ulang. Status order dan biaya laboratorium tidak berubah. Gunakan harga sesuai keputusan klinik dan simpan bukti alasannya.
            </p>
            <label className="block text-xs font-semibold text-slate-700">
              Harga tindakan baru (Rp)
              <input
                type="number"
                min={1}
                step={1}
                value={invoicePriceValue || ""}
                onChange={(event) => setInvoicePriceValue(Number(event.target.value) || 0)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Alasan koreksi
              <textarea
                value={invoicePriceReason}
                onChange={(event) => setInvoicePriceReason(event.target.value)}
                required
                minLength={5}
                maxLength={500}
                rows={3}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setInvoicePriceOrder(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {isSubmitting ? "Menyimpan..." : "Simpan Koreksi Harga"}
              </button>
            </div>
          </form>
        </div>
      )}

      {isPendingLateOrderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
          <form onSubmit={handleCreatePendingLateOrder} className="my-6 w-full max-w-xl space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Buat Order Lab Susulan</h3>
              <button type="button" onClick={() => setIsPendingLateOrderModalOpen(false)} className="text-slate-500">Tutup</button>
            </div>
            <p className="rounded-lg bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
              Gunakan untuk tindakan prostodonti yang sudah terlanjur selesai di aplikasi tetapi order lab belum dibuat. Order dimulai sebagai “Order dibuat”; tanggal hasil dan biaya nota diisi setelah benar-benar diterima. Status dan tanggal klinis tindakan tidak diubah.
            </p>
            <label className="block text-xs font-semibold text-slate-700">
              Tindakan selesai
              <select
                value={pendingLateTreatmentId}
                onChange={(event) => setPendingLateTreatmentId(event.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
              >
                {lateCorrectionTreatments.map((treatment) => (
                  <option key={treatment.id} value={treatment.id}>
                    {getTreatmentPatientName(treatment)} — {treatment.serviceNameSnapshot} — {treatment.doctorNameSnapshot || "Dokter"}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Nama laboratorium
                <input value={pendingLateLabName} onChange={(event) => setPendingLateLabName(event.target.value)} required maxLength={150} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Perkiraan tanggal selesai (opsional)
                <input type="date" value={pendingLateExpectedAt} onChange={(event) => setPendingLateExpectedAt(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Alasan order susulan
              <textarea value={pendingLateReason} onChange={(event) => setPendingLateReason(event.target.value)} required minLength={5} maxLength={500} rows={3} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIsPendingLateOrderModalOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting || lateCorrectionTreatments.length === 0} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {isSubmitting ? "Menyimpan..." : "Buat Order"}
              </button>
            </div>
          </form>
        </div>
      )}

      {invoiceOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={handleSaveInvoice} className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div>
              <h3 className="font-bold text-slate-900">Catat Nota Laboratorium</h3>
              <p className="mt-1 text-xs text-slate-500">{invoiceOrder.labName} — {treatmentById.get(invoiceOrder.treatmentJobId)?.serviceNameSnapshot}</p>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Nomor nota
              <input value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} required maxLength={100} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Tanggal nota
              <input type="date" value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Biaya aktual lab (Rp)
              <input type="number" min={1} step={1} value={invoiceAmount || ""} onChange={(event) => setInvoiceAmount(Number(event.target.value) || 0)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <p className="rounded-lg bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
              Setelah nota dicatat, biaya ini menjadi dasar pengurang jasa Dokter. Nomor, tanggal, dan nominal nota tidak dapat diubah setelah disimpan.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setInvoiceOrder(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{isSubmitting ? "Menyimpan..." : "Simpan Nota"}</button>
            </div>
          </form>
        </div>
      )}

      {paymentOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={handleSavePayment} className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div>
              <h3 className="font-bold text-slate-900">Bayar Tagihan Laboratorium</h3>
              <p className="mt-1 text-xs text-slate-500">{paymentOrder.labName} · Nota {paymentOrder.invoiceNumber}</p>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Nominal pembayaran (Rp)
              <input type="number" min={1} step={1} value={paymentAmount || ""} onChange={(event) => setPaymentAmount(Number(event.target.value) || 0)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Tanggal pembayaran
              <input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Kategori Pengeluaran
              <select value={expenseAccountId} onChange={(event) => setExpenseAccountId(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal">
                <option value="">Pilih akun beban laboratorium</option>
                {labExpenseAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Rekening bank cabang
              <select value={paymentAccountId} onChange={(event) => setPaymentAccountId(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal">
                {bankAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}
              </select>
            </label>
            <p className="rounded-lg bg-sky-50 p-3 text-[11px] leading-5 text-sky-900">
              Transaksi akan dicatat satu kali sebagai Pengeluaran transfer dan ditautkan ke order lab ini.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPaymentOrder(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting || !bankAccounts.length || !expenseAccountId} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{isSubmitting ? "Memproses..." : "Catat & Bayar"}</button>
            </div>
          </form>
        </div>
      )}
      {gipalCaseToLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={handleLinkGipalInsertion} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Hubungkan Insersi GIPAL</h3>
              <button type="button" onClick={() => setGipalCaseToLink(null)} className="text-slate-500">Tutup</button>
            </div>
            <p className="rounded-lg bg-violet-50 p-3 text-[11px] leading-5 text-violet-900">
              Pilih tindakan Insersi untuk pasien yang sama. Nilai tahap ini sudah termasuk di invoice paket, sehingga tidak dibuatkan invoice kedua.
            </p>
            {gipalInsertionCandidates.length > 0 ? (
              <label className="block text-xs font-semibold text-slate-700">
                Tindakan Insersi
                <select
                  value={gipalInsertionTreatmentId}
                  onChange={(event) => setGipalInsertionTreatmentId(event.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
                >
                  <option value="">Pilih tindakan</option>
                  {gipalInsertionCandidates.map((treatment) => (
                    <option key={treatment.id} value={treatment.id}>
                      {treatment.serviceNameSnapshot} · {treatment.visitId}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Belum ada tindakan Insersi GIPAL untuk pasien ini. Buat tindakan pada kunjungan berikutnya, lalu pilih Hubungkan Insersi.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setGipalCaseToLink(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs">Batal</button>
              <button disabled={isSubmitting || !gipalInsertionTreatmentId} className="rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {isSubmitting ? "Menghubungkan..." : "Hubungkan"}
              </button>
            </div>
          </form>
        </div>
      )}
      {gipalCaseToCorrect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleRecordCompletedGipalInsertion}
            className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Koreksi Catatan Insersi GIPAL</h3>
              <button
                type="button"
                onClick={() => setGipalCaseToCorrect(null)}
                className="text-slate-500"
              >
                Tutup
              </button>
            </div>
            <p className="rounded-lg bg-amber-50 p-3 text-[11px] leading-5 text-amber-950">
              Gunakan hanya bila tindakan benar-benar telah dilakukan pada kunjungan ini tetapi catatan
              tindakannya tertinggal. Koreksi membuat catatan klinis selesai dan menautkan item Insersi
              paket; tidak membuat booking, invoice, atau tagihan baru.
            </p>
            <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Pasien:</span> {gipalCorrectionPatient?.fullName || gipalCorrectionPatient?.name || "Pasien"}</p>
              <p className="mt-1">
                <span className="font-semibold">Dokter pada kunjungan:</span>{" "}
                {gipalCorrectionDoctor?.name || "Dokter tidak ditemukan"}
              </p>
            </div>
            {gipalCorrectionVisit?.doctorId && gipalCorrectionDoctor ? (
              <>
                <label className="block text-xs font-semibold text-slate-700">
                  Tanggal dan waktu tindakan selesai (WIB)
                  <input
                    type="datetime-local"
                    value={gipalCorrectionCompletedAt}
                    onChange={(event) => setGipalCorrectionCompletedAt(event.target.value)}
                    max={toWibDateTimeInputValue(new Date().toISOString())}
                    required
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Alasan koreksi
                  <textarea
                    value={gipalCorrectionReason}
                    onChange={(event) => setGipalCorrectionReason(event.target.value)}
                    minLength={10}
                    maxLength={1000}
                    required
                    rows={3}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-normal"
                    placeholder="Jelaskan mengapa catatan tindakan Insersi tertinggal."
                  />
                </label>
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-[11px] leading-5 text-slate-700">
                  <input
                    type="checkbox"
                    checked={gipalCorrectionAttested}
                    onChange={(event) => setGipalCorrectionAttested(event.target.checked)}
                    required
                    className="mt-1"
                  />
                  <span>
                    Saya memastikan Insersi benar-benar dilakukan oleh dokter yang tercatat pada
                    kunjungan, pada tanggal/waktu di atas, dan pasien menyetujui tindakan tersebut.
                  </span>
                </label>
              </>
            ) : (
              <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                Dokter atau kunjungan selesai tidak dapat dipastikan dari data booking. Koreksi tidak dapat dilanjutkan.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGipalCaseToCorrect(null)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                Batal
              </button>
              <button
                disabled={
                  isSubmitting
                  || !gipalCorrectionVisit?.doctorId
                  || !gipalCorrectionDoctor
                  || !gipalCorrectionAttested
                  || gipalCorrectionReason.trim().length < 10
                }
                className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {isSubmitting ? "Mencatat koreksi..." : "Catat sebagai selesai"}
              </button>
            </div>
          </form>
        </div>
      )}
      {!bankAccounts.length && <p className="text-[11px] text-amber-700">Belum ada akun rekening bank aktif di Bagan Akun; pembayaran lab belum dapat diposting.</p>}
      {!labExpenseAccounts.length && <p className="text-[11px] text-amber-700">Akun Beban Laboratorium belum tersedia; pembayaran lab belum dapat diposting dengan aman.</p>}
      {orders.length === 0 && eligibleTreatments.length > 0 && !isLoading && (
        <p className="flex items-start gap-2 text-[11px] text-slate-500"><Clock3 className="h-4 w-4 shrink-0" />Ada {eligibleTreatments.length} permintaan Dokter yang belum dibuatkan order lab.</p>
      )}
    </div>
  );
};
