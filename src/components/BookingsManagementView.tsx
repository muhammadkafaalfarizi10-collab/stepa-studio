import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CalendarPlus,
  Check,
  Download,
  MessageCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Booking, BookingStatus, StudioSettings } from '../types/studio';
import {
  TIME_SLOTS,
  buildBookingsCsv,
  calculateTimeEnd,
  downloadTextFile,
  filterBookings,
  formatDateIndo,
  formatDateKey,
  formatDateShortIndo,
  formatRupiah,
  getBookedSlotsForDate,
  getPaymentMethodLabel,
  getPaymentStatusLabel,
  getStatusLabel,
  isStudioClosedOnDate,
  normalizePhoneToWa,
} from '../utils/bookingLogic';

import { buildSafeWhatsAppUrl } from '../utils/urlSafety';

interface BookingsManagementViewProps {
  bookings: Booking[];
  settings: StudioSettings;
  onUpdateStatus: (bookingId: string, status: BookingStatus) => void;
  onMarkPaid: (bookingId: string) => void;
  onMarkDpPaid: (bookingId: string) => void;
  onRescheduleBooking: (bookingId: string, date: string, timeSlot: string) => void;
  onDeleteBooking: (bookingId: string) => void;
  onStartNewBooking: () => void;
}

type FilterTab = BookingStatus | 'all' | 'today';

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'today', label: 'Hari Ini' },
  { id: 'pending', label: 'Menunggu' },
  { id: 'confirmed', label: 'Dikonfirmasi' },
  { id: 'completed', label: 'Selesai' },
  { id: 'cancelled', label: 'Dibatalkan' },
];

export function BookingsManagementView({
  bookings,
  settings,
  onUpdateStatus,
  onMarkPaid,
  onMarkDpPaid,
  onRescheduleBooking,
  onDeleteBooking,
  onStartNewBooking,
}: BookingsManagementViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [rescheduleMode, setRescheduleMode] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newSlot, setNewSlot] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const todayKey = useMemo(() => formatDateKey(new Date()), []);

  const filtered = useMemo(() => {
    const base = filterBookings(bookings, {
      query: searchQuery,
      status: statusFilter === 'today' ? 'all' : statusFilter,
    });
    const scoped =
      statusFilter === 'today'
        ? base.filter((b) => b.date === todayKey && b.status !== 'cancelled')
        : base;
    return scoped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [bookings, searchQuery, statusFilter, todayKey]);

  const selectedBooking = selectedId
    ? bookings.find((b) => b.id === selectedId) ?? null
    : null;

  const openDetail = (booking: Booking) => {
    setSelectedId(booking.id);
    setRescheduleMode(false);
    setNewDate(booking.date);
    setNewSlot(booking.timeSlot);
    setRescheduleError('');
    setConfirmDeleteId(null);
  };

  const handleExportCsv = () => {
    const csv = '\uFEFF' + buildBookingsCsv(filtered);
    downloadTextFile(
      `stepa-studio-booking-${formatDateKey(new Date())}.csv`,
      csv,
      'text/csv;charset=utf-8;',
    );
  };

  const handleSaveReschedule = () => {
    if (!selectedBooking) return;
    if (!newDate || !newSlot) {
      setRescheduleError('Pilih tanggal dan jam baru terlebih dahulu.');
      return;
    }
    if (isStudioClosedOnDate(newDate, settings.operatingHours)) {
      setRescheduleError('Tanggal tersebut merupakan hari libur studio.');
      return;
    }
    const blocked = getBookedSlotsForDate(bookings, newDate, selectedBooking.id);
    if (blocked.includes(newSlot)) {
      setRescheduleError('Slot jam tersebut sudah terisi booking lain.');
      return;
    }
    onRescheduleBooking(selectedBooking.id, newDate, newSlot);
    setRescheduleMode(false);
    setRescheduleError('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Kelola Booking
          </h1>
          <p className="text-sm text-[#6B7280]">
            Cari, saring, ubah jadwal, kirim pengingat WhatsApp, dan ekspor laporan reservasi Stepa Studio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#111827] text-xs sm:text-sm font-medium whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            onClick={onStartNewBooking}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Catat Booking</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#ECEEF0] rounded-lg overflow-x-auto max-w-full">
          {FILTER_TABS.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, kode, layanan..."
            aria-label="Cari pemesanan"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
          />
        </div>
      </div>

      {/* Table (Desktop) & Clean Rows (Mobile) */}
      <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#111827]">
              Tidak ada pemesanan yang cocok
            </p>
            <p className="text-xs text-[#6B7280]">
              Coba ubah kata kunci pencarian atau pilih filter status lainnya.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#6B7280]">
                  <tr>
                    <th className="py-3 px-5">Kode</th>
                    <th className="py-3 px-5">Pelanggan</th>
                    <th className="py-3 px-5">Layanan</th>
                    <th className="py-3 px-5">Jadwal</th>
                    <th className="py-3 px-5 text-right">Total</th>
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {filtered.map((booking) => (
                    <tr key={booking.id} className="hover:bg-[#FAFAFA] transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs text-[#374151] tabular-nums whitespace-nowrap">
                        {booking.code}
                      </td>
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-[#111827]">{booking.customerName}</p>
                        <p className="text-xs text-[#6B7280] tabular-nums">{booking.customerPhone}</p>
                      </td>
                      <td className="py-3.5 px-5 text-[#374151]">{booking.serviceName}</td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <p className="text-[#111827]">{formatDateShortIndo(booking.date)}</p>
                        <p className="font-mono text-xs text-[#6B7280] tabular-nums">
                          {booking.timeSlot}–{calculateTimeEnd(booking.timeSlot, booking.durationHours)}
                        </p>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <p className="font-mono font-semibold text-[#111827] tabular-nums">
                          {formatRupiah(booking.totalPrice)}
                        </p>
                        <p
                          className={`text-xs ${
                            booking.paymentStatus === 'paid'
                              ? 'text-[#0F766E]'
                              : booking.paymentStatus === 'dp_paid'
                              ? 'text-[#B45309]'
                              : 'text-[#6B7280]'
                          }`}
                        >
                          {getPaymentStatusLabel(booking.paymentStatus, settings.dpPercent)}
                        </p>
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            booking.status === 'confirmed'
                              ? 'text-[#0F766E]'
                              : booking.status === 'completed'
                              ? 'text-[#0F5132]'
                              : booking.status === 'pending'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {getStatusLabel(booking.status)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetail(booking)}
                          className="text-xs font-medium text-[#0F5132] hover:text-[#0B3D26] px-2.5 py-1.5 rounded-md hover:bg-[#ECFDF5] transition-colors"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-[#F3F4F6]">
              {filtered.map((booking) => (
                <button
                  key={booking.id}
                  type="button"
                  onClick={() => openDetail(booking)}
                  className="w-full text-left p-4 space-y-2 hover:bg-[#FAFAFA] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[#111827]">
                      {booking.customerName}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        booking.status === 'confirmed'
                          ? 'text-[#0F766E]'
                          : booking.status === 'completed'
                          ? 'text-[#0F5132]'
                          : booking.status === 'pending'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      {getStatusLabel(booking.status)}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B7280]">
                    {booking.serviceName} · {formatDateShortIndo(booking.date)} · {booking.timeSlot}
                  </p>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="font-mono text-[#6B7280]">{booking.code}</span>
                    <span className="font-mono font-semibold text-[#111827] tabular-nums">
                      {formatRupiah(booking.totalPrice)} ({getPaymentStatusLabel(booking.paymentStatus, settings.dpPercent)})
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Booking Detail Modal */}
      {selectedBooking ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#111827]/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail pemesanan ${selectedBooking.code}`}
          onClick={() => setSelectedId(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E7EB] p-6 space-y-5 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5E7EB]">
              <div>
                <p className="font-mono text-xs text-[#6B7280]">{selectedBooking.code}</p>
                <h2 className="font-display text-lg font-bold text-[#111827] mt-0.5">
                  {selectedBooking.customerName}
                </h2>
                <p className="text-xs text-[#4B5563]">
                  {selectedBooking.customerPhone}
                  {selectedBooking.customerEmail ? ` · ${selectedBooking.customerEmail}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Tutup detail"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!rescheduleMode ? (
              <>
                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B7280]">Layanan</dt>
                    <dd className="font-medium text-[#111827] text-right">
                      {selectedBooking.serviceName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B7280]">Tanggal & Jam</dt>
                    <dd className="font-medium text-[#111827] text-right tabular-nums">
                      {formatDateIndo(selectedBooking.date)} · {selectedBooking.timeSlot}–
                      {calculateTimeEnd(selectedBooking.timeSlot, selectedBooking.durationHours)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B7280]">Jumlah Peserta</dt>
                    <dd className="text-[#111827] tabular-nums">{selectedBooking.guests} orang</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B7280]">Status Booking</dt>
                    <dd className="font-semibold text-[#111827]">
                      {getStatusLabel(selectedBooking.status)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B7280]">Metode & Pembayaran</dt>
                    <dd className="font-medium text-[#111827] text-right">
                      {getPaymentMethodLabel(selectedBooking.paymentMethod)} ·{' '}
                      {getPaymentStatusLabel(selectedBooking.paymentStatus, settings.dpPercent)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 pt-2 border-t border-[#F3F4F6]">
                    <dt className="text-[#6B7280]">Total Tagihan</dt>
                    <dd className="font-mono font-bold text-[#111827] tabular-nums">
                      {formatRupiah(selectedBooking.totalPrice)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B7280]">Sudah Dibayar</dt>
                    <dd className="font-mono font-semibold text-[#0F5132] tabular-nums">
                      {formatRupiah(selectedBooking.paidAmount)}
                    </dd>
                  </div>
                </dl>

                {selectedBooking.notes ? (
                  <div className="p-3.5 rounded-lg bg-[#F8F9FA] text-xs text-[#4B5563] leading-relaxed">
                    <span className="font-semibold text-[#111827] block mb-1">Catatan Pelanggan</span>
                    {selectedBooking.notes}
                  </div>
                ) : null}

                {/* Quick WhatsApp Reminder & Reschedule row */}
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildSafeWhatsAppUrl(
                      normalizePhoneToWa(selectedBooking.customerPhone),
                      `Halo Kak ${selectedBooking.customerName}, mengingatkan jadwal foto Anda di ${settings.name} (${selectedBooking.code}) untuk ${selectedBooking.serviceName} pada ${formatDateIndo(selectedBooking.date, true)} pukul ${selectedBooking.timeSlot} WIB. Lokasi: ${settings.address}`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#111827]"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#0F5132]" />
                    <span>Pengingat WhatsApp</span>
                  </a>

                  {selectedBooking.status !== 'cancelled' && selectedBooking.status !== 'completed' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNewDate(selectedBooking.date);
                        setNewSlot(selectedBooking.timeSlot);
                        setRescheduleError('');
                        setRescheduleMode(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#111827]"
                    >
                      <CalendarClock className="w-3.5 h-3.5 text-[#0F5132]" />
                      <span>Ubah Jadwal</span>
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E7EB]">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedBooking.paymentStatus === 'unpaid' &&
                    selectedBooking.status !== 'cancelled' ? (
                      <button
                        type="button"
                        onClick={() => onMarkDpPaid(selectedBooking.id)}
                        className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#111827] text-xs font-medium cursor-pointer"
                      >
                        Terima DP ({settings.dpPercent}%)
                      </button>
                    ) : null}

                    {selectedBooking.paymentStatus !== 'paid' &&
                    selectedBooking.status !== 'cancelled' ? (
                      <button
                        type="button"
                        onClick={() => onMarkPaid(selectedBooking.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs font-medium cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Lunasi Pembayaran</span>
                      </button>
                    ) : null}

                    {selectedBooking.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(selectedBooking.id, 'confirmed')}
                        className="px-4 py-2 rounded-lg border border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5] text-xs font-medium"
                      >
                        Konfirmasi Jadwal
                      </button>
                    ) : null}

                    {selectedBooking.status === 'confirmed' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(selectedBooking.id, 'completed')}
                        className="px-4 py-2 rounded-lg border border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5] text-xs font-medium"
                      >
                        Tandai Selesai
                      </button>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    {selectedBooking.status !== 'cancelled' &&
                    selectedBooking.status !== 'completed' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(selectedBooking.id, 'cancelled')}
                        className="px-3 py-2 rounded-lg border border-[#E5E7EB] text-[#B91C1C] hover:bg-[#FEF2F2] text-xs font-medium"
                      >
                        Batalkan
                      </button>
                    ) : null}

                    {confirmDeleteId !== selectedBooking.id ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedBooking.id)}
                        aria-label="Hapus pemesanan"
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteBooking(selectedBooking.id);
                          setSelectedId(null);
                        }}
                        className="px-3 py-2 rounded-lg bg-[#B91C1C] text-white text-xs font-medium"
                      >
                        Yakin Hapus?
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <p className="text-sm font-semibold text-[#111827]">
                  Ubah Tanggal & Jam Sesi
                </p>
                <div className="space-y-3">
                  <div>
                    <label htmlFor="resch-date" className="block text-xs font-medium text-[#374151] mb-1">
                      Tanggal Baru
                    </label>
                    <input
                      id="resch-date"
                      type="date"
                      value={newDate}
                      onChange={(e) => {
                        setNewDate(e.target.value);
                        setRescheduleError('');
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm"
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-[#374151] mb-1.5">
                      Jam Mulai
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {TIME_SLOTS.map((slot) => {
                        const blocked = getBookedSlotsForDate(
                          bookings,
                          newDate,
                          selectedBooking.id,
                        ).includes(slot);
                        const active = newSlot === slot;
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={blocked}
                            onClick={() => setNewSlot(slot)}
                            className={`py-2 rounded-lg border text-xs font-mono font-medium ${
                              blocked
                                ? 'bg-[#F9FAFB] border-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed'
                                : active
                                ? 'bg-[#0F5132] border-[#0F5132] text-white'
                                : 'bg-white border-[#E5E7EB] text-[#111827] hover:border-[#0F5132]/50'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {rescheduleError ? (
                    <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                      {rescheduleError}
                    </p>
                  ) : null}
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                  <button
                    type="button"
                    onClick={() => setRescheduleMode(false)}
                    className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#374151]"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveReschedule}
                    className="px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-medium"
                  >
                    Simpan Jadwal Baru
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
