import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  MapPin,
  QrCode,
  Store,
  Users,
} from 'lucide-react';
import type {
  Booking,
  PaymentMethod,
  PaymentStatus,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { STUDIO_ADDONS, STUDIO_PROFILE } from '../data/seedData';
import { buildSafeWhatsAppUrl, sanitizeExternalUrl } from '../utils/urlSafety';
import {
  INDO_MONTHS,
  INDO_WEEKDAYS_SHORT,
  TIME_SLOTS,
  calculateAddOnTotal,
  calculateBookingTotal,
  calculateTimeEnd,
  computeDpAmount,
  formatDateIndo,
  formatDateKey,
  formatDurationLabel,
  formatRupiah,
  generateBookingCode,
  getBookedSlotsForDate,
  getCalendarDays,
  getPaymentMethodLabel,
  getPaymentStatusLabel,
  isStudioClosedOnDate,
  normalizePhoneToWa,
  resolveInitialBookingState,
  validateCustomerForm,
} from '../utils/bookingLogic';
import { StudioImage } from './StudioImage';

interface BookingFlowViewProps {
  bookings: Booking[];
  services: StudioService[];
  settings: StudioSettings;
  initialServiceId?: string | null;
  onCreateBooking: (booking: Booking) => void | Promise<void>;
  onMarkBookingPaid: (bookingId: string) => void;
  onViewBookings: () => void;
}

type FlowStep = 1 | 2 | 3 | 4;

const STEP_LABELS: Array<{ step: FlowStep; label: string }> = [
  { step: 1, label: 'Layanan' },
  { step: 2, label: 'Jadwal' },
  { step: 3, label: 'Data & Bayar' },
  { step: 4, label: 'Tersimpan' },
];

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  title: string;
  desc: string;
  icon: typeof QrCode;
}> = [
  {
    id: 'qris',
    title: 'QRIS Instan',
    desc: 'BCA, Mandiri, GoPay, OVO, DANA, ShopeePay',
    icon: QrCode,
  },
  {
    id: 'bank_transfer',
    title: 'Transfer Bank (VA)',
    desc: 'Virtual Account BCA, BNI, Mandiri',
    icon: Building2,
  },
  {
    id: 'card',
    title: 'Kartu Kredit / Debit',
    desc: 'Visa, Mastercard, dan JCB',
    icon: CreditCard,
  },
  {
    id: 'studio',
    title: 'Bayar di Studio',
    desc: 'Pelunasan langsung saat kedatangan',
    icon: Store,
  },
];

export function BookingFlowView({
  bookings,
  services,
  settings,
  initialServiceId,
  onCreateBooking,
  onMarkBookingPaid,
  onViewBookings,
}: BookingFlowViewProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = formatDateKey(today);

  const availableServices = useMemo(() => {
    const active = services.filter((s) => s.active !== false);
    return active.length > 0 ? active : services;
  }, [services]);

  const defaultService =
    availableServices.find((s) => s.id === initialServiceId) ?? availableServices[0];

  const firstOpenDateKey = useMemo(() => {
    const probe = new Date(today);
    for (let i = 0; i < 14; i += 1) {
      const k = formatDateKey(probe);
      if (!isStudioClosedOnDate(k, settings.operatingHours)) return k;
      probe.setDate(probe.getDate() + 1);
    }
    return todayKey;
  }, [today, todayKey, settings.operatingHours]);

  const [step, setStep] = useState<FlowStep>(initialServiceId ? 2 : 1);
  const [selectedServiceId, setSelectedServiceId] = useState<string>(defaultService.id);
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
  const [initialPaymentStatus, setInitialPaymentStatus] = useState<PaymentStatus>('unpaid');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [slotError, setSlotError] = useState<string>('');

  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const selectedService: StudioService =
    availableServices.find((s) => s.id === selectedServiceId) ?? availableServices[0];

  const addOnTotal = useMemo(
    () => calculateAddOnTotal(addOnIds, STUDIO_ADDONS),
    [addOnIds],
  );

  const totals = useMemo(
    () =>
      calculateBookingTotal(
        selectedService.price,
        addOnTotal,
        initialPaymentStatus === 'paid' ? 'full' : 'dp',
        settings.dpPercent,
      ),
    [selectedService.price, addOnTotal, initialPaymentStatus, settings.dpPercent],
  );

  const dpAmount = useMemo(
    () => computeDpAmount(totals.totalPrice, settings.dpPercent),
    [totals.totalPrice, settings.dpPercent],
  );

  const calendarCells = useMemo(
    () => getCalendarDays(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const bookedSlots = useMemo(
    () => getBookedSlotsForDate(bookings, selectedDate),
    [bookings, selectedDate],
  );

  const toggleAddOn = (id: string) => {
    setAddOnIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    const blocked = getBookedSlotsForDate(bookings, dateKey);
    if (selectedSlot && blocked.includes(selectedSlot)) {
      setSelectedSlot('');
    }
    setSlotError('');
  };

  const goToStep = (next: FlowStep) => {
    setStep(next);
    window.scrollTo(0, 0);
  };

  const handleNextFromStep2 = () => {
    if (!selectedSlot) {
      setSlotError('Pilih salah satu jam sesi yang tersedia terlebih dahulu.');
      return;
    }
    setSlotError('');
    goToStep(3);
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const validation = validateCustomerForm({
      customerName,
      customerPhone,
      customerEmail,
      guests,
    });
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }
    if (!selectedSlot) {
      setStep(2);
      setSlotError('Pilih salah satu jam sesi yang tersedia terlebih dahulu.');
      return;
    }

    setFormErrors({});
    setSubmitError('');
    const code = generateBookingCode(bookings.length, selectedDate);
    const resolvedState = resolveInitialBookingState(
      initialPaymentStatus,
      totals.totalPrice,
      settings.dpPercent,
    );
    const newBooking: Booking = {
      id: `bk-${Date.now()}`,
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
      paidAmount: resolvedState.paidAmount,
      paymentPlan: resolvedState.paymentPlan,
      paymentMethod,
      paymentStatus: resolvedState.paymentStatus,
      status: resolvedState.status,
      source: 'owner_panel',
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      setSubmitting(true);
      await onCreateBooking(newBooking);
      setCreatedBooking(newBooking);
      goToStep(4);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan booking ke database. Silakan coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPaymentNow = () => {
    if (!createdBooking) return;
    onMarkBookingPaid(createdBooking.id);
    setCreatedBooking((prev) =>
      prev
        ? {
            ...prev,
            paidAmount: prev.totalPrice,
            paymentStatus: 'paid',
            status: 'confirmed',
          }
        : null,
    );
  };

  const handleResetFlow = () => {
    goToStep(1);
    setSelectedSlot('');
    setAddOnIds([]);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setGuests(2);
    setNotes('');
    setInitialPaymentStatus('unpaid');
    setFormErrors({});
    setSlotError('');
    setSubmitError('');
    setCreatedBooking(null);
    setCopiedCode(false);
  };

  const handleCopyCode = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const activeBookingRecord = createdBooking
    ? bookings.find((b) => b.id === createdBooking.id) ?? createdBooking
    : null;

  return (
    <div className="space-y-6">
      {/* Header & Step Progress */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Catat Booking Pelanggan
          </h1>
          <p className="text-sm text-[#6B7280]">
            Input reservasi dari WhatsApp, media sosial, atau tamu langsung dalam 4 langkah singkat.
          </p>
        </div>
      </div>

      {/* Accessible Stepper */}
      <ol
        aria-label="Tahapan pemesanan"
        className="grid grid-cols-4 gap-2 sm:gap-3 bg-white border border-[#E5E7EB] rounded-xl p-2 sm:p-3"
      >
        {STEP_LABELS.map((item) => {
          const isActive = step === item.step;
          const isDone = step > item.step;
          const canClick = item.step < step && step !== 4;
          return (
            <li key={item.step}>
              <button
                type="button"
                disabled={!canClick}
                onClick={() => canClick && goToStep(item.step)}
                className={`w-full flex items-center justify-center sm:justify-start gap-2 px-2 py-2 sm:px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#0F5132] text-white'
                    : isDone
                    ? 'bg-[#ECFDF5] text-[#0F5132] hover:bg-[#D1FAE5]'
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

      {/* Main Split: Form Area + Sticky Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={step === 4 ? 'lg:col-span-12' : 'lg:col-span-8 space-y-6'}>
          {/* STEP 1: Pilih Layanan & Tambahan */}
          {step === 1 ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {availableServices.map((service) => {
                  const selected = service.id === selectedServiceId;
                  return (
                    <button
                      key={service.id}
                      type="button"
                      onClick={() => setSelectedServiceId(service.id)}
                      aria-pressed={selected}
                      className={`text-left bg-white rounded-xl overflow-hidden border transition-colors flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${
                        selected
                          ? 'border-[#0F5132] ring-1 ring-[#0F5132]'
                          : 'border-[#E5E7EB] hover:border-[#9CA3AF]'
                      }`}
                    >
                      <div className="aspect-[16/10] w-full bg-[#ECEEF0] relative overflow-hidden">
                        <StudioImage
                          src={service.imageUrl}
                          alt={service.name}
                          fallbackTitle={service.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#6B7280]">
                            <span>
                              {service.category} · {formatDurationLabel(service.durationHours)} · {service.capacity}
                            </span>
                            {selected ? (
                              <span className="font-semibold text-[#0F5132]">Dipilih</span>
                            ) : null}
                          </div>
                          <h2 className="font-display text-base font-bold text-[#111827]">
                            {service.name}
                          </h2>
                          <p className="text-xs sm:text-[13px] text-[#4B5563] leading-relaxed">
                            {service.description}
                          </p>
                          <ul className="pt-2 space-y-1 text-xs text-[#4B5563]">
                            {service.includes.map((inc) => (
                              <li key={inc} className="flex items-center gap-2">
                                <Check className="w-3.5 h-3.5 text-[#0F5132] shrink-0" />
                                <span>{inc}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="pt-3 border-t border-[#F3F4F6] flex items-center justify-between">
                          <span className="font-mono text-base font-semibold text-[#111827] tabular-nums">
                            {formatRupiah(service.price)}
                          </span>
                          <span className="text-xs font-medium text-[#6B7280]">
                            / sesi {formatDurationLabel(service.durationHours)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Optional Add-ons */}
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#111827]">
                    Layanan Tambahan (Opsional)
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    Tambahkan item ekstra yang dipesan pelanggan sebelum memilih jadwal.
                  </p>
                </div>

                <div className="divide-y divide-[#F3F4F6]">
                  {STUDIO_ADDONS.map((addon) => {
                    const checked = addOnIds.includes(addon.id);
                    return (
                      <label
                        key={addon.id}
                        className="flex items-center justify-between gap-4 py-3.5 cursor-pointer hover:bg-[#FAFAFA] -mx-2 px-2 rounded-lg transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAddOn(addon.id)}
                            className="w-4 h-4 rounded border-[#D1D5DB] text-[#0F5132] accent-[#0F5132] focus:ring-[#0F5132]"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#111827]">{addon.name}</p>
                            <p className="text-xs text-[#6B7280]">Per {addon.unit}</p>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-medium text-[#111827] tabular-nums whitespace-nowrap shrink-0">
                          + {formatRupiah(addon.price)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => goToStep(2)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium transition-colors"
                >
                  <span>Lanjut Pilih Tanggal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}

          {/* STEP 2: Pilih Tanggal & Jam */}
          {step === 2 ? (
            <div className="space-y-6">
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111827]">
                      Pilih Tanggal Sesi
                    </h2>
                    <p className="text-xs text-[#6B7280]">
                      Tanggal terpilih: <span className="font-medium text-[#111827]">{formatDateIndo(selectedDate, true)}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handlePrevMonth}
                      aria-label="Bulan sebelumnya"
                      className="w-9 h-9 flex items-center justify-center rounded-lg border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#374151]"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="min-w-[130px] text-center text-sm font-semibold text-[#111827]">
                      {INDO_MONTHS[viewMonth]} {viewYear}
                    </span>
                    <button
                      type="button"
                      onClick={handleNextMonth}
                      aria-label="Bulan berikutnya"
                      className="w-9 h-9 flex items-center justify-center rounded-lg border border-[#E5E7EB] hover:bg-[#F3F4F6] text-[#374151]"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Weekday Headers */}
                <div className="grid grid-cols-7 gap-1 text-center">
                  {INDO_WEEKDAYS_SHORT.map((day) => (
                    <div
                      key={day}
                      className="py-2 text-xs font-medium text-[#6B7280]"
                    >
                      {day}
                    </div>
                  ))}
                  {calendarCells.map((cell, index) => {
                    if (!cell) {
                      return <div key={`empty-${index}`} className="h-11 sm:h-12" />;
                    }
                    const key = formatDateKey(cell);
                    const isPast = key < todayKey;
                    const isClosed = isStudioClosedOnDate(key, settings.operatingHours);
                    const isSelected = key === selectedDate;
                    const dayBlockedCount = getBookedSlotsForDate(bookings, key).length;
                    const isFull = dayBlockedCount >= TIME_SLOTS.length;

                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={isPast || isFull || isClosed}
                        onClick={() => handleSelectDate(key)}
                        aria-label={`${formatDateIndo(key, true)}${isClosed ? ' (Libur)' : ''}`}
                        aria-pressed={isSelected}
                        className={`h-11 sm:h-12 w-full max-w-[64px] mx-auto rounded-lg flex flex-col items-center justify-center text-sm tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${
                          isSelected
                            ? 'bg-[#0F5132] text-white font-semibold'
                            : isPast || isFull || isClosed
                            ? 'text-[#D1D5DB] cursor-not-allowed'
                            : 'text-[#111827] hover:bg-[#F3F4F6] font-medium'
                        }`}
                      >
                        <span>{cell.getDate()}</span>
                        {!isPast && isClosed ? (
                          <span className="text-[9px] leading-none text-[#9CA3AF] font-normal mt-0.5">
                            Libur
                          </span>
                        ) : !isPast && !isSelected && dayBlockedCount > 0 ? (
                          <span className="text-[9px] leading-none text-[#B45309] font-normal mt-0.5">
                            {TIME_SLOTS.length - dayBlockedCount} slot
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Slot Selector */}
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111827]">
                      Pilih Jam Mulai
                    </h2>
                    <p className="text-xs text-[#6B7280]">
                      Durasi layanan: {formatDurationLabel(selectedService.durationHours)} (WIB)
                    </p>
                  </div>
                  <span className="text-xs text-[#6B7280] tabular-nums">
                    {TIME_SLOTS.length - bookedSlots.length} dari {TIME_SLOTS.length} tersedia
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {TIME_SLOTS.map((slot) => {
                    const isBooked = bookedSlots.includes(slot);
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
                        className={`p-3.5 rounded-lg border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${
                          isBooked
                            ? 'bg-[#F9FAFB] border-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed'
                            : isSelected
                            ? 'bg-[#0F5132] border-[#0F5132] text-white'
                            : 'bg-white border-[#E5E7EB] hover:border-[#0F5132]/50 text-[#111827]'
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
                  onClick={() => goToStep(1)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-sm font-medium"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Kembali</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextFromStep2}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium transition-colors"
                >
                  <span>Isi Data Pelanggan</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}

          {/* STEP 3: Data Pelanggan & Pembayaran */}
          {step === 3 ? (
            <form onSubmit={handleSubmitBooking} className="space-y-6" noValidate>
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#111827]">
                    Data Pelanggan
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    Masukkan nama dan nomor WhatsApp pelanggan untuk pengiriman kode booking dan pengingat jadwal.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="customerName"
                      className="block text-sm font-medium text-[#374151] mb-1.5"
                    >
                      Nama Lengkap *
                    </label>
                    <input
                      id="customerName"
                      type="text"
                      value={customerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (formErrors.customerName) {
                          setFormErrors((prev) => ({ ...prev, customerName: '' }));
                        }
                      }}
                      placeholder="Contoh: Arini Permata"
                      className={`w-full px-3.5 py-2.5 rounded-lg border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132] ${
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
                    <label
                      htmlFor="customerPhone"
                      className="block text-sm font-medium text-[#374151] mb-1.5"
                    >
                      Nomor WhatsApp *
                    </label>
                    <input
                      id="customerPhone"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        setCustomerPhone(e.target.value);
                        if (formErrors.customerPhone) {
                          setFormErrors((prev) => ({ ...prev, customerPhone: '' }));
                        }
                      }}
                      placeholder="081234567890"
                      className={`w-full px-3.5 py-2.5 rounded-lg border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132] ${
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
                    <label
                      htmlFor="customerEmail"
                      className="block text-sm font-medium text-[#374151] mb-1.5"
                    >
                      Alamat Email (Opsional)
                    </label>
                    <input
                      id="customerEmail"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => {
                        setCustomerEmail(e.target.value);
                        if (formErrors.customerEmail) {
                          setFormErrors((prev) => ({ ...prev, customerEmail: '' }));
                        }
                      }}
                      placeholder="Boleh dikosongkan"
                      className={`w-full px-3.5 py-2.5 rounded-lg border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132] ${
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
                    <label
                      htmlFor="guests"
                      className="block text-sm font-medium text-[#374151] mb-1.5"
                    >
                      Perkiraan Jumlah Orang
                    </label>
                    <div className="relative">
                      <Users className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="guests"
                        type="number"
                        min={1}
                        max={30}
                        value={guests}
                        onChange={(e) => setGuests(Number(e.target.value))}
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                      />
                    </div>
                    {formErrors.guests ? (
                      <p role="alert" className="text-xs text-[#B91C1C] mt-1">
                        {formErrors.guests}
                      </p>
                    ) : null}
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="notes"
                      className="block text-sm font-medium text-[#374151] mb-1.5"
                    >
                      Catatan Tambahan (Opsional)
                    </label>
                    <textarea
                      id="notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Permintaan warna backdrop, kebutuhan properti, atau waktu kedatangan tim..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132] resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Status Pembayaran & Metode */}
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#111827]">
                    Status Pembayaran Awal & Metode
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    Tentukan apakah pelanggan belum membayar, sudah transfer DP {settings.dpPercent}%, atau sudah lunas.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setInitialPaymentStatus('unpaid')}
                    aria-pressed={initialPaymentStatus === 'unpaid'}
                    className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      initialPaymentStatus === 'unpaid'
                        ? 'border-[#0F5132] bg-[#ECFDF5]/60'
                        : 'border-[#E5E7EB] hover:border-[#9CA3AF]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#111827]">Belum Bayar</p>
                    <p className="font-mono text-xs text-[#B45309] font-semibold mt-1 tabular-nums">
                      Rp 0 masuk
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Status awal menunggu transfer.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInitialPaymentStatus('dp_paid')}
                    aria-pressed={initialPaymentStatus === 'dp_paid'}
                    className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      initialPaymentStatus === 'dp_paid'
                        ? 'border-[#0F5132] bg-[#ECFDF5]/60'
                        : 'border-[#E5E7EB] hover:border-[#9CA3AF]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#111827]">Sudah DP ({settings.dpPercent}%)</p>
                    <p className="font-mono text-xs text-[#0F5132] font-semibold mt-1 tabular-nums">
                      {formatRupiah(dpAmount)} masuk
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Jadwal langsung dikonfirmasi.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInitialPaymentStatus('paid')}
                    aria-pressed={initialPaymentStatus === 'paid'}
                    className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      initialPaymentStatus === 'paid'
                        ? 'border-[#0F5132] bg-[#ECFDF5]/60'
                        : 'border-[#E5E7EB] hover:border-[#9CA3AF]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#111827]">Sudah Lunas (100%)</p>
                    <p className="font-mono text-xs text-[#0F5132] font-semibold mt-1 tabular-nums">
                      {formatRupiah(totals.totalPrice)} masuk
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Terlunasi dan langsung aktif.
                    </p>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {PAYMENT_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const active = paymentMethod === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setPaymentMethod(option.id)}
                        aria-pressed={active}
                        className={`flex items-start gap-3 p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0F5132] bg-[#0F5132]/5'
                            : 'border-[#E5E7EB] hover:border-[#9CA3AF]'
                        }`}
                      >
                        <Icon
                          className={`w-5 h-5 mt-0.5 shrink-0 ${
                            active ? 'text-[#0F5132]' : 'text-[#6B7280]'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#111827]">{option.title}</p>
                          <p className="text-xs text-[#6B7280]">{option.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {submitError ? (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs sm:text-sm font-medium text-[#B91C1C]"
                >
                  {submitError}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => goToStep(2)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] disabled:opacity-50 text-[#374151] text-sm font-medium cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Kembali</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#9CA3AF] text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Booking'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          ) : null}

          {/* STEP 4: Konfirmasi & Instruksi Pembayaran */}
          {step === 4 && activeBookingRecord ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 lg:p-10 max-w-3xl mx-auto space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5E7EB]">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#0F5132]">
                    {activeBookingRecord.paymentStatus === 'paid'
                      ? 'Pembayaran Lunas · Jadwal Aktif'
                      : activeBookingRecord.paymentStatus === 'dp_paid'
                      ? `DP ${settings.dpPercent}% Diterima · Jadwal Aktif`
                      : 'Menunggu Pembayaran · Perlu Konfirmasi'}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#111827]">
                    Booking {activeBookingRecord.customerName} Tersimpan
                  </h2>
                  <p className="text-sm text-[#6B7280]">
                    Salin kode atau langsung kirim detail booking ke WhatsApp pelanggan ({activeBookingRecord.customerPhone}).
                  </p>
                </div>

                <div className="flex items-center gap-2 bg-[#F8F9FA] border border-[#E5E7EB] rounded-lg px-4 py-2.5 shrink-0">
                  <span className="font-mono text-base font-bold text-[#111827] tracking-wide">
                    {activeBookingRecord.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(activeBookingRecord.code)}
                    aria-label="Salin kode pemesanan"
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
                <div className="space-y-3 text-sm">
                  <h3 className="font-display text-sm font-bold text-[#111827]">
                    Ringkasan Jadwal
                  </h3>
                  <dl className="space-y-2 text-[#4B5563]">
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Pelanggan</dt>
                      <dd className="font-medium text-[#111827] text-right">
                        {activeBookingRecord.customerName}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Layanan</dt>
                      <dd className="font-medium text-[#111827] text-right">
                        {activeBookingRecord.serviceName}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Tanggal</dt>
                      <dd className="font-medium text-[#111827] text-right">
                        {formatDateIndo(activeBookingRecord.date, true)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Waktu</dt>
                      <dd className="font-mono font-medium text-[#111827] tabular-nums">
                        {activeBookingRecord.timeSlot} –{' '}
                        {calculateTimeEnd(
                          activeBookingRecord.timeSlot,
                          activeBookingRecord.durationHours,
                        )}{' '}
                        WIB
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Metode</dt>
                      <dd className="font-medium text-[#111827]">
                        {getPaymentMethodLabel(activeBookingRecord.paymentMethod)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 pt-2 border-t border-[#F3F4F6]">
                      <dt className="font-medium text-[#111827]">Total Biaya</dt>
                      <dd className="font-mono font-bold text-[#111827] tabular-nums">
                        {formatRupiah(activeBookingRecord.totalPrice)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Sudah Masuk</dt>
                      <dd className="font-mono font-semibold text-[#0F5132] tabular-nums">
                        {formatRupiah(activeBookingRecord.paidAmount)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#6B7280]">Sisa Tagihan</dt>
                      <dd className="font-mono font-semibold text-[#111827] tabular-nums">
                        {formatRupiah(Math.max(0, activeBookingRecord.totalPrice - activeBookingRecord.paidAmount))}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Owner Action & WA Box */}
                <div className="bg-[#F8F9FA] border border-[#E5E7EB] rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#111827]">
                      Status Pembayaran: {getPaymentStatusLabel(activeBookingRecord.paymentStatus, settings.dpPercent)}
                    </p>
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      {activeBookingRecord.paymentStatus === 'paid'
                        ? 'Seluruh tagihan sudah tercatat lunas. Kirim konfirmasi jadwal ke pelanggan agar mereka memiliki kode check-in.'
                        : activeBookingRecord.paymentStatus === 'dp_paid'
                        ? `DP sebesar ${formatRupiah(activeBookingRecord.paidAmount)} sudah tercatat. Sisa ${formatRupiah(Math.max(0, activeBookingRecord.totalPrice - activeBookingRecord.paidAmount))} dapat dilunasi saat sesi.`
                        : `Tagihan awal belum tercatat masuk. Anda dapat mengirim pengingat transfer (${settings.bankInfo}: ${settings.bankAccountNumber}) ke WhatsApp pelanggan.`}
                    </p>
                    <p className="text-[11px] text-[#6B7280] pt-2 border-t border-[#E5E7EB]">
                      {settings.bookingNote}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <a
                      href={buildSafeWhatsAppUrl(
                        normalizePhoneToWa(activeBookingRecord.customerPhone),
                        `Halo Kak ${activeBookingRecord.customerName}, jadwal foto Anda di ${settings.name} sudah tercatat (${activeBookingRecord.code}).\nLayanan: ${activeBookingRecord.serviceName}\nJadwal: ${formatDateIndo(activeBookingRecord.date, true)} pukul ${activeBookingRecord.timeSlot} WIB\nStatus Bayar: ${getPaymentStatusLabel(activeBookingRecord.paymentStatus, settings.dpPercent)} (Masuk ${formatRupiah(activeBookingRecord.paidAmount)} / Total ${formatRupiah(activeBookingRecord.totalPrice)})\nLokasi: ${settings.address}`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center py-2.5 px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium whitespace-nowrap"
                    >
                      Kirim Konfirmasi ke WA Pelanggan
                    </a>

                    {activeBookingRecord.paymentStatus !== 'paid' ? (
                      <button
                        type="button"
                        onClick={handleConfirmPaymentNow}
                        className="w-full py-2 px-4 rounded-lg border border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5] text-xs font-medium transition-colors cursor-pointer"
                      >
                        Tandai Sudah Lunas Sekarang
                      </button>
                    ) : null}

                    <a
                      href={sanitizeExternalUrl(settings.mapsUrl, STUDIO_PROFILE.mapsUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg border border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB] text-xs font-medium"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#0F5132]" />
                      <span>Lihat Lokasi Google Maps</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={handleResetFlow}
                  className="px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-sm font-medium cursor-pointer"
                >
                  Catat Booking Lain
                </button>
                <button
                  type="button"
                  onClick={onViewBookings}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-sm font-medium cursor-pointer"
                >
                  <span>Lihat di Kelola Booking</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Sticky Live Summary Sidebar (Steps 1–3) */}
        {step !== 4 ? (
          <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-base font-bold text-[#111827]">
              Ringkasan Catatan Booking
            </h2>

            <div className="flex items-center gap-3 pb-4 border-b border-[#F3F4F6]">
              <StudioImage
                src={selectedService.imageUrl}
                alt={selectedService.name}
                fallbackTitle={selectedService.name}
                className="w-16 h-12 rounded-lg object-cover shrink-0 bg-[#ECEEF0]"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#111827] truncate">
                  {selectedService.name}
                </p>
                <p className="text-xs text-[#6B7280]">
                  {formatDurationLabel(selectedService.durationHours)} · {selectedService.capacity}
                </p>
              </div>
            </div>

            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[#6B7280]">Tanggal</dt>
                <dd className="text-[#111827] font-medium text-right">
                  {formatDateIndo(selectedDate)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#6B7280]">Jam Sesi</dt>
                <dd className="font-mono text-[#111827] font-medium tabular-nums">
                  {selectedSlot
                    ? `${selectedSlot}–${calculateTimeEnd(selectedSlot, selectedService.durationHours)}`
                    : 'Belum dipilih'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#6B7280]">Paket dasar</dt>
                <dd className="font-mono text-[#111827] tabular-nums">
                  {formatRupiah(selectedService.price)}
                </dd>
              </div>
              {addOnTotal > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#6B7280]">
                    Tambahan ({addOnIds.length})
                  </dt>
                  <dd className="font-mono text-[#111827] tabular-nums">
                    {formatRupiah(addOnTotal)}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="pt-4 border-t border-[#E5E7EB] space-y-2">
              <div className="flex justify-between items-baseline">
                <span className="text-sm font-medium text-[#111827]">Total Tagihan</span>
                <span className="font-mono text-lg font-bold text-[#111827] tabular-nums">
                  {formatRupiah(totals.totalPrice)}
                </span>
              </div>
              {step === 3 ? (
                <div className="flex justify-between text-xs text-[#0F5132] font-medium">
                  <span>Status awal masuk</span>
                  <span className="font-mono tabular-nums">
                    {initialPaymentStatus === 'paid'
                      ? formatRupiah(totals.totalPrice)
                      : initialPaymentStatus === 'dp_paid'
                      ? `${formatRupiah(dpAmount)} (DP)`
                      : 'Rp 0 (Belum Bayar)'}
                  </span>
                </div>
              ) : null}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
