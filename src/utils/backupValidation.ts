import type {
  Booking,
  BookingStatus,
  ChatThread,
  CustomerReview,
  GalleryItem,
  PaymentMethod,
  PaymentPlan,
  PaymentStatus,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { sanitizeExternalUrl, sanitizeImageUrl } from './urlSafety';

export interface ValidatedBackupData {
  settings?: StudioSettings;
  services?: StudioService[];
  bookings?: Booking[];
  reviews?: CustomerReview[];
  gallery?: GalleryItem[];
  threads?: ChatThread[];
}

const VALID_BOOKING_STATUSES = new Set<BookingStatus>([
  'pending',
  'confirmed',
  'completed',
  'cancelled',
]);
const VALID_PAYMENT_STATUSES = new Set<PaymentStatus>(['unpaid', 'dp_paid', 'paid']);
const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  'qris',
  'bank_transfer',
  'card',
  'studio',
]);
const VALID_PAYMENT_PLANS = new Set<PaymentPlan>(['full', 'dp']);

function asString(value: unknown, maxLen = 400): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function asNonNegativeNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export function validateStudioBackupPayload(
  raw: unknown,
  fallbackSettings: StudioSettings,
): { ok: true; data: ValidatedBackupData } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Format file cadangan JSON tidak valid.' };
  }

  const obj = raw as Record<string, unknown>;
  const data: ValidatedBackupData = {};
  let foundSections = 0;

  if (obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)) {
    const s = obj.settings as Record<string, unknown>;
    data.settings = {
      ...fallbackSettings,
      name: asString(s.name, 80) || fallbackSettings.name,
      category: asString(s.category, 60) || fallbackSettings.category,
      policy: asString(s.policy, 40) || fallbackSettings.policy,
      address: asString(s.address, 240) || fallbackSettings.address,
      cityShort: asString(s.cityShort, 60) || fallbackSettings.cityShort,
      mapsUrl: sanitizeExternalUrl(asString(s.mapsUrl, 500), fallbackSettings.mapsUrl),
      whatsappDisplay: asString(s.whatsappDisplay, 30) || fallbackSettings.whatsappDisplay,
      whatsappNumber:
        asString(s.whatsappNumber, 20).replace(/\D/g, '') || fallbackSettings.whatsappNumber,
      instagramHandle: asString(s.instagramHandle, 50) || fallbackSettings.instagramHandle,
      instagramUrl: sanitizeExternalUrl(
        asString(s.instagramUrl, 300),
        fallbackSettings.instagramUrl,
      ),
      tiktokHandle: asString(s.tiktokHandle, 50) || fallbackSettings.tiktokHandle,
      tiktokUrl: sanitizeExternalUrl(asString(s.tiktokUrl, 300), fallbackSettings.tiktokUrl),
      dpPercent: Math.min(
        90,
        Math.max(10, Math.round(asNonNegativeNumber(s.dpPercent, fallbackSettings.dpPercent))),
      ),
      bankInfo: asString(s.bankInfo, 80) || fallbackSettings.bankInfo,
      bankAccountNumber: asString(s.bankAccountNumber, 60) || fallbackSettings.bankAccountNumber,
      bankAccountHolder: asString(s.bankAccountHolder, 80) || fallbackSettings.bankAccountHolder,
      bookingNote: asString(s.bookingNote, 300) || fallbackSettings.bookingNote,
      operatingHours:
        Array.isArray(s.operatingHours) && s.operatingHours.length === 7
          ? s.operatingHours.map((row, idx) => {
              const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
              const def = fallbackSettings.operatingHours[idx];
              return {
                dayIndex: typeof r.dayIndex === 'number' ? r.dayIndex : def.dayIndex,
                dayName: asString(r.dayName, 20) || def.dayName,
                isOpen: typeof r.isOpen === 'boolean' ? r.isOpen : def.isOpen,
                openTime: /^\d{2}:\d{2}$/.test(asString(r.openTime, 10))
                  ? asString(r.openTime, 10)
                  : def.openTime,
                closeTime: /^\d{2}:\d{2}$/.test(asString(r.closeTime, 10))
                  ? asString(r.closeTime, 10)
                  : def.closeTime,
              };
            })
          : fallbackSettings.operatingHours,
    };
    foundSections += 1;
  }

  if (Array.isArray(obj.bookings)) {
    const cleanBookings: Booking[] = [];
    for (const item of obj.bookings.slice(0, 1000)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const b = item as Record<string, unknown>;
      const id = asString(b.id, 64);
      const code = asString(b.code, 32);
      const customerName = asString(b.customerName, 120);
      const date = asString(b.date, 20);
      const timeSlot = asString(b.timeSlot, 10);
      if (!id || !code || !customerName || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

      const status = VALID_BOOKING_STATUSES.has(b.status as BookingStatus)
        ? (b.status as BookingStatus)
        : 'pending';
      const paymentStatus = VALID_PAYMENT_STATUSES.has(b.paymentStatus as PaymentStatus)
        ? (b.paymentStatus as PaymentStatus)
        : 'unpaid';
      const paymentMethod = VALID_PAYMENT_METHODS.has(b.paymentMethod as PaymentMethod)
        ? (b.paymentMethod as PaymentMethod)
        : 'qris';
      const paymentPlan = VALID_PAYMENT_PLANS.has(b.paymentPlan as PaymentPlan)
        ? (b.paymentPlan as PaymentPlan)
        : 'dp';

      cleanBookings.push({
        id,
        code,
        serviceId: asString(b.serviceId, 64) || 'custom',
        serviceName: asString(b.serviceName, 120) || 'Layanan Studio',
        customerName,
        customerPhone: asString(b.customerPhone, 30),
        customerEmail: asString(b.customerEmail, 120),
        date,
        timeSlot: /^\d{2}:\d{2}$/.test(timeSlot) ? timeSlot : '09:00',
        durationHours: Math.max(0.5, asNonNegativeNumber(b.durationHours, 1)),
        guests: Math.max(1, Math.round(asNonNegativeNumber(b.guests, 1))),
        addOnIds: Array.isArray(b.addOnIds)
          ? b.addOnIds.map((x) => asString(x, 40)).filter(Boolean)
          : [],
        addOnTotal: asNonNegativeNumber(b.addOnTotal, 0),
        basePrice: asNonNegativeNumber(b.basePrice, 0),
        totalPrice: asNonNegativeNumber(b.totalPrice, 0),
        paidAmount: asNonNegativeNumber(b.paidAmount, 0),
        paymentPlan,
        paymentMethod,
        paymentStatus,
        status,
        notes: asString(b.notes, 500),
        createdAt: asString(b.createdAt, 40) || new Date().toISOString(),
      });
    }
    data.bookings = cleanBookings;
    foundSections += 1;
  }

  if (Array.isArray(obj.services)) {
    const cleanServices: StudioService[] = [];
    for (const item of obj.services.slice(0, 100)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const s = item as Record<string, unknown>;
      const id = asString(s.id, 64);
      const name = asString(s.name, 100);
      if (!id || !name) continue;
      cleanServices.push({
        id,
        name,
        category: asString(s.category, 60) || 'Studio',
        description: asString(s.description, 400),
        durationHours: Math.max(0.5, asNonNegativeNumber(s.durationHours, 1)),
        price: asNonNegativeNumber(s.price, 0),
        capacity: asString(s.capacity, 60) || '1–4 orang',
        includes: Array.isArray(s.includes)
          ? s.includes.map((inc) => asString(inc, 120)).filter(Boolean)
          : [],
        imageUrl: sanitizeImageUrl(asString(s.imageUrl, 500)),
        accentLabel: asString(s.accentLabel, 40) || undefined,
        active: typeof s.active === 'boolean' ? s.active : true,
      });
    }
    if (cleanServices.length > 0) {
      data.services = cleanServices;
    }
    foundSections += 1;
  }

  if (Array.isArray(obj.gallery)) {
    const cleanGallery: GalleryItem[] = [];
    for (const item of obj.gallery.slice(0, 200)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const g = item as Record<string, unknown>;
      const id = asString(g.id, 64);
      const title = asString(g.title, 100);
      const safeImg = sanitizeImageUrl(typeof g.imageUrl === 'string' ? g.imageUrl : '');
      if (!id || !title || !safeImg) continue;
      cleanGallery.push({
        id,
        title,
        category: asString(g.category, 60) || 'Studio',
        serviceId: asString(g.serviceId, 64) || 'prewedding',
        caption: asString(g.caption, 240),
        imageUrl: safeImg,
        sourceLabel: asString(g.sourceLabel, 60) || undefined,
      });
    }
    data.gallery = cleanGallery;
    foundSections += 1;
  }

  if (Array.isArray(obj.reviews)) {
    const cleanReviews: CustomerReview[] = [];
    for (const item of obj.reviews.slice(0, 500)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const r = item as Record<string, unknown>;
      const id = asString(r.id, 64);
      const customerName = asString(r.customerName, 100);
      const comment = asString(r.comment, 500);
      if (!id || !customerName || !comment) continue;
      cleanReviews.push({
        id,
        customerName,
        role: asString(r.role, 60) || 'Pelanggan',
        serviceName: asString(r.serviceName, 100) || 'Stepa Studio',
        rating: Math.min(5, Math.max(1, Math.round(asNonNegativeNumber(r.rating, 5)))),
        comment,
        date: asString(r.date, 20) || '2026-01-01',
        reply: asString(r.reply, 500) || undefined,
        replyDate: asString(r.replyDate, 20) || undefined,
        source: r.source === 'Google Maps' ? 'Google Maps' : 'Studio',
      });
    }
    data.reviews = cleanReviews;
    foundSections += 1;
  }

  if (Array.isArray(obj.threads)) {
    const cleanThreads: ChatThread[] = [];
    for (const item of obj.threads.slice(0, 300)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const t = item as Record<string, unknown>;
      const id = asString(t.id, 64);
      const customerName = asString(t.customerName, 100);
      if (!id || !customerName) continue;
      const rawMessages = Array.isArray(t.messages) ? t.messages : [];
      cleanThreads.push({
        id,
        customerName,
        customerPhone: asString(t.customerPhone, 30),
        bookingCode: asString(t.bookingCode, 32) || undefined,
        lastActivity: asString(t.lastActivity, 20) || 'Baru',
        unreadCount: Math.round(asNonNegativeNumber(t.unreadCount, 0)),
        messages: rawMessages
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
          .map((m, idx) => ({
            id: asString(m.id, 64) || `msg-${idx}`,
            sender: m.sender === 'studio' ? ('studio' as const) : ('customer' as const),
            text: asString(m.text, 1000),
            timestamp: asString(m.timestamp, 20) || '00:00',
          }))
          .filter((m) => m.text.length > 0),
      });
    }
    data.threads = cleanThreads;
    foundSections += 1;
  }

  if (foundSections === 0) {
    return { ok: false, error: 'File JSON tidak memuat data Stepa Studio yang dikenali.' };
  }

  return { ok: true, data };
}
