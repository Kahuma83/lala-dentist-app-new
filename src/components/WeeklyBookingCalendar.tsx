import React from "react";
import { ClipboardList, Clock, Download, Plus, RefreshCw, Stethoscope } from "lucide-react";
import { Booking, BookingSource, BookingStatus, DentalDoctor } from "../types/domain";
import { getOperationalTimeString } from "../utils/dateUtils";
import { getBookingDoctorDisplayName } from "../utils/doctorNameUtils";
import { getPlannedTreatmentDurationMinutes, getPlannedTreatmentSummary } from "../utils/plannedTreatmentUtils";

interface WeeklyBookingCalendarProps {
  dates: string[];
  bookingsByDate: Map<string, Booking[]>;
  doctors: DentalDoctor[];
  today: string;
  completedBookingIds: Set<string>;
  checkedInBookingIds: Set<string>;
  agendaPdfDate: string | null;
  onSelectBooking: (booking: Booking) => void;
  onDownloadAgenda: (date: string) => void;
  onAddBooking: (date: string) => void;
}

const formatCalendarDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("id-ID", { ...options, timeZone: "UTC" })
    .format(new Date(`${date}T12:00:00Z`));

export const WeeklyBookingCalendar: React.FC<WeeklyBookingCalendarProps> = ({
  dates,
  bookingsByDate,
  doctors,
  today,
  completedBookingIds,
  checkedInBookingIds,
  agendaPdfDate,
  onSelectBooking,
  onDownloadAgenda,
  onAddBooking
}) => {
  const bookingStyle = (booking: Booking) => {
    const isCompleted = booking.status === BookingStatus.COMPLETED || completedBookingIds.has(booking.id);
    const isCheckedIn = checkedInBookingIds.has(booking.id);
    if (booking.status === BookingStatus.CANCELLED) return "border-rose-200 bg-rose-50 text-rose-800";
    if (booking.status === BookingStatus.RESCHEDULED) return "border-slate-200 bg-slate-100 text-slate-600";
    if (isCompleted) return "border-emerald-200 bg-emerald-50 text-emerald-800";
    if (isCheckedIn) return "border-violet-200 bg-violet-50 text-violet-800";
    if (booking.status === BookingStatus.CONFIRMED) return "border-sky-200 bg-sky-50 text-sky-800";
    return "border-amber-200 bg-amber-50 text-amber-900";
  };

  return (
    <div
      className="max-h-[620px] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm"
      id="patient-week-calendar"
      aria-label="Agenda booking mingguan per tanggal"
    >
      <div className="grid min-w-[1120px] grid-cols-7 items-start gap-2 p-2">
        {dates.map((date) => {
          const dayBookings = bookingsByDate.get(date) || [];
          const isToday = date === today;
          const dateLabel = formatCalendarDate(date, { weekday: "long", day: "numeric", month: "short" });
          return (
            <section
              key={date}
              aria-label={`Agenda ${dateLabel}`}
              className="min-w-0"
            >
              <div
                className={`sticky top-0 z-20 rounded-lg px-2 py-2 text-white shadow-sm ${isToday ? "ring-2 ring-emerald-300" : ""}`}
                style={{
                  backgroundImage: "linear-gradient(90deg, #916b1c 0%, #ebd4a8 42%, #916b1c 100%)"
                }}
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold leading-tight">
                      {formatCalendarDate(date, { weekday: "long" })}
                    </div>
                    <div className="text-[10px] font-semibold text-white/90">
                      {formatCalendarDate(date, { day: "numeric", month: "short" })}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => onDownloadAgenda(date)}
                      disabled={agendaPdfDate !== null}
                      aria-label={`Unduh agenda PDF ${dateLabel}`}
                      title={agendaPdfDate === date ? "Menyiapkan PDF..." : "Unduh agenda PDF"}
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-white/70 bg-white/85 text-[#76551a] disabled:opacity-70"
                    >
                      {agendaPdfDate === date
                        ? <RefreshCw className="h-3 w-3 animate-spin" />
                        : <Download className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddBooking(date)}
                      aria-label={`Tambah jadwal ${dateLabel}`}
                      title="Tambah jadwal"
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-white/70 bg-white/85 text-[#76551a]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-1 text-[9px] font-bold text-white/95">
                  {dayBookings.length} jadwal
                </div>
              </div>
              <div className="mt-2 space-y-1.5">
                {dayBookings.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 px-2 py-3 text-center text-[10px] text-slate-400">
                    Tidak ada booking
                  </p>
                ) : dayBookings.map((booking) => {
                  const timeLabel = getOperationalTimeString(booking.bookingDateTime);
                  const duration = getPlannedTreatmentDurationMinutes(booking.plannedTreatments || [], 30);
                  const patientName = booking.patientNameSnapshot || "Pasien";
                  const doctorName = getBookingDoctorDisplayName(booking, doctors);
                  const source = booking.source || booking.channel;
                  const sourceLabel = source === BookingSource.PATIENT_PORTAL || source === BookingSource.ANDROID
                    ? "Online"
                    : source === BookingSource.WHATSAPP
                      ? "WhatsApp"
                      : source === BookingSource.WALK_IN
                        ? "Walk-In"
                        : "Meja resepsionis";
                  const treatmentSummary = getPlannedTreatmentSummary(
                    booking.plannedTreatments || [],
                    "Belum ada rencana tindakan"
                  );
                  return (
                    <button
                      key={booking.id}
                      type="button"
                      onClick={() => onSelectBooking(booking)}
                      title={`${timeLabel} WIB · ${patientName} · ${doctorName} · ${duration} menit${treatmentSummary ? ` · ${treatmentSummary}` : ""} · ${sourceLabel} · ${booking.branchNameSnapshot || ""}`}
                      className={`group block w-full min-w-0 rounded-xl border p-2.5 text-left leading-tight shadow-sm transition duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${bookingStyle(booking)}`}
                    >
                      <span className="flex min-w-0 items-center justify-between gap-1.5">
                        <span className="inline-flex min-w-0 items-center gap-1 rounded-md bg-white/75 px-1.5 py-1 font-mono text-[10px] font-extrabold">
                          <Clock className="h-3 w-3 shrink-0" />
                          {timeLabel}
                        </span>
                        <span className="shrink-0 rounded-full bg-white/75 px-1.5 py-1 text-[9px] font-bold">{duration} mnt</span>
                      </span>
                      <span className="mt-2 block truncate text-[11px] font-bold leading-snug">{patientName}</span>
                      <span
                        className="mt-1.5 flex min-w-0 items-start gap-1 text-[10px] leading-4"
                        title={treatmentSummary}
                      >
                        <ClipboardList className="mt-0.5 h-3 w-3 shrink-0 opacity-75" />
                        <span className="line-clamp-2 min-w-0 font-medium">{treatmentSummary}</span>
                      </span>
                      <span className="mt-1.5 flex min-w-0 items-center gap-1 truncate border-t border-current/10 pt-1.5 text-[9px] opacity-80">
                        <Stethoscope className="h-3 w-3 shrink-0" />
                        <span className="truncate">{doctorName}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <p className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
        Booking ditampilkan per tanggal dan diurutkan berdasarkan jam; slot kosong disembunyikan. Durasi mengikuti rencana tindakan, atau 30 menit jika tidak ada rencana.
      </p>
    </div>
  );
};
