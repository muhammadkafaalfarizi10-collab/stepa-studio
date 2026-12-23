import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  Booking,
  BookingStatus,
  ChatMessage,
  ChatThread,
  CustomerReview,
  GalleryItem,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  STUDIO_PROFILE,
  STUDIO_SERVICES,
  createSeedBookings,
  createSeedGallery,
  createSeedReviews,
  createSeedSettings,
} from '../data/seedData';
import {
  FIELD_LIMITS,
  buildSlotLockId,
  sanitizeBookingForFirestore,
  sanitizeFirestoreId,
  validateBookingCreationInvariants,
  type SlotLockRecord,
} from '../utils/firestoreValidation';
import { computeDpAmount, formatDateKey } from '../utils/bookingLogic';
import { sanitizeExternalUrl, sanitizeImageUrl } from '../utils/urlSafety';

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) {
    return val;
  }
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean as T;
}

export async function checkIsCloudAdmin(uid: string): Promise<boolean> {
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    // Expected permission denied for regular customers checking admins/{uid} when rule allows self get
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribePublicCatalog(callbacks: {
  onConfig: (settings: StudioSettings, existsInCloud: boolean) => void;
  onServices: (services: StudioService[]) => void;
  onGallery: (items: GalleryItem[]) => void;
  onReviews: (reviews: CustomerReview[]) => void;
  onSlotLocks: (locks: SlotLockRecord[]) => void;
}): Unsubscribe {
  const defaults = createSeedSettings();

  const unsubConfig = onSnapshot(
    doc(db, 'studio_config', 'public'),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onConfig(defaults, false);
        return;
      }
      const data = snap.data() as Partial<StudioSettings>;
      callbacks.onConfig(
        {
          ...defaults,
          ...data,
          mapsUrl: sanitizeExternalUrl(data.mapsUrl, STUDIO_PROFILE.mapsUrl),
          instagramUrl: sanitizeExternalUrl(data.instagramUrl, STUDIO_PROFILE.instagramUrl),
          tiktokUrl: sanitizeExternalUrl(data.tiktokUrl, STUDIO_PROFILE.tiktokUrl),
          whatsappNumber:
            String(data.whatsappNumber ?? defaults.whatsappNumber).replace(/\D/g, '') ||
            defaults.whatsappNumber,
          operatingHours:
            Array.isArray(data.operatingHours) && data.operatingHours.length === 7
              ? data.operatingHours
              : defaults.operatingHours,
        },
        true,
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'studio_config/public');
    },
  );

  const unsubServices = onSnapshot(
    query(collection(db, 'services'), limit(30)),
    (snap) => {
      if (snap.empty) {
        callbacks.onServices(STUDIO_SERVICES);
        return;
      }
      const list = snap.docs.map((d) => d.data() as StudioService);
      // Keep canonical order by matching STUDIO_SERVICES index first
      const orderMap = new Map(STUDIO_SERVICES.map((s, idx) => [s.id, idx]));
      list.sort((a, b) => (orderMap.get(a.id) ?? 99) - (orderMap.get(b.id) ?? 99));
      callbacks.onServices(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'services');
    },
  );

  const unsubGallery = onSnapshot(
    query(collection(db, 'gallery'), limit(40)),
    (snap) => {
      if (snap.empty) {
        callbacks.onGallery(createSeedGallery());
        return;
      }
      const list = snap.docs
        .map((d): GalleryItem | null => {
          const raw = d.data() as Partial<GalleryItem>;
          const safeImg = sanitizeImageUrl(raw.imageUrl);
          if (!raw.id || !raw.title || !safeImg) return null;
          return {
            id: raw.id,
            title: raw.title,
            category: raw.category ?? 'Studio',
            serviceId: raw.serviceId ?? 'prewedding',
            caption: raw.caption ?? '',
            imageUrl: safeImg,
            ...(raw.sourceLabel ? { sourceLabel: raw.sourceLabel } : {}),
          };
        })
        .filter((x): x is GalleryItem => x !== null);
      callbacks.onGallery(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'gallery');
    },
  );

  const unsubReviews = onSnapshot(
    query(collection(db, 'reviews'), limit(50)),
    (snap) => {
      if (snap.empty) {
        callbacks.onReviews(createSeedReviews());
        return;
      }
      const list = snap.docs
        .map((d) => d.data() as CustomerReview)
        .sort((a, b) => b.date.localeCompare(a.date));
      callbacks.onReviews(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'reviews');
    },
  );

  const unsubLocks = onSnapshot(
    query(collection(db, 'slot_locks'), where('active', '==', true), limit(200)),
    (snap) => {
      const locks: SlotLockRecord[] = snap.docs.map((d) => {
        const raw = d.data() as {
          date?: string;
          timeSlot?: string;
          bookingId?: string;
          active?: boolean;
        };
        return {
          id: d.id,
          date: raw.date ?? '',
          timeSlot: raw.timeSlot ?? '',
          bookingId: raw.bookingId ?? '',
          active: raw.active !== false,
        };
      });
      callbacks.onSlotLocks(locks);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'slot_locks');
    },
  );

  return () => {
    unsubConfig();
    unsubServices();
    unsubGallery();
    unsubReviews();
    unsubLocks();
  };
}

function mapDocToBooking(raw: Record<string, unknown>, id: string): Booking {
  return {
    id,
    userId: typeof raw.userId === 'string' ? raw.userId : undefined,
    slotLockId: typeof raw.slotLockId === 'string' ? raw.slotLockId : undefined,
    code: String(raw.code ?? ''),
    serviceId: String(raw.serviceId ?? ''),
    serviceName: String(raw.serviceName ?? ''),
    customerName: String(raw.customerName ?? ''),
    customerPhone: String(raw.customerPhone ?? ''),
    customerEmail: String(raw.customerEmail ?? ''),
    date: String(raw.date ?? ''),
    timeSlot: String(raw.timeSlot ?? ''),
    durationHours: Number(raw.durationHours ?? 1),
    guests: Number(raw.guests ?? 1),
    addOnIds: Array.isArray(raw.addOnIds) ? (raw.addOnIds as string[]) : [],
    addOnTotal: Number(raw.addOnTotal ?? 0),
    basePrice: Number(raw.basePrice ?? 0),
    totalPrice: Number(raw.totalPrice ?? 0),
    paidAmount: Number(raw.paidAmount ?? 0),
    paymentPlan: raw.paymentPlan === 'full' ? 'full' : 'dp',
    paymentMethod: (raw.paymentMethod as Booking['paymentMethod']) ?? 'qris',
    paymentStatus: (raw.paymentStatus as Booking['paymentStatus']) ?? 'unpaid',
    status: (raw.status as BookingStatus) ?? 'pending',
    source: raw.source === 'owner_panel' ? 'owner_panel' : 'customer_web',
    notes: String(raw.notes ?? ''),
    createdAt: timestampToIso(raw.createdAt),
  };
}

export function subscribeOwnerBookings(onData: (bookings: Booking[]) => void): Unsubscribe {
  const q = query(collection(db, 'bookings'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDocToBooking(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'bookings');
    },
  );
}

export function subscribeMyBookings(
  uid: string,
  onData: (bookings: Booking[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'bookings'), where('userId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDocToBooking(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'bookings');
    },
  );
}

export function subscribeChatThreads(
  role: 'owner' | 'customer',
  uid: string,
  onData: (threads: ChatThread[]) => void,
): Unsubscribe {
  const q =
    role === 'owner'
      ? query(collection(db, 'chat_threads'), limit(60))
      : query(collection(db, 'chat_threads'), where('userId', '==', uid), limit(5));

  return onSnapshot(
    q,
    (snap) => {
      const list: ChatThread[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const unreadForOwner = Number(raw.unreadForOwner ?? 0);
        const unreadForCustomer = Number(raw.unreadForCustomer ?? 0);
        return {
          id: d.id,
          userId: typeof raw.userId === 'string' ? raw.userId : undefined,
          customerName: String(raw.customerName ?? 'Pelanggan'),
          customerPhone: String(raw.customerPhone ?? ''),
          bookingCode: typeof raw.bookingCode === 'string' ? raw.bookingCode : undefined,
          lastActivity: String(raw.lastActivity ?? ''),
          unreadForOwner,
          unreadForCustomer,
          unreadCount: role === 'owner' ? unreadForOwner : unreadForCustomer,
          messages: [],
        };
      });
      list.sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'chat_threads');
    },
  );
}

export function subscribeThreadMessages(
  threadId: string,
  onData: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const path = `chat_threads/${threadId}/messages`;
  const q = query(
    collection(db, 'chat_threads', threadId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs: ChatMessage[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          senderId: typeof raw.senderId === 'string' ? raw.senderId : undefined,
          sender: raw.sender === 'studio' ? 'studio' : 'customer',
          text: String(raw.text ?? ''),
          timestamp: String(raw.timestampLabel ?? ''),
        };
      });
      onData(msgs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createAtomicBookingCloud(
  booking: Booking,
  actorUid: string,
  isAdmin: boolean,
): Promise<Booking> {
  const sanitized = sanitizeBookingForFirestore(booking, actorUid, isAdmin);
  const check = validateBookingCreationInvariants(sanitized, actorUid, isAdmin);
  if (!check.valid) {
    throw new Error(check.reason || 'Data pemesanan tidak valid.');
  }

  const slotLockId = buildSlotLockId(sanitized.date, sanitized.timeSlot);
  const slotRef = doc(db, 'slot_locks', slotLockId);

  // Fast pre-flight check to surface human-readable conflict message without rule trip
  try {
    const existingLock = await getDoc(slotRef);
    if (existingLock.exists()) {
      throw new Error('SLOT_CONFLICT');
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'SLOT_CONFLICT') {
      throw new Error(
        `Maaf, slot ${sanitized.date} jam ${sanitized.timeSlot} WIB baru saja terisi. Silakan pilih jam lain.`,
      );
    }
    handleFirestoreError(error, OperationType.GET, `slot_locks/${slotLockId}`);
  }

  const bookingRef = doc(db, 'bookings', sanitized.id);
  const batch = writeBatch(db);

  batch.set(slotRef, {
    date: sanitized.date,
    timeSlot: sanitized.timeSlot,
    bookingId: sanitized.id,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(bookingRef, {
    ...sanitized,
    slotLockId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('already-exists')) {
      throw new Error(
        `Maaf, slot ${sanitized.date} jam ${sanitized.timeSlot} WIB baru saja dipesan orang lain. Silakan pilih jam lain.`,
      );
    }
    handleFirestoreError(error, OperationType.WRITE, `bookings/${sanitized.id}`);
  }

  return {
    ...booking,
    ...sanitized,
    slotLockId,
  };
}

export async function updateBookingStatusCloud(
  booking: Booking,
  status: BookingStatus,
): Promise<void> {
  const bookingId = sanitizeFirestoreId(booking.id, 'bk');
  const slotLockId = booking.slotLockId || buildSlotLockId(booking.date, booking.timeSlot);
  const batch = writeBatch(db);

  batch.update(doc(db, 'bookings', bookingId), {
    status,
    updatedAt: serverTimestamp(),
  });

  if (status === 'cancelled') {
    const lockSnap = await getDoc(doc(db, 'slot_locks', slotLockId));
    if (lockSnap.exists() && lockSnap.data()?.bookingId === bookingId) {
      batch.delete(doc(db, 'slot_locks', slotLockId));
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function markBookingPaymentCloud(
  booking: Booking,
  mode: 'dp' | 'paid',
  dpPercent: number,
): Promise<void> {
  const bookingId = sanitizeFirestoreId(booking.id, 'bk');
  const paidAmount =
    mode === 'paid'
      ? booking.totalPrice
      : Math.max(booking.paidAmount, computeDpAmount(booking.totalPrice, dpPercent));
  const paymentStatus =
    mode === 'paid' || paidAmount >= booking.totalPrice ? 'paid' : 'dp_paid';
  const paymentPlan = mode === 'paid' ? booking.paymentPlan : 'dp';
  const nextStatus: BookingStatus =
    booking.status === 'pending' ? 'confirmed' : booking.status;

  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      paidAmount,
      paymentStatus,
      paymentPlan,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function rescheduleBookingCloud(
  booking: Booking,
  newDate: string,
  newTimeSlot: string,
): Promise<void> {
  const bookingId = sanitizeFirestoreId(booking.id, 'bk');
  const oldLockId = booking.slotLockId || buildSlotLockId(booking.date, booking.timeSlot);
  const newLockId = buildSlotLockId(newDate, newTimeSlot);

  if (oldLockId !== newLockId) {
    const targetSnap = await getDoc(doc(db, 'slot_locks', newLockId));
    if (targetSnap.exists()) {
      throw new Error(
        `Slot ${newDate} jam ${newTimeSlot} WIB sudah terisi oleh booking lain.`,
      );
    }
  }

  const batch = writeBatch(db);
  if (oldLockId !== newLockId) {
    const oldSnap = await getDoc(doc(db, 'slot_locks', oldLockId));
    if (oldSnap.exists() && oldSnap.data()?.bookingId === bookingId) {
      batch.delete(doc(db, 'slot_locks', oldLockId));
    }
    batch.set(doc(db, 'slot_locks', newLockId), {
      date: newDate,
      timeSlot: newTimeSlot,
      bookingId,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'bookings', bookingId), {
    date: newDate,
    timeSlot: newTimeSlot,
    slotLockId: newLockId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function deleteBookingCloud(booking: Booking): Promise<void> {
  const bookingId = sanitizeFirestoreId(booking.id, 'bk');
  const slotLockId = booking.slotLockId || buildSlotLockId(booking.date, booking.timeSlot);
  const batch = writeBatch(db);

  batch.delete(doc(db, 'bookings', bookingId));
  const lockSnap = await getDoc(doc(db, 'slot_locks', slotLockId));
  if (lockSnap.exists() && lockSnap.data()?.bookingId === bookingId) {
    batch.delete(doc(db, 'slot_locks', slotLockId));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `bookings/${bookingId}`);
  }
}

export async function sendChatMessageCloud(params: {
  threadId: string;
  threadUserId: string;
  customerName: string;
  customerPhone: string;
  bookingCode?: string;
  senderUid: string;
  senderRole: 'customer' | 'studio';
  text: string;
  isNewThread: boolean;
}): Promise<void> {
  const threadId = sanitizeFirestoreId(params.threadId, 'th');
  const msgId = `msg-${Date.now()}`;
  const cleanText = params.text.trim().slice(0, FIELD_LIMITS.chatTextMax);
  if (!cleanText) return;

  const timestampLabel = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const batch = writeBatch(db);
  const threadRef = doc(db, 'chat_threads', threadId);

  if (params.isNewThread) {
    batch.set(
      threadRef,
      stripUndefined({
        id: threadId,
        userId: sanitizeFirestoreId(params.threadUserId, 'user'),
        customerName: params.customerName.trim().slice(0, FIELD_LIMITS.nameMax) || 'Pelanggan',
        customerPhone: params.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax) || '0800000000',
        bookingCode: params.bookingCode?.trim().slice(0, 24) || undefined,
        lastActivity: timestampLabel,
        unreadForOwner: params.senderRole === 'customer' ? 1 : 0,
        unreadForCustomer: params.senderRole === 'studio' ? 1 : 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } else {
    batch.update(
      threadRef,
      stripUndefined({
        lastActivity: timestampLabel,
        bookingCode: params.bookingCode?.trim().slice(0, 24) || undefined,
        unreadForOwner: params.senderRole === 'customer' ? 1 : 0,
        unreadForCustomer: params.senderRole === 'studio' ? 1 : 0,
        updatedAt: serverTimestamp(),
      }),
    );
  }

  batch.set(doc(db, 'chat_threads', threadId, 'messages', msgId), {
    id: msgId,
    senderId: sanitizeFirestoreId(params.senderUid, 'user'),
    sender: params.senderRole,
    text: cleanText,
    timestampLabel,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chat_threads/${threadId}`);
  }
}

export async function markThreadReadCloud(
  threadId: string,
  viewerRole: 'owner' | 'customer',
): Promise<void> {
  const cleanId = sanitizeFirestoreId(threadId, 'th');
  try {
    await updateDoc(doc(db, 'chat_threads', cleanId), {
      ...(viewerRole === 'owner' ? { unreadForOwner: 0 } : { unreadForCustomer: 0 }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chat_threads/${cleanId}`);
  }
}

export async function saveStudioConfigCloud(settings: StudioSettings): Promise<void> {
  const payload = {
    name: settings.name.trim().slice(0, 80) || 'Stepa Studio',
    category: settings.category.trim().slice(0, 60) || 'Studio Fotografi',
    policy: settings.policy.trim().slice(0, 60) || 'Booking Only',
    address: settings.address.trim().slice(0, 240),
    cityShort: settings.cityShort.trim().slice(0, 80),
    mapsUrl: sanitizeExternalUrl(settings.mapsUrl, STUDIO_PROFILE.mapsUrl),
    whatsappDisplay: settings.whatsappDisplay.trim().slice(0, 30),
    whatsappNumber: settings.whatsappNumber.replace(/\D/g, '').slice(0, 20) || STUDIO_PROFILE.whatsappNumber,
    instagramHandle: settings.instagramHandle.trim().slice(0, 60),
    instagramUrl: sanitizeExternalUrl(settings.instagramUrl, STUDIO_PROFILE.instagramUrl),
    tiktokHandle: settings.tiktokHandle.trim().slice(0, 60),
    tiktokUrl: sanitizeExternalUrl(settings.tiktokUrl, STUDIO_PROFILE.tiktokUrl),
    dpPercent: Math.min(90, Math.max(10, Math.round(settings.dpPercent || 50))),
    bankInfo: settings.bankInfo.trim().slice(0, 100) || 'Transfer Bank / QRIS Studio',
    bankAccountNumber: settings.bankAccountNumber.trim().slice(0, 80) || '-',
    bankAccountHolder: settings.bankAccountHolder.trim().slice(0, 80) || 'Stepa Studio',
    bookingNote: settings.bookingNote.trim().slice(0, 400),
    operatingHours: settings.operatingHours,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'studio_config', 'public'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'studio_config/public');
  }
}

export async function saveServiceCloud(service: StudioService): Promise<void> {
  const id = sanitizeFirestoreId(service.id, 'svc');
  const payload = stripUndefined({
    id,
    name: service.name.trim().slice(0, 100),
    category: service.category.trim().slice(0, 60),
    description: service.description.trim().slice(0, FIELD_LIMITS.serviceDescMax),
    durationHours: Math.min(12, Math.max(0.5, Number(service.durationHours) || 1)),
    price: Math.max(0, Math.min(50_000_000, Math.round(service.price))),
    capacity: service.capacity.trim().slice(0, 60),
    includes: service.includes.slice(0, 12),
    imageUrl: sanitizeImageUrl(service.imageUrl, STUDIO_SERVICES[0].imageUrl),
    accentLabel: service.accentLabel ? service.accentLabel.slice(0, 40) : undefined,
    active: service.active !== false,
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'services', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `services/${id}`);
  }
}

export async function addGalleryItemCloud(item: GalleryItem): Promise<void> {
  const id = sanitizeFirestoreId(item.id, 'gal');
  const safeImage = sanitizeImageUrl(item.imageUrl);
  if (!safeImage || safeImage.length > FIELD_LIMITS.galleryImageMax) {
    throw new Error('Gambar portofolio tidak valid atau ukurannya melebihi batas penyimpanan.');
  }
  const payload = stripUndefined({
    id,
    title: item.title.trim().slice(0, FIELD_LIMITS.galleryTitleMax),
    category: item.category.trim().slice(0, 60),
    serviceId: sanitizeFirestoreId(item.serviceId, 'prewedding'),
    caption: item.caption.trim().slice(0, FIELD_LIMITS.galleryCaptionMax),
    imageUrl: safeImage,
    sourceLabel: item.sourceLabel ? item.sourceLabel.trim().slice(0, 80) : undefined,
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'gallery', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `gallery/${id}`);
  }
}

export async function deleteGalleryItemCloud(itemId: string): Promise<void> {
  const id = sanitizeFirestoreId(itemId, 'gal');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'gallery', id));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `gallery/${id}`);
  }
}

export async function addReviewCloud(review: CustomerReview): Promise<void> {
  const id = sanitizeFirestoreId(review.id, 'rev');
  const payload = stripUndefined({
    id,
    customerName: review.customerName.trim().slice(0, 80),
    role: review.role.trim().slice(0, 80) || 'Pelanggan Stepa Studio',
    serviceName: review.serviceName.trim().slice(0, 100),
    rating: Math.min(5, Math.max(1, Math.round(review.rating))),
    comment: review.comment.trim().slice(0, FIELD_LIMITS.reviewCommentMax),
    date: review.date || formatDateKey(new Date()),
    reply: review.reply?.trim().slice(0, FIELD_LIMITS.reviewCommentMax) || undefined,
    replyDate: review.replyDate || undefined,
    source: review.source === 'Google Maps' ? 'Google Maps' : 'Studio',
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'reviews', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${id}`);
  }
}

export async function replyReviewCloud(
  reviewId: string,
  replyText: string,
  replyDate: string,
): Promise<void> {
  const id = sanitizeFirestoreId(reviewId, 'rev');
  try {
    await updateDoc(doc(db, 'reviews', id), {
      reply: replyText.trim().slice(0, FIELD_LIMITS.reviewCommentMax),
      replyDate,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reviews/${id}`);
  }
}

/**
 * Explicit one-time cloud initialization triggered only by Owner button click.
 * Never called automatically on mount or empty snapshot.
 */
export async function seedInitialStudioDataCloud(
  ownerUid: string,
  includeDemoBookings: boolean,
): Promise<void> {
  const configSnap = await getDoc(doc(db, 'studio_config', 'public'));
  if (configSnap.exists()) {
    return;
  }

  const batch = writeBatch(db);
  const settings = createSeedSettings();

  batch.set(doc(db, 'studio_config', 'public'), {
    name: settings.name,
    category: settings.category,
    policy: settings.policy,
    address: settings.address,
    cityShort: settings.cityShort,
    mapsUrl: settings.mapsUrl,
    whatsappDisplay: settings.whatsappDisplay,
    whatsappNumber: settings.whatsappNumber,
    instagramHandle: settings.instagramHandle,
    instagramUrl: settings.instagramUrl,
    tiktokHandle: settings.tiktokHandle,
    tiktokUrl: settings.tiktokUrl,
    dpPercent: settings.dpPercent,
    bankInfo: settings.bankInfo,
    bankAccountNumber: settings.bankAccountNumber,
    bankAccountHolder: settings.bankAccountHolder,
    bookingNote: settings.bookingNote,
    operatingHours: settings.operatingHours,
    updatedAt: serverTimestamp(),
  });

  for (const service of STUDIO_SERVICES) {
    batch.set(
      doc(db, 'services', service.id),
      stripUndefined({
        ...service,
        active: service.active !== false,
        updatedAt: serverTimestamp(),
      }),
    );
  }

  for (const item of createSeedGallery()) {
    batch.set(
      doc(db, 'gallery', item.id),
      stripUndefined({
        ...item,
        createdAt: serverTimestamp(),
      }),
    );
  }

  for (const rev of createSeedReviews()) {
    batch.set(
      doc(db, 'reviews', rev.id),
      stripUndefined({
        ...rev,
        createdAt: serverTimestamp(),
      }),
    );
  }

  if (includeDemoBookings) {
    for (const bk of createSeedBookings().slice(0, 5)) {
      const sanitized = sanitizeBookingForFirestore(
        { ...bk, source: 'owner_panel' },
        ownerUid,
        true,
      );
      const lockId = buildSlotLockId(sanitized.date, sanitized.timeSlot);
      if (sanitized.status !== 'cancelled') {
        batch.set(doc(db, 'slot_locks', lockId), {
          date: sanitized.date,
          timeSlot: sanitized.timeSlot,
          bookingId: sanitized.id,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'bookings', sanitized.id), {
        ...sanitized,
        slotLockId: lockId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'studio_config/public');
  }
}
