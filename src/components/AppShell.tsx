import React, { useState } from 'react';
import {
  Bot,
  CalendarPlus,
  ClipboardList,
  CreditCard,
  Globe,
  Images,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Star,
  X,
} from 'lucide-react';
import type { NavView } from '../types/studio';
import { STUDIO_ASSETS } from '../data/seedData';
import { StudioImage } from './StudioImage';

interface AppShellProps {
  activeView: NavView;
  onNavigate: (view: NavView) => void;
  unreadChats: number;
  pendingBookings: number;
  ownerEmail?: string | null;
  onSwitchToCustomerView?: () => void;
  onSignOutOwner?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: NavView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dasbor', shortLabel: 'Dasbor', icon: LayoutDashboard },
  { id: 'book', label: 'Catat Booking', shortLabel: 'Catat', icon: CalendarPlus },
  { id: 'bookings', label: 'Kelola Booking', shortLabel: 'Jadwal', icon: ClipboardList },
  { id: 'payments', label: 'Pembayaran', shortLabel: 'Bayar', icon: CreditCard },
  { id: 'gallery', label: 'Galeri Portofolio', shortLabel: 'Galeri', icon: Images },
  { id: 'chat', label: 'Obrolan', shortLabel: 'Obrolan', icon: MessageSquare },
  { id: 'ai', label: 'Asisten AI', shortLabel: 'Asisten', icon: Bot },
  { id: 'reviews', label: 'Ulasan', shortLabel: 'Ulasan', icon: Star },
  { id: 'settings', label: 'Info & Pengaturan', shortLabel: 'Info', icon: Settings },
];

const MOBILE_PRIMARY_IDS: NavView[] = ['dashboard', 'bookings', 'payments', 'chat', 'ai'];

const VIEW_TITLES: Record<NavView, string> = {
  dashboard: 'Dasbor Owner',
  book: 'Catat Booking Pelanggan',
  bookings: 'Kelola Booking',
  payments: 'Pembayaran & Tagihan',
  gallery: 'Galeri Portofolio',
  chat: 'Obrolan Pelanggan',
  ai: 'Asisten AI Owner',
  reviews: 'Ulasan Pelanggan',
  settings: 'Info Studio & Pengaturan',
};

export function AppShell({
  activeView,
  onNavigate,
  unreadChats,
  pendingBookings,
  ownerEmail,
  onSwitchToCustomerView,
  onSignOutOwner,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const isChatMode = activeView === 'ai' || activeView === 'chat';

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    let baselineHeight = vv.height;
    let lastWidth = vv.width;

    const handleResize = () => {
      if (Math.abs(vv.width - lastWidth) > 40) {
        lastWidth = vv.width;
        baselineHeight = vv.height;
        setKeyboardOpen(false);
        return;
      }
      if (vv.height > baselineHeight) {
        baselineHeight = vv.height;
      }
      setKeyboardOpen(baselineHeight - vv.height > 140);
    };

    vv.addEventListener('resize', handleResize);
    return () => {
      vv.removeEventListener('resize', handleResize);
    };
  }, []);

  const handleSelect = (view: NavView) => {
    onNavigate(view);
    setDrawerOpen(false);
  };

  return (
    <div
      className={`flex bg-[#F8F9FA] text-[#111827] ${
        isChatMode
          ? 'h-full overflow-hidden lg:h-auto lg:min-h-screen lg:overflow-visible'
          : 'min-h-screen'
      }`}
    >
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#E5E7EB] no-print z-30">
        <div className="h-16 flex items-center px-6 border-b border-[#E5E7EB]">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] rounded-md cursor-pointer"
          >
            <span className="w-7 h-7 rounded-md bg-[#0F5132] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              S
            </span>
            <span className="font-display font-bold text-[17px] tracking-tight text-[#111827] whitespace-nowrap">
              Stepa Studio
            </span>
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            const count =
              item.id === 'chat'
                ? unreadChats
                : item.id === 'bookings'
                ? pendingBookings
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] ${
                  active
                    ? 'bg-[#0F5132]/8 text-[#0F5132]'
                    : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      active ? 'text-[#0F5132]' : 'text-[#6B7280]'
                    }`}
                    strokeWidth={active ? 2.1 : 1.75}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {count > 0 ? (
                  <span className="text-xs font-mono tabular-nums font-medium text-[#0F5132]">
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5E7EB] space-y-2.5">
          <button
            type="button"
            onClick={() => handleSelect('settings')}
            className="w-full flex items-center gap-3 text-left rounded-lg hover:bg-[#F3F4F6] p-1 -m-1 transition-colors cursor-pointer"
          >
            <StudioImage
              src={STUDIO_ASSETS.ownerAvatar}
              alt="Admin Stepa Studio"
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#E5E7EB]"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#111827] truncate">Stepa Studio</p>
              <p className="text-xs text-[#6B7280] truncate">
                {ownerEmail || 'Panel Owner · Tuban'}
              </p>
            </div>
          </button>
          {onSignOutOwner ? (
            <button
              type="button"
              onClick={onSignOutOwner}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#4B5563] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar Owner</span>
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden no-print" role="dialog" aria-modal="true" aria-label="Menu navigasi">
          <div
            className="fixed inset-0 bg-[#111827]/35 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[82vw] bg-white border-r border-[#E5E7EB] flex flex-col">
            <div className="h-16 flex items-center justify-between px-5 border-b border-[#E5E7EB]">
              <span className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-md bg-[#0F5132] text-white flex items-center justify-center font-display font-bold text-sm">
                  S
                </span>
                <span className="font-display font-bold text-base text-[#111827]">
                  Stepa Studio
                </span>
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup menu"
                className="w-10 h-10 flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                const count =
                  item.id === 'chat'
                    ? unreadChats
                    : item.id === 'bookings'
                    ? pendingBookings
                    : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-3 rounded-lg text-sm font-medium transition-colors cursor-pointer touch-manipulation ${
                      active
                        ? 'bg-[#0F5132]/8 text-[#0F5132]'
                        : 'text-[#374151] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.1 : 1.75} />
                      <span>{item.label}</span>
                    </span>
                    {count > 0 ? (
                      <span className="text-xs font-mono tabular-nums font-medium text-[#0F5132]">
                        {count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-[#E5E7EB] space-y-2.5">
              <button
                type="button"
                onClick={() => handleSelect('settings')}
                className="w-full flex items-center gap-3 text-left cursor-pointer"
              >
                <StudioImage
                  src={STUDIO_ASSETS.ownerAvatar}
                  alt="Admin Stepa Studio"
                  className="w-9 h-9 rounded-full object-cover border border-[#E5E7EB]"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#111827] truncate">Stepa Studio</p>
                  <p className="text-xs text-[#6B7280] truncate">
                    {ownerEmail || 'Panel Owner · Tuban'}
                  </p>
                </div>
              </button>
              {onSignOutOwner ? (
                <button
                  type="button"
                  onClick={onSignOutOwner}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#4B5563] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Keluar Owner</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 lg:pl-60 ${
          isChatMode ? 'h-full min-h-0 overflow-hidden lg:h-auto lg:overflow-visible' : ''
        }`}
      >
        {/* Top Bar (Clean, single-row, compact on mobile <= 56px) */}
        <header
          className={`z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-[#E5E7EB] px-4 lg:px-8 flex items-center justify-between gap-4 no-print shrink-0 ${
            isChatMode ? 'lg:sticky lg:top-0' : 'sticky top-0'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden w-10 h-10 -ml-2 flex items-center justify-center rounded-lg text-[#374151] hover:bg-[#F3F4F6] shrink-0 cursor-pointer touch-manipulation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#6B7280] whitespace-nowrap">
                Stepa Studio
              </span>
              <span className="hidden sm:inline text-[#D1D5DB]" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[#111827] truncate">
                {VIEW_TITLES[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {onSwitchToCustomerView ? (
              <button
                type="button"
                onClick={onSwitchToCustomerView}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer touch-manipulation"
              >
                <Globe className="w-3.5 h-3.5 text-[#0F5132]" />
                <span className="hidden sm:inline">Web Pelanggan</span>
                <span className="sm:hidden">Web</span>
              </button>
            ) : null}

            {activeView !== 'book' ? (
              <button
                type="button"
                onClick={() => handleSelect('book')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] focus-visible:ring-offset-2"
              >
                <CalendarPlus className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Catat Booking</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelect('bookings')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer touch-manipulation"
              >
                <span>Lihat Jadwal</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main
          className={`flex-1 max-w-[1280px] w-full mx-auto ${
            isChatMode
              ? 'min-h-0 flex flex-col px-3 py-3 sm:px-6 sm:py-5 lg:px-8 lg:py-8 lg:pb-10 overflow-hidden lg:overflow-visible'
              : 'px-4 py-5 sm:px-6 lg:px-8 lg:py-8 pb-24 lg:pb-10'
          }`}
        >
          {children}
        </main>

        {/* Mobile Bottom Navigation (flex child in chat modes so keyboard never collides with fixed bar) */}
        <nav
          aria-label="Navigasi bawah seluler"
          className={`lg:hidden z-20 h-14 bg-white/95 backdrop-blur-sm border-t border-[#E5E7EB] grid grid-cols-5 no-print shrink-0 ${
            isChatMode
              ? keyboardOpen
                ? 'hidden'
                : 'relative'
              : 'fixed bottom-0 inset-x-0'
          }`}
        >
          {MOBILE_PRIMARY_IDS.map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id);
            if (!item) return null;
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer touch-manipulation ${
                  active ? 'text-[#0F5132]' : 'text-[#6B7280]'
                }`}
              >
                <Icon className="w-[18px] h-[18px] pointer-events-none" strokeWidth={active ? 2.2 : 1.7} />
                <span className="truncate max-w-full px-1 pointer-events-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
