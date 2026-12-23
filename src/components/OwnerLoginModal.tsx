import { ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { OWNER_EMAIL } from '../firebase';

interface OwnerLoginModalProps {
  open: boolean;
  user: User | null;
  isOwner: boolean;
  loading: boolean;
  error: string;
  onClose: () => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onEnterOwnerPanel: () => void;
}

export function OwnerLoginModal({
  open,
  user,
  isOwner,
  loading,
  error,
  onClose,
  onSignInGoogle,
  onSignOut,
  onEnterOwnerPanel,
}: OwnerLoginModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Masuk Panel Owner Stepa Studio"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#0F5132]/10 text-[#0F5132] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Akses Panel Owner
              </h2>
              <p className="text-xs text-[#6B7280]">
                Terlindungi akun Google resmi pengelola Stepa Studio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog login owner"
            className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {user && isOwner ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#0F5132]/20 space-y-1">
              <p className="text-xs font-semibold text-[#0F5132]">Terverifikasi sebagai Owner</p>
              <p className="text-sm font-medium text-[#111827]">{user.displayName || 'Owner Stepa Studio'}</p>
              <p className="text-xs text-[#4B5563]">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onEnterOwnerPanel}
              className="w-full py-2.5 px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-sm font-medium cursor-pointer"
            >
              Masuk ke Panel Owner
            </button>
          </div>
        ) : user && !isOwner ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-1.5">
              <p className="text-xs font-semibold text-[#B91C1C]">
                Bukan Akun Owner Terdaftar
              </p>
              <p className="text-xs text-[#374151] leading-relaxed">
                Anda saat ini masuk sebagai <span className="font-semibold">{user.email}</span>.
                Panel operasional hanya dapat diakses oleh akun owner (<span className="font-mono">{OWNER_EMAIL}</span>) atau admin terdaftar.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={onSignInGoogle}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#D1D5DB] text-white text-xs sm:text-sm font-medium cursor-pointer"
              >
                {loading ? 'Memeriksa...' : 'Ganti Akun Google'}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="py-2.5 px-4 rounded-lg border border-[#E5E7EB] text-xs sm:text-sm font-medium text-[#374151] hover:bg-[#F9FAFB] cursor-pointer"
              >
                Keluar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Masuk menggunakan akun Google owner (<span className="font-mono text-xs text-[#111827]">{OWNER_EMAIL}</span>) untuk mengelola pesanan masuk, jadwal studio, DP &amp; pelunasan, galeri, serta membalas obrolan pelanggan.
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={onSignInGoogle}
              className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#D1D5DB] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <span>{loading ? 'Membuka Login Google...' : 'Masuk dengan Google'}</span>
            </button>
          </div>
        )}

        {error ? (
          <p role="alert" className="text-xs font-medium text-[#B91C1C]">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
