import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CloudUpload, X } from 'lucide-react';
import type {
  Booking,
  BookingStatus,
  ChatMessage,
  ChatThread,
  CustomerReview,
  GalleryItem,
  NavView,
  StudioService,
  StudioSettings,
} from './types/studio';
import {
  STUDIO_SERVICES,
  createSeedGallery,
  createSeedReviews,
  createSeedSettings,
} from './data/seedData';
import {
  auth,
  isBootstrappedOwnerUser,
  signInWithGooglePopup,
  signOutAccount,
  testFirestoreConnection,
} from './firebase';
import {
  addGalleryItemCloud,
  addReviewCloud,
  checkIsCloudAdmin,
  createAtomicBookingCloud,
  deleteBookingCloud,
  deleteGalleryItemCloud,
  markBookingPaymentCloud,
  markThreadReadCloud,
  replyReviewCloud,
  rescheduleBookingCloud,
  saveServiceCloud,
  saveStudioConfigCloud,
  seedInitialStudioDataCloud,
  sendChatMessageCloud,
  subscribeMyBookings,
  subscribeOwnerBookings,
  subscribePublicCatalog,
  subscribeThreadMessages,
  subscribeChatThreads,
  updateBookingStatusCloud,
} from './services/studioCloudService';
import type { SlotLockRecord } from './utils/firestoreValidation';
import {
  computeStudioKpis,
  downloadTextFile,
  formatDateKey,
} from './utils/bookingLogic';
import type { ValidatedBackupData } from './utils/backupValidation';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { BookingFlowView } from './components/BookingFlowView';
import { BookingsManagementView } from './components/BookingsManagementView';
import { PaymentsView } from './components/PaymentsView';
import { GalleryView } from './components/GalleryView';
import { ChatView } from './components/ChatView';
import { AiAssistantView } from './components/AiAssistantView';
import { ReviewsView } from './components/ReviewsView';
import { StudioSettingsView } from './components/StudioSettingsView';
import { CustomerPortalView } from './components/CustomerPortalView';
import { OwnerLoginModal } from './components/OwnerLoginModal';

type PortalMode = 'customer' | 'owner';

interface CloudNotice {
  type: 'error' | 'success';
  message: string;
}

function getFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const msg = error.message;
  if (msg.startsWith('{') && msg.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      if (parsed.error?.toLowerCase().includes('permission')) {
        return 'Akses database ditolak. Pastikan Anda masuk dengan akun Google yang sesuai.';
      }
      return parsed.error || fallback;
    } catch {
      return fallback;
    }
  }
  if (msg.toLowerCase().includes('popup-closed-by-user')) {
    return 'Login Google dibatalkan sebelum selesai.';
  }
  if (msg.toLowerCase().includes('popup-blocked')) {
    return 'Popup login Google diblokir browser. Izinkan popup atau gunakan tombol Pesan via WhatsApp.';
  }
  return msg || fallback;
}

export default function App() {
  const [portalMode, setPortalMode] = useState<PortalMode>('customer');
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | null>(null);

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [authError, setAuthError] = useState('');

  // Public catalog state (synced in real time from Firestore, falls back to bundled catalog until seeded)
  const [settings, setSettings] = useState<StudioSettings>(createSeedSettings);
  const [cloudConfigExists, setCloudConfigExists] = useState(true);
  const [services, setServices] = useState<StudioService[]>(STUDIO_SERVICES);
  const [gallery, setGallery] = useState<GalleryItem[]>(createSeedGallery);
  const [reviews, setReviews] = useState<CustomerReview[]>(createSeedReviews);
  const [slotLocks, setSlotLocks] = useState<SlotLockRecord[]>([]);

  // Owner operational state (auth-gated)
  const [ownerBookings, setOwnerBookings] = useState<Booking[]>([]);
  const [ownerThreadsRaw, setOwnerThreadsRaw] = useState<ChatThread[]>([]);
  const [activeOwnerThreadId, setActiveOwnerThreadId] = useState<string>('');
  const [activeOwnerMessages, setActiveOwnerMessages] = useState<ChatMessage[]>([]);

  // Customer personal state (auth-gated by request.auth.uid)
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [myThreadsRaw, setMyThreadsRaw] = useState<ChatThread[]>([]);
  const [myMessages, setMyMessages] = useState<ChatMessage[]>([]);

  // UI feedback
  const [cloudNotice, setCloudNotice] = useState<CloudNotice | null>(null);
  const [seedingCloud, setSeedingCloud] = useState(false);

  // 1. Test Firestore connectivity once on boot
  useEffect(() => {
    void testFirestoreConnection().then((status) => {
      if (status.offline) {
        setCloudNotice({
          type: 'error',
          message: 'Koneksi ke database cloud sedang offline. Periksa jaringan internet Anda.',
        });
      }
    });
  }, []);

  // 2. Public real-time catalog subscription (zero PII, safe for public visitors)
  useEffect(() => {
    const unsub = subscribePublicCatalog({
      onConfig: (nextSettings, existsInCloud) => {
        setSettings(nextSettings);
        setCloudConfigExists(existsInCloud);
      },
      onServices: setServices,
      onGallery: setGallery,
      onReviews: setReviews,
      onSlotLocks: setSlotLocks,
    });
    return () => unsub();
  }, []);

  // 3. Firebase Auth listener + admin verification
  useEffect(() => {
    let cancelled = false;
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        if (!cancelled) {
          setIsOwner(false);
          setAuthReady(true);
          setAuthLoading(false);
          setPortalMode('customer');
        }
        return;
      }

      if (isBootstrappedOwnerUser(nextUser)) {
        if (!cancelled) {
          setIsOwner(true);
          setAuthReady(true);
          setAuthLoading(false);
          const params = new URLSearchParams(window.location.search);
          if (params.get('mode') === 'owner') {
            setPortalMode('owner');
          }
        }
        return;
      }

      if (nextUser.emailVerified) {
        try {
          const adminExists = await checkIsCloudAdmin(nextUser.uid);
          if (!cancelled) {
            setIsOwner(adminExists);
            if (adminExists && new URLSearchParams(window.location.search).get('mode') === 'owner') {
              setPortalMode('owner');
            }
          }
        } catch {
          if (!cancelled) setIsOwner(false);
        }
      } else if (!cancelled) {
        setIsOwner(false);
      }

      if (!cancelled) {
        setAuthReady(true);
        setAuthLoading(false);
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // 4. Owner-only Firestore subscriptions (strictly gated after authReady && isOwner)
  useEffect(() => {
    if (!authReady || !user || !isOwner) {
      setOwnerBookings([]);
      setOwnerThreadsRaw([]);
      setActiveOwnerMessages([]);
      return;
    }

    const unsubBookings = subscribeOwnerBookings(setOwnerBookings);
    const unsubThreads = subscribeChatThreads('owner', user.uid, (threads) => {
      setOwnerThreadsRaw(threads);
      setActiveOwnerThreadId((prev) =>
        prev && threads.some((t) => t.id === prev) ? prev : (threads[0]?.id ?? ''),
      );
    });

    return () => {
      unsubBookings();
      unsubThreads();
    };
  }, [authReady, user, isOwner]);

  // 5. Active Owner thread messages subscription
  useEffect(() => {
    if (!authReady || !user || !isOwner || !activeOwnerThreadId) {
      setActiveOwnerMessages([]);
      return;
    }
    const unsub = subscribeThreadMessages(activeOwnerThreadId, setActiveOwnerMessages);
    return () => unsub();
  }, [authReady, user, isOwner, activeOwnerThreadId]);

  // 6. Signed-in customer's own bookings & chat thread
  useEffect(() => {
    if (!authReady || !user) {
      setMyBookings([]);
      setMyThreadsRaw([]);
      setMyMessages([]);
      return;
    }

    const unsubMyBookings = subscribeMyBookings(user.uid, setMyBookings);
    const unsubMyThreads = subscribeChatThreads('customer', user.uid, setMyThreadsRaw);

    return () => {
      unsubMyBookings();
      unsubMyThreads();
    };
  }, [authReady, user]);

  const myThread = myThreadsRaw[0] ?? null;

  useEffect(() => {
    if (!authReady || !user || !myThread?.id) {
      setMyMessages([]);
      return;
    }
    const unsub = subscribeThreadMessages(myThread.id, setMyMessages);
    return () => unsub();
  }, [authReady, user, myThread?.id]);

  // Merge activeOwnerMessages into ownerThreads so ChatView renders messages seamlessly
  const ownerThreads = useMemo<ChatThread[]>(
    () =>
      ownerThreadsRaw.map((t) =>
        t.id === activeOwnerThreadId ? { ...t, messages: activeOwnerMessages } : t,
      ),
    [ownerThreadsRaw, activeOwnerThreadId, activeOwnerMessages],
  );

  const todayKey = useMemo(() => formatDateKey(new Date()), []);

  const kpis = useMemo(
    () => computeStudioKpis(ownerBookings, reviews, todayKey),
    [ownerBookings, reviews, todayKey],
  );

  const unreadChats = useMemo(
    () => ownerThreads.reduce((sum, t) => sum + t.unreadCount, 0),
    [ownerThreads],
  );

  const pendingBookings = useMemo(
    () => ownerBookings.filter((b) => b.status === 'pending').length,
    [ownerBookings],
  );

  // Auth Handlers
  const handleSignInCustomerGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const signedUser = await signInWithGooglePopup();
      return signedUser;
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal masuk dengan akun Google.'),
      });
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignInOwnerGoogle = useCallback(async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const signedUser = await signInWithGooglePopup();
      const verifiedOwner =
        isBootstrappedOwnerUser(signedUser) ||
        (signedUser.emailVerified && (await checkIsCloudAdmin(signedUser.uid)));
      setIsOwner(verifiedOwner);
      if (verifiedOwner) {
        setOwnerModalOpen(false);
        setPortalMode('owner');
        setActiveView('dashboard');
      }
    } catch (error) {
      setAuthError(getFriendlyErrorMessage(error, 'Gagal membuka login Google.'));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutAccount();
      setIsOwner(false);
      setPortalMode('customer');
      setOwnerModalOpen(false);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal keluar dari akun.'),
      });
    }
  }, []);

  // Navigation Handlers
  const handleNavigate = (view: NavView) => {
    if (view !== 'book') {
      setPreselectedServiceId(null);
    }
    setActiveView(view);
    window.scrollTo(0, 0);
  };

  const handleStartBookingWithService = (serviceId: string) => {
    setPreselectedServiceId(serviceId);
    setActiveView('book');
    window.scrollTo(0, 0);
  };

  // Seed Cloud Catalog (explicit Owner click only)
  const handleSeedInitialCloud = async (includeDemoBookings: boolean) => {
    if (!user || !isOwner || seedingCloud) return;
    setSeedingCloud(true);
    try {
      await seedInitialStudioDataCloud(user.uid, includeDemoBookings);
      setCloudNotice({
        type: 'success',
        message: includeDemoBookings
          ? 'Katalog resmi Stepa Studio dan 5 booking contoh berhasil disimpan ke database.'
          : 'Katalog resmi Stepa Studio berhasil diaktifkan di database.',
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal mengaktifkan katalog database.'),
      });
    } finally {
      setSeedingCloud(false);
    }
  };

  // Booking CRUD Handlers (Cloud)
  const handleCustomerCreateBooking = async (
    booking: Booking,
    actorUser: User,
  ): Promise<Booking> => {
    const actorIsAdmin =
      isBootstrappedOwnerUser(actorUser) || (isOwner && actorUser.uid === user?.uid);
    const saved = await createAtomicBookingCloud(
      { ...booking, source: 'customer_web' },
      actorUser.uid,
      actorIsAdmin,
    );
    setCloudNotice({
      type: 'success',
      message: `Pesanan ${saved.code} berhasil masuk ke jadwal Stepa Studio.`,
    });
    return saved;
  };

  const handleCancelMyBooking = async (booking: Booking) => {
    try {
      await updateBookingStatusCloud(booking, 'cancelled');
      setCloudNotice({
        type: 'success',
        message: `Pesanan ${booking.code} berhasil dibatalkan dan slot telah dilepas.`,
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal membatalkan pesanan.'),
      });
    }
  };

  const handleOwnerCreateBooking = async (booking: Booking): Promise<void> => {
    if (!user || !isOwner) {
      throw new Error('Sesi Owner tidak aktif. Silakan masuk ulang.');
    }
    const saved = await createAtomicBookingCloud(
      { ...booking, source: 'owner_panel' },
      user.uid,
      true,
    );
    setCloudNotice({
      type: 'success',
      message: `Booking ${saved.code} tersimpan dan slot langsung terkunci di website pelanggan.`,
    });
  };

  const handleUpdateBookingStatus = async (bookingId: string, status: BookingStatus) => {
    const target = ownerBookings.find((b) => b.id === bookingId);
    if (!target) return;
    try {
      await updateBookingStatusCloud(target, status);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal memperbarui status booking.'),
      });
    }
  };

  const handleMarkBookingPaid = async (bookingId: string) => {
    const target = ownerBookings.find((b) => b.id === bookingId);
    if (!target) return;
    try {
      await markBookingPaymentCloud(target, 'paid', settings.dpPercent);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal mencatat pelunasan.'),
      });
    }
  };

  const handleMarkBookingDpPaid = async (bookingId: string) => {
    const target = ownerBookings.find((b) => b.id === bookingId);
    if (!target) return;
    try {
      await markBookingPaymentCloud(target, 'dp', settings.dpPercent);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal mencatat DP.'),
      });
    }
  };

  const handleRescheduleBooking = async (
    bookingId: string,
    date: string,
    timeSlot: string,
  ) => {
    const target = ownerBookings.find((b) => b.id === bookingId);
    if (!target) return;
    try {
      await rescheduleBookingCloud(target, date, timeSlot);
      setCloudNotice({
        type: 'success',
        message: `Jadwal ${target.code} dipindahkan ke ${date} pukul ${timeSlot} WIB.`,
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal menjadwal ulang booking.'),
      });
    }
  };

  const handleDeleteBooking = async (bookingId: string) => {
    const target = ownerBookings.find((b) => b.id === bookingId);
    if (!target) return;
    try {
      await deleteBookingCloud(target);
      setCloudNotice({
        type: 'success',
        message: `Booking ${target.code} dihapus dan slot dibuka kembali.`,
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal menghapus booking.'),
      });
    }
  };

  // Chat Handlers (Cloud)
  const handleSelectOwnerThread = useCallback((threadId: string) => {
    setActiveOwnerThreadId(threadId);
  }, []);

  const handleSendOwnerChatMessage = async (threadId: string, text: string) => {
    if (!user || !isOwner) return;
    const thread = ownerThreadsRaw.find((t) => t.id === threadId);
    if (!thread) return;
    try {
      await sendChatMessageCloud({
        threadId,
        threadUserId: thread.userId || user.uid,
        customerName: thread.customerName,
        customerPhone: thread.customerPhone,
        bookingCode: thread.bookingCode,
        senderUid: user.uid,
        senderRole: 'studio',
        text,
        isNewThread: false,
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal mengirim balasan obrolan.'),
      });
    }
  };

  const handleMarkThreadRead = async (threadId: string) => {
    if (!user || !isOwner) return;
    try {
      await markThreadReadCloud(threadId, 'owner');
    } catch {
      // Non-blocking read receipt
    }
  };

  const handleSendCustomerChat = async (params: {
    text: string;
    customerName: string;
    customerPhone: string;
    bookingCode?: string;
  }) => {
    const actor = user ?? (await handleSignInCustomerGoogle());
    if (!actor) {
      throw new Error('Silakan masuk dengan akun Google terlebih dahulu untuk mengirim chat.');
    }
    const threadId = myThread?.id || actor.uid;
    await sendChatMessageCloud({
      threadId,
      threadUserId: actor.uid,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      bookingCode: params.bookingCode,
      senderUid: actor.uid,
      senderRole: 'customer',
      text: params.text,
      isNewThread: !myThread,
    });
  };

  // Reviews, Gallery, Services & Settings Handlers (Cloud)
  const handleAddReview = async (review: CustomerReview) => {
    try {
      await addReviewCloud(review);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal menyimpan ulasan.'),
      });
    }
  };

  const handleReplyReview = async (reviewId: string, replyText: string) => {
    try {
      await replyReviewCloud(reviewId, replyText, formatDateKey(new Date()));
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal mengirim balasan ulasan.'),
      });
    }
  };

  const handleAddGalleryItem = async (item: GalleryItem) => {
    try {
      await addGalleryItemCloud(item);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal menambahkan foto portofolio.'),
      });
    }
  };

  const handleDeleteGalleryItem = async (itemId: string) => {
    try {
      await deleteGalleryItemCloud(itemId);
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal menghapus foto portofolio.'),
      });
    }
  };

  const handleSaveSettings = async (nextSettings: StudioSettings) => {
    try {
      await saveStudioConfigCloud(nextSettings);
      setCloudNotice({
        type: 'success',
        message: 'Informasi dan jam operasional studio tersimpan ke website pelanggan.',
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal menyimpan pengaturan studio.'),
      });
    }
  };

  const handleUpdateService = async (serviceId: string, patch: Partial<StudioService>) => {
    const existing = services.find((s) => s.id === serviceId);
    if (!existing) return;
    try {
      await saveServiceCloud({ ...existing, ...patch });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal memperbarui paket layanan.'),
      });
    }
  };

  const handleExportBackup = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        settings,
        services,
        bookings: ownerBookings,
        reviews,
        gallery,
        threads: ownerThreads,
      },
      null,
      2,
    );
    downloadTextFile(
      `stepa-studio-backup-${formatDateKey(new Date())}.json`,
      payload,
      'application/json;charset=utf-8;',
    );
  };

  const handleImportBackup = async (data: ValidatedBackupData) => {
    try {
      if (data.settings) await saveStudioConfigCloud(data.settings);
      if (data.services) {
        for (const s of data.services) {
          await saveServiceCloud(s);
        }
      }
      if (data.gallery) {
        for (const g of data.gallery) {
          await addGalleryItemCloud(g);
        }
      }
      if (data.reviews) {
        for (const r of data.reviews) {
          await addReviewCloud(r);
        }
      }
      setCloudNotice({
        type: 'success',
        message: 'Data katalog dari file cadangan berhasil disinkronkan ke cloud.',
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Sebagian data cadangan gagal diimpor.'),
      });
    }
  };

  const handleResetDemoData = async () => {
    if (!user || !isOwner) return;
    try {
      await saveStudioConfigCloud(createSeedSettings());
      for (const s of STUDIO_SERVICES) {
        await saveServiceCloud(s);
      }
      setCloudNotice({
        type: 'success',
        message: 'Pengaturan dan paket standar Stepa Studio dipulihkan ke cloud.',
      });
    } catch (error) {
      setCloudNotice({
        type: 'error',
        message: getFriendlyErrorMessage(error, 'Gagal memulihkan data standar.'),
      });
    }
  };

  const noticeToast = cloudNotice ? (
    <div
      role="status"
      className={`fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 shadow-lg flex items-start gap-3 ${
        cloudNotice.type === 'error'
          ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#0F5132]'
      }`}
    >
      <p className="text-xs sm:text-sm font-medium flex-1">{cloudNotice.message}</p>
      <button
        type="button"
        onClick={() => setCloudNotice(null)}
        aria-label="Tutup notifikasi"
        className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  ) : null;

  const ownerCloudBanner =
    !cloudConfigExists && isOwner ? (
      <div className="bg-[#ECFDF5] border border-[#0F5132]/25 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-[#0F5132] text-white flex items-center justify-center shrink-0">
            <CloudUpload className="w-5 h-5" />
          </span>
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#111827]">
              Aktifkan Katalog Resmi Stepa Studio di Database Cloud
            </h2>
            <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">
              Database cloud sudah terhubung, tetapi profil &amp; paket studio belum disimpan ke server. Pilih mode inisialisasi di samping agar Website Pelanggan &amp; Panel Owner tersinkronisasi penuh.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={seedingCloud}
            onClick={() => handleSeedInitialCloud(false)}
            className="px-4 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#9CA3AF] text-white text-xs sm:text-sm font-medium cursor-pointer"
          >
            {seedingCloud ? 'Menyimpan...' : 'Aktifkan Katalog Bersih'}
          </button>
          <button
            type="button"
            disabled={seedingCloud}
            onClick={() => handleSeedInitialCloud(true)}
            className="px-4 py-2.5 rounded-lg border border-[#0F5132] bg-white hover:bg-[#ECFDF5] disabled:opacity-50 text-[#0F5132] text-xs sm:text-sm font-medium cursor-pointer"
          >
            Isi Katalog + 5 Contoh Booking
          </button>
        </div>
      </div>
    ) : null;

  // Render Owner Operational Panel ONLY when verified owner is authenticated & active mode is 'owner'
  if (portalMode === 'owner' && user && isOwner) {
    return (
      <>
        <AppShell
          activeView={activeView}
          onNavigate={handleNavigate}
          unreadChats={unreadChats}
          pendingBookings={pendingBookings}
          ownerEmail={user.email}
          onSwitchToCustomerView={() => {
            setPortalMode('customer');
            window.scrollTo(0, 0);
          }}
          onSignOutOwner={handleSignOut}
        >
          {activeView === 'dashboard' ? (
            <DashboardView
              bookings={ownerBookings}
              reviews={reviews}
              services={services}
              settings={settings}
              kpis={kpis}
              unreadChats={unreadChats}
              cloudBanner={ownerCloudBanner}
              onNavigate={handleNavigate}
              onStartBookingWithService={handleStartBookingWithService}
              onUpdateBookingStatus={handleUpdateBookingStatus}
              onMarkBookingPaid={handleMarkBookingPaid}
              onMarkBookingDpPaid={handleMarkBookingDpPaid}
            />
          ) : null}

          {activeView === 'book' ? (
            <BookingFlowView
              key={preselectedServiceId ?? 'default'}
              bookings={ownerBookings}
              services={services}
              settings={settings}
              initialServiceId={preselectedServiceId}
              onCreateBooking={handleOwnerCreateBooking}
              onMarkBookingPaid={handleMarkBookingPaid}
              onViewBookings={() => handleNavigate('bookings')}
            />
          ) : null}

          {activeView === 'bookings' ? (
            <BookingsManagementView
              bookings={ownerBookings}
              settings={settings}
              onUpdateStatus={handleUpdateBookingStatus}
              onMarkPaid={handleMarkBookingPaid}
              onMarkDpPaid={handleMarkBookingDpPaid}
              onRescheduleBooking={handleRescheduleBooking}
              onDeleteBooking={handleDeleteBooking}
              onStartNewBooking={() => handleNavigate('book')}
            />
          ) : null}

          {activeView === 'payments' ? (
            <PaymentsView
              bookings={ownerBookings}
              kpis={kpis}
              settings={settings}
              onMarkPaid={handleMarkBookingPaid}
              onMarkDpPaid={handleMarkBookingDpPaid}
            />
          ) : null}

          {activeView === 'gallery' ? (
            <GalleryView
              items={gallery}
              services={services}
              settings={settings}
              onAddItem={handleAddGalleryItem}
              onDeleteItem={handleDeleteGalleryItem}
              onBookService={handleStartBookingWithService}
            />
          ) : null}

          {activeView === 'chat' ? (
            <ChatView
              threads={ownerThreads}
              settings={settings}
              onSendMessage={handleSendOwnerChatMessage}
              onMarkThreadRead={handleMarkThreadRead}
              onSelectThread={handleSelectOwnerThread}
            />
          ) : null}

          {activeView === 'ai' ? (
            <AiAssistantView
              bookings={ownerBookings}
              reviews={reviews}
              services={services}
              settings={settings}
              kpis={kpis}
            />
          ) : null}

          {activeView === 'reviews' ? (
            <ReviewsView
              reviews={reviews}
              services={services}
              mapsUrl={settings.mapsUrl}
              onAddReview={handleAddReview}
              onReplyReview={handleReplyReview}
            />
          ) : null}

          {activeView === 'settings' ? (
            <StudioSettingsView
              settings={settings}
              services={services}
              onSaveSettings={handleSaveSettings}
              onUpdateService={handleUpdateService}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onResetDemoData={handleResetDemoData}
            />
          ) : null}
        </AppShell>
        {noticeToast}
      </>
    );
  }

  // Public Customer Portal (Default)
  return (
    <>
      <CustomerPortalView
        user={user}
        isOwner={isOwner}
        authLoading={authLoading}
        settings={settings}
        services={services}
        gallery={gallery}
        reviews={reviews}
        slotLocks={slotLocks}
        myBookings={myBookings}
        myThread={myThread}
        myMessages={myMessages}
        onOpenOwnerLogin={() => {
          setAuthError('');
          setOwnerModalOpen(true);
        }}
        onSwitchToOwnerPanel={() => {
          if (isOwner) {
            setPortalMode('owner');
            setActiveView('dashboard');
            window.scrollTo(0, 0);
          } else {
            setOwnerModalOpen(true);
          }
        }}
        onSignInCustomerGoogle={handleSignInCustomerGoogle}
        onSignOut={handleSignOut}
        onSubmitCustomerBooking={handleCustomerCreateBooking}
        onCancelMyBooking={handleCancelMyBooking}
        onSendCustomerChat={handleSendCustomerChat}
      />

      <OwnerLoginModal
        open={ownerModalOpen}
        user={user}
        isOwner={isOwner}
        loading={authLoading}
        error={authError}
        onClose={() => setOwnerModalOpen(false)}
        onSignInGoogle={handleSignInOwnerGoogle}
        onSignOut={handleSignOut}
        onEnterOwnerPanel={() => {
          setOwnerModalOpen(false);
          setPortalMode('owner');
          setActiveView('dashboard');
          window.scrollTo(0, 0);
        }}
      />

      {noticeToast}
    </>
  );
}
