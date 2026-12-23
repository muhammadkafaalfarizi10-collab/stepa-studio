import { useMemo, useState } from 'react';
import { Check, Download, FileText, MessageCircle, Printer, X } from 'lucide-react';
import type { Booking, StudioKpis, StudioSettings } from '../types/studio';
import {
  buildBookingsCsv,
  buildRevenueByMethod,
  downloadTextFile,
  formatDateIndo,
  formatDateKey,
  formatDateShortIndo,
  formatRupiah,
  getPaymentMethodLabel,
  getPaymentStatusLabel,
  normalizePhoneToWa,
} from '../utils/bookingLogic';

import { buildSafeWhatsAppUrl } from '../utils/urlSafety';

interface PaymentsViewProps {
  bookings: Booking[];
  kpis: StudioKpis;
  settings: StudioSettings;
  onMarkPaid: (bookingId: string) => void;
  onMarkDpPaid: (bookingId: string) => void;
}

type PaymentFilter = 'all' | 'unsettled' | 'paid';

export function PaymentsView({
  bookings,
  kpis,
  settings,
  onMarkPaid,
  onMarkDpPaid,
}: PaymentsViewProps) {
  const [invoiceBookingId, setInvoiceBookingId] = useState<string | null>(null);
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');

  const methodBreakdown = useMemo(() => buildRevenueByMethod(bookings), [bookings]);
  const maxMethodAmount = Math.max(
    1,
    ...methodBreakdown.map((item) => item.amount),
  );

  const activeTransactions = useMemo(
    () =>
      bookings
        .filter((b) => b.status !== 'cancelled')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [bookings],
  );

  const filteredTransactions = useMemo(() => {
    if (paymentFilter === 'unsettled') {
      return activeTransactions.filter((b) => b.paymentStatus !== 'paid');
    }
    if (paymentFilter === 'paid') {
      return activeTransactions.filter((b) => b.paymentStatus === 'paid');
    }
    return activeTransactions;
  }, [activeTransactions, paymentFilter]);

  const invoiceBooking = invoiceBookingId
    ? bookings.find((b) => b.id === invoiceBookingId) ?? null
    : null;

  const handleExportCsv = () => {
    const csv = '\uFEFF' + buildBookingsCsv(activeTransactions);
    downloadTextFile(
      `stepa-studio-transaksi-${formatDateKey(new Date())}.csv`,
      csv,
      'text/csv;charset=utf-8;',
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Pembayaran & Tagihan
          </h1>
          <p className="text-sm text-[#6B7280]">
            Pantau arus kas masuk, pelunasan DP, metode pembayaran populer, dan cetak struk transaksi.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#111827] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Ekspor Laporan CSV</span>
        </button>
      </div>

      {/* Summary Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-[#6B7280]">Total Diterima</p>
          <p className="font-mono text-2xl font-bold text-[#0F5132] tabular-nums">
            {formatRupiah(kpis.totalRevenue)}
          </p>
          <p className="text-xs text-[#6B7280]">Dari sesi lunas dan uang muka</p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-[#6B7280]">Menunggu Pelunasan</p>
          <p className="font-mono text-2xl font-bold text-[#B45309] tabular-nums">
            {formatRupiah(kpis.pendingRevenue)}
          </p>
          <p className="text-xs text-[#6B7280]">Sisa tagihan DP & bayar di studio</p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-[#6B7280]">Transaksi Aktif</p>
          <p className="font-mono text-2xl font-bold text-[#111827] tabular-nums">
            {activeTransactions.length}
          </p>
          <p className="text-xs text-[#6B7280]">Tidak termasuk pemesanan dibatalkan</p>
        </div>
      </section>

      {/* Revenue by Method Breakdown */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#111827]">
            Distribusi Metode Pembayaran
          </h2>
          <p className="text-xs text-[#6B7280]">Total dana yang sudah masuk berdasarkan kanal</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {methodBreakdown.map((item) => {
            const pct = Math.round((item.amount / maxMethodAmount) * 100);
            return (
              <div key={item.method} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-[#111827]">
                    {item.label}{' '}
                    <span className="text-xs text-[#6B7280] font-normal">
                      ({item.count} transaksi)
                    </span>
                  </span>
                  <span className="font-mono font-semibold text-[#111827] tabular-nums">
                    {formatRupiah(item.amount)}
                  </span>
                </div>
                <div className="h-2 w-full bg-[#F3F4F6] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F5132] rounded-full transition-all"
                    style={{ width: `${item.amount > 0 ? Math.max(6, pct) : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Transaction Ledger */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-[#111827]">
            Riwayat Transaksi
          </h2>

          <div className="flex items-center gap-1 p-1 bg-[#ECEEF0] rounded-lg w-fit">
            {[
              { id: 'all' as const, label: 'Semua' },
              { id: 'unsettled' as const, label: 'Belum Lunas' },
              { id: 'paid' as const, label: 'Lunas' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPaymentFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  paymentFilter === tab.id
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6B7280]">
            Tidak ada transaksi pada kategori ini.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#6B7280]">
                  <tr>
                    <th className="py-3 px-5">Kode</th>
                    <th className="py-3 px-5">Pelanggan</th>
                    <th className="py-3 px-5">Metode</th>
                    <th className="py-3 px-5">Tanggal Sesi</th>
                    <th className="py-3 px-5 text-right">Dibayar</th>
                    <th className="py-3 px-5 text-right">Total</th>
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {filteredTransactions.map((booking) => (
                <tr key={booking.id} className="hover:bg-[#FAFAFA]">
                  <td className="py-3.5 px-5 font-mono text-xs text-[#374151]">
                    {booking.code}
                  </td>
                  <td className="py-3.5 px-5">
                    <p className="font-medium text-[#111827]">{booking.customerName}</p>
                    <p className="text-xs text-[#6B7280]">{booking.serviceName}</p>
                  </td>
                  <td className="py-3.5 px-5 text-[#374151]">
                    {getPaymentMethodLabel(booking.paymentMethod)}
                  </td>
                  <td className="py-3.5 px-5 text-[#374151] tabular-nums">
                    {formatDateShortIndo(booking.date)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono text-[#0F5132] font-medium tabular-nums">
                    {formatRupiah(booking.paidAmount)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono text-[#111827] font-semibold tabular-nums">
                    {formatRupiah(booking.totalPrice)}
                  </td>
                  <td className="py-3.5 px-5">
                    <span
                      className={`text-xs font-semibold ${
                        booking.paymentStatus === 'paid'
                          ? 'text-[#0F5132]'
                          : booking.paymentStatus === 'dp_paid'
                          ? 'text-[#B45309]'
                          : 'text-[#6B7280]'
                      }`}
                    >
                      {getPaymentStatusLabel(booking.paymentStatus, settings.dpPercent)}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2.5">
                    {booking.paymentStatus === 'unpaid' ? (
                      <button
                        type="button"
                        onClick={() => onMarkDpPaid(booking.id)}
                        className="text-xs font-medium text-[#374151] hover:underline cursor-pointer"
                      >
                        Terima DP
                      </button>
                    ) : null}
                    {booking.paymentStatus !== 'paid' ? (
                      <button
                        type="button"
                        onClick={() => onMarkPaid(booking.id)}
                        className="text-xs font-medium text-[#0F5132] hover:underline cursor-pointer"
                      >
                        Lunasi
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setInvoiceBookingId(booking.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#374151] hover:text-[#111827] cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Struk</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile rows */}
        <div className="md:hidden divide-y divide-[#F3F4F6]">
          {filteredTransactions.map((booking) => (
            <div key={booking.id} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-sm text-[#111827]">
                  {booking.customerName}
                </p>
                <span
                  className={`text-xs font-semibold ${
                    booking.paymentStatus === 'paid'
                      ? 'text-[#0F5132]'
                      : booking.paymentStatus === 'dp_paid'
                      ? 'text-[#B45309]'
                      : 'text-[#6B7280]'
                  }`}
                >
                  {getPaymentStatusLabel(booking.paymentStatus, settings.dpPercent)}
                </span>
              </div>
              <p className="text-xs text-[#6B7280]">
                {booking.code} · {getPaymentMethodLabel(booking.paymentMethod)}
              </p>
              <div className="flex items-center justify-between pt-1">
                <span className="font-mono text-sm font-semibold text-[#111827] tabular-nums">
                  {formatRupiah(booking.paidAmount)} / {formatRupiah(booking.totalPrice)}
                </span>
                <div className="flex items-center gap-3">
                  {booking.paymentStatus === 'unpaid' ? (
                    <button
                      type="button"
                      onClick={() => onMarkDpPaid(booking.id)}
                      className="text-xs font-medium text-[#374151] cursor-pointer"
                    >
                      Terima DP
                    </button>
                  ) : null}
                  {booking.paymentStatus !== 'paid' ? (
                    <button
                      type="button"
                      onClick={() => onMarkPaid(booking.id)}
                      className="text-xs font-semibold text-[#0F5132] cursor-pointer"
                    >
                      Lunasi
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setInvoiceBookingId(booking.id)}
                    className="text-xs font-medium text-[#374151] cursor-pointer"
                  >
                    Struk
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
          </>
        )}
      </section>

      {/* Invoice Modal */}
      {invoiceBooking ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Struk pembayaran ${invoiceBooking.code}`}
          onClick={() => setInvoiceBookingId(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-4 border-b border-[#E5E7EB]">
              <div>
                <p className="font-display text-lg font-bold text-[#111827]">{settings.name}</p>
                <p className="text-[11px] text-[#6B7280] max-w-[260px] leading-snug">{settings.address}</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  WA: {settings.whatsappDisplay} · IG: {settings.instagramHandle} · TikTok: {settings.tiktokHandle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceBookingId(null)}
                aria-label="Tutup struk"
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] no-print"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Nomor Struk</span>
                <span className="font-mono font-medium text-[#111827]">{invoiceBooking.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Pelanggan</span>
                <span className="font-medium text-[#111827]">{invoiceBooking.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Layanan</span>
                <span className="text-[#111827]">{invoiceBooking.serviceName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Tanggal Sesi</span>
                <span className="text-[#111827]">{formatDateIndo(invoiceBooking.date)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Metode</span>
                <span className="text-[#111827]">
                  {getPaymentMethodLabel(invoiceBooking.paymentMethod)}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-dashed border-[#D1D5DB] space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Total Tagihan</span>
                <span className="font-mono font-semibold text-[#111827] tabular-nums">
                  {formatRupiah(invoiceBooking.totalPrice)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Telah Dibayar</span>
                <span className="font-mono font-semibold text-[#0F5132] tabular-nums">
                  {formatRupiah(invoiceBooking.paidAmount)}
                </span>
              </div>
              <div className="flex justify-between font-bold pt-1">
                <span className="text-[#111827]">Sisa</span>
                <span className="font-mono text-[#111827] tabular-nums">
                  {formatRupiah(Math.max(0, invoiceBooking.totalPrice - invoiceBooking.paidAmount))}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 no-print">
              {invoiceBooking.paymentStatus !== 'paid' ? (
                <button
                  type="button"
                  onClick={() => onMarkPaid(invoiceBooking.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-medium"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Lunasi</span>
                </button>
              ) : (
                <span className="text-xs font-semibold text-[#0F5132]">Status: Lunas</span>
              )}
              <div className="flex items-center gap-2">
                <a
                  href={buildSafeWhatsAppUrl(
                    normalizePhoneToWa(invoiceBooking.customerPhone),
                    `Struk Pembayaran ${settings.name}\nKode: ${invoiceBooking.code}\nNama: ${invoiceBooking.customerName}\nLayanan: ${invoiceBooking.serviceName}\nTanggal: ${formatDateIndo(invoiceBooking.date)}\nTotal: ${formatRupiah(invoiceBooking.totalPrice)}\nDibayar: ${formatRupiah(invoiceBooking.paidAmount)}\nStatus: ${getPaymentStatusLabel(invoiceBooking.paymentStatus, settings.dpPercent)}\nLokasi: ${settings.address}`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5] text-xs font-medium"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Kirim WA</span>
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] text-[#111827] hover:bg-[#F9FAFB] text-xs font-medium"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
