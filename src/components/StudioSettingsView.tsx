import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  Phone,
  RotateCcw,
  Star,
  Upload,
} from 'lucide-react';
import type {
  OperatingDay,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { STUDIO_PROFILE } from '../data/seedData';
import { formatDurationLabel, formatRupiah } from '../utils/bookingLogic';
import {
  validateStudioBackupPayload,
  type ValidatedBackupData,
} from '../utils/backupValidation';
import { buildSafeWhatsAppUrl, sanitizeExternalUrl } from '../utils/urlSafety';

interface StudioSettingsViewProps {
  settings: StudioSettings;
  services: StudioService[];
  onSaveSettings: (next: StudioSettings) => void;
  onUpdateService: (serviceId: string, patch: Partial<StudioService>) => void;
  onExportBackup: () => void;
  onImportBackup: (data: ValidatedBackupData) => void;
  onResetDemoData: () => void;
}

export function StudioSettingsView({
  settings,
  services,
  onSaveSettings,
  onUpdateService,
  onExportBackup,
  onImportBackup,
  onResetDemoData,
}: StudioSettingsViewProps) {
  const [draft, setDraft] = useState<StudioSettings>(settings);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [backupError, setBackupError] = useState<string>('');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const showNotice = (msg: string) => {
    setBackupError('');
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setBackupError('Ukuran file cadangan maksimal 5 MB.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = validateStudioBackupPayload(parsed, settings);
      if (!result.ok) {
        setBackupError(result.error);
        return;
      }
      onImportBackup(result.data);
      if (result.data.settings) {
        setDraft(result.data.settings);
      }
      showNotice('Data cadangan JSON berhasil dipulihkan.');
    } catch {
      setBackupError('File tidak dapat dibaca. Pastikan memilih file cadangan .json Stepa Studio yang valid.');
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...draft,
      address: draft.address.trim().slice(0, 240),
      whatsappDisplay: draft.whatsappDisplay.trim().slice(0, 30),
      bankInfo: draft.bankInfo.trim().slice(0, 80),
      bankAccountNumber: draft.bankAccountNumber.trim().slice(0, 60),
      bookingNote: draft.bookingNote.trim().slice(0, 300),
      mapsUrl: sanitizeExternalUrl(draft.mapsUrl, STUDIO_PROFILE.mapsUrl),
      instagramUrl: sanitizeExternalUrl(draft.instagramUrl, STUDIO_PROFILE.instagramUrl),
      tiktokUrl: sanitizeExternalUrl(draft.tiktokUrl, STUDIO_PROFILE.tiktokUrl),
      dpPercent: Math.min(90, Math.max(10, Number(draft.dpPercent) || 50)),
    });
    showNotice('Pengaturan profil, jam buka, dan pembayaran berhasil disimpan.');
  };

  const updateHourRow = (dayIndex: number, patch: Partial<OperatingDay>) => {
    setDraft((prev) => ({
      ...prev,
      operatingHours: prev.operatingHours.map((row) =>
        row.dayIndex === dayIndex ? { ...row, ...patch } : row,
      ),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Info Studio & Pengaturan
          </h1>
          <p className="text-sm text-[#6B7280]">
            Atur lokasi, jam operasional, harga resmi paket foto, dan kebijakan pembayaran Stepa Studio.
          </p>
        </div>

        {savedNotice ? (
          <p
            role="status"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5132]"
          >
            <Check className="w-4 h-4" />
            <span>{savedNotice}</span>
          </p>
        ) : null}
      </div>

      {/* Verified Location & Social Summary Card */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#0F5132]/10 text-[#0F5132] flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[#111827]">
                Lokasi & Kontak Resmi
              </h2>
              <p className="text-sm text-[#374151] leading-relaxed">{settings.address}</p>
              <p className="text-xs text-[#6B7280] flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
                <span>
                  Google Maps {STUDIO_PROFILE.mapsRating.toFixed(1).replace('.', ',')} ({STUDIO_PROFILE.mapsReviewCount} ulasan) · {settings.category} · {settings.policy}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={sanitizeExternalUrl(settings.mapsUrl, STUDIO_PROFILE.mapsUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs font-medium whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Rute Maps</span>
            </a>
            <a
              href={buildSafeWhatsAppUrl(settings.whatsappNumber)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#111827] text-xs font-medium whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 text-[#0F5132]" />
              <span>{settings.whatsappDisplay}</span>
            </a>
            <a
              href={sanitizeExternalUrl(settings.instagramUrl, STUDIO_PROFILE.instagramUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] text-xs font-medium whitespace-nowrap"
            >
              <span>IG {settings.instagramHandle}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
            </a>
            <a
              href={sanitizeExternalUrl(settings.tiktokUrl, STUDIO_PROFILE.tiktokUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] text-xs font-medium whitespace-nowrap"
            >
              <span>TikTok {settings.tiktokHandle}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#F8F9FA] border border-[#E5E7EB] rounded-xl p-4 space-y-2.5">
          <p className="text-xs font-semibold text-[#111827]">
            Perlu Tahu Dulu (Google Maps)
          </p>
          <ul className="space-y-2 text-xs text-[#4B5563] leading-relaxed">
            {STUDIO_PROFILE.mapsTips.map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F5132] shrink-0 mt-0.5" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-[#6B7280] pt-1 border-t border-[#E5E7EB]">
            IG: {STUDIO_PROFILE.instagramFollowers} pengikut · TikTok: {STUDIO_PROFILE.tiktokFollowers} pengikut · {STUDIO_PROFILE.tiktokLikes} suka
          </p>
        </div>
      </section>

      {/* Editable Profile, Hours & Payment Settings */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#111827]">
              Profil, Rekening & Ketentuan Booking
            </h2>
            <p className="text-xs text-[#6B7280]">
              Informasi ini otomatis ditampilkan pada halaman konfirmasi booking dan struk pembayaran.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="set-address" className="block text-xs font-medium text-[#374151] mb-1">
                Alamat Lengkap Studio
              </label>
              <input
                id="set-address"
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-[#D1D5DB] text-sm"
              />
            </div>

            <div>
              <label htmlFor="set-wa" className="block text-xs font-medium text-[#374151] mb-1">
                Nomor WhatsApp Tampil
              </label>
              <input
                id="set-wa"
                type="text"
                value={draft.whatsappDisplay}
                onChange={(e) => setDraft({ ...draft, whatsappDisplay: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-[#D1D5DB] text-sm"
              />
            </div>

            <div>
              <label htmlFor="set-dp" className="block text-xs font-medium text-[#374151] mb-1">
                Persentase DP Minimal (%)
              </label>
              <input
                id="set-dp"
                type="number"
                min={10}
                max={90}
                value={draft.dpPercent}
                onChange={(e) => setDraft({ ...draft, dpPercent: Number(e.target.value) })}
                className="w-full px-3.5 py-2 rounded-lg border border-[#D1D5DB] text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="set-bank" className="block text-xs font-medium text-[#374151] mb-1">
                Nama Bank / Kanal Pembayaran
              </label>
              <input
                id="set-bank"
                type="text"
                value={draft.bankInfo}
                onChange={(e) => setDraft({ ...draft, bankInfo: e.target.value })}
                placeholder="Contoh: BCA / BRI / QRIS"
                className="w-full px-3.5 py-2 rounded-lg border border-[#D1D5DB] text-sm"
              />
            </div>

            <div>
              <label htmlFor="set-norek" className="block text-xs font-medium text-[#374151] mb-1">
                Nomor Rekening / Instruksi
              </label>
              <input
                id="set-norek"
                type="text"
                value={draft.bankAccountNumber}
                onChange={(e) => setDraft({ ...draft, bankAccountNumber: e.target.value })}
                placeholder="Isi nomor rekening resmi Anda"
                className="w-full px-3.5 py-2 rounded-lg border border-[#D1D5DB] text-sm font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="set-note" className="block text-xs font-medium text-[#374151] mb-1">
                Catatan Kedatangan untuk Pelanggan
              </label>
              <textarea
                id="set-note"
                rows={2}
                value={draft.bookingNote}
                onChange={(e) => setDraft({ ...draft, bookingNote: e.target.value })}
                className="w-full px-3.5 py-2 rounded-lg border border-[#D1D5DB] text-sm resize-none"
              />
            </div>
          </div>
        </section>

        {/* Operating Hours */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-2.5">
            <Clock className="w-5 h-5 text-[#0F5132] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-[#111827]">
                Jam Operasional Studio
              </h2>
              <p className="text-xs text-[#6B7280]">
                Hari yang disetel Libur otomatis terkunci pada kalender pencatatan jadwal.
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#F3F4F6]">
            {draft.operatingHours.map((row) => (
              <div
                key={row.dayIndex}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-[160px]">
                  <input
                    id={`day-${row.dayIndex}`}
                    type="checkbox"
                    checked={row.isOpen}
                    onChange={(e) => updateHourRow(row.dayIndex, { isOpen: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F5132]"
                  />
                  <label
                    htmlFor={`day-${row.dayIndex}`}
                    className="text-sm font-medium text-[#111827]"
                  >
                    {row.dayName}
                  </label>
                  <span
                    className={`text-xs font-medium ${
                      row.isOpen ? 'text-[#0F766E]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {row.isOpen ? 'Buka' : 'Libur'}
                  </span>
                </div>

                {row.isOpen ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={row.openTime}
                      aria-label={`Jam buka ${row.dayName}`}
                      onChange={(e) => updateHourRow(row.dayIndex, { openTime: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-[#D1D5DB] text-xs font-mono"
                    />
                    <span className="text-xs text-[#6B7280]">s/d</span>
                    <input
                      type="time"
                      value={row.closeTime}
                      aria-label={`Jam tutup ${row.dayName}`}
                      onChange={(e) => updateHourRow(row.dayIndex, { closeTime: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-[#D1D5DB] text-xs font-mono"
                    />
                  </div>
                ) : (
                  <span className="text-xs text-[#6B7280]">Tidak menerima sesi reguler</span>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium transition-colors"
            >
              Simpan Perubahan Profil & Jam
            </button>
          </div>
        </section>
      </form>

      {/* Editable Price List */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#111827]">
            Daftar Harga & Paket Layanan
          </h2>
          <p className="text-xs text-[#6B7280]">
            Harga awal masih berupa estimasi contoh—ubah langsung ke tarif resmi Stepa Studio dan perubahan otomatis berlaku di Dasbor & Alur Booking.
          </p>
        </div>

        <div className="divide-y divide-[#F3F4F6]">
          {services.map((service) => {
            const isActive = service.active !== false;
            return (
              <div
                key={service.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className={`text-sm font-semibold ${isActive ? 'text-[#111827]' : 'text-[#9CA3AF]'}`}>
                      {service.name}
                    </p>
                    {!isActive ? (
                      <span className="text-[11px] font-medium text-[#B91C1C]">Nonaktif</span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[#6B7280]">
                    {service.category} · {formatDurationLabel(service.durationHours)} · {service.capacity} · Saat ini {formatRupiah(service.price)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-[#6B7280]">Rp</span>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      aria-label={`Harga ${service.name}`}
                      value={service.price}
                      onChange={(e) =>
                        onUpdateService(service.id, {
                          price: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-28 px-2.5 py-1.5 rounded-lg border border-[#D1D5DB] text-xs font-mono tabular-nums"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0.5}
                      max={8}
                      step={0.5}
                      aria-label={`Durasi jam ${service.name}`}
                      value={service.durationHours}
                      onChange={(e) =>
                        onUpdateService(service.id, {
                          durationHours: Math.max(0.5, Number(e.target.value) || 1),
                        })
                      }
                      className="w-16 px-2 py-1.5 rounded-lg border border-[#D1D5DB] text-xs font-mono tabular-nums"
                    />
                    <span className="text-xs text-[#6B7280]">jam</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUpdateService(service.id, { active: !isActive })}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                      isActive
                        ? 'border-[#E5E7EB] text-[#374151] hover:bg-[#F3F4F6]'
                        : 'border-[#0F5132] text-[#0F5132] hover:bg-[#ECFDF5]'
                    }`}
                  >
                    {isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Data Backup & Reset */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#111827]">
              Cadangan & Pengelolaan Data Lokal
            </h2>
            <p className="text-xs text-[#6B7280]">
              Simpan atau pulihkan seluruh data reservasi, ulasan, galeri, obrolan, dan harga dalam file JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
              aria-label="Pilih file cadangan JSON"
            />
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Cadangan JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#0F5132] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Pulihkan JSON</span>
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Data Awal</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    setConfirmReset(false);
                    showNotice('Seluruh data berhasil dikembalikan ke setelan awal.');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                >
                  Ya, Reset Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-[#6B7280] hover:text-[#111827] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        </div>

        {backupError ? (
          <p role="alert" className="text-xs font-medium text-[#B91C1C]">
            {backupError}
          </p>
        ) : null}
      </section>
    </div>
  );
}
