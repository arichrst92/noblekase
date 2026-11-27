/**
 * admin.ts — fondasi bersama fitur AI admin (Sprint 6).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * SERVER-ONLY. Setiap endpoint AI admin melewati penjaga yang sama:
 *   1. Hanya admin CMS (superAdmin/contentEditor) — bukan pelanggan.
 *   2. Feature flag env (FEATURE_AI_*).
 *   3. API key Groq tersedia.
 *   4. Rate limit per admin (RATE_LIMIT_AI_ADMIN, default 10/menit).
 *   5. Anggaran AI bulanan belum habis (dipakai bersama chatbot).
 */

import Groq from "groq-sdk";
import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";
import { resolveIntegrations, type ResolvedIntegrations } from "@/lib/integrations";
import { cmsRole } from "@/lib/access";
import { rateLimit } from "@/lib/ai/rateLimit";
import {
  budgetExceeded,
  featureEnabled,
  readBudget,
  recordUsage,
} from "@/lib/ai/budget";

type Payload = Awaited<ReturnType<typeof getPayloadClient>>;

export interface AdminAIContext {
  payload: Payload;
  integrations: ResolvedIntegrations;
  userId: string | number;
}

const RATE_LIMIT_AI_ADMIN = Number(process.env.RATE_LIMIT_AI_ADMIN ?? 10);

/**
 * Jalankan semua penjaga. Mengembalikan konteks bila lolos, atau
 * NextResponse error yang siap dikembalikan endpoint.
 */
export async function guardAdminAI(
  request: Request,
  featureEnv: string,
): Promise<AdminAIContext | NextResponse> {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: request.headers });
  const role = cmsRole(user);
  if (role !== "superAdmin" && role !== "contentEditor") {
    return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  }
  if (!featureEnabled(featureEnv)) {
    return NextResponse.json(
      { error: `Fitur dimatikan (${featureEnv}=false).` },
      { status: 503 },
    );
  }
  const integrations = await resolveIntegrations();
  if (!integrations.groqApiKey) {
    return NextResponse.json(
      { error: "API key Groq belum diisi (Admin → API Keys)." },
      { status: 503 },
    );
  }
  const rl = await rateLimit(`rl:ai-admin:${user!.id}`, RATE_LIMIT_AI_ADMIN);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu sering. Coba lagi dalam ${rl.retryAfterSeconds} detik.` },
      { status: 429 },
    );
  }
  if (budgetExceeded(await readBudget())) {
    return NextResponse.json(
      {
        error:
          "Anggaran AI bulan ini sudah habis (Site Settings → AI). Naikkan batasnya atau tunggu bulan depan.",
      },
      { status: 503 },
    );
  }
  return { payload, integrations, userId: user!.id };
}

/**
 * Panggil Groq dalam mode JSON dan kembalikan objek hasil parse. Biaya
 * dicatat ke anggaran bersama.
 */
export async function groqJson<T>(
  integrations: ResolvedIntegrations,
  model: string,
  system: string,
  user: string,
  maxTokens = 2000,
): Promise<T> {
  const groq = new Groq({ apiKey: integrations.groqApiKey });
  const completion = await groq.chat.completions.create({
    model,
    temperature: 0.4,
    max_tokens: maxTokens,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });
  const text = completion.choices?.[0]?.message?.content ?? "";
  void recordUsage(model, system.length + user.length, text.length);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Model tidak mengembalikan JSON yang valid. Coba lagi.");
  }
}
