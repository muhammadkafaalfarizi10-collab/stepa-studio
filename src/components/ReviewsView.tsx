import { useMemo, useState } from 'react';
import { ExternalLink, Plus, Star, X } from 'lucide-react';
import type { CustomerReview, StudioService } from '../types/studio';
import { STUDIO_PROFILE } from '../data/seedData';
import {
  formatDateIndo,
  formatDateKey,
  getRatingDistribution,
} from '../utils/bookingLogic';
import { sanitizeExternalUrl } from '../utils/urlSafety';

interface ReviewsViewProps {
  reviews: CustomerReview[];
  services: StudioService[];
  mapsUrl: string;
  onAddReview: (review: CustomerReview) => void;
  onReplyReview: (reviewId: string, replyText: string) => void;
}

export function ReviewsView({
  reviews,
  services,
  mapsUrl,
  onAddReview,
  onReplyReview,
}: ReviewsViewProps) {
  const [starFilter, setStarFilter] = useState<number | 'all'>('all');
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newService, setNewService] = useState(services[0]?.name ?? 'Prewedding Studio');
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [formError, setFormError] = useState('');

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((s, r) => s + r.rating, 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

  const distribution = useMemo(() => getRatingDistribution(reviews), [reviews]);

  const filteredReviews = useMemo(() => {
    if (starFilter === 'all') return reviews;
    return reviews.filter((r) => r.rating === starFilter);
  }, [reviews, starFilter]);

  const handleSaveReply = (id: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    onReplyReview(id, trimmed);
    setReplyText('');
    setReplyingId(null);
  };

  const handleCreateReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2 || newComment.trim().length < 8) {
      setFormError('Mohon isi nama pelanggan dan ulasan minimal 8 karakter.');
      return;
    }
    onAddReview({
      id: `rev-${Date.now()}`,
      customerName: newName.trim(),
      role: newRole.trim() || 'Pelanggan Stepa Studio',
      serviceName: newService,
      rating: newRating,
      comment: newComment.trim(),
      date: formatDateKey(new Date()),
    });
    setNewName('');
    setNewRole('');
    setNewRating(5);
    setNewComment('');
    setFormError('');
    setShowAddModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Ulasan Pelanggan
          </h1>
          <p className="text-sm text-[#6B7280]">
            Kumpulkan masukan nyata setelah sesi studio dan tanggapi pelanggan dengan cepat.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Catat Ulasan</span>
        </button>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-[#111827] flex items-center gap-2">
            <span>Google Maps · Stepa Studio</span>
            <span className="inline-flex items-center gap-1 font-mono text-[#B45309]">
              {STUDIO_PROFILE.mapsRating.toFixed(1).replace('.', ',')}
              <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" />
            </span>
          </p>
          <p className="text-xs text-[#6B7280]">
            Rating publik berdasarkan {STUDIO_PROFILE.mapsReviewCount} ulasan pengunjung di {STUDIO_PROFILE.cityShort}.
          </p>
        </div>
        <a
          href={sanitizeExternalUrl(mapsUrl, STUDIO_PROFILE.mapsUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#111827] whitespace-nowrap shrink-0"
        >
          <span>Lihat di Google Maps</span>
          <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
        </a>
      </div>

      {/* Rating Summary */}
      <section className="bg-white border border-[#E5E7EB] rounded-2xl p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-4 md:border-r md:border-[#E5E7EB] md:pr-6 space-y-2">
          <p className="font-mono text-4xl font-bold text-[#111827] tabular-nums">
            {avgRating.toFixed(1)}
          </p>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-4 h-4 ${
                  star <= Math.round(avgRating)
                    ? 'fill-[#D97706] text-[#D97706]'
                    : 'text-[#D1D5DB]'
                }`}
              />
            ))}
          </div>
          <p className="text-xs text-[#6B7280] tabular-nums">
            Dari {reviews.length} ulasan pelanggan
          </p>
        </div>

        <div className="md:col-span-8 space-y-2">
          {distribution.map((row) => (
            <div key={row.star} className="flex items-center gap-3 text-xs">
              <span className="w-14 font-medium text-[#374151] tabular-nums">
                {row.star} bintang
              </span>
              <div className="flex-1 h-2 bg-[#F3F4F6] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#D97706] rounded-full transition-all"
                  style={{ width: `${row.percent}%` }}
                />
              </div>
              <span className="w-10 text-right font-mono text-[#6B7280] tabular-nums">
                {row.count}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#ECEEF0] rounded-lg w-fit max-w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => setStarFilter('all')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
            starFilter === 'all'
              ? 'bg-white text-[#111827] shadow-xs'
              : 'text-[#4B5563] hover:text-[#111827]'
          }`}
        >
          Semua ({reviews.length})
        </button>
        {[5, 4, 3].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setStarFilter(star)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              starFilter === star
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {star} Bintang
          </button>
        ))}
      </div>

      {/* Review List */}
      <div className="space-y-4">
        {filteredReviews.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-10 text-center text-sm text-[#6B7280]">
            Belum ada ulasan pada filter bintang ini.
          </div>
        ) : (
          filteredReviews.map((review) => (
            <article
              key={review.id}
              className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#111827] flex flex-wrap items-center gap-2">
                    <span>{review.customerName}</span>
                    {review.source === 'Google Maps' ? (
                      <span className="text-[11px] font-medium text-[#0F5132]">· Google Maps</span>
                    ) : null}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    {review.role} · {review.serviceName} · {formatDateIndo(review.date)}
                  </p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0" aria-label={`Rating ${review.rating} dari 5`}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-4 h-4 ${
                        s <= review.rating
                          ? 'fill-[#D97706] text-[#D97706]'
                          : 'text-[#E5E7EB]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <p className="text-sm text-[#374151] leading-relaxed">
                {review.comment}
              </p>

              {review.reply ? (
                <div className="p-3.5 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] space-y-1">
                  <p className="text-xs font-semibold text-[#0F5132]">
                    Balasan Stepa Studio
                    {review.replyDate ? ` · ${formatDateIndo(review.replyDate)}` : ''}
                  </p>
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    {review.reply}
                  </p>
                </div>
              ) : replyingId === review.id ? (
                <div className="space-y-2 pt-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Tulis tanggapan ramah untuk pelanggan..."
                    aria-label="Balasan ulasan"
                    className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132] resize-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveReply(review.id)}
                      className="px-4 py-1.5 rounded-lg bg-[#0F5132] text-white text-xs font-medium"
                    >
                      Kirim Balasan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingId(null);
                        setReplyText('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#6B7280] hover:text-[#111827]"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => setReplyingId(review.id)}
                    className="text-xs font-medium text-[#0F5132] hover:underline"
                  >
                    Balas ulasan
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {/* Add Review Modal */}
      {showAddModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Catat ulasan pelanggan baru"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleCreateReview}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Catat Ulasan Pelanggan
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Tutup form ulasan"
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="rev-name" className="block text-xs font-medium text-[#374151] mb-1">
                  Nama Pelanggan *
                </label>
                <input
                  id="rev-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm"
                />
              </div>

              <div>
                <label htmlFor="rev-role" className="block text-xs font-medium text-[#374151] mb-1">
                  Peran / Nama Brand (Opsional)
                </label>
                <input
                  id="rev-role"
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Contoh: Pemilik · Kopi Senja"
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm"
                />
              </div>

              <div>
                <label htmlFor="rev-service" className="block text-xs font-medium text-[#374151] mb-1">
                  Layanan
                </label>
                <select
                  id="rev-service"
                  value={newService}
                  onChange={(e) => setNewService(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] text-sm bg-white"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#374151] mb-1.5">
                  Penilaian
                </span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setNewRating(star)}
                      aria-label={`Pilih ${star} bintang`}
                      className="p-1"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= newRating
                            ? 'fill-[#D97706] text-[#D97706]'
                            : 'text-[#D1D5DB]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="rev-comment" className="block text-xs font-medium text-[#374151] mb-1">
                  Komentar *
                </label>
                <textarea
                  id="rev-comment"
                  rows={3}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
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
                className="px-4 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-medium"
              >
                Simpan Ulasan
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
