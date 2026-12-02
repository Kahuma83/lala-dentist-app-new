import React, { useMemo } from "react";
import { Download, Plus, RefreshCw } from "lucide-react";
import { Booking, BookingSource, BookingStatus, DentalDoctor } from "../types/domain";
import { getOperationalTimeString } from "../utils/dateUtils";
import { getBookingDoctorDisplayName } from "../utils/doctorNameUtils";
import { getPlannedTreatmentDurationMinutes, getPlannedTreatmentSummary } from "../utils/plannedTreatmentUtils";
import {
  getBookedBookingCalendarTimeSlots,
  getBookingCalendarSlotKey
} from "../utils/bookingCalendarGrid";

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
  const allBookings = useMemo(
    () => dates.flatMap((date) => bookingsByDate.get(date) || []),
    [dates, bookingsByDate]
  );
  const timeSlots = useMemo(
    () => getBookedBookingCalendarTimeSlots(
      allBookings.map((booking) => getOperationalTimeString(booking.bookingDateTime))
    ),
    [allBookings]
  );
  const bookingsBySlot = useMemo(() => {
    const result = new Map<string, Booking[]>();
    dates.forEach((date) => {
      (bookingsByDate.get(date) || []).forEach((booking) => {
        const time = getBookingCalendarSlotKey(getOperationalTimeString(booking.bookingDateTime));
        if (!time) return;
        const key = `${date}:${time}`;
        result.set(key, [...(result.get(key) || []), booking]);
      });
    });
    return result;
  }, [dates, bookingsByDate]);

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
      aria-label="Kalender jadwal dengan interval 15 menit"
    >
      <table className="w-full min-w-[1320px] table-fixed border-collapse text-xs">
        <colgroup>
          <col className="w-16" />
          {dates.map((date) => <col key={date} />)}
        </colgroup>
        <thead className="sticky top-0 z-30">
          <tr>
            <th className="sticky left-0 top-0 z-40 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Waktu
            </th>
            {dates.map((date) => {
              const dayBookings = bookingsByDate.get(date) || [];
              const isToday = date === today;
              return (
                <th key={date} className="border-b border-r border-slate-200 p-1.5 text-left">
                  <div
                    className={`rounded-lg px-2 py-2 text-white ${isToday ? "ring-2 ring-emerald-300" : ""}`}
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
                          aria-label={`Unduh agenda PDF ${formatCalendarDate(date, { weekday: "long", day: "numeric", month: "long" })}`}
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
                          aria-label={`Tambah jadwal ${formatCalendarDate(date, { weekday: "long", day: "numeric", month: "long" })}`}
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
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {timeSlots.length === 0 ? (
            <tr>
              <td colSpan={dates.length + 1} className="px-4 py-8 text-center text-xs text-slate-500">
                Tidak ada jadwal booking pada minggu ini.
              </td>
            </tr>
          ) : timeSlots.map((time) => {
            const isHourMark = time.endsWith(":00");
            return (
              <tr key={time}>
                <th
                  scope="row"
                  className={`sticky left-0 z-10 border-r bg-slate-50 px-2 py-1 text-left align-top font-mono text-[10px] font-semibold text-slate-600 ${
                    isHourMark ? "border-b border-slate-300" : "border-b border-slate-100"
                  }`}
                >
                  {time}
                </th>
                {dates.map((date) => {
                  const slotBookings = bookingsBySlot.get(`${date}:${time}`) || [];
                  return (
                    <td
                      key={`${date}:${time}`}
                      className={`h-9 border-r px-0.5 py-0.5 align-top ${
                        isHourMark ? "border-b border-slate-300" : "border-b border-slate-100"
                      }`}
                    >
                      <div className="space-y-0.5">
                        {slotBookings.map((booking) => {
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
                          const treatmentSummary = getPlannedTreatmentSummary(booking.plannedTreatments || []);
                          return (
                            <button
                              key={booking.id}
                              type="button"
                              onClick={() => onSelectBooking(booking)}
                              title={`${timeLabel} WIB · ${patientName} · ${doctorName} · ${duration} menit${treatmentSummary ? ` · ${treatmentSummary}` : ""} · ${sourceLabel} · ${booking.branchNameSnapshot || ""}`}
                              className={`block w-full min-w-0 rounded border px-1.5 py-1 text-left leading-tight ${bookingStyle(booking)} hover:brightness-[0.98]`}
                            >
                              <span className="flex min-w-0 items-center justify-between gap-1">
                                <span className="truncate text-[10px] font-bold">{patientName}</span>
                                <span className="shrink-0 text-[9px] font-semibold">{duration}m</span>
                              </span>
                              <span className="mt-0.5 block truncate text-[9px] opacity-80">
                                {timeLabel} · {doctorName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sticky left-0 border-t border-slate-200 bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
        Hanya waktu mulai yang memiliki booking ditampilkan; baris waktu berinterval 15 menit. Durasi janji mengikuti rencana tindakan; tanpa rencana, durasi default 30 menit.
      </p>
    </div>
  );
};
