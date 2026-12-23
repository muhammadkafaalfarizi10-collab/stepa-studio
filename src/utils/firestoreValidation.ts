import type { Booking, BookingStatus, PaymentMethod, PaymentPlan, PaymentStatus } from '../types/studio';

// Mirrored verbatim from firebase-blueprint.json & firestore.rules for validation synchronicity
export const FIRESTORE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
export const SLOT_LOCK_ID_PATTERN = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}$/;
export const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_SLOT_PATTERN = /^\d{2}:\d{2}$/;
export const PHONE_NUMBER_PATTERN = /^[0-9]{8,20}$/;

export const FIELD_LIMITS = {
  idMax: 128,
  nameMax: 100,
  phoneMax: 24,
  emailMax: 160,
  notesMax: 600,
  chatTextMax: 1500,
  serviceDescMax: 500,
  galleryTitleMax: 100,
  galleryCaptionMax: 300,
  galleryImageMax: 450000,
  reviewCommentMax: 600,
} as const;

export interface SlotLockRecord {
  id: string;
  date: string;
  timeSlot: string;
  bookingId: string;
  active: boolean;
}

export function buildSlotLockId(date: string, timeSlot: string): string {
  const cleanDate = date.trim();
  const cleanTime = timeSlot.trim().replace(':', '-');
  const candidate = `${cleanDate}_${cleanTime}`;
  if (!SLOT_LOCK_ID_PATTERN.test(candidate)) {
    throw new Error('Format tanggal atau jam sesi tidak valid untuk kunci slot.');
  }
  return candidate;
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, FIELD_LIMITS.idMax);
  if (cleaned.length >= 1 && FIRESTORE_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

export interface SanitizedBookingPayloadInput {
  id: string;
  userId: string;
  code: string;
  serviceId: string;
  serviceName: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  date: string;
  timeSlot: string;
  durationHours: number;
  guests: number;
  addOnIds: string[];
  addOnTotal: number;
  basePrice: number;
  totalPrice: number;
  paidAmount: number;
  paymentPlan: PaymentPlan;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: BookingStatus;
  source: 'customer_web' | 'owner_panel';
  notes: string;
}

export function sanitizeBookingForFirestore(
  booking: Booking,
  actorUid: string,
  isAdmin: boolean,
): SanitizedBookingPayloadInput {
  const id = sanitizeFirestoreId(booking.id, 'bk');
  const userId = sanitizeFirestoreId(booking.userId || actorUid, 'user');
  const slotLockId = buildSlotLockId(booking.date, booking.timeSlot);
  const totalPrice = Math.max(0, Math.min(100_000_000, Math.round(booking.totalPrice)));

  const requestedSource: 'customer_web' | 'owner_panel' =
    isAdmin && booking.source === 'owner_panel' ? 'owner_panel' : 'customer_web';

  // Enforce tiered initial state constraints cleanly before hitting Firestore rules
  const status: BookingStatus = isAdmin ? booking.status : 'pending';
  const paymentStatus: PaymentStatus = isAdmin ? booking.paymentStatus : 'unpaid';
  const paidAmount = isAdmin
    ? Math.max(0, Math.min(totalPrice, Math.round(booking.paidAmount)))
    : 0;

  return {
    id,
    userId,
    code: sanitizeFirestoreId(booking.code, 'STP'),
    serviceId: sanitizeFirestoreId(booking.serviceId, 'svc'),
    serviceName: booking.serviceName.trim().slice(0, FIELD_LIMITS.nameMax) || 'Sesi Studio',
    customerName: booking.customerName.trim().slice(0, FIELD_LIMITS.nameMax),
    customerPhone: booking.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax),
    customerEmail: booking.customerEmail.trim().slice(0, FIELD_LIMITS.emailMax),
    date: booking.date.trim(),
    timeSlot: booking.timeSlot.trim(),
    durationHours: Math.min(12, Math.max(0.5, Number(booking.durationHours) || 1)),
    guests: Math.min(30, Math.max(1, Math.round(Number(booking.guests) || 1))),
    addOnIds: Array.isArray(booking.addOnIds)
      ? booking.addOnIds.slice(0, 10).map((item) => sanitizeFirestoreId(item, 'addon'))
      : [],
    addOnTotal: Math.max(0, Math.min(50_000_000, Math.round(booking.addOnTotal))),
    basePrice: Math.max(0, Math.min(50_000_000, Math.round(booking.basePrice))),
    totalPrice,
    paidAmount,
    paymentPlan: booking.paymentPlan === 'full' ? 'full' : 'dp',
    paymentMethod: booking.paymentMethod,
    paymentStatus,
    status,
    source: requestedSource,
    notes: booking.notes.trim().slice(0, FIELD_LIMITS.notesMax),
    ...(slotLockId ? {} : {}),
  };
}

export function validateBookingCreationInvariants(
  payload: SanitizedBookingPayloadInput,
  actorUid: string,
  isAdmin: boolean,
): { valid: boolean; reason?: string } {
  if (!FIRESTORE_ID_PATTERN.test(payload.id) || !FIRESTORE_ID_PATTERN.test(payload.userId)) {
    return { valid: false, reason: 'ID booking atau pengguna tidak valid.' };
  }
  if (payload.userId !== actorUid) {
    return { valid: false, reason: 'UID pembuat booking harus sesuai dengan akun login.' };
  }
  if (!DATE_KEY_PATTERN.test(payload.date) || !TIME_SLOT_PATTERN.test(payload.timeSlot)) {
    return { valid: false, reason: 'Format tanggal atau jam sesi tidak valid.' };
  }
  if (payload.customerName.length < 3) {
    return { valid: false, reason: 'Nama pelanggan minimal 3 karakter.' };
  }
  if (payload.customerPhone.length < 8) {
    return { valid: false, reason: 'Nomor WhatsApp pelanggan minimal 8 karakter.' };
  }
  if (payload.paidAmount < 0 || payload.paidAmount > payload.totalPrice) {
    return { valid: false, reason: 'Nominal pembayaran tidak boleh melebihi total tagihan.' };
  }
  if (!isAdmin) {
    if (payload.status !== 'pending' || payload.paymentStatus !== 'unpaid' || payload.paidAmount !== 0) {
      return {
        valid: false,
        reason: 'Pesanan pelanggan harus berstatus awal Menunggu & Belum Bayar.',
      };
    }
    if (payload.source !== 'customer_web') {
      return { valid: false, reason: 'Sumber pesanan pelanggan tidak valid.' };
    }
  }
  return { valid: true };
}
