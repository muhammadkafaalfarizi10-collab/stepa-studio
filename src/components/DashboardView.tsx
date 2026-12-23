import {
  ArrowRight,
  Bot,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  MessageSquare,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import type {
  Booking,
  BookingStatus,
  CustomerReview,
  NavView,
  StudioKpis,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { STUDIO_ASSETS, STUDIO_PROFILE } from '../data/seedData';
import {
  calculateTimeEnd,
  formatDateIndo,
  formatDateKey,
  formatDateShortIndo,
  formatDurationLabel,
  formatRupiah,
  getPaymentStatusLabel,
  getStatusLabel,
  normalizePhoneToWa,
} from '../utils/bookingLogic';
import { StudioImage } from './StudioImage';
import { buildSafeWhatsAppUrl, sanitizeExternalUrl } from '../utils/urlSafety';

interface DashboardViewProps {
  bookings: Booking[];
  reviews: CustomerReview[];
  services: StudioService[];
  settings: StudioSettings;
  kpis: StudioKpis;
  unreadChats: number;
  cloudBanner?: React.ReactNode;
  onNavigate: (view: NavView) => void;
  onStartBookingWithService: (serviceId: string) => void;
  onUpdateBookingStatus: (bookingId: string, status: BookingStatus) => void;
  onMarkBookingPaid: (bookingId: string) => void;
  onMarkBookingDpPaid: (bookingId: string) => void;
}

const WEEKLY_ACTIVITY = [
  { label: 'Sen', count: 4 },
  { label: 'Sel', count: 6 },
  { label: 'Rab', count: 5 },
  { label: 'Kam', count: 0 },
  { label: 'Jum', count: 7 },
  { label: 'Sab', count: 10 },
  { label: 'Min', count: 8 },
];

export function DashboardView({
  bookings,
  reviews,
  services,
  settings,
  kpis,
  unreadChats,
  cloudBanner,
  onNavigate,
  onStartBookingWithService,
  onUpdateBookingStatus,
  onMarkBookingPaid,
  onMarkBookingDpPaid,
}: DashboardViewProps) {
  const now = new Date();
  const todayKey = formatDateKey(now);
  const todayHours = settings.operatingHours.find((d) => d.dayIndex === now.getDay());

  const activeServices = services.filter((s) => s.active !== false);

  const actionQueue = bookings
    .filter(
      (b) =>
        b.status !== 'cancelled' &&
        (b.status === 'pending' || b.paymentStatus !== 'paid'),
    )
    .sort((a, b) => `${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`))
    .slice(0, 5);

  const pendingCount = bookings.filter((b) => b.status === 'pending').length;
  const unsettledCount = bookings.filter(
    (b) => b.status !== 'cancelled' && b.paymentStatus !== 'paid',
  ).length;
  const unansweredReviews = reviews.filter((r) => !r.reply).length;

  const upcomingBookings = bookings
    .filter((b) => b.status !== 'cancelled' && b.date >= todayKey)
    .sort((a, b) => `${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`))
    .slice(0, 5);

  const maxWeekly = Math.max(1, ...WEEKLY_ACTIVITY.map((d) => d.count));
  const latestReviews = reviews.slice(0, 2);

  return (
    <div className="space-y-8">
      {cloudBanner}
      {/* Owner Operational Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
        <div className="lg:col-span-8 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#6B7280]">
              Panel Owner · {settings.category} · {settings.policy} · {formatDateIndo(todayKey, true)}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] leading-[1.2] [text-wrap:balance]">
              Ringkasan Operasional {settings.name}
            </h1>
            <p className="text-sm text-[#4B5563] leading-relaxed max-w-2xl">
              Hari ini ada{' '}
              <span className="font-semibold text-[#111827] tabular-nums">
                {kpis.upcomingTodayCount} sesi terjadwal
              </span>
              ,{' '}
              <span className="font-semibold text-[#111827] tabular-nums">
                {pendingCount} menunggu konfirmasi
              </span>
              , dan{' '}
              <span className="font-semibold text-[#111827] tabular-nums">
                {unsettledCount} tagihan belum lunas
              </span>
              . Kontak studio:{' '}
              <a
                href={buildSafeWhatsAppUrl(settings.whatsappNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#0F5132] hover:underline whitespace-nowrap"
              >
                WA {settings.whatsappDisplay}
              </a>{' '}
              ·{' '}
              <a
                href={sanitizeExternalUrl(settings.instagramUrl, STUDIO_PROFILE.instagramUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#0F5132] hover:underline whitespace-nowrap"
              >
                IG {settings.instagramHandle}
              </a>{' '}
              ·{' '}
              <a
                href={sanitizeExternalUrl(settings.tiktokUrl, STUDIO_PROFILE.tiktokUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#0F5132] hover:underline whitespace-nowrap"
              >
                TikTok {settings.tiktokHandle}
              </a>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigate('book')}
              className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] focus-visible:ring-offset-2"
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <span>Catat Booking</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#111827] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Kelola Jadwal</span>
              <ArrowRight className="w-4 h-4 shrink-0 text-[#6B7280]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] hover:bg-[#ECEEF0] text-[#374151] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="w-4 h-4 shrink-0 text-[#0F5132]" />
              <span>Asisten AI</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 relative min-h-[200px] lg:min-h-0 bg-[#ECEEF0]">
          <StudioImage
            src={STUDIO_ASSETS.heroStudio}
            alt="Interior utama Stepa Studio"
            fallbackTitle="Stepa Studio"
            className="w-full h-full object-cover lg:absolute lg:inset-0"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 text-white">
            <p className="text-xs font-medium text-white/90">{settings.cityShort}</p>
            <p className="text-xs text-white/75 truncate">{settings.address}</p>
          </div>
        </div>
      </section>

      {/* Full-width 4-Column Owner KPI Row */}
      <section aria-label="Ringkasan kinerja studio" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 sm:p-5 space-y-1">
          <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] truncate">Pendapatan Masuk</p>
          <p className="font-mono text-base sm:text-xl lg:text-2xl font-semibold text-[#111827] tabular-nums tracking-tight whitespace-nowrap">
            {formatRupiah(kpis.totalRevenue)}
          </p>
          <p className="text-[11px] sm:text-xs text-[#6B7280] tabular-nums truncate">
            Piutang {formatRupiah(kpis.pendingRevenue)}
          </p>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 sm:p-5 space-y-1">
          <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] truncate">Jadwal Aktif</p>
          <p className="font-mono text-base sm:text-xl lg:text-2xl font-semibold text-[#111827] tabular-nums tracking-tight">
            {kpis.activeBookings}
          </p>
          <p className="text-[11px] sm:text-xs text-[#6B7280] tabular-nums truncate">
            {kpis.upcomingTodayCount} sesi hari ini
          </p>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 sm:p-5 space-y-1">
          <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] truncate">Sesi Selesai</p>
          <p className="font-mono text-base sm:text-xl lg:text-2xl font-semibold text-[#111827] tabular-nums tracking-tight">
            {kpis.completedCount}
          </p>
          <p className="text-[11px] sm:text-xs text-[#6B7280] tabular-nums truncate">
            Total {kpis.totalBookings} reservasi
          </p>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 sm:p-5 space-y-1">
          <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] truncate">Rating Google Maps</p>
          <p className="font-mono text-base sm:text-xl lg:text-2xl font-semibold text-[#111827] tabular-nums tracking-tight flex items-center gap-1.5">
            <span>{STUDIO_PROFILE.mapsRating.toFixed(1).replace('.', ',')}</span>
            <Star className="w-4 h-4 fill-[#D97706] text-[#D97706]" />
          </p>
          <p className="text-[11px] sm:text-xs text-[#6B7280] tabular-nums truncate">
            {STUDIO_PROFILE.mapsReviewCount} ulasan Maps · {kpis.totalReviews} tercatat
          </p>
        </div>
      </section>

      {/* Main Operational Split: Action Queue & Upcoming Schedule + Studio Status & Reviews */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Actionable Owner Queue */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#111827]">
                  Perlu Tindak Lanjut Owner
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Booking menunggu konfirmasi atau belum melunasi pembayaran
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="text-xs font-medium text-[#0F5132] hover:text-[#0B3D26] whitespace-nowrap cursor-pointer"
              >
                Semua tagihan
              </button>
            </div>

            {unreadChats > 0 ? (
              <div className="px-5 sm:px-6 py-3 bg-[#ECFDF5]/60 border-b border-[#E5E7EB] flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs text-[#111827]">
                  <MessageSquare className="w-4 h-4 text-[#0F5132] shrink-0" />
                  <span>
                    <strong className="font-semibold tabular-nums">{unreadChats}</strong> pesan pelanggan belum dibalas di kotak obrolan
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('chat')}
                  className="text-xs font-semibold text-[#0F5132] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Buka Obrolan
                </button>
              </div>
            ) : null}

            {actionQueue.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-medium text-[#111827]">
                  Semua jadwal aktif sudah dikonfirmasi dan lunas
                </p>
                <p className="text-xs text-[#6B7280]">
                  Catat pemesanan baru jika ada klien masuk lewat WhatsApp atau datang langsung.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#F3F4F6]">
                {actionQueue.map((booking) => {
                  const remaining = Math.max(0, booking.totalPrice - booking.paidAmount);
                  const waHref = buildSafeWhatsAppUrl(
                    normalizePhoneToWa(booking.customerPhone),
                    `Halo Kak ${booking.customerName}, kami dari ${settings.name} ingin mengonfirmasi booking ${booking.code} (${booking.serviceName}) tanggal ${formatDateIndo(booking.date, true)} jam ${booking.timeSlot} WIB.`,
                  );

                  return (
                    <div
                      key={booking.id}
                      className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-sm text-[#111827]">
                            {booking.customerName}
                          </span>
                          <span className="text-[#D1D5DB]" aria-hidden="true">·</span>
                          <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                            {booking.code}
                          </span>
                        </div>
                        <p className="text-xs text-[#6B7280] tabular-nums">
                          {booking.serviceName} · {formatDateShortIndo(booking.date)} {booking.timeSlot} WIB ·{' '}
                          <span
                            className={`font-medium ${
                              booking.status === 'pending' ? 'text-[#B45309]' : 'text-[#0F766E]'
                            }`}
                          >
                            {getStatusLabel(booking.status)}
                          </span>{' '}
                          ·{' '}
                          <span className="font-mono text-[#111827] whitespace-nowrap">
                            Sisa {formatRupiah(remaining)}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {booking.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateBookingStatus(booking.id, 'confirmed')}
                            className="px-3 py-1.5 rounded-lg border border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Konfirmasi
                          </button>
                        ) : null}

                        {booking.paymentStatus === 'unpaid' ? (
                          <button
                            type="button"
                            onClick={() => onMarkBookingDpPaid(booking.id)}
                            className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#111827] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Terima DP
                          </button>
                        ) : null}

                        {booking.paymentStatus !== 'paid' ? (
                          <button
                            type="button"
                            onClick={() => onMarkBookingPaid(booking.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Lunasi</span>
                          </button>
                        ) : null}

                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Hubungi WhatsApp ${booking.customerName}`}
                          className="p-1.5 rounded-lg border border-[#E5E7EB] text-[#374151] hover:bg-[#F3F4F6] shrink-0"
                        >
                          <MessageCircle className="w-4 h-4 text-[#0F5132]" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming Schedule */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#111827]">
                  Jadwal Sesi Terdekat
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Sesi foto hari ini dan beberapa hari ke depan yang perlu disiapkan
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('bookings')}
                className="text-xs font-medium text-[#0F5132] hover:text-[#0B3D26] whitespace-nowrap cursor-pointer"
              >
                Lihat semua
              </button>
            </div>

            {upcomingBookings.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-[#4B5563]">
                  Belum ada jadwal mendatang yang tercatat.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('book')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-sm font-medium cursor-pointer"
                >
                  Catat Booking Pertama
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#F3F4F6]">
                {upcomingBookings.map((booking) => {
                  const isToday = booking.date === todayKey;
                  return (
                    <div
                      key={booking.id}
                      className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFA] transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-sm text-[#111827]">
                            {booking.customerName}
                          </span>
                          <span className="text-[#D1D5DB]" aria-hidden="true">·</span>
                          <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                            {booking.code}
                          </span>
                          {isToday ? (
                            <>
                              <span className="text-[#D1D5DB]" aria-hidden="true">·</span>
                              <span className="text-xs font-semibold text-[#0F5132]">Hari Ini</span>
                            </>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280]">
                          <span>{booking.serviceName}</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3.5 h-3.5" />
                            {formatDateShortIndo(booking.date)}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3.5 h-3.5" />
                            {booking.timeSlot}–{calculateTimeEnd(booking.timeSlot, booking.durationHours)}
                          </span>
                        </div>
                      </div>

                      <div className="flex sm:flex-col sm:items-end justify-between items-center gap-1.5 shrink-0">
                        <span className="font-mono text-sm font-semibold text-[#111827] tabular-nums">
                          {formatRupiah(booking.totalPrice)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-medium ${
                              booking.status === 'confirmed'
                                ? 'text-[#0F766E]'
                                : booking.status === 'pending'
                                ? 'text-[#B45309]'
                                : 'text-[#4B5563]'
                            }`}
                          >
                            {getStatusLabel(booking.status)} · {getPaymentStatusLabel(booking.paymentStatus, settings.dpPercent)}
                          </span>
                          {isToday && booking.status === 'confirmed' ? (
                            <button
                              type="button"
                              onClick={() => onUpdateBookingStatus(booking.id, 'completed')}
                              className="px-2.5 py-1 rounded-md border border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5] text-[11px] font-medium whitespace-nowrap cursor-pointer"
                            >
                              Selesai
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Today's Operational Status & Location */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#0F5132]/10 text-[#0F5132] flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5" />
                </span>
                <div className="space-y-1">
                  <h2 className="font-display text-sm font-bold text-[#111827]">
                    Status Operasional Hari Ini
                  </h2>
                  <p className="text-xs font-medium text-[#111827]">
                    {todayHours?.isOpen
                      ? `Buka ${todayHours.openTime}–${todayHours.closeTime} WIB (${settings.policy})`
                      : 'Jadwal reguler hari ini: Libur'}
                  </p>
                  <p className="text-xs text-[#6B7280] leading-relaxed">{settings.address}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F3F4F6]">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F5132]" />
                <span>Atur Jam & Info</span>
              </button>
              <a
                href={sanitizeExternalUrl(settings.mapsUrl, STUDIO_PROFILE.mapsUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#374151] whitespace-nowrap"
              >
                <span>Buka Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
              </a>
            </div>
          </div>

          {/* Occupancy bar chart */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#111827]">
                  Okupansi Mingguan
                </h2>
                <p className="text-xs text-[#6B7280]">Pola keramaian sesi per hari</p>
              </div>
              <span className="font-mono text-sm font-semibold text-[#0F5132] tabular-nums">
                40 sesi
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-3">
              {WEEKLY_ACTIVITY.map((day) => {
                const heightPct = Math.round((day.count / maxWeekly) * 100);
                const isPeak = day.count === maxWeekly;
                return (
                  <div key={day.label} className="flex flex-col items-center gap-2 h-full justify-end">
                    <span className="font-mono text-[11px] text-[#6B7280] tabular-nums">
                      {day.count === 0 ? 'Libur' : day.count}
                    </span>
                    <div className="w-full max-w-[28px] bg-[#F3F4F6] rounded-t-md overflow-hidden flex items-end h-20">
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          isPeak ? 'bg-[#0F5132]' : 'bg-[#0F5132]/35'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-xs text-[#4B5563] font-medium">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Reviews Preview */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#111827]">
                  Ulasan Terbaru
                </h2>
                {unansweredReviews > 0 ? (
                  <p className="text-xs text-[#B45309] tabular-nums">
                    {unansweredReviews} ulasan belum dibalas
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reviews')}
                className="text-xs font-medium text-[#0F5132] hover:text-[#0B3D26] whitespace-nowrap cursor-pointer"
              >
                Kelola ulasan
              </button>
            </div>
            <div className="divide-y divide-[#F3F4F6]">
              {latestReviews.map((review) => (
                <article key={review.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#111827]">
                      {review.customerName}
                    </span>
                    <span className="font-mono text-xs text-[#B45309] tabular-nums flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
                      {review.rating}.0
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563] leading-relaxed line-clamp-2">
                    "{review.comment}"
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    {review.source === 'Google Maps' ? 'Google Maps' : review.serviceName}
                    {review.reply ? ' · Sudah dibalas' : ' · Belum dibalas'}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Owner Service & Rate Snapshot */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#111827]">
              Paket & Tarif Aktif
            </h2>
            <p className="text-sm text-[#6B7280]">
              {activeServices.length} layanan aktif siap dicatat untuk pemesanan WhatsApp atau datang langsung.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1 text-sm font-medium text-[#0F5132] hover:text-[#0B3D26] whitespace-nowrap cursor-pointer"
          >
            <span>Atur harga</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeServices.map((service: StudioService) => (
            <div
              key={service.id}
              className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-[#ECEEF0]">
                <StudioImage
                  src={service.imageUrl}
                  alt={service.name}
                  fallbackTitle={service.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#6B7280]">
                    {service.category} · {formatDurationLabel(service.durationHours)} · {service.capacity}
                  </p>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-[15px] font-semibold text-[#111827] leading-snug">
                      {service.name}
                    </h3>
                    <span className="font-mono text-sm font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                      {formatRupiah(service.price)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#F3F4F6]">
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="text-xs font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap cursor-pointer"
                  >
                    Ubah Tarif
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartBookingWithService(service.id)}
                    className="text-xs font-semibold text-[#0F5132] hover:text-[#0B3D26] whitespace-nowrap cursor-pointer"
                  >
                    Catat Booking →
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
