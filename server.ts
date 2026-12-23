import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Fast, high-quota primary model with automatic failover to secondary model
const AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;
type AiModelId = (typeof AI_MODELS)[number];

const REQUEST_TIMEOUT_MS = 14_000;
const FIRST_CHUNK_TIMEOUT_MS = 12_000;
const SSE_HEARTBEAT_MS = 8_000;
const API_BODY_LIMIT = '64kb';

// Sliding-window rate limit for /api/assistant (prevents abuse & quota draining)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateLimitBuckets = new Map<string, number[]>();

// Per-model cooldown tracker when a model returns 429 rate-limit / daily quota
const modelCooldownUntil = new Map<AiModelId, number>();

let cachedApiKey = '';
let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey) {
    return null;
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: FIRST_CHUNK_TIMEOUT_MS,
        // Prevent hidden 32s+ SDK retries on 429 so failover & error feedback stay instant
        retryOptions: { attempts: 1 },
      },
    });
  }
  return cachedClient;
}

// Phase 1 security headers (iframe-compatible — intentionally omits X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
});

// Tight body size cap strictly on API endpoints
app.use('/api', express.json({ limit: API_BODY_LIMIT }));

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitBuckets.get(clientKey) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitBuckets.set(clientKey, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateLimitBuckets.set(clientKey, recent);

  // Periodic cleanup to keep memory bounded
  if (rateLimitBuckets.size > 500) {
    for (const [key, timestamps] of rateLimitBuckets.entries()) {
      const alive = timestamps.filter((ts) => ts > windowStart);
      if (alive.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, alive);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

function isAllowedOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') {
    // Allow same-origin non-CORS requests and direct server health checks
    return true;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
        : '';
    const requestHost = (req.headers.host ?? '').toLowerCase();

    if (forwardedHost && originHost === forwardedHost) return true;
    if (requestHost && originHost === requestHost) return true;

    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      const allowedHost = new URL(appUrl).host.toLowerCase();
      if (originHost === allowedHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface AssistantRequestBody {
  message?: unknown;
  history?: unknown;
  context?: unknown;
  stream?: unknown;
}

interface ClassifiedError {
  status: number;
  message: string;
  retryable: boolean;
  isQuota: boolean;
  isDailyQuota: boolean;
}

function classifyGeminiError(error: unknown): ClassifiedError {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || lower.includes('quota') || lower.includes('rate limit')) {
    const isDaily = lower.includes('per day') || lower.includes('daily');
    return {
      status: 429,
      message: isDaily
        ? 'Kuota harian Asisten AI pada kunci API ini sedang habis. Silakan coba lagi setelah kuota direset atau tingkatkan paket API di panel Secrets.'
        : 'Permintaan ke Asisten AI sedang terlalu padat. Tunggu beberapa detik lalu tekan Coba Lagi.',
      retryable: true,
      isQuota: true,
      isDailyQuota: isDaily,
    };
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return {
      status: 504,
      message: 'Waktu tunggu Asisten AI habis. Silakan tekan Coba Lagi atau kirim pertanyaan yang lebih singkat.',
      retryable: true,
      isQuota: false,
      isDailyQuota: false,
    };
  }

  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('401') ||
    raw.includes('403') ||
    lower.includes('permission_denied')
  ) {
    return {
      status: 401,
      message: 'Akses ke layanan AI ditolak. Periksa konfigurasi kunci API di pengaturan Secrets.',
      retryable: false,
      isQuota: false,
      isDailyQuota: false,
    };
  }

  if (
    raw.includes('503') ||
    raw.includes('502') ||
    raw.includes('500') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('OVERLOADED') ||
    lower.includes('service_unavailable') ||
    lower.includes('high demand') ||
    lower.includes('try again later') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      status: 503,
      message: 'Server AI sedang sibuk sementara. Silakan tekan Coba Lagi dalam beberapa saat.',
      retryable: true,
      isQuota: false,
      isDailyQuota: false,
    };
  }

  return {
    status: 500,
    message: 'Terjadi kendala saat menghubungi Asisten AI. Silakan coba kembali.',
    retryable: false,
    isQuota: false,
    isDailyQuota: false,
  };
}

function getAvailableModels(): AiModelId[] {
  const now = Date.now();
  const ready = AI_MODELS.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  return ready.length > 0 ? ready : [...AI_MODELS];
}

function recordModelCooldown(model: AiModelId, classified: ClassifiedError): void {
  if (!classified.isQuota) return;
  const durationMs = classified.isDailyQuota ? 15 * 60_000 : 30_000;
  modelCooldownUntil.set(model, Date.now() + durationMs);
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const record = interaction as {
    output_text?: unknown;
    steps?: unknown;
  };
  if (typeof record.output_text === 'string' && record.output_text.trim()) {
    return record.output_text.trim();
  }
  if (Array.isArray(record.steps)) {
    const chunks: string[] = [];
    for (let i = record.steps.length - 1; i >= 0; i -= 1) {
      const step = record.steps[i] as {
        type?: unknown;
        content?: unknown;
        text?: unknown;
      };
      if (step?.type === 'model_output') {
        if (typeof step.text === 'string' && step.text.trim()) {
          chunks.unshift(step.text);
        } else if (Array.isArray(step.content)) {
          const textParts = step.content
            .map((part: { type?: unknown; text?: unknown }) =>
              part?.type === 'text' && typeof part.text === 'string' ? part.text : '',
            )
            .filter(Boolean);
          if (textParts.length > 0) {
            chunks.unshift(textParts.join(''));
          }
        }
      } else if (chunks.length > 0) {
        break;
      }
    }
    return chunks.join('').trim();
  }
  return '';
}

function sanitizeContext(context: unknown): string {
  if (typeof context !== 'object' || context === null || Array.isArray(context)) {
    return '{}';
  }
  try {
    const json = JSON.stringify(context);
    if (json.length <= 5500) {
      return json;
    }
    const copy: Record<string, unknown> = { ...(context as Record<string, unknown>) };
    if (Array.isArray(copy.ulasanTerbaru)) {
      copy.ulasanTerbaru = copy.ulasanTerbaru.slice(0, 3);
    }
    if (Array.isArray(copy.pemesananTerbaru)) {
      copy.pemesananTerbaru = copy.pemesananTerbaru.slice(0, 8);
    }
    let compact = JSON.stringify(copy);
    if (compact.length <= 5500) return compact;

    delete copy.ulasanTerbaru;
    if (Array.isArray(copy.pemesananTerbaru)) {
      copy.pemesananTerbaru = copy.pemesananTerbaru.slice(0, 4);
    }
    compact = JSON.stringify(copy);
    if (compact.length <= 5500) return compact;

    delete copy.pemesananTerbaru;
    compact = JSON.stringify(copy);
    if (compact.length <= 5500) return compact;

    const minimal = {
      hariIni: copy.hariIni,
      profilStudio: copy.profilStudio,
      ringkasanKpi: copy.ringkasanKpi,
    };
    const minJson = JSON.stringify(minimal);
    return minJson.length <= 5500 ? minJson : '{}';
  } catch {
    return '{}';
  }
}

function sanitizeHistory(rawHistory: unknown, currentMessage: string): string[] {
  if (!Array.isArray(rawHistory)) return [];
  const entries = rawHistory
    .filter(
      (entry): entry is { role: 'user' | 'assistant'; content: string } =>
        typeof entry === 'object' &&
        entry !== null &&
        ((entry as { role?: unknown }).role === 'user' ||
          (entry as { role?: unknown }).role === 'assistant') &&
        typeof (entry as { content?: unknown }).content === 'string' &&
        (entry as { content: string }).content.trim().length > 0,
    )
    .slice(-8);

  if (entries.length > 0) {
    const last = entries[entries.length - 1];
    if (last.role === 'user' && last.content.trim() === currentMessage) {
      entries.pop();
    }
  }

  return entries.slice(-6).map((entry) => {
    const roleLabel = entry.role === 'user' ? 'Pemilik Studio' : 'Asisten Stepa';
    return `${roleLabel}: ${entry.content.trim().slice(0, 500)}`;
  });
}

function buildSystemInstruction(): string {
  return [
    'Anda adalah Asisten AI resmi untuk Stepa Studio, studio fotografi dengan sistem Booking Only di Baleono, Sendang, Kec. Senori, Kabupaten Tuban, Jawa Timur 62365.',
    'Layanan yang tersedia: Prewedding Studio, Maternity Session, Birthday & Keluarga, Foto Grup & Komunitas, Self Photo Studio, dan Pas Foto (Pass Photo).',
    'Kontak resmi: WhatsApp/Telepon 0822-2115-5822 (wa.me/6282221155822), Instagram @stepa_studio, TikTok @stepa.studio.',
    'Rating Google Maps Stepa Studio adalah 4,1 bintang dari 9 ulasan; pengunjung memuji pelayanan ramah dan hasil foto yang jernih, serta disarankan memesan slot lebih awal agar tidak antre.',
    'Selalu jawab dalam Bahasa Indonesia yang ramah, ringkas, profesional, dan langsung membantu operasional bisnis.',
    'Gunakan data ringkasan studio terkini (JSON) yang diberikan untuk menjawab pertanyaan seputar jadwal, jam operasional, pemesanan, pendapatan, layanan, metode pembayaran, atau ulasan pelanggan.',
    'Jangan mengarang angka transaksi yang tidak ada di data. Format angka Rupiah dengan rapi (contoh: Rp 950.000).',
    'Jika pengguna meminta draf balasan pesan pelanggan atau ringkasan jadwal, tuliskan langsung secara siap pakai dan terstruktur tanpa basa-basi berlebihan.',
    'Gunakan teks biasa yang rapi (poin bernomor atau tanda hubung sederhana). Hindari tabel markdown rumit dan hindari tanda bintang berlebih.',
  ].join(' ');
}

function withTimeout<T>(promise: Promise<T>, ms: number, label = 'TIMEOUT'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function writeSseEvent(res: express.Response, payload: Record<string, unknown>): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/assistant', async (req, res) => {
  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: 'Asal permintaan tidak diizinkan.' });
    return;
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Terlalu banyak permintaan dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSec} detik.`,
    });
    return;
  }

  const body = (req.body ?? {}) as AssistantRequestBody;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    res.status(400).json({ error: 'Format data permintaan tidak valid.' });
    return;
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const wantsStream =
    body.stream === true ||
    (typeof req.headers.accept === 'string' &&
      req.headers.accept.includes('text/event-stream'));

  if (!message) {
    res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
    return;
  }

  if (message.length > 2000) {
    res.status(400).json({ error: 'Pesan terlalu panjang (maksimal 2.000 karakter).' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'Asisten AI belum tersedia karena kunci API layanan belum dikonfigurasi pada server.',
    });
    return;
  }

  const cleanContext = sanitizeContext(body.context);
  const historyLines = sanitizeHistory(body.history, message);
  const systemInstruction = buildSystemInstruction();

  const promptParts = [`Data terkini Stepa Studio (JSON):\n${cleanContext}`];
  if (historyLines.length > 0) {
    promptParts.push(`Riwayat percakapan singkat:\n${historyLines.join('\n')}`);
  }
  promptParts.push(`Pertanyaan pengguna:\n${message}`);
  const fullPrompt = promptParts.join('\n\n');

  let clientClosed = false;
  req.on('aborted', () => {
    clientClosed = true;
  });
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const candidateModels = getAvailableModels();

  // Streaming SSE path — fast TTFB, keepalive heartbeats, instant failover across models
  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const heartbeat = setInterval(() => {
      if (clientClosed || res.writableEnded || res.destroyed) return;
      res.write(': keepalive\n\n');
    }, SSE_HEARTBEAT_MS);

    const stopHeartbeat = () => clearInterval(heartbeat);
    res.on('close', stopHeartbeat);

    let lastError: unknown = null;

    try {
      for (let i = 0; i < candidateModels.length; i += 1) {
        if (clientClosed || res.destroyed) return;
        const model = candidateModels[i];
        let emittedAny = false;
        let iterator: AsyncIterator<unknown> | null = null;

        try {
          const stream = await withTimeout(
            ai.interactions.create({
              model,
              input: fullPrompt,
              system_instruction: systemInstruction,
              generation_config: { thinking_level: 'minimal' },
              stream: true,
              store: false,
            }),
            FIRST_CHUNK_TIMEOUT_MS,
            'TIMEOUT_STREAM_START',
          );

          iterator = stream[Symbol.asyncIterator]();
          let finished = false;
          while (!finished) {
            if (clientClosed || res.destroyed) return;
            const nextStep = await withTimeout(
              iterator.next(),
              emittedAny ? REQUEST_TIMEOUT_MS : FIRST_CHUNK_TIMEOUT_MS,
              'TIMEOUT_STREAM_CHUNK',
            );
            if (nextStep.done) {
              finished = true;
              break;
            }
            const event = nextStep.value as {
              event_type?: string;
              delta?: { type?: string; text?: string };
              error?: { code?: string; message?: string };
            };
            if (event?.event_type === 'error') {
              const detail = [event.error?.code, event.error?.message]
                .filter(Boolean)
                .join(' ');
              throw new Error(detail || 'UNAVAILABLE');
            }
            if (
              event?.event_type === 'step.delta' &&
              event.delta?.type === 'text' &&
              event.delta.text
            ) {
              emittedAny = true;
              writeSseEvent(res, { delta: event.delta.text });
            }
          }

          if (emittedAny) {
            writeSseEvent(res, { done: true });
            res.end();
            return;
          }

          lastError = new Error('Asisten AI tidak mengembalikan teks jawaban.');
        } catch (error) {
          lastError = error;
          const classified = classifyGeminiError(error);
          recordModelCooldown(model, classified);
          console.error(
            `Gemini stream error (${model}):`,
            error instanceof Error ? error.message : String(error),
          );

          if (emittedAny || !classified.retryable || i === candidateModels.length - 1) {
            writeSseEvent(res, { error: classified.message, partial: emittedAny });
            res.end();
            return;
          }
        } finally {
          if (iterator && typeof iterator.return === 'function') {
            iterator.return().catch(() => undefined);
          }
        }
      }

      const finalErr = classifyGeminiError(lastError);
      writeSseEvent(res, { error: finalErr.message });
      res.end();
    } finally {
      stopHeartbeat();
      res.off('close', stopHeartbeat);
    }
    return;
  }

  // Non-streaming JSON path with automatic failover across models
  let lastError: unknown = null;

  for (let i = 0; i < candidateModels.length; i += 1) {
    if (clientClosed) return;
    const model = candidateModels[i];

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input: fullPrompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        REQUEST_TIMEOUT_MS,
        'TIMEOUT_GENERATE',
      );

      const reply = extractInteractionText(interaction);
      if (!reply) {
        lastError = new Error('Asisten AI tidak mengembalikan teks jawaban.');
        if (i < candidateModels.length - 1) {
          continue;
        }
        res.status(502).json({
          error: 'Asisten AI tidak mengembalikan teks jawaban. Silakan coba lagi.',
        });
        return;
      }

      res.json({ reply });
      return;
    } catch (error) {
      lastError = error;
      const classified = classifyGeminiError(error);
      recordModelCooldown(model, classified);
      console.error(
        `Gemini assistant error (${model}):`,
        error instanceof Error ? error.message : String(error),
      );

      if (!classified.retryable || i === candidateModels.length - 1) {
        res.status(classified.status).json({ error: classified.message });
        return;
      }
    }
  }

  const finalErr = classifyGeminiError(lastError);
  res.status(finalErr.status).json({ error: finalErr.message });
});

// Return clean JSON 404 for unknown API paths (avoids exposing SPA HTML to API probes)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
});

// Central API error handler (blocks stack trace leaks & handles malformed JSON / oversized bodies)
app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (!req.path.startsWith('/api/')) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 500;
    if (status === 413) {
      res.status(413).json({ error: 'Ukuran data permintaan terlalu besar.' });
      return;
    }
    if (status === 400) {
      res.status(400).json({ error: 'Format data permintaan tidak valid.' });
      return;
    }
    console.error('Unhandled API error:', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
  },
);

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { dotfiles: 'ignore' }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output tidak ditemukan.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Stepa Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
