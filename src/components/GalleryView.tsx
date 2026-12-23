import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  ImagePlus,
  Trash2,
  X,
} from 'lucide-react';
import type { GalleryItem, StudioService, StudioSettings } from '../types/studio';
import { StudioImage } from './StudioImage';
import { sanitizeExternalUrl, sanitizeImageUrl } from '../utils/urlSafety';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

interface GalleryViewProps {
  items: GalleryItem[];
  services: StudioService[];
  settings: StudioSettings;
  onAddItem: (item: GalleryItem) => void;
  onDeleteItem: (itemId: string) => void;
  onBookService: (serviceId: string) => void;
}

function resizeImageToDataUrl(file: File, maxDim = 900, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membuka file'));
    reader.readAsDataURL(file);
  });
}

export function GalleryView({
  items,
  services,
  settings,
  onAddItem,
  onDeleteItem,
  onBookService,
}: GalleryViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newServiceId, setNewServiceId] = useState(services[0]?.id ?? 'prewedding');
  const [newCaption, setNewCaption] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [formError, setFormError] = useState('');
  const [uploading, setUploading] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>(items.map((item) => item.category));
    return ['Semua', ...Array.from(set)];
  }, [items]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'Semua') return items;
    return items.filter((item) => item.category === selectedCategory);
  }, [items, selectedCategory]);

  const lightboxItem = lightboxId
    ? items.find((item) => item.id === lightboxId) ?? null
    : null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setFormError('Pilih file gambar JPG, PNG, WebP, atau GIF (file SVG tidak diizinkan).');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError('Ukuran file gambar maksimal 8 MB.');
      e.target.value = '';
      return;
    }
    setUploading(true);
    setFormError('');
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      const safeData = sanitizeImageUrl(dataUrl);
      if (!safeData) {
        setFormError('Format gambar tidak valid.');
        return;
      }
      setNewImageUrl(safeData);
    } catch {
      setFormError('Gagal memproses gambar. Coba gunakan foto lain atau tempel URL gambar.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newTitle.trim().slice(0, 80);
    const safeImageUrl = sanitizeImageUrl(newImageUrl);
    if (trimmedTitle.length < 3) {
      setFormError('Judul foto minimal 3 karakter.');
      return;
    }
    if (!safeImageUrl) {
      setFormError('Unggah gambar (JPG/PNG/WebP/GIF) atau masukkan URL gambar https:// yang valid.');
      return;
    }
    const svc = services.find((s) => s.id === newServiceId) ?? services[0];
    onAddItem({
      id: `gal-${Date.now()}`,
      title: trimmedTitle,
      category: svc?.category ?? 'Studio',
      serviceId: svc?.id ?? 'prewedding',
      caption: newCaption.trim().slice(0, 240) || `Referensi konsep sesi ${svc?.name ?? 'Stepa Studio'}.`,
      imageUrl: safeImageUrl,
      sourceLabel: 'Portofolio Studio',
    });
    setNewTitle('');
    setNewCaption('');
    setNewImageUrl('');
    setFormError('');
    setShowAddModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Galeri Portofolio Studio
          </h1>
          <p className="text-sm text-[#6B7280]">
            Kelola katalog hasil foto Stepa Studio sebagai contoh referensi konsep saat melayani calon klien.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={sanitizeExternalUrl(settings.instagramUrl, 'https://instagram.com/stepa_studio')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-medium text-[#374151] whitespace-nowrap"
          >
            <span>IG {settings.instagramHandle}</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
          </a>
          <a
            href={sanitizeExternalUrl(settings.tiktokUrl, 'https://www.tiktok.com/@stepa.studio')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs sm:text-sm font-medium text-[#374151] whitespace-nowrap"
          >
            <span>TikTok {settings.tiktokHandle}</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
          </a>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4" />
            <span>Tambah Foto</span>
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#ECEEF0] rounded-lg w-fit max-w-full overflow-x-auto">
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Gallery Grid */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-10 text-center text-sm text-[#6B7280]">
          Belum ada foto pada kategori ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxId(item.id)}
              className="group text-left bg-white border border-[#E5E7EB] hover:border-[#0F5132]/40 rounded-xl overflow-hidden flex flex-col transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132]"
            >
              <div className="aspect-[4/3] w-full bg-[#ECEEF0] overflow-hidden">
                <StudioImage
                  src={item.imageUrl}
                  alt={item.title}
                  fallbackTitle={item.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <div className="space-y-1">
                  <p className="text-xs text-[#6B7280]">
                    {item.category}
                    {item.sourceLabel ? ` · ${item.sourceLabel}` : ''}
                  </p>
                  <h2 className="font-display text-[15px] font-semibold text-[#111827] leading-snug">
                    {item.title}
                  </h2>
                  <p className="text-xs text-[#4B5563] line-clamp-2 leading-relaxed">
                    {item.caption}
                  </p>
                </div>
                <p className="text-xs font-medium text-[#0F5132] pt-2 border-t border-[#F3F4F6]">
                  Lihat detail →
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxItem ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title}
          onClick={() => setLightboxId(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-[#111827] aspect-[4/3] w-full shrink-0 max-h-[55vh] flex items-center justify-center overflow-hidden">
              <StudioImage
                src={lightboxItem.imageUrl}
                alt={lightboxItem.title}
                fallbackTitle={lightboxItem.title}
                className="w-full h-full object-contain bg-[#111827]"
              />
              <button
                type="button"
                onClick={() => setLightboxId(null)}
                aria-label="Tutup pratinjau foto"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#111827] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
              <div className="space-y-1">
                <p className="text-xs text-[#6B7280]">
                  {lightboxItem.category}
                  {lightboxItem.sourceLabel ? ` · ${lightboxItem.sourceLabel}` : ''}
                </p>
                <h2 className="font-display text-lg font-bold text-[#111827]">
                  {lightboxItem.title}
                </h2>
                <p className="text-sm text-[#4B5563] leading-relaxed">
                  {lightboxItem.caption}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteItem(lightboxItem.id);
                    setLightboxId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus dari Galeri</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBookService(lightboxItem.serviceId);
                    setLightboxId(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  <span>Catat Booking Paket Ini</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Add Photo Modal */}
      {showAddModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Tambah foto portofolio baru"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Tambah Foto Portofolio
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Tutup form foto"
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="gal-title" className="block text-xs font-medium text-[#374151] mb-1">
                  Judul Konsep Foto *
                </label>
                <input
                  id="gal-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Contoh: Self Photo Bareng Sahabat"
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm"
                />
              </div>

              <div>
                <label htmlFor="gal-service" className="block text-xs font-medium text-[#374151] mb-1">
                  Terkait Paket Layanan
                </label>
                <select
                  id="gal-service"
                  value={newServiceId}
                  onChange={(e) => setNewServiceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm bg-white"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="gal-file" className="block text-xs font-medium text-[#374151] mb-1">
                  Unggah Foto dari Perangkat
                </label>
                <input
                  id="gal-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => void handleFileChange(e)}
                  className="w-full text-xs text-[#4B5563] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#E5E7EB] file:text-xs file:font-medium file:bg-[#F8F9FA] file:text-[#111827] hover:file:bg-[#ECEEF0]"
                />
                {uploading ? (
                  <p className="text-xs text-[#6B7280] mt-1">Mengompres foto...</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="gal-url" className="block text-xs font-medium text-[#374151] mb-1">
                  Atau Tempel URL Gambar
                </label>
                <input
                  id="gal-url"
                  type="url"
                  value={newImageUrl.startsWith('data:') ? '' : newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm"
                />
                {newImageUrl.startsWith('data:') ? (
                  <p className="text-xs text-[#0F5132] mt-1">Foto lokal siap disimpan.</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="gal-caption" className="block text-xs font-medium text-[#374151] mb-1">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  id="gal-caption"
                  rows={2}
                  value={newCaption}
                  onChange={(e) => setNewCaption(e.target.value)}
                  placeholder="Backdrop, lighting, atau gaya busana yang dipakai..."
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm resize-none"
                />
              </div>

              {formError ? (
                <p role="alert" className="text-xs text-[#B91C1C]">
                  {formError}
                </p>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#374151]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-medium disabled:bg-[#D1D5DB]"
              >
                Simpan Foto
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
