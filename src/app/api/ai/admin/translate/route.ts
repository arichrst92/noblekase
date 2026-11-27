/**
 * /api/ai/admin/translate — terjemahkan dokumen ID → EN (Sprint 6).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Body: { collection, id, overwrite? }. Default hanya mengisi field EN yang
 * masih kosong. Lihat src/lib/ai/translate.ts.
 */

import { NextResponse } from "next/server";
import { guardAdminAI } from "@/lib/ai/admin";
import {
  TRANSLATABLE_COLLECTIONS,
  translateDocument,
  type TranslatableCollection,
} from "@/lib/ai/translate";

export const maxDuration = 120;

export async function POST(request: Request) {
  const ctx = await guardAdminAI(request, "FEATURE_AI_AUTO_TRANSLATE");
  if (ctx instanceof NextResponse) return ctx;

  let body: { collection?: string; id?: number | string; overwrite?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }
  const collection = body.collection as TranslatableCollection;
  if (!TRANSLATABLE_COLLECTIONS.includes(collection) || body.id == null) {
    return NextResponse.json(
      { error: "Koleksi atau ID dokumen tidak valid." },
      { status: 400 },
    );
  }

  try {
    const result = await translateDocument(
      ctx.payload,
      ctx.integrations,
      collection,
      body.id,
      Boolean(body.overwrite),
    );
    return NextResponse.json(result);
  } catch (err) {
    console.error("Auto-translate gagal:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menerjemahkan." },
      { status: 502 },
    );
  }
}
