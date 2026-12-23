import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Images,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  QrCode,
  Send,
  Star,
  Store,
  Users,
  X,
} from 'lucide-react';
import type {
  Booking,
  ChatMessage,
  ChatThread,
  CustomerReview,
  GalleryItem,
  PaymentMethod,
  PaymentPlan,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { STUDIO_ADDONS, STUDIO_ASSETS, STUDIO_PROFILE } from '../data/seedData';
import type { SlotLockRecord } from '../utils/firestoreValidation';
import {
  INDO_MONTHS,
  INDO_WEEKDAYS_SHORT,
  TIME_SLOTS,
  calculateAddOnTotal,
  calculateBookingTotal,
  calculateTimeEnd,
  formatDateIndo,
  formatDateKey,
  formatDateShortIndo,
  formatDurationLabel,
  formatRupiah,
  generateBookingCode,
  getCalendarDays,
  getPaymentMethodLabel,
  getPaymentStatusLabel,
  getStatusLabel,
  isStudioClosedOnDate,
  mergeBlockedSlotsForDate,
  normalizePhoneToWa,
  validateCustomerForm,
} from '../utils/bookingLogic';
import { buildSafeWhatsAppUrl, sanitizeExternalUrl } from '../utils/urlSafety';
import { StudioImage } from './StudioImage';

type CustomerTab = 'home' | 'book' | 'gallery' | 'reviews' | 'orders';
type WizardStep = 1 | 2 | 3 | 4;

interface CustomerPortalViewProps {
  user: User | null;
  isOwner: boolean;
  authLoading: boolean;
  settings: StudioSettings;
  services: StudioService[];
  gallery: GalleryItem[];
  reviews: CustomerReview[];
  slotLocks: SlotLockRecord[];
  myBookings: Booking[];
  myThread: ChatThread | null;
  myMessages: ChatMessage[];
  onOpenOwnerLogin: () => void;
  onSwitchToOwnerPanel: () => void;
  onSignInCustomerGoogle: () => Promise<User | null>;
  onSignOut: () => void;
  onSubmitCustomerBooking: (booking: Booking, actorUser: User) => Promise<Booking>;
  onCancelMyBooking: (booking: Booking) => Promise<void>;
  onSendCustomerChat: (params: {
    text: string;
    customerName: string;
    customerPhone: string;
    bookingCode?: string;
  }) => Promise<void>;
}

const PAYMENT_METHODS: Array<{
  id: PaymentMethod;
  title: string;
  desc: string;
  icon: typeof QrCode;
}> = [
  { id: 'qris', title: 'QRIS Studio', desc: 'GoPay, OVO, DANA, ShopeePay, M-Banking', icon: QrCode },
  { id: 'bank_transfer', title: 'Transfer Bank', desc: 'Transfer rekening resmi studio', icon: Building2 },
  { id: 'studio', title: 'Bayar di Studio', desc: 'Pelunasan langsung di lokasi sesi', icon: Store },
];

export function CustomerPortalView({
  user,
  isOwner,
  authLoading,
  settings,
  services,
  gallery,
  reviews,
  slotLocks,
  myBookings,
  myThread,
  myMessages,
  onOpenOwnerLogin,
  onSwitchToOwnerPanel,
  onSignInCustomerGoogle,
  onSignOut,
  onSubmitCustomerBooking,
  onCancelMyBooking,
  onSendCustomerChat,
}: CustomerPortalViewProps) {
  const [activeTab, setActiveTab] = useState<CustomerTab>('home');

  // Booking wizard state
  const today = useMemo(() => new Date(), []);
  const todayKey = formatDateKey(today);
  const availableServices = useMemo(() => {
    const active = services.filter((s) => s.active !== false);
    return active.length > 0 ? active : services;
  }, [services]);

  const firstOpenDateKey = useMemo(() => {
    const probe = new Date(today);
    for (let i = 0; i < 14; i += 1) {
      const k = formatDateKey(probe);
      if (!isStudioClosedOnDate(k, settings.operatingHours)) return k;
      probe.setDate(probe.getDate() + 1);
    }
    return todayKey;
  }, [today, todayKey, settings.operatingHours]);

  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    availableServices[0]?.id ?? 'prewedding',
  );
  const [addOnIds, setAddOnIds] = useState<string[]>([]);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(firstOpenDateKey);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [guests, setGuests] = useState<number>(2);
  const [notes, setNotes] = useState('');
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlan>('dp');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [slotError, setSlotError] = useState<string>('');
  const [submitError, setSubmitError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Gallery state
  const [galleryCategory, setGalleryCategory] = useState<string>('Semua');
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  // Customer chat state
  const [chatDraft, setChatDraft] = useState('');
  const [chatPhoneDraft, setChatPhoneDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const selectedService =
    availableServices.find((s) => s.id === selectedServiceId) ?? availableServices[0];

  const addOnTotal = useMemo(() => calculateAddOnTotal(addOnIds, STUDIO_ADDONS), [addOnIds]);

  const totals = useMemo(
    () =>
      calculateBookingTotal(
        selectedService?.price ?? 0,
        addOnTotal,
        paymentPlan,
        settings.dpPercent,
      ),
    [selectedService?.price, addOnTotal, paymentPlan, settings.dpPercent],
  );

  const calendarCells = useMemo(
    () => getCalendarDays(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const blockedSlots = useMemo(
    () => mergeBlockedSlotsForDate(selectedDate, myBookings, slotLocks),
    [selectedDate, myBookings, slotLocks],
  );

  const todayHours = useMemo(
    () => settings.operatingHours.find((d) => d.dayIndex === today.getDay()),
    [settings.operatingHours, today],
  );

  const galleryCategories = useMemo(() => {
    const set = new Set<string>(gallery.map((g) => g.category));
    return ['Semua', ...Array.from(set)];
  }, [gallery]);

  const filteredGallery = useMemo(() => {
    if (galleryCategory === 'Semua') return gallery;
    return gallery.filter((g) => g.category === galleryCategory);
  }, [gallery, galleryCategory]);

  const lightboxItem = lightboxId ? gallery.find((g) => g.id === lightboxId) ?? null : null;

  const activeCreatedBooking = createdBooking
    ? myBookings.find((b) => b.id === createdBooking.id) ?? createdBooking
    : null;

  const navigateTab = (tab: CustomerTab) => {
    setActiveTab(tab);
    window.scrollTo(0, 0);
  };

  const startBookingForService = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setWizardStep(2);
    setCreatedBooking(null);
    setSubmitError('');
    navigateTab('book');
  };

  const toggleAddOn = (id: string) => {
    setAddOnIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const buildPendingBookingDraft = (uid: string): Booking => {
    const code = generateBookingCode(slotLocks.length + myBookings.length, selectedDate);
    return {
      id: `bk-${Date.now()}`,
      userId: uid,
      code,
      serviceId: selectedService.id,
      serviceName: selectedService.name,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      date: selectedDate,
      timeSlot: selectedSlot,
      durationHours: selectedService.durationHours,
      guests,
      addOnIds: [...addOnIds],
      addOnTotal,
      basePrice: selectedService.price,
      totalPrice: totals.totalPrice,
      paidAmount: 0,
      paymentPlan,
      paymentMethod,
      paymentStatus: 'unpaid',
      status: 'pending',
      source: 'customer_web',
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    };
  };

  const buildWhatsAppOrderMessage = (bookingCode?: string): string => {
    const addOnNames = STUDIO_ADDONS.filter((a) => addOnIds.includes(a.id))
      .map((a) => a.name)
      .join(', ');
    const lines = [
      `Halo ${settings.name}, saya ingin memesan jadwal sesi foto${bookingCode ? ` (Kode: ${bookingCode})` : ''}:`,
      `Nama: ${customerName.trim() || '-'}`,
      `WhatsApp: ${customerPhone.trim() || '-'}`,
      `Paket: ${selectedService.name}`,
      ...(addOnNames ? [`Tambahan: ${addOnNames}`] : []),
      `Tanggal: ${formatDateIndo(selectedDate, true)}`,
      `Jam: ${selectedSlot || '-'} WIB (${formatDurationLabel(selectedService.durationHours)})`,
      `Jumlah Orang: ${guests} orang`,
      `Rencana Bayar: ${paymentPlan === 'dp' ? `DP ${settings.dpPercent}% (${formatRupiah(totals.dueNow)})` : `Lunas (${formatRupiah(totals.totalPrice)})`} via ${getPaymentMethodLabel(paymentMethod)}`,
      ...(notes.trim() ? [`Catatan: ${notes.trim()}`] : []),
      'Mohon konfirmasi ketersediaan slot & detail pembayarannya ya kak.',
    ];
    return lines.join('\n');
  };

  const validateBeforeSubmit = (): boolean => {
    const validation = validateCustomerForm({
      customerName,
      customerPhone,
      customerEmail: customerEmail.trim() || user?.email || '',
      guests,
    });
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return false;
    }
    if (!selectedSlot) {
      setWizardStep(2);
      setSlotError('Pilih salah satu jam sesi yang tersedia terlebih dahulu.');
      return false;
    }
    setFormErrors({});
    setSubmitError('');
    return true;
  };

  const handleCloudOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeSubmit()) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      const actor = user ?? (await onSignInCustomerGoogle());
      if (!actor) {
        setSubmitError(
          'Login Google dibatalkan atau terblokir browser. Anda tetap bisa kirim pesanan lewat tombol WhatsApp di bawah.',
        );
        return;
      }
      const draft = buildPendingBookingDraft(actor.uid);
      if (!draft.customerEmail && actor.email) {
        draft.customerEmail = actor.email;
      }
      const saved = await onSubmitCustomerBooking(draft, actor);
      setCreatedBooking(saved);
      setWizardStep(4);
      window.scrollTo(0, 0);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan booking ke studio. Silakan coba lagi atau kirim via WhatsApp.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleWhatsAppFallbackClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!validateBeforeSubmit()) {
      e.preventDefault();
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatDraft.trim();
    if (!clean) return;
    setChatError('');
    setSendingChat(true);
    try {
      const effectiveName =
        myBookings[0]?.customerName || user?.displayName || 'Pelanggan Stepa';
      const effectivePhone =
        myThread?.customerPhone ||
        myBookings[0]?.customerPhone ||
        chatPhoneDraft.trim() ||
        '0800000000';
      await onSendCustomerChat({
        text: clean,
        customerName: effectiveName,
        customerPhone: effectivePhone,
        bookingCode: myBookings[0]?.code,
      });
      setChatDraft('');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Gagal mengirim pesan.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] flex flex-col">
      {/* Clean Public Header */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E5E7EB]">
        <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateTab('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0F5132] text-white flex items-center justify-center font-display font-bold text-sm">
              S
            </span>
            <div className="leading-tight">
              <p className="font-display font-bold text-sm sm:text-base text-[#111827] whitespace-nowrap">
                {settings.name}
              </p>
              <p className="text-[11px] text-[#6B7280] hidden sm:block">
                {settings.policy} · {settings.cityShort}
              </p>
            </div>
          </button>

          {/* Desktop nav links */}
          <nav aria-label="Menu website pelanggan" className="hidden md:flex items-center gap-1">
            {(
              [
                { id: 'home', label: 'Beranda' },
                { id: 'book', label: 'Pesan Jadwal' },
                { id: 'gallery', label: 'Galeri' },
                { id: 'reviews', label: 'Ulasan' },
                { id: 'orders', label: 'Pesanan Saya' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateTab(tab.id)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0F5132]/8 text-[#0F5132]'
                      : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'orders' && myBookings.length > 0 ? (
                    <span className="ml-1.5 font-mono text-xs text-[#0F5132]">
                      ({myBookings.length})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            {isOwner ? (
              <button
                type="button"
                onClick={onSwitchToOwnerPanel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#0F5132] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#0F5132] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Panel Owner</span>
              </button>
            ) : (
              <>
                {user ? (
                  <button
                    type="button"
                    onClick={onSignOut}
                    title={`Masuk sebagai ${user.email ?? ''}`}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#374151] whitespace-nowrap cursor-pointer"
                  >
                    <span className="max-w-[110px] truncate">{user.displayName || 'Akun Saya'}</span>
                    <LogOut className="w-3.5 h-3.5 text-[#6B7280]" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onOpenOwnerLogin}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#374151] whitespace-nowrap cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>Owner</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => navigateTab('book')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4 shrink-0" />
              <span>Booking</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Public Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12 space-y-8">
        {/* HOME TAB */}
        {activeTab === 'home' ? (
          <div className="space-y-10">
            {/* Hero */}
            <section className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden">
              <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <p className="inline-flex items-center gap-2 text-xs font-medium text-[#0F5132]">
                    <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
                    <span>
                      {settings.policy} · Google Maps {STUDIO_PROFILE.mapsRating.toFixed(1).replace('.', ',')} ({STUDIO_PROFILE.mapsReviewCount} ulasan) · {settings.cityShort}
                    </span>
                  </p>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#111827] leading-[1.15] [text-wrap:balance]">
                    Abadikan Momen Spesial Anda di {settings.name}
                  </h1>
                  <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed max-w-xl">
                    Studio fotografi privat dengan sistem <strong className="font-semibold text-[#111827]">Booking Only</strong> agar setiap sesi nyaman tanpa antre. Cek jadwal kosong secara real-time, kirim booking langsung ke owner, atau konsultasi via WhatsApp.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigateTab('book')}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium transition-colors cursor-pointer"
                    >
                      <span>Pilih Paket &amp; Jadwal</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <a
                      href={buildSafeWhatsAppUrl(
                        settings.whatsappNumber,
                        `Halo ${settings.name}, saya ingin menanyakan jadwal sesi foto.`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-sm font-medium text-[#111827]"
                    >
                      <MessageCircle className="w-4 h-4 text-[#0F5132]" />
                      <span>Chat WhatsApp Studio</span>
                    </a>
                  </div>

                  <div className="pt-4 border-t border-[#F3F4F6] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#4B5563]">
                    <div className="flex items-start gap-2">
                      <Clock className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#111827]">Jadwal Hari Ini</p>
                        <p>
                          {todayHours?.isOpen
                            ? `Buka ${todayHours.openTime}–${todayHours.closeTime} WIB`
                            : 'Hari ini Libur'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#111827]">Lokasi Studio</p>
                        <p className="line-clamp-2">{settings.address}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-0 bg-[#ECEEF0]">
                <StudioImage
                  src={STUDIO_ASSETS.heroStudio}
                  alt="Stepa Studio Tuban"
                  fallbackTitle={settings.name}
                  className="w-full h-full object-cover lg:absolute lg:inset-0"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-5 text-white flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-white/90">{settings.category}</p>
                    <p className="text-sm font-semibold">{settings.whatsappDisplay}</p>
                  </div>
                  <a
                    href={sanitizeExternalUrl(settings.mapsUrl, STUDIO_PROFILE.mapsUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/95 text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <span>Rute Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </section>

            {/* Packages Grid */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#111827]">
                    Pilihan Paket Foto Resmi
                  </h2>
                  <p className="text-sm text-[#6B7280]">
                    Harga &amp; durasi transparan. Pilih paket untuk langsung melihat jam tersedia.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTab('gallery')}
                  className="inline-flex items-center gap-1 text-sm font-medium text-[#0F5132] hover:underline cursor-pointer w-fit"
                >
                  <span>Lihat galeri hasil foto</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {availableServices.map((service) => (
                  <div
                    key={service.id}
                    className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[16/10] w-full bg-[#ECEEF0] overflow-hidden">
                      <StudioImage
                        src={service.imageUrl}
                        alt={service.name}
                        fallbackTitle={service.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <p className="text-xs text-[#6B7280]">
                          {service.category} · {formatDurationLabel(service.durationHours)} · {service.capacity}
                        </p>
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-base font-bold text-[#111827]">
                            {service.name}
                          </h3>
                          <span className="font-mono text-sm font-bold text-[#0F5132] whitespace-nowrap tabular-nums">
                            {formatRupiah(service.price)}
                          </span>
                        </div>
                        <p className="text-xs text-[#4B5563] leading-relaxed">
                          {service.description}
                        </p>
                        <ul className="space-y-1 pt-1 text-xs text-[#4B5563]">
                          {service.includes.map((inc) => (
                            <li key={inc} className="flex items-center gap-2">
                              <Check className="w-3.5 h-3.5 text-[#0F5132] shrink-0" />
                              <span>{inc}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        onClick={() => startBookingForService(service.id)}
                        className="w-full py-2.5 px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                      >
                        Pesan Paket Ini
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Trust Strip: Maps Reviews */}
            <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#111827]">
                    Kata Pelanggan {settings.name}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    Rating {STUDIO_PROFILE.mapsRating.toFixed(1).replace('.', ',')} ★ di Google Maps ({STUDIO_PROFILE.mapsReviewCount} ulasan pengunjung)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTab('reviews')}
                  className="text-xs sm:text-sm font-medium text-[#0F5132] hover:underline cursor-pointer w-fit"
                >
                  Semua ulasan →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {reviews.slice(0, 3).map((rev) => (
                  <article key={rev.id} className="p-4 rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111827]">{rev.customerName}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-[#B45309]">
                        <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
                        {rev.rating}.0
                      </span>
                    </div>
                    <p className="text-xs text-[#374151] leading-relaxed">"{rev.comment}"</p>
                    <p className="text-[11px] text-[#6B7280]">{rev.serviceName}</p>
                  </article>
                ))}
              </div>
            </section>
          </div>
        ) : null}

        {/* BOOKING WIZARD TAB */}
        {activeTab === 'book' ? (
          <div className="space-y-6">
            <div className="space-y-1">
              <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
                Pesan Jadwal Foto Online
              </h1>
              <p className="text-sm text-[#6B7280]">
                Pilih paket dan jam yang masih kosong. Pesanan langsung masuk ke sistem {settings.name} dan dapat dikonfirmasi ke WhatsApp.
              </p>
            </div>

            <ol
              aria-label="Tahapan pemesanan pelanggan"
              className="grid grid-cols-4 gap-2 sm:gap-3 bg-white border border-[#E5E7EB] rounded-xl p-2 sm:p-3"
            >
              {(
                [
                  { step: 1 as WizardStep, label: 'Pilih Paket' },
                  { step: 2 as WizardStep, label: 'Tanggal & Jam' },
                  { step: 3 as WizardStep, label: 'Data Pemesan' },
                  { step: 4 as WizardStep, label: 'Terkirim' },
                ]
              ).map((item) => {
                const isActive = wizardStep === item.step;
                const isDone = wizardStep > item.step;
                const canClick = item.step < wizardStep && wizardStep !== 4;
                return (
                  <li key={item.step}>
                    <button
                      type="button"
                      disabled={!canClick}
                      onClick={() => canClick && setWizardStep(item.step)}
                      className={`w-full flex items-center justify-center sm:justify-start gap-2 px-2 py-2 sm:px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#0F5132] text-white'
                          : isDone
                          ? 'bg-[#ECFDF5] text-[#0F5132]'
                          : 'text-[#6B7280]'
                      } ${canClick ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono font-semibold shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : isDone
                            ? 'bg-[#0F5132] text-white'
                            : 'bg-[#F3F4F6] text-[#6B7280]'
                        }`}
                      >
                        {isDone ? <Check className="w-3 h-3" strokeWidth={3} /> : item.step}
                      </span>
                      <span className="hidden sm:inline truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className={wizardStep === 4 ? 'lg:col-span-12' : 'lg:col-span-8 space-y-6'}>
                {/* Step 1: Service & Add-ons */}
                {wizardStep === 1 ? (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {availableServices.map((service) => {
                        const selected = service.id === selectedService?.id;
                        return (
                          <button
                            key={service.id}
                            type="button"
                            onClick={() => setSelectedServiceId(service.id)}
                            aria-pressed={selected}
                            className={`text-left bg-white rounded-xl overflow-hidden border transition-colors flex flex-col cursor-pointer ${
                              selected
                                ? 'border-[#0F5132] ring-1 ring-[#0F5132]'
                                : 'border-[#E5E7EB] hover:border-[#9CA3AF]'
                            }`}
                          >
                            <div className="aspect-[16/10] w-full bg-[#ECEEF0] overflow-hidden">
                              <StudioImage
                                src={service.imageUrl}
                                alt={service.name}
                                fallbackTitle={service.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs text-[#6B7280]">
                                  <span>
                                    {service.category} · {formatDurationLabel(service.durationHours)}
                                  </span>
                                  {selected ? (
                                    <span className="font-semibold text-[#0F5132]">Dipilih</span>
                                  ) : null}
                                </div>
                                <h2 className="font-display text-base font-bold text-[#111827]">
                                  {service.name}
                                </h2>
                                <p className="text-xs text-[#4B5563] leading-relaxed">
                                  {service.description}
                                </p>
                              </div>
                              <div className="pt-3 border-t border-[#F3F4F6] flex items-center justify-between">
                                <span className="font-mono text-base font-semibold text-[#111827] tabular-nums">
                                  {formatRupiah(service.price)}
                                </span>
                                <span className="text-xs text-[#6B7280]">{service.capacity}</span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                      <h2 className="font-display text-base font-bold text-[#111827]">
                        Tambahan Opsional
                      </h2>
                      <div className="divide-y divide-[#F3F4F6]">
                        {STUDIO_ADDONS.map((addon) => (
                          <label
                            key={addon.id}
                            className="flex items-center justify-between gap-4 py-3 cursor-pointer hover:bg-[#FAFAFA] px-2 -mx-2 rounded-lg"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={addOnIds.includes(addon.id)}
                                onChange={() => toggleAddOn(addon.id)}
                                className="w-4 h-4 rounded accent-[#0F5132]"
                              />
                              <span className="text-sm font-medium text-[#111827]">{addon.name}</span>
                            </span>
                            <span className="font-mono text-sm text-[#111827] tabular-nums whitespace-nowrap">
                              + {formatRupiah(addon.price)}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setWizardStep(2);
                          window.scrollTo(0, 0);
                        }}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium cursor-pointer"
                      >
                        <span>Lanjut Pilih Jadwal</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Step 2: Live Calendar & Slots */}
                {wizardStep === 2 ? (
                  <div className="space-y-6">
                    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#111827]">
                            Pilih Tanggal Sesi
                          </h2>
                          <p className="text-xs text-[#6B7280]">
                            Terpilih: <span className="font-medium text-[#111827]">{formatDateIndo(selectedDate, true)}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (viewMonth === 0) {
                                setViewMonth(11);
                                setViewYear((y) => y - 1);
                              } else {
                                setViewMonth((m) => m - 1);
                              }
                            }}
                            aria-label="Bulan sebelumnya"
                            className="w-9 h-9 flex items-center justify-center rounded-lg border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#374151] cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="min-w-[130px] text-center text-sm font-semibold text-[#111827]">
                            {INDO_MONTHS[viewMonth]} {viewYear}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (viewMonth === 11) {
                                setViewMonth(0);
                                setViewYear((y) => y + 1);
                              } else {
                                setViewMonth((m) => m + 1);
                              }
                            }}
                            aria-label="Bulan berikutnya"
                            className="w-9 h-9 flex items-center justify-center rounded-lg border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#374151] cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-7 gap-1 text-center">
                        {INDO_WEEKDAYS_SHORT.map((day) => (
                          <div key={day} className="py-2 text-xs font-medium text-[#6B7280]">
                            {day}
                          </div>
                        ))}
                        {calendarCells.map((cell, index) => {
                          if (!cell) return <div key={`empty-${index}`} className="h-11 sm:h-12" />;
                          const key = formatDateKey(cell);
                          const isPast = key < todayKey;
                          const isClosed = isStudioClosedOnDate(key, settings.operatingHours);
                          const isSelected = key === selectedDate;
                          const dayBlockedCount = mergeBlockedSlotsForDate(key, myBookings, slotLocks).length;
                          const isFull = dayBlockedCount >= TIME_SLOTS.length;

                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={isPast || isFull || isClosed}
                              onClick={() => {
                                setSelectedDate(key);
                                const blocked = mergeBlockedSlotsForDate(key, myBookings, slotLocks);
                                if (selectedSlot && blocked.includes(selectedSlot)) {
                                  setSelectedSlot('');
                                }
                                setSlotError('');
                              }}
                              aria-label={`${formatDateIndo(key, true)}${isClosed ? ' (Libur)' : ''}`}
                              aria-pressed={isSelected}
                              className={`h-11 sm:h-12 w-full max-w-[64px] mx-auto rounded-lg flex flex-col items-center justify-center text-sm tabular-nums transition-colors ${
                                isSelected
                                  ? 'bg-[#0F5132] text-white font-semibold'
                                  : isPast || isFull || isClosed
                                  ? 'text-[#D1D5DB] cursor-not-allowed'
                                  : 'text-[#111827] hover:bg-[#F3F4F6] font-medium cursor-pointer'
                              }`}
                            >
                              <span>{cell.getDate()}</span>
                              {!isPast && isClosed ? (
                                <span className="text-[9px] leading-none text-[#9CA3AF] mt-0.5">Libur</span>
                              ) : !isPast && !isSelected && dayBlockedCount > 0 ? (
                                <span className="text-[9px] leading-none text-[#B45309] mt-0.5">
                                  {TIME_SLOTS.length - dayBlockedCount} slot
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display text-base font-bold text-[#111827]">
                            Pilih Jam Sesi (Real-Time)
                          </h2>
                          <p className="text-xs text-[#6B7280]">
                            Durasi {formatDurationLabel(selectedService.durationHours)} · Slot merah/abu sudah terisi
                          </p>
                        </div>
                        <span className="text-xs text-[#6B7280] tabular-nums">
                          {TIME_SLOTS.length - blockedSlots.length} dari {TIME_SLOTS.length} tersedia
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {TIME_SLOTS.map((slot) => {
                          const isBooked = blockedSlots.includes(slot);
                          const isSelected = selectedSlot === slot;
                          const end = calculateTimeEnd(slot, selectedService.durationHours);
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={isBooked}
                              onClick={() => {
                                setSelectedSlot(slot);
                                setSlotError('');
                              }}
                              aria-pressed={isSelected}
                              className={`p-3.5 rounded-lg border text-left transition-colors ${
                                isBooked
                                  ? 'bg-[#F9FAFB] border-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-[#0F5132] border-[#0F5132] text-white cursor-pointer'
                                  : 'bg-white border-[#E5E7EB] hover:border-[#0F5132]/50 text-[#111827] cursor-pointer'
                              }`}
                            >
                              <p className="font-mono text-sm font-semibold tabular-nums">
                                {slot} – {end}
                              </p>
                              <p
                                className={`text-xs mt-0.5 ${
                                  isBooked
                                    ? 'text-[#9CA3AF]'
                                    : isSelected
                                    ? 'text-white/85'
                                    : 'text-[#0F766E]'
                                }`}
                              >
                                {isBooked ? 'Sudah terpesan' : 'Tersedia'}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {slotError ? (
                        <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                          {slotError}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setWizardStep(1);
                          window.scrollTo(0, 0);
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-sm font-medium cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Kembali</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedSlot) {
                            setSlotError('Pilih salah satu jam sesi yang tersedia terlebih dahulu.');
                            return;
                          }
                          setSlotError('');
                          setWizardStep(3);
                          window.scrollTo(0, 0);
                        }}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium cursor-pointer"
                      >
                        <span>Isi Data Pemesan</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Step 3: Customer Info & Combined Cloud + WA Submit */}
                {wizardStep === 3 ? (
                  <form onSubmit={handleCloudOrderSubmit} className="space-y-6" noValidate>
                    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#111827]">
                          Data Pemesan
                        </h2>
                        <p className="text-xs text-[#6B7280]">
                          Digunakan untuk konfirmasi jadwal studio &amp; kode check-in sesi foto Anda.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                          <label htmlFor="cust-name" className="block text-sm font-medium text-[#374151] mb-1.5">
                            Nama Lengkap *
                          </label>
                          <input
                            id="cust-name"
                            type="text"
                            value={customerName}
                            onChange={(e) => {
                              setCustomerName(e.target.value);
                              if (formErrors.customerName) {
                                setFormErrors((prev) => ({ ...prev, customerName: '' }));
                              }
                            }}
                            placeholder="Contoh: Rina & Budi"
                            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm bg-white ${
                              formErrors.customerName ? 'border-[#B91C1C]' : 'border-[#D1D5DB]'
                            }`}
                          />
                          {formErrors.customerName ? (
                            <p role="alert" className="text-xs text-[#B91C1C] mt-1">
                              {formErrors.customerName}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label htmlFor="cust-phone" className="block text-sm font-medium text-[#374151] mb-1.5">
                            Nomor WhatsApp *
                          </label>
                          <input
                            id="cust-phone"
                            type="tel"
                            value={customerPhone}
                            onChange={(e) => {
                              setCustomerPhone(e.target.value);
                              if (formErrors.customerPhone) {
                                setFormErrors((prev) => ({ ...prev, customerPhone: '' }));
                              }
                            }}
                            placeholder="081234567890"
                            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm bg-white ${
                              formErrors.customerPhone ? 'border-[#B91C1C]' : 'border-[#D1D5DB]'
                            }`}
                          />
                          {formErrors.customerPhone ? (
                            <p role="alert" className="text-xs text-[#B91C1C] mt-1">
                              {formErrors.customerPhone}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label htmlFor="cust-email" className="block text-sm font-medium text-[#374151] mb-1.5">
                            Email (Opsional)
                          </label>
                          <input
                            id="cust-email"
                            type="email"
                            value={customerEmail}
                            onChange={(e) => {
                              setCustomerEmail(e.target.value);
                              if (formErrors.customerEmail) {
                                setFormErrors((prev) => ({ ...prev, customerEmail: '' }));
                              }
                            }}
                            placeholder={user?.email || 'Boleh dikosongkan'}
                            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm bg-white ${
                              formErrors.customerEmail ? 'border-[#B91C1C]' : 'border-[#D1D5DB]'
                            }`}
                          />
                          {formErrors.customerEmail ? (
                            <p role="alert" className="text-xs text-[#B91C1C] mt-1">
                              {formErrors.customerEmail}
                            </p>
                          ) : null}
                        </div>

                        <div>
                          <label htmlFor="cust-guests" className="block text-sm font-medium text-[#374151] mb-1.5">
                            Jumlah Orang
                          </label>
                          <div className="relative">
                            <Users className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                              id="cust-guests"
                              type="number"
                              min={1}
                              max={30}
                              value={guests}
                              onChange={(e) => setGuests(Number(e.target.value))}
                              className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm bg-white tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="cust-notes" className="block text-sm font-medium text-[#374151] mb-1.5">
                            Catatan Konsep / Permintaan Khusus (Opsional)
                          </label>
                          <textarea
                            id="cust-notes"
                            rows={3}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Contoh: pilih backdrop krem, request properti kursi klasik..."
                            className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm bg-white resize-none"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-4">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#111827]">
                          Rencana &amp; Metode Pembayaran
                        </h2>
                        <p className="text-xs text-[#6B7280]">
                          Owner akan mengonfirmasi booking setelah DP atau pembayaran Anda diterima.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setPaymentPlan('dp')}
                          aria-pressed={paymentPlan === 'dp'}
                          className={`p-3.5 rounded-lg border text-left cursor-pointer ${
                            paymentPlan === 'dp'
                              ? 'border-[#0F5132] bg-[#ECFDF5]/60'
                              : 'border-[#E5E7EB]'
                          }`}
                        >
                          <p className="text-sm font-semibold text-[#111827]">
                            Bayar DP {settings.dpPercent}% Dulu
                          </p>
                          <p className="font-mono text-xs text-[#0F5132] font-semibold mt-1 tabular-nums">
                            {formatRupiah(
                              calculateBookingTotal(
                                selectedService.price,
                                addOnTotal,
                                'dp',
                                settings.dpPercent,
                              ).dueNow,
                            )}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentPlan('full')}
                          aria-pressed={paymentPlan === 'full'}
                          className={`p-3.5 rounded-lg border text-left cursor-pointer ${
                            paymentPlan === 'full'
                              ? 'border-[#0F5132] bg-[#ECFDF5]/60'
                              : 'border-[#E5E7EB]'
                          }`}
                        >
                          <p className="text-sm font-semibold text-[#111827]">Bayar Lunas (100%)</p>
                          <p className="font-mono text-xs text-[#0F5132] font-semibold mt-1 tabular-nums">
                            {formatRupiah(totals.totalPrice)}
                          </p>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {PAYMENT_METHODS.map((opt) => {
                          const Icon = opt.icon;
                          const active = paymentMethod === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setPaymentMethod(opt.id)}
                              aria-pressed={active}
                              className={`p-3 rounded-lg border text-left flex items-start gap-2.5 cursor-pointer ${
                                active ? 'border-[#0F5132] bg-[#0F5132]/5' : 'border-[#E5E7EB]'
                              }`}
                            >
                              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-[#0F5132]' : 'text-[#6B7280]'}`} />
                              <div>
                                <p className="text-xs font-semibold text-[#111827]">{opt.title}</p>
                                <p className="text-[11px] text-[#6B7280]">{opt.desc}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {submitError ? (
                      <div role="alert" className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
                        {submitError}
                      </div>
                    ) : null}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setWizardStep(2);
                          window.scrollTo(0, 0);
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-sm font-medium cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Kembali</span>
                      </button>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <a
                          href={buildSafeWhatsAppUrl(
                            settings.whatsappNumber,
                            buildWhatsAppOrderMessage(),
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={handleWhatsAppFallbackClick}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#0F5132] bg-white hover:bg-[#ECFDF5] text-[#0F5132] text-sm font-medium cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>Pesan via WhatsApp</span>
                        </a>
                        <button
                          type="submit"
                          disabled={submitting || authLoading}
                          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#D1D5DB] text-white text-sm font-medium cursor-pointer"
                        >
                          <span>
                            {submitting
                              ? 'Mengirim Booking...'
                              : user
                              ? 'Kirim Booking ke Studio'
                              : 'Masuk Google & Booking'}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </form>
                ) : null}

                {/* Step 4: Confirmed Saved + WhatsApp Ping */}
                {wizardStep === 4 && activeCreatedBooking ? (
                  <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 max-w-3xl mx-auto space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5E7EB]">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#0F5132]">
                          Booking Terkirim ke Sistem {settings.name}
                        </p>
                        <h2 className="font-display text-2xl font-bold text-[#111827]">
                          Terima kasih, {activeCreatedBooking.customerName}
                        </h2>
                        <p className="text-sm text-[#6B7280]">
                          Jadwal Anda sudah masuk ke Panel Owner dan slot jam telah dikunci. Silakan kirim konfirmasi ke WhatsApp Owner untuk proses DP/konfirmasi.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 bg-[#F8F9FA] border border-[#E5E7EB] rounded-lg px-4 py-2.5 shrink-0">
                        <span className="font-mono text-base font-bold text-[#111827]">
                          {activeCreatedBooking.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(activeCreatedBooking.code)}
                          aria-label="Salin kode booking"
                          className="p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                        >
                          {copiedCode ? (
                            <Check className="w-4 h-4 text-[#0F5132]" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <dl className="space-y-2 text-sm text-[#4B5563]">
                        <div className="flex justify-between gap-4">
                          <dt className="text-[#6B7280]">Paket</dt>
                          <dd className="font-medium text-[#111827] text-right">{activeCreatedBooking.serviceName}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-[#6B7280]">Tanggal</dt>
                          <dd className="font-medium text-[#111827] text-right">{formatDateIndo(activeCreatedBooking.date, true)}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-[#6B7280]">Jam</dt>
                          <dd className="font-mono font-medium text-[#111827]">
                            {activeCreatedBooking.timeSlot}–{calculateTimeEnd(activeCreatedBooking.timeSlot, activeCreatedBooking.durationHours)} WIB
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-[#6B7280]">Status Booking</dt>
                          <dd className="font-semibold text-[#0F5132]">{getStatusLabel(activeCreatedBooking.status)}</dd>
                        </div>
                        <div className="flex justify-between gap-4 pt-2 border-t border-[#F3F4F6]">
                          <dt className="font-medium text-[#111827]">Total Estimasi</dt>
                          <dd className="font-mono font-bold text-[#111827]">
                            {formatRupiah(activeCreatedBooking.totalPrice)}
                          </dd>
                        </div>
                      </dl>

                      <div className="bg-[#F8F9FA] border border-[#E5E7EB] rounded-xl p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-1.5 text-xs text-[#4B5563]">
                          <p className="font-semibold text-[#111827]">Langkah Selanjutnya</p>
                          <p>
                            Tekan tombol di bawah untuk langsung mengirim kode booking ke WhatsApp {settings.name} ({settings.whatsappDisplay}) beserta konfirmasi {activeCreatedBooking.paymentPlan === 'dp' ? `DP ${settings.dpPercent}%` : 'Pelunasan'}.
                          </p>
                          <p className="pt-1 text-[11px] text-[#6B7280]">
                            Rekening / Kanal: {settings.bankInfo} ({settings.bankAccountNumber})
                          </p>
                        </div>
                        <div className="space-y-2">
                          <a
                            href={buildSafeWhatsAppUrl(
                              settings.whatsappNumber,
                              buildWhatsAppOrderMessage(activeCreatedBooking.code),
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium whitespace-nowrap"
                          >
                            <MessageCircle className="w-4 h-4" />
                            <span>Kirim Konfirmasi ke WhatsApp Owner</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => navigateTab('orders')}
                            className="w-full py-2 px-4 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] cursor-pointer"
                          >
                            Pantau Status di Pesanan Saya
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Sticky Summary */}
              {wizardStep !== 4 && selectedService ? (
                <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
                  <h2 className="font-display text-base font-bold text-[#111827]">Ringkasan Pesanan</h2>
                  <div className="flex items-center gap-3 pb-3 border-b border-[#F3F4F6]">
                    <StudioImage
                      src={selectedService.imageUrl}
                      alt={selectedService.name}
                      fallbackTitle={selectedService.name}
                      className="w-16 h-12 rounded-lg object-cover shrink-0 bg-[#ECEEF0]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] truncate">{selectedService.name}</p>
                      <p className="text-xs text-[#6B7280]">{formatDurationLabel(selectedService.durationHours)}</p>
                    </div>
                  </div>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#6B7280]">Tanggal</dt>
                      <dd className="font-medium text-[#111827]">{formatDateIndo(selectedDate)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#6B7280]">Jam</dt>
                      <dd className="font-mono font-medium text-[#111827]">
                        {selectedSlot ? `${selectedSlot}–${calculateTimeEnd(selectedSlot, selectedService.durationHours)}` : 'Belum dipilih'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#6B7280]">Paket dasar</dt>
                      <dd className="font-mono text-[#111827]">{formatRupiah(selectedService.price)}</dd>
                    </div>
                    {addOnTotal > 0 ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#6B7280]">Tambahan ({addOnIds.length})</dt>
                        <dd className="font-mono text-[#111827]">{formatRupiah(addOnTotal)}</dd>
                      </div>
                    ) : null}
                  </dl>
                  <div className="pt-3 border-t border-[#E5E7EB] space-y-1.5">
                    <div className="flex justify-between items-baseline">
                      <span className="text-sm font-medium text-[#111827]">Total</span>
                      <span className="font-mono text-lg font-bold text-[#111827]">{formatRupiah(totals.totalPrice)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[#0F5132] font-medium">
                      <span>{paymentPlan === 'dp' ? `DP ${settings.dpPercent}%` : 'Bayar Penuh'}</span>
                      <span className="font-mono">{formatRupiah(totals.dueNow)}</span>
                    </div>
                  </div>
                </aside>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* GALLERY TAB */}
        {activeTab === 'gallery' ? (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#111827]">
                  Galeri Portofolio {settings.name}
                </h1>
                <p className="text-sm text-[#6B7280]">
                  Inspirasi gaya foto dan pencahayaan studio kami. Klik foto untuk langsung pesan paket terkait.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={sanitizeExternalUrl(settings.instagramUrl, STUDIO_PROFILE.instagramUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#374151]"
                >
                  <span>IG {settings.instagramHandle}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={sanitizeExternalUrl(settings.tiktokUrl, STUDIO_PROFILE.tiktokUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#374151]"
                >
                  <span>TikTok {settings.tiktokHandle}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#ECEEF0] rounded-lg w-fit max-w-full overflow-x-auto">
              {galleryCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGalleryCategory(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    galleryCategory === cat ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredGallery.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxId(item.id)}
                  className="group text-left bg-white border border-[#E5E7EB] hover:border-[#0F5132]/40 rounded-xl overflow-hidden flex flex-col cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full bg-[#ECEEF0] overflow-hidden">
                    <StudioImage
                      src={item.imageUrl}
                      alt={item.title}
                      fallbackTitle={item.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="text-xs text-[#6B7280]">{item.category}</p>
                    <h2 className="font-display text-[15px] font-semibold text-[#111827]">{item.title}</h2>
                    <p className="text-xs text-[#4B5563] line-clamp-2">{item.caption}</p>
                  </div>
                </button>
              ))}
            </div>

            {lightboxItem ? (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/55 backdrop-blur-[1px]"
                role="dialog"
                aria-modal="true"
                aria-label={lightboxItem.title}
                onClick={() => setLightboxId(null)}
              >
                <div
                  className="w-full max-w-xl bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="relative bg-[#111827] aspect-[4/3] w-full max-h-[55vh]">
                    <StudioImage
                      src={lightboxItem.imageUrl}
                      alt={lightboxItem.title}
                      fallbackTitle={lightboxItem.title}
                      className="w-full h-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxId(null)}
                      aria-label="Tutup pratinjau"
                      className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 text-[#111827] flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="p-5 space-y-3">
                    <h2 className="font-display text-lg font-bold text-[#111827]">{lightboxItem.title}</h2>
                    <p className="text-sm text-[#4B5563]">{lightboxItem.caption}</p>
                    <div className="flex justify-end pt-2 border-t border-[#E5E7EB]">
                      <button
                        type="button"
                        onClick={() => {
                          setLightboxId(null);
                          startBookingForService(lightboxItem.serviceId);
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium cursor-pointer"
                      >
                        <span>Pesan Paket Ini</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* REVIEWS TAB */}
        {activeTab === 'reviews' ? (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#111827]">
                  Ulasan Pengunjung {settings.name}
                </h1>
                <p className="text-sm text-[#6B7280]">
                  Rating publik {STUDIO_PROFILE.mapsRating.toFixed(1).replace('.', ',')} ★ dari {STUDIO_PROFILE.mapsReviewCount} ulasan di Google Maps
                </p>
              </div>
              <a
                href={sanitizeExternalUrl(settings.mapsUrl, STUDIO_PROFILE.mapsUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] bg-white text-xs sm:text-sm font-medium text-[#111827] w-fit"
              >
                <span>Buka Google Maps</span>
                <ExternalLink className="w-4 h-4 text-[#6B7280]" />
              </a>
            </div>

            <div className="space-y-4">
              {reviews.map((rev) => (
                <article key={rev.id} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#111827]">{rev.customerName}</h2>
                      <p className="text-xs text-[#6B7280]">
                        {rev.role} · {rev.serviceName} · {formatDateIndo(rev.date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= rev.rating ? 'fill-[#D97706] text-[#D97706]' : 'text-[#E5E7EB]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-[#374151] leading-relaxed">{rev.comment}</p>
                  {rev.reply ? (
                    <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] text-xs space-y-1">
                      <p className="font-semibold text-[#0F5132]">Balasan {settings.name}</p>
                      <p className="text-[#4B5563]">{rev.reply}</p>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        ) : null}

        {/* MY ORDERS & CUSTOMER CHAT TAB */}
        {activeTab === 'orders' ? (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#111827]">
                Pesanan Saya &amp; Obrolan Studio
              </h1>
              <p className="text-sm text-[#6B7280]">
                Pantau status konfirmasi, DP/pelunasan, dan kirim pesan langsung ke admin {settings.name}.
              </p>
            </div>

            {!user ? (
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 max-w-xl space-y-4">
                <h2 className="font-display text-lg font-bold text-[#111827]">
                  Masuk untuk Melihat Pesanan Anda
                </h2>
                <p className="text-sm text-[#4B5563] leading-relaxed">
                  Untuk menjaga privasi nomor WhatsApp dan jadwal sesi Anda, masuk dengan akun Google yang dipakai saat booking. Anda juga bisa langsung menghubungi kami via WhatsApp.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void onSignInCustomerGoogle()}
                    className="px-5 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium cursor-pointer"
                  >
                    Masuk dengan Google
                  </button>
                  <a
                    href={buildSafeWhatsAppUrl(settings.whatsappNumber)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white text-sm font-medium text-[#111827]"
                  >
                    <Phone className="w-4 h-4 text-[#0F5132]" />
                    <span>WhatsApp {settings.whatsappDisplay}</span>
                  </a>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* My Bookings List */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
                      <h2 className="font-display text-base font-bold text-[#111827]">
                        Riwayat Booking ({myBookings.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigateTab('book')}
                        className="text-xs font-semibold text-[#0F5132] hover:underline cursor-pointer"
                      >
                        + Booking Baru
                      </button>
                    </div>

                    {myBookings.length === 0 ? (
                      <div className="p-8 text-center space-y-3">
                        <p className="text-sm text-[#4B5563]">
                          Belum ada booking pada akun {user.email}.
                        </p>
                        <button
                          type="button"
                          onClick={() => navigateTab('book')}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs sm:text-sm font-medium cursor-pointer"
                        >
                          Pilih Paket &amp; Jadwal
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F3F4F6]">
                        {myBookings.map((b) => (
                          <div key={b.id} className="p-5 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-[#111827]">
                                  {b.serviceName} · <span className="font-mono text-xs text-[#6B7280]">{b.code}</span>
                                </p>
                                <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                                  {formatDateShortIndo(b.date)} · {b.timeSlot}–{calculateTimeEnd(b.timeSlot, b.durationHours)} WIB
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                                  {formatRupiah(b.totalPrice)}
                                </p>
                                <p className="text-xs font-medium text-[#0F5132]">
                                  {getStatusLabel(b.status)} · {getPaymentStatusLabel(b.paymentStatus, settings.dpPercent)}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F3F4F6]">
                              <a
                                href={buildSafeWhatsAppUrl(
                                  settings.whatsappNumber,
                                  `Halo ${settings.name}, saya ingin konfirmasi booking ${b.code} (${b.serviceName}, ${formatDateIndo(b.date)} jam ${b.timeSlot} WIB).`,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5132] hover:underline"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>Tanya via WhatsApp</span>
                              </a>

                              {b.status === 'pending' ? (
                                <button
                                  type="button"
                                  disabled={cancellingId === b.id}
                                  onClick={async () => {
                                    setCancellingId(b.id);
                                    try {
                                      await onCancelMyBooking(b);
                                    } finally {
                                      setCancellingId(null);
                                    }
                                  }}
                                  className="text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
                                >
                                  {cancellingId === b.id ? 'Membatalkan...' : 'Batalkan Pengajuan'}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Customer Chat with Studio */}
                <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col h-[460px]">
                  <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-sm font-bold text-[#111827]">
                        Obrolan Langsung dengan {settings.name}
                      </h2>
                      <p className="text-[11px] text-[#6B7280]">
                        Pesan langsung masuk ke Panel Owner secara real-time
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5 bg-[#F8F9FA]">
                    {myMessages.length === 0 ? (
                      <p className="text-xs text-[#6B7280] text-center py-8">
                        Kirim pesan untuk bertanya tentang backdrop, busana, atau konfirmasi DP.
                      </p>
                    ) : (
                      myMessages.map((msg) => {
                        const mine = msg.sender === 'customer';
                        return (
                          <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                            <div
                              className={`max-w-[82%] px-3.5 py-2 rounded-2xl text-xs sm:text-sm ${
                                mine
                                  ? 'bg-[#0F5132] text-white rounded-br-sm'
                                  : 'bg-white border border-[#E5E7EB] text-[#111827] rounded-bl-sm'
                              }`}
                            >
                              <p>{msg.text}</p>
                              <p className={`text-[10px] mt-1 text-right ${mine ? 'text-white/75' : 'text-[#6B7280]'}`}>
                                {msg.timestamp}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form onSubmit={handleSendChat} className="p-3 border-t border-[#E5E7EB] bg-white space-y-2">
                    {!myThread && myBookings.length === 0 ? (
                      <input
                        type="tel"
                        value={chatPhoneDraft}
                        onChange={(e) => setChatPhoneDraft(e.target.value)}
                        placeholder="Nomor WA Anda (opsional)"
                        className="w-full px-3 py-1.5 rounded-lg border border-[#D1D5DB] text-xs"
                      />
                    ) : null}
                    {chatError ? <p className="text-xs text-[#B91C1C]">{chatError}</p> : null}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        placeholder="Tulis pesan untuk admin studio..."
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[#D1D5DB] text-sm"
                      />
                      <button
                        type="submit"
                        disabled={!chatDraft.trim() || sendingChat}
                        aria-label="Kirim pesan ke studio"
                        className="w-10 h-10 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#D1D5DB] text-white flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navigasi bawah website pelanggan"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 h-14 bg-white/95 backdrop-blur-sm border-t border-[#E5E7EB] grid grid-cols-5"
      >
        {(
          [
            { id: 'home' as CustomerTab, label: 'Beranda', icon: Store },
            { id: 'book' as CustomerTab, label: 'Pesan', icon: Calendar },
            { id: 'gallery' as CustomerTab, label: 'Galeri', icon: Images },
            { id: 'reviews' as CustomerTab, label: 'Ulasan', icon: Star },
            { id: 'orders' as CustomerTab, label: 'Pesanan', icon: MessageSquare },
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#0F5132]' : 'text-[#6B7280]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.7} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
