import type {
  AddOnItem,
  Booking,
  BookingStatus,
  CustomerReview,
  OperatingDay,
  PaymentMethod,
  PaymentPlan,
  PaymentStatus,
  StudioKpis,
  ValidationResult,
} from '../types/studio';

export const TIME_SLOTS = [
  '09:00',
  '11:00',
  '13:00',
  '15:00',
  '17:00',
  '19:00',
] as const;

export const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const INDO_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export const INDO_WEEKDAYS_SHORT = [
  'Min',
  'Sen',
  'Sel',
  'Rab',
  'Kam',
  'Jum',
  'Sab',
] as const;

export const INDO_WEEKDAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return 'Rp ' + safe.toLocaleString('id-ID');
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function formatDateIndo(dateKey: string, includeDay = false): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  const day = parsed.getDate();
  const month = INDO_MONTHS[parsed.getMonth()];
  const year = parsed.getFullYear();
  if (includeDay) {
    const weekday = INDO_WEEKDAYS[parsed.getDay()];
    return `${weekday}, ${day} ${month} ${year}`;
  }
  return `${day} ${month} ${year}`;
}

export function formatDateShortIndo(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  return `${parsed.getDate()} ${INDO_MONTHS_SHORT[parsed.getMonth()]}`;
}

export function formatDurationLabel(durationHours: number): string {
  if (!Number.isFinite(durationHours) || durationHours <= 0) return '0 menit';
  if (durationHours < 1) {
    return `${Math.round(durationHours * 60)} menit`;
  }
  const whole = Math.floor(durationHours);
  const mins = Math.round((durationHours - whole) * 60);
  if (mins === 0) return `${whole} jam`;
  return `${whole} jam ${mins} mnt`;
}

export function calculateTimeEnd(startSlot: string, durationHours: number): string {
  const [hStr, mStr] = startSlot.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return startSlot;
  const totalMinutes = h * 60 + m + Math.round(durationHours * 60);
  const endHour = Math.floor(totalMinutes / 60) % 24;
  const endMin = totalMinutes % 60;
  return `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;
}

export function calculateAddOnTotal(addOnIds: string[], addOns: AddOnItem[]): number {
  const priceMap = new Map<string, number>();
  for (const item of addOns) {
    priceMap.set(item.id, item.price);
  }
  return addOnIds.reduce((sum, id) => sum + (priceMap.get(id) ?? 0), 0);
}

export function computeDpAmount(totalPrice: number, dpPercent = 50): number {
  const safeDp = Math.min(90, Math.max(10, Number.isFinite(dpPercent) ? dpPercent : 50));
  return Math.round((Math.max(0, totalPrice) * safeDp) / 100);
}

export function calculateBookingTotal(
  basePrice: number,
  addOnTotal: number,
  paymentPlan: PaymentPlan,
  dpPercent = 50,
): { totalPrice: number; dueNow: number; remaining: number } {
  const totalPrice = Math.max(0, Math.round(basePrice + addOnTotal));
  const dueNow =
    paymentPlan === 'dp' ? computeDpAmount(totalPrice, dpPercent) : totalPrice;
  const remaining = Math.max(0, totalPrice - dueNow);
  return { totalPrice, dueNow, remaining };
}

export function resolveInitialBookingState(
  initialPaymentStatus: PaymentStatus,
  totalPrice: number,
  dpPercent = 50,
): {
  paidAmount: number;
  paymentStatus: PaymentStatus;
  paymentPlan: PaymentPlan;
  status: BookingStatus;
} {
  const safeTotal = Math.max(0, Math.round(totalPrice));
  if (initialPaymentStatus === 'paid') {
    return {
      paidAmount: safeTotal,
      paymentStatus: 'paid',
      paymentPlan: 'full',
      status: 'confirmed',
    };
  }
  if (initialPaymentStatus === 'dp_paid') {
    return {
      paidAmount: computeDpAmount(safeTotal, dpPercent),
      paymentStatus: 'dp_paid',
      paymentPlan: 'dp',
      status: 'confirmed',
    };
  }
  return {
    paidAmount: 0,
    paymentStatus: 'unpaid',
    paymentPlan: 'dp',
    status: 'pending',
  };
}

export function generateBookingCode(existingCount: number, dateKey: string): string {
  const cleanDate = dateKey.replace(/-/g, '').slice(4); // MMDD
  const seq = String(existingCount + 101).padStart(3, '0');
  return `STP-${cleanDate}${seq}`;
}

export function getBookedSlotsForDate(
  bookings: Booking[],
  dateKey: string,
  excludeBookingId?: string,
): string[] {
  const blocked = new Set<string>();
  for (const booking of bookings) {
    if (booking.id === excludeBookingId) continue;
    if (booking.status === 'cancelled') continue;
    if (booking.date !== dateKey) continue;
    blocked.add(booking.timeSlot);
  }
  return Array.from(blocked);
}

export function mergeBlockedSlotsForDate(
  dateKey: string,
  bookings: Booking[],
  slotLocks: Array<{ date: string; timeSlot: string; active: boolean; bookingId?: string }>,
  excludeBookingId?: string,
): string[] {
  const blocked = new Set<string>(getBookedSlotsForDate(bookings, dateKey, excludeBookingId));
  for (const lock of slotLocks) {
    if (!lock.active) continue;
    if (lock.bookingId && lock.bookingId === excludeBookingId) continue;
    if (lock.date !== dateKey) continue;
    blocked.add(lock.timeSlot);
  }
  return Array.from(blocked);
}

export function getCalendarDays(year: number, monthIndex: number): Array<Date | null> {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: Array<Date | null> = [];
  for (let i = 0; i < startWeekday; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, monthIndex, day));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function validateCustomerForm(input: {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  guests: number;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const name = input.customerName.trim();
  const phone = input.customerPhone.trim().replace(/[\s\-()]/g, '');
  const email = input.customerEmail.trim();

  if (name.length < 3) {
    errors.customerName = 'Nama lengkap minimal 3 karakter.';
  }

  if (!/^(\+62|62|0)8\d{7,12}$/.test(phone)) {
    errors.customerPhone = 'Masukkan nomor WhatsApp Indonesia yang valid (mis. 081234567890).';
  }

  if (email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.customerEmail = 'Format alamat email tidak valid.';
  }

  if (!Number.isFinite(input.guests) || input.guests < 1 || input.guests > 30) {
    errors.guests = 'Jumlah peserta harus antara 1 sampai 30 orang.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function computeStudioKpis(
  bookings: Booking[],
  reviews: CustomerReview[],
  todayKey: string,
): StudioKpis {
  let totalRevenue = 0;
  let pendingRevenue = 0;
  let activeBookings = 0;
  let upcomingTodayCount = 0;
  let completedCount = 0;

  for (const b of bookings) {
    if (b.status !== 'cancelled') {
      totalRevenue += b.paidAmount;
      pendingRevenue += Math.max(0, b.totalPrice - b.paidAmount);
      if (b.status === 'pending' || b.status === 'confirmed') {
        activeBookings += 1;
      }
      if (b.date === todayKey) {
        upcomingTodayCount += 1;
      }
      if (b.status === 'completed') {
        completedCount += 1;
      }
    }
  }

  const totalReviews = reviews.length;
  const ratingSum = reviews.reduce((sum, r) => sum + r.rating, 0);
  const averageRating = totalReviews > 0 ? Math.round((ratingSum / totalReviews) * 10) / 10 : 0;

  return {
    totalRevenue,
    pendingRevenue,
    totalBookings: bookings.length,
    activeBookings,
    upcomingTodayCount,
    completedCount,
    averageRating,
    totalReviews,
  };
}

export function getRatingDistribution(reviews: CustomerReview[]): Array<{ star: number; count: number; percent: number }> {
  const counts = new Map<number, number>([
    [5, 0],
    [4, 0],
    [3, 0],
    [2, 0],
    [1, 0],
  ]);
  for (const r of reviews) {
    const clamped = Math.min(5, Math.max(1, Math.round(r.rating)));
    counts.set(clamped, (counts.get(clamped) ?? 0) + 1);
  }
  const total = reviews.length || 1;
  return [5, 4, 3, 2, 1].map((star) => {
    const count = counts.get(star) ?? 0;
    return {
      star,
      count,
      percent: Math.round((count / total) * 100),
    };
  });
}

export function filterBookings(
  bookings: Booking[],
  options: { query: string; status: BookingStatus | 'all' },
): Booking[] {
  const q = options.query.trim().toLowerCase();
  return bookings.filter((b) => {
    if (options.status !== 'all' && b.status !== options.status) return false;
    if (!q) return true;
    return (
      b.code.toLowerCase().includes(q) ||
      b.customerName.toLowerCase().includes(q) ||
      b.serviceName.toLowerCase().includes(q) ||
      b.customerPhone.toLowerCase().includes(q)
    );
  });
}

export function getStatusLabel(status: BookingStatus): string {
  switch (status) {
    case 'pending':
      return 'Menunggu';
    case 'confirmed':
      return 'Dikonfirmasi';
    case 'completed':
      return 'Selesai';
    case 'cancelled':
      return 'Dibatalkan';
  }
}

export function getPaymentStatusLabel(status: PaymentStatus, dpPercent = 50): string {
  switch (status) {
    case 'paid':
      return 'Lunas';
    case 'dp_paid':
      return `DP ${Math.min(90, Math.max(10, Math.round(dpPercent)))}%`;
    case 'unpaid':
      return 'Belum Bayar';
  }
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'qris':
      return 'QRIS';
    case 'bank_transfer':
      return 'Transfer Bank (VA)';
    case 'card':
      return 'Kartu Kredit / Debit';
    case 'studio':
      return 'Bayar di Studio';
  }
}

export function buildRevenueByMethod(bookings: Booking[]): Array<{ method: PaymentMethod; label: string; amount: number; count: number }> {
  const methods: PaymentMethod[] = ['qris', 'bank_transfer', 'card', 'studio'];
  const totals = new Map<PaymentMethod, { amount: number; count: number }>();
  for (const m of methods) {
    totals.set(m, { amount: 0, count: 0 });
  }
  for (const b of bookings) {
    if (b.status === 'cancelled' || b.paidAmount <= 0) continue;
    const entry = totals.get(b.paymentMethod);
    if (entry) {
      entry.amount += b.paidAmount;
      entry.count += 1;
    }
  }
  return methods.map((method) => ({
    method,
    label: getPaymentMethodLabel(method),
    amount: totals.get(method)?.amount ?? 0,
    count: totals.get(method)?.count ?? 0,
  }));
}

export function isStudioClosedOnDate(
  dateKey: string,
  operatingHours: OperatingDay[],
): boolean {
  const parsed = parseDateKey(dateKey);
  if (!parsed || operatingHours.length === 0) return false;
  const dayConfig = operatingHours.find((d) => d.dayIndex === parsed.getDay());
  return dayConfig ? !dayConfig.isOpen : false;
}

export function normalizePhoneToWa(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  // Prevent CSV formula injection in spreadsheet apps
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildBookingsCsv(bookings: Booking[]): string {
  const header = [
    'Kode Booking',
    'Tanggal Sesi',
    'Jam Mulai',
    'Jam Selesai',
    'Pelanggan',
    'WhatsApp',
    'Email',
    'Layanan',
    'Jumlah Orang',
    'Metode Bayar',
    'Total Biaya',
    'Sudah Dibayar',
    'Sisa Tagihan',
    'Status Bayar',
    'Status Booking',
    'Catatan',
  ];

  const rows = bookings.map((b) => [
    b.code,
    b.date,
    b.timeSlot,
    calculateTimeEnd(b.timeSlot, b.durationHours),
    b.customerName,
    b.customerPhone,
    b.customerEmail,
    b.serviceName,
    b.guests,
    getPaymentMethodLabel(b.paymentMethod),
    b.totalPrice,
    b.paidAmount,
    Math.max(0, b.totalPrice - b.paidAmount),
    getPaymentStatusLabel(b.paymentStatus),
    getStatusLabel(b.status),
    b.notes,
  ]);

  return [
    header.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

