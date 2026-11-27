/**
 * /api/ai/chat — chatbot Noblekase (Groq + RAG dari katalog CMS).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Penjaga berlapis sebelum memanggil model:
 *   1. Feature flag chatbot (Site Settings)
 *   2. API key Groq tersedia (Integrasi CMS → fallback .env)
 *   3. Rate limit per IP
 *   4. Batas anggaran bulanan (aiBudgetCapUsd)
 *
 * Balasan di-stream sebagai text/plain agar UI bisa menampilkannya
 * bertahap tanpa library tambahan.
 */

import Groq from "groq-sdk";
import { getSiteSettings } from "@/lib/queries";
import { resolveIntegrations } from "@/lib/integrations";
import { retrieveContext } from "@/lib/ai/retrieve";
import { clientKey, rateLimit } from "@/lib/ai/rateLimit";
import { defaultLocale, isLocale, localePath, type Locale } from "@/lib/i18n";
import { budgetExceeded, featureEnabled, recordUsage } from "@/lib/ai/budget";

export const maxDuration = 30;


const RATE_LIMIT = Number(process.env.RATE_LIMIT_AI_CHAT ?? 20);

import { sanitizeMessages, type ChatMessage } from "@/lib/ai/chatSanitize";



/**
 * Pesan penjaga (rate limit, fitur mati, kuota habis) ikut dua bahasa.
 * Tidak lewat kamus UI di src/lib/i18n.ts karena beberapa di antaranya
 * menyisipkan angka detik dan hanya dipakai di endpoint ini.
 */
const GUARD: Record<Locale, Record<string, string>> = {
  id: {
    rateLimited:
      "Maaf, terlalu banyak permintaan. Coba lagi dalam {seconds} detik ya.",
    invalid: "Permintaan tidak valid.",
    emptyQuestion: "Silakan tulis pertanyaan Anda.",
    disabled:
      "Asisten sedang dinonaktifkan. Silakan hubungi kami lewat halaman Dukungan.",
    notConfigured:
      "Asisten belum dikonfigurasi. Silakan hubungi kami lewat halaman Dukungan ({support}).",
    budgetSpent:
      "Kuota asisten bulan ini sudah habis. Silakan hubungi kami lewat halaman Dukungan ({support}).",
  },
  en: {
    rateLimited: "Too many requests. Please try again in {seconds} seconds.",
    invalid: "Invalid request.",
    emptyQuestion: "Please type your question.",
    disabled:
      "The assistant is currently disabled. Please reach us through the Support page.",
    notConfigured:
      "The assistant is not configured yet. Please reach us through the Support page ({support}).",
    budgetSpent:
      "This month's assistant quota has run out. Please reach us through the Support page ({support}).",
  },
};

function guard(
  locale: Locale,
  key: string,
  vars: Record<string, string | number> = {},
) {
  const template = GUARD[locale][key] ?? GUARD[defaultLocale][key] ?? key;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  );
}

function plain(text: string, status = 200) {
  return new Response(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function systemPrompt(siteName: string, context: string, locale: Locale) {
  const supportPath = localePath(locale, "/dukungan");
  const detailPath = localePath(locale, "/produk/detail/slug");
  const language =
    locale === "en" ? "Answer in English." : "Jawab dalam Bahasa Indonesia.";

  const trackPath = localePath(locale, "/lacak");
  return [
    `Kamu adalah asisten belanja ${siteName}, brand aksesoris HP asal Indonesia.`,
    "",
    "ATURAN PENTING:",
    `- Jawab HANYA berdasarkan DATA KATALOG di bawah. Jangan mengarang produk, spesifikasi, atau harga.`,
    `- Bila informasi tidak ada di data, katakan terus terang dan arahkan ke halaman Dukungan (${supportPath}).`,
    `- ${siteName} MENJUAL LANGSUNG di website ini. Pembeli menambahkan produk ke keranjang lalu checkout; pembayaran dan pengiriman diproses di situs.`,
    "- Bila ditanya harga dan harga ada di DATA KATALOG, sebutkan. Bila tidak ada, arahkan ke halaman produknya.",
    "- Bila ditanya cara beli: arahkan untuk menambah ke keranjang lalu checkout. Ongkir dihitung saat checkout.",
    `- Bila ditanya status/lacak pesanan, arahkan ke halaman Lacak Pesanan (${trackPath}) dengan nomor pesanan + email.`,
    `- Jawab ringkas (maksimal 3-4 kalimat) dan ramah. ${language}`,
    `- Bila menyebut produk, sertakan tautannya seperti ${detailPath}.`,
    "",
    "DATA KATALOG:",
    context,
  ].join("\n");
}

export async function POST(request: Request) {
  let messages: ChatMessage[] = [];
  let locale: Locale = defaultLocale;
  try {
    const body = (await request.json()) as {
      messages?: unknown;
      locale?: string;
    };
    messages = sanitizeMessages(body.messages);
    if (isLocale(body.locale)) locale = body.locale;
  } catch {
    return plain(guard(defaultLocale, "invalid"), 400);
  }

  const supportPath = localePath(locale, "/dukungan");

  // 1. Rate limit
  const rl = await rateLimit(clientKey(request, "ai-chat"), RATE_LIMIT);
  if (!rl.allowed) {
    return plain(
      guard(locale, "rateLimited", { seconds: rl.retryAfterSeconds }),
      429,
    );
  }

  // Pesan terakhir harus dari pembeli.
  const last = messages[messages.length - 1];
  const question = last?.role === "user" ? last.content : "";
  if (!question) return plain(guard(locale, "emptyQuestion"), 400);

  // 2. Feature flag + 3. API key + 4. anggaran
  const [settings, integrations] = await Promise.all([
    getSiteSettings(locale),
    resolveIntegrations(),
  ]);

  if (settings?.chatbotEnabled === false || !featureEnabled("FEATURE_AI_CHATBOT")) {
    return plain(guard(locale, "disabled"), 503);
  }
  if (!integrations.groqApiKey) {
    return plain(guard(locale, "notConfigured", { support: supportPath }), 503);
  }

  // Satu anggaran bulanan untuk semua fitur AI; otomatis reset tiap bulan.
  if (budgetExceeded(settings as never)) {
    return plain(guard(locale, "budgetSpent", { support: supportPath }), 503);
  }

  // RAG: ambil konteks katalog yang relevan
  const { context } = await retrieveContext(question, locale);
  const siteName = settings?.siteName ?? "Noblekase";

  const groq = new Groq({ apiKey: integrations.groqApiKey });
  const sysPrompt = systemPrompt(siteName, context, locale);
  // Biaya input dihitung dari SEMUA yang dikirim ke model, bukan hanya
  // pertanyaan terakhir.
  const inputChars =
    sysPrompt.length + messages.reduce((n, m) => n + m.content.length, 0);

  try {
    const completion = await groq.chat.completions.create({
      model: integrations.groqModelChatbot,
      temperature: 0.3,
      max_tokens: 500,
      stream: true,
      messages: [
        { role: "system", content: sysPrompt },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    const encoder = new TextEncoder();
    let outputChars = 0;

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of completion) {
            const delta = chunk.choices?.[0]?.delta?.content ?? "";
            if (delta) {
              outputChars += delta.length;
              controller.enqueue(encoder.encode(delta));
            }
          }
        } catch {
          controller.enqueue(
            encoder.encode(
              locale === "en"
                ? "\n\n(Sorry, the connection to the assistant was lost.)"
                : "\n\n(Maaf, koneksi ke asisten terputus.)",
            ),
          );
        } finally {
          controller.close();
          // Catat perkiraan biaya (≈4 karakter per token).
          void recordUsage(
            integrations.groqModelChatbot,
            inputChars,
            outputChars,
          );
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return plain(
      "Maaf, asisten sedang tidak dapat dihubungi. Coba lagi sebentar lagi.",
      502,
    );
  }
}
