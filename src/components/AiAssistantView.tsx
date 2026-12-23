import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, RotateCcw, Send, Square, Trash2 } from 'lucide-react';
import type {
  AssistantMessage,
  Booking,
  CustomerReview,
  StudioKpis,
  StudioService,
  StudioSettings,
} from '../types/studio';
import { formatDateKey, formatRupiah } from '../utils/bookingLogic';

interface AiAssistantViewProps {
  bookings: Booking[];
  reviews: CustomerReview[];
  services: StudioService[];
  settings: StudioSettings;
  kpis: StudioKpis;
}

const STORAGE_KEY = 'stepa_studio_ai_messages_v1';
const INACTIVITY_TIMEOUT_MS = 28_000;
const MAX_MESSAGE_LENGTH = 2000;

const QUICK_PROMPTS = [
  'Ringkas jadwal sesi hari ini dan besok',
  'Berapa total pendapatan masuk dan sisa tagihan?',
  'Buatkan balasan info lokasi & paket self photo',
  'Buatkan draf pengingat H-1 WhatsApp untuk pelanggan',
];

function createWelcomeMessage(): AssistantMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    content:
      'Halo! Saya asisten operasional Stepa Studio. Anda dapat menanyakan ringkasan jadwal, status pembayaran, tren ulasan, atau meminta draf balasan pesan pelanggan dalam Bahasa Indonesia.',
    timestamp: 'Sekarang',
  };
}

function loadSavedMessages(): AssistantMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createWelcomeMessage()];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createWelcomeMessage()];
    }
    const valid = parsed.filter(
      (item): item is AssistantMessage =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as AssistantMessage).id === 'string' &&
        typeof (item as AssistantMessage).content === 'string' &&
        !(item as AssistantMessage).isError &&
        ((item as AssistantMessage).role === 'user' ||
          (item as AssistantMessage).role === 'assistant'),
    );
    return valid.length > 0 ? valid.slice(-40) : [createWelcomeMessage()];
  } catch {
    return [createWelcomeMessage()];
  }
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderCleanText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function AiAssistantView({
  bookings,
  reviews,
  services,
  settings,
  kpis,
}: AiAssistantViewProps) {
  const [messages, setMessages] = useState<AssistantMessage[]>(loadSavedMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const messageListRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const activeRequestIdRef = useRef(0);
  const isLoadingRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const shouldAutoScrollRef = useRef(true);
  const inactivityTimerRef = useRef<number | null>(null);
  const lastSentPromptRef = useRef<string | null>(null);

  const cancelReaderSafely = (reader: ReadableStreamDefaultReader<Uint8Array> | null) => {
    if (!reader) return;
    try {
      void reader.cancel().catch(() => undefined);
    } catch {
      // ignore reader cancellation errors
    }
  };

  useEffect(() => {
    try {
      // Keep only non-empty persisted messages
      const clean = messages.filter((m) => m.content.trim().length > 0).slice(-40);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    if (shouldAutoScrollRef.current || isNearBottomRef.current) {
      shouldAutoScrollRef.current = false;
      list.scrollTop = list.scrollHeight;
    }
  }, [messages]);

  const handleMessageListScroll = () => {
    const list = messageListRef.current;
    if (!list) return;
    const distanceFromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 96;
  };

  useEffect(() => {
    return () => {
      if (inactivityTimerRef.current !== null) {
        window.clearTimeout(inactivityTimerRef.current);
      }
      isLoadingRef.current = false;
      activeRequestIdRef.current += 1;
      cancelReaderSafely(readerRef.current);
      readerRef.current = null;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const clearInactivityTimer = () => {
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  };

  const finishRequest = (requestId: number) => {
    clearInactivityTimer();
    if (activeRequestIdRef.current !== requestId) return;
    cancelReaderSafely(readerRef.current);
    readerRef.current = null;
    abortRef.current = null;
    isLoadingRef.current = false;
    setLoading(false);
  };

  const resetInactivityTimer = (controller: AbortController, requestId: number) => {
    clearInactivityTimer();
    inactivityTimerRef.current = window.setTimeout(() => {
      if (activeRequestIdRef.current !== requestId) return;
      controller.abort();
      cancelReaderSafely(readerRef.current);
      readerRef.current = null;
      abortRef.current = null;
      isLoadingRef.current = false;
      setLoading(false);
    }, INACTIVITY_TIMEOUT_MS);
  };

  const readChunkWithAbort = (
    reader: ReadableStreamDefaultReader<Uint8Array>,
    signal: AbortSignal,
  ): Promise<ReadableStreamReadResult<Uint8Array>> => {
    if (signal.aborted) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        signal.removeEventListener('abort', onAbort);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      reader.read().then(
        (result) => {
          signal.removeEventListener('abort', onAbort);
          resolve(result);
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  };

  const stopCurrentRequest = () => {
    clearInactivityTimer();
    activeRequestIdRef.current += 1;
    cancelReaderSafely(readerRef.current);
    readerRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    isLoadingRef.current = false;
    setLoading(false);
    if (lastSentPromptRef.current) {
      setLastFailedPrompt(lastSentPromptRef.current);
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.content.trim().length === 0 && m.role === 'assistant'
          ? {
              ...m,
              content: 'Permintaan dihentikan. Silakan kirim ulang jika diperlukan.',
              isError: true,
            }
          : m,
      ),
    );
  };

  const buildStudioContext = () => ({
    hariIni: formatDateKey(new Date()),
    profilStudio: {
      nama: settings.name,
      alamat: settings.address,
      whatsapp: settings.whatsappDisplay,
      instagram: settings.instagramHandle,
      tiktok: settings.tiktokHandle,
      kebijakan: settings.policy,
      dpPersen: settings.dpPercent,
      jamOperasional: settings.operatingHours.map((d) =>
        d.isOpen ? `${d.dayName}: ${d.openTime}-${d.closeTime}` : `${d.dayName}: Libur`,
      ),
    },
    ringkasanKpi: {
      totalPendapatanDiterima: formatRupiah(kpis.totalRevenue),
      sisaTagihan: formatRupiah(kpis.pendingRevenue),
      pemesananAktif: kpis.activeBookings,
      sesiHariIni: kpis.upcomingTodayCount,
      sesiSelesai: kpis.completedCount,
      rataRataRating: kpis.averageRating,
      jumlahUlasan: kpis.totalReviews,
    },
    layanan: services.map((s) => ({
      nama: s.name,
      durasiJam: s.durationHours,
      harga: formatRupiah(s.price),
      kapasitas: s.capacity,
      aktif: s.active !== false,
    })),
    pemesananTerbaru: bookings.slice(0, 10).map((b) => ({
      kode: b.code,
      pelanggan: b.customerName,
      layanan: b.serviceName,
      tanggal: b.date,
      jam: b.timeSlot,
      total: formatRupiah(b.totalPrice),
      dibayar: formatRupiah(b.paidAmount),
      statusBooking: b.status,
      statusBayar: b.paymentStatus,
    })),
    ulasanTerbaru: reviews.slice(0, 5).map((r) => ({
      pelanggan: r.customerName,
      rating: r.rating,
      layanan: r.serviceName,
      komentar: r.comment,
    })),
  });

  const sendPrompt = async (text: string, options?: { isRetry?: boolean }) => {
    const trimmed = text.trim();
    if (!trimmed || isLoadingRef.current) return;

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    isLoadingRef.current = true;
    shouldAutoScrollRef.current = true;
    isNearBottomRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;
    resetInactivityTimer(controller, requestId);

    const nowTime = formatNowTime();
    const assistantMsgId = `a-${Date.now()}-${requestId}`;

    // Build clean history excluding welcome banner, error bubbles, and empty placeholders
    const cleanHistory = messages
      .filter((m) => m.id !== 'welcome' && !m.isError && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    if (options?.isRetry) {
      // Remove only the trailing error bubble before retrying
      setMessages((prev) => [
        ...(prev.length > 0 && prev[prev.length - 1].isError ? prev.slice(0, -1) : prev),
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          timestamp: nowTime,
        },
      ]);
    } else {
      const userMessage: AssistantMessage = {
        id: `u-${Date.now()}-${requestId}`,
        role: 'user',
        content: trimmed,
        timestamp: nowTime,
      };
      setMessages((prev) => [
        ...prev,
        userMessage,
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          timestamp: nowTime,
        },
      ]);
      setInput('');
    }

    lastSentPromptRef.current = trimmed;
    setLastFailedPrompt(null);
    setLoading(true);

    let accumulated = '';
    let receivedError = false;

    const updateAssistantBubble = (patch: Partial<AssistantMessage>) => {
      if (activeRequestIdRef.current !== requestId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsgId ? { ...m, ...patch } : m)),
      );
    };

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify({
          message: trimmed,
          history: cleanHistory,
          context: buildStudioContext(),
          stream: true,
        }),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') ?? '';

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        receivedError = true;
        setLastFailedPrompt(trimmed);
        updateAssistantBubble({
          content:
            errData.error ??
            'Maaf, layanan Asisten AI sedang tidak dapat dihubungi. Silakan tekan Coba Lagi.',
          timestamp: formatNowTime(),
          isError: true,
        });
        return;
      }

      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';
        let streamDone = false;

        const processEvents = (rawChunks: string[]) => {
          for (const rawEvent of rawChunks) {
            const dataLines = rawEvent
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());

            for (const payloadStr of dataLines) {
              if (!payloadStr) continue;
              let payload: { delta?: string; done?: boolean; error?: string; partial?: boolean };
              try {
                payload = JSON.parse(payloadStr) as typeof payload;
              } catch {
                continue;
              }

              if (payload.error) {
                receivedError = true;
                streamDone = true;
                setLastFailedPrompt(trimmed);
                updateAssistantBubble({
                  content: accumulated
                    ? `${accumulated}\n\n(${payload.error})`
                    : payload.error,
                  timestamp: formatNowTime(),
                  isError: !accumulated,
                });
                return;
              }

              if (typeof payload.delta === 'string' && payload.delta.length > 0) {
                accumulated += payload.delta;
                updateAssistantBubble({
                  content: accumulated,
                  timestamp: formatNowTime(),
                  isError: false,
                });
              }

              if (payload.done) {
                streamDone = true;
                return;
              }
            }
          }
        };

        while (!streamDone) {
          const { done, value } = await readChunkWithAbort(reader, controller.signal);
          if (done) break;
          if (activeRequestIdRef.current !== requestId) {
            cancelReaderSafely(reader);
            return;
          }

          resetInactivityTimer(controller, requestId);
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';
          processEvents(events);
        }

        // Flush any remaining decoded bytes / trailing event without double newline
        buffer += decoder.decode();
        if (!streamDone && buffer.trim()) {
          processEvents([buffer]);
        }

        // Unlock UI immediately without awaiting reader.cancel(), which can stall on proxies/mobile WebViews
        finishRequest(requestId);

        if (!accumulated.trim() && !receivedError) {
          setLastFailedPrompt(trimmed);
          updateAssistantBubble({
            content: 'Asisten AI belum memberikan jawaban. Silakan tekan Coba Lagi.',
            timestamp: formatNowTime(),
            isError: true,
          });
        }
      } else {
        // Fallback for non-SSE JSON response
        const data = (await response.json().catch(() => ({}))) as {
          reply?: string;
          error?: string;
        };
        if (!data.reply) {
          setLastFailedPrompt(trimmed);
          updateAssistantBubble({
            content:
              data.error ??
              'Maaf, jawaban tidak diterima dengan lengkap. Silakan tekan Coba Lagi.',
            timestamp: formatNowTime(),
            isError: true,
          });
          return;
        }
        updateAssistantBubble({
          content: data.reply,
          timestamp: formatNowTime(),
          isError: false,
        });
      }
    } catch (error) {
      if (activeRequestIdRef.current !== requestId) return;
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      setLastFailedPrompt(trimmed);
      updateAssistantBubble({
        content: isAbort
          ? accumulated
            ? `${accumulated}\n\n(Koneksi melambat dan dihentikan otomatis.)`
            : 'Waktu tunggu habis karena respons terlalu lama. Tekan Coba Lagi untuk mengirim ulang.'
          : 'Koneksi ke server terputus. Periksa jaringan lalu tekan Coba Lagi.',
        timestamp: formatNowTime(),
        isError: true,
      });
    } finally {
      finishRequest(requestId);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleClearChat = () => {
    clearInactivityTimer();
    activeRequestIdRef.current += 1;
    cancelReaderSafely(readerRef.current);
    readerRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    isLoadingRef.current = false;
    setLoading(false);
    setLastFailedPrompt(null);
    const welcome = [createWelcomeMessage()];
    setMessages(welcome);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(welcome));
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 sm:gap-4 lg:flex-none">
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="space-y-0.5 sm:space-y-1 min-w-0">
          <h1 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
            Asisten AI Stepa
          </h1>
          <p className="text-xs sm:text-sm text-[#6B7280] line-clamp-1 sm:line-clamp-none">
            Jawaban langsung berdasarkan data studio Anda.
          </p>
        </div>

        {messages.length > 1 ? (
          <button
            type="button"
            onClick={handleClearChat}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-medium text-[#4B5563] hover:text-[#111827] whitespace-nowrap shrink-0 cursor-pointer touch-manipulation"
            aria-label="Bersihkan Chat"
          >
            <Trash2 className="w-3.5 h-3.5 pointer-events-none" />
            <span className="sm:hidden">Hapus</span>
            <span className="hidden sm:inline">Bersihkan Chat</span>
          </button>
        ) : null}
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex-1 min-h-0 flex flex-col lg:flex-none lg:h-[620px] lg:max-h-[680px]">
        {/* Quick Prompts */}
        <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-[#E5E7EB] bg-[#F8F9FA] flex items-center gap-2 overflow-x-auto shrink-0 overscroll-x-contain">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => void sendPrompt(prompt)}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] hover:border-[#0F5132]/40 hover:text-[#0F5132] text-xs font-medium text-[#374151] whitespace-nowrap shrink-0 transition-colors cursor-pointer touch-manipulation disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Message List */}
        <div
          ref={messageListRef}
          onScroll={handleMessageListScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3.5 sm:p-6 space-y-3.5 sm:space-y-4"
        >
          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            const isStreamingEmpty =
              loading && !isUser && !msg.content && idx === messages.length - 1;
            const retryPrompt =
              lastFailedPrompt ??
              (idx > 0 && messages[idx - 1].role === 'user' ? messages[idx - 1].content : null);
            const showRetry =
              Boolean(msg.isError) &&
              Boolean(retryPrompt) &&
              !loading &&
              idx === messages.length - 1;

            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser ? (
                  <span className="w-8 h-8 rounded-lg bg-[#0F5132]/10 text-[#0F5132] flex items-center justify-center shrink-0 mt-0.5">
                    {isStreamingEmpty ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Bot className="w-4 h-4" />
                    )}
                  </span>
                ) : null}

                <div
                  className={`max-w-[85%] sm:max-w-[74%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-[#0F5132] text-white rounded-br-sm'
                      : msg.isError
                      ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-bl-sm'
                      : 'bg-[#F8F9FA] border border-[#E5E7EB] text-[#111827] rounded-bl-sm'
                  }`}
                >
                  {isStreamingEmpty ? (
                    <p className="text-[#6B7280] text-xs sm:text-sm">Menyiapkan jawaban...</p>
                  ) : (
                    <p>{renderCleanText(msg.content)}</p>
                  )}

                  {showRetry && retryPrompt ? (
                    <button
                      type="button"
                      onClick={() => void sendPrompt(retryPrompt, { isRetry: true })}
                      className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#FCA5A5] text-[#991B1B] hover:bg-[#FEE2E2] text-xs font-medium transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Coba Lagi</span>
                    </button>
                  ) : null}

                  {!isStreamingEmpty ? (
                    <p
                      className={`text-[10px] mt-1.5 tabular-nums ${
                        isUser ? 'text-white/75 text-right' : 'text-[#6B7280]'
                      }`}
                    >
                      {msg.timestamp}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="relative z-20 p-2.5 sm:p-4 border-t border-[#E5E7EB] bg-white flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            inputMode="text"
            enterKeyHint="send"
            autoComplete="off"
            value={input}
            maxLength={MAX_MESSAGE_LENGTH}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanyakan jadwal, omzet, atau draf pesan..."
            aria-label="Pertanyaan untuk Asisten AI"
            className="flex-1 min-w-0 h-11 px-3.5 sm:px-4 rounded-lg border border-[#D1D5DB] bg-white text-[#111827] text-base sm:text-sm touch-manipulation focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
          />
          {loading ? (
            <button
              key="ai-stop-btn"
              type="button"
              onClick={stopCurrentRequest}
              aria-label="Hentikan jawaban AI"
              className="inline-flex items-center justify-center gap-1.5 w-11 h-11 sm:w-auto sm:px-4 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-medium transition-colors shrink-0 cursor-pointer touch-manipulation"
            >
              <Square className="w-3.5 h-3.5 fill-current pointer-events-none" />
              <span className="hidden sm:inline">Hentikan</span>
            </button>
          ) : (
            <button
              key="ai-send-btn"
              type="submit"
              disabled={!input.trim()}
              aria-label="Kirim pertanyaan ke Asisten AI"
              className="inline-flex items-center justify-center gap-2 w-11 h-11 sm:w-auto sm:px-4 rounded-lg bg-[#0F5132] hover:bg-[#0B3D26] disabled:bg-[#D1D5DB] text-white text-sm font-medium transition-colors shrink-0 cursor-pointer touch-manipulation disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4 pointer-events-none" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
