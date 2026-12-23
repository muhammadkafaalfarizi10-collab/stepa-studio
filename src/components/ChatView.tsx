import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, Send } from 'lucide-react';
import type { ChatThread, StudioSettings } from '../types/studio';
import { buildSafeWhatsAppUrl } from '../utils/urlSafety';

interface ChatViewProps {
  threads: ChatThread[];
  settings: StudioSettings;
  onSendMessage: (threadId: string, text: string) => void;
  onMarkThreadRead: (threadId: string) => void;
  onSelectThread?: (threadId: string) => void;
}

export function ChatView({
  threads,
  settings,
  onSendMessage,
  onMarkThreadRead,
  onSelectThread,
}: ChatViewProps) {
  const [activeThreadId, setActiveThreadId] = useState<string>(threads[0]?.id ?? '');
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [draft, setDraft] = useState('');
  const messageListRef = useRef<HTMLDivElement | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0] ?? null;

  useEffect(() => {
    if (activeThread?.id) {
      onSelectThread?.(activeThread.id);
    }
  }, [activeThread?.id, onSelectThread]);

  useEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
  }, [activeThread?.messages.length, activeThread?.id]);

  const handleOpenThread = (id: string) => {
    setActiveThreadId(id);
    setMobileShowThread(true);
    onSelectThread?.(id);
    onMarkThreadRead(id);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeThread) return;
    onSendMessage(activeThread.id, text);
    setDraft('');
  };

  const getInitials = (name: string) =>
    name
      .split(' ')
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 sm:gap-4 lg:flex-none">
      <div className="space-y-0.5 sm:space-y-1 shrink-0">
        <h1 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
          Obrolan Pelanggan
        </h1>
        <p className="text-xs sm:text-sm text-[#6B7280] line-clamp-1 sm:line-clamp-none">
          Jawab pertanyaan jadwal, kebutuhan properti, dan konfirmasi pembayaran langsung di satu tempat.
        </p>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden grid grid-cols-1 grid-rows-[minmax(0,1fr)] md:grid-cols-12 md:grid-rows-1 flex-1 min-h-0 lg:flex-none lg:h-[620px] lg:max-h-[680px]">
        {/* Thread List */}
        <aside
          className={`md:col-span-4 border-r border-[#E5E7EB] flex flex-col min-h-0 ${
            mobileShowThread ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-[#E5E7EB] shrink-0">
            <p className="text-xs font-semibold text-[#6B7280]">
              Percakapan ({threads.length})
            </p>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#F3F4F6]">
            {threads.map((thread) => {
              const selected = thread.id === activeThread?.id;
              const lastMessage = thread.messages[thread.messages.length - 1];
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => handleOpenThread(thread.id)}
                  className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                    selected ? 'bg-[#0F5132]/6' : 'hover:bg-[#FAFAFA]'
                  }`}
                >
                  <span className="w-9 h-9 rounded-full bg-[#ECEEF0] text-[#374151] text-xs font-semibold flex items-center justify-center shrink-0">
                    {getInitials(thread.customerName)}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111827] truncate">
                        {thread.customerName}
                      </span>
                      <span className="text-[11px] text-[#6B7280] whitespace-nowrap shrink-0">
                        {thread.lastActivity}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[#6B7280] truncate">
                        {lastMessage?.text ?? 'Belum ada pesan'}
                      </p>
                      {thread.unreadCount > 0 ? (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0F5132] text-white text-[10px] font-semibold flex items-center justify-center shrink-0 tabular-nums">
                          {thread.unreadCount}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active Conversation */}
        <section
          className={`md:col-span-8 flex flex-col min-h-0 ${
            mobileShowThread ? 'flex' : 'hidden md:flex'
          }`}
        >
          {activeThread ? (
            <>
              <div className="px-4 sm:px-6 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Kembali ke daftar percakapan"
                    className="md:hidden p-1.5 -ml-1 rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5 pointer-events-none" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">
                      {activeThread.customerName}
                    </p>
                    <p className="text-xs text-[#6B7280] truncate tabular-nums">
                      {activeThread.customerPhone}
                      {activeThread.bookingCode ? ` · ${activeThread.bookingCode}` : ''}
                    </p>
                  </div>
                </div>
                {(() => {
                  const safeWaUrl = buildSafeWhatsAppUrl(activeThread.customerPhone);
                  return safeWaUrl ? (
                    <a
                      href={safeWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] hover:bg-[#F9FAFB] text-xs font-medium text-[#0F5132] whitespace-nowrap shrink-0"
                    >
                      <span>WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5 pointer-events-none" />
                    </a>
                  ) : null;
                })()}
              </div>

              <div
                ref={messageListRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3.5 sm:p-6 space-y-3 bg-[#F8F9FA]"
              >
                {activeThread.messages.map((msg) => {
                  const fromStudio = msg.sender === 'studio';
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${fromStudio ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] sm:max-w-[70%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                          fromStudio
                            ? 'bg-[#0F5132] text-white rounded-br-sm'
                            : 'bg-white border border-[#E5E7EB] text-[#111827] rounded-bl-sm'
                        }`}
                      >
                        <p>{msg.text}</p>
                        <p
                          className={`text-[10px] mt-1 text-right tabular-nums ${
                            fromStudio ? 'text-white/75' : 'text-[#6B7280]'
                          }`}
                        >
                          {msg.timestamp}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-3 sm:px-4 py-2 border-t border-[#E5E7EB] bg-[#F8F9FA] flex items-center gap-2 overflow-x-auto shrink-0">
                {[
                  {
                    label: 'Lokasi & Maps',
                    text: `Lokasi Stepa Studio: ${settings.address}. Rute Maps: ${settings.mapsUrl}`,
                  },
                  {
                    label: 'Info Booking Only',
                    text: 'Halo kak, Stepa Studio menggunakan sistem Booking Only agar setiap sesi lebih nyaman tanpa antre. Silakan pilih paket & jadwalnya ya.',
                  },
                  {
                    label: 'Self Photo & Pas Foto',
                    text: 'Tersedia layanan Prewedding, Maternity, Birthday & Keluarga, Foto Grup, Self Photo Studio, dan Pas Foto (latar biru/merah/putih).',
                  },
                  {
                    label: 'Konfirmasi DP',
                    text: `Untuk mengamankan jadwal, DP minimal ${settings.dpPercent}%. Setelah transfer mohon kirim buktinya ya kak.`,
                  },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setDraft(tpl.text)}
                    className="px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-white hover:border-[#0F5132]/40 hover:text-[#0F5132] text-[11px] font-medium text-[#374151] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={handleSubmit}
                className="relative z-20 p-2.5 sm:p-4 border-t border-[#E5E7EB] bg-white flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  inputMode="text"
                  enterKeyHint="send"
                  autoComplete="off"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Tulis balasan untuk pelanggan..."
                  aria-label="Tulis pesan balasan"
                  className="flex-1 min-w-0 h-11 px-3.5 sm:px-4 rounded-lg border border-[#D1D5DB] bg-white text-[#111827] text-base sm:text-sm touch-manipulation focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Kirim pesan"
                  className="inline-flex items-center justify-center gap-2 w-11 h-11 sm:w-auto sm:px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#D1D5DB] text-white text-sm font-medium transition-colors shrink-0 cursor-pointer touch-manipulation disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4 pointer-events-none" />
                  <span className="hidden sm:inline">Kirim</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-[#6B7280] p-6">
              Pilih percakapan untuk mulai membalas pesan.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
