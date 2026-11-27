/**
 * translate.ts — Auto-Translate ID → EN untuk dokumen CMS (Sprint 6).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * SERVER-ONLY.
 *
 * Cara kerja:
 *   1. Baca dokumen versi ID dan versi EN (tanpa fallback).
 *   2. Telusuri konfigurasi field koleksi dan kumpulkan teks dari field
 *      `localized` bertipe text / textarea / richText (termasuk di dalam
 *      group, tabs, array, dan blocks).
 *   3. Terjemahkan per batch lewat Groq (mode JSON, jumlah & urutan wajib sama).
 *   4. Simpan ke locale EN.
 *
 * Default: hanya mengisi field EN yang MASIH KOSONG — terjemahan manual yang
 * sudah ada tidak ditimpa, kecuali `overwrite: true`.
 *
 * Array & blocks dikirim sebagai baris LENGKAP (nilai non-teks disalin dari
 * versi ID) karena Payload mengganti seluruh baris array saat update; baris
 * parsial bisa mengosongkan field lain.
 */

import type { getPayloadClient } from "@/lib/payload";
import type { ResolvedIntegrations } from "@/lib/integrations";
import { groqJson } from "@/lib/ai/admin";
import { collectLexicalText, replaceLexicalText } from "@/lib/ai/lexical";
import { chunkTexts } from "@/lib/ai/text";

type Payload = Awaited<ReturnType<typeof getPayloadClient>>;
type Obj = Record<string, any>;

/** Koleksi yang boleh diterjemahkan otomatis. */
export const TRANSLATABLE_COLLECTIONS = [
  "products",
  "articles",
  "pages",
  "categories",
  "sub-categories",
  "faq-items",
] as const;
export type TranslatableCollection = (typeof TRANSLATABLE_COLLECTIONS)[number];

/** Field teks yang tidak boleh diterjemahkan meski localized. */
const SKIP_NAMES = new Set(["slug", "sku", "url", "href", "icon", "aiPrompt"]);

interface Job {
  texts: string[];
  apply: (translated: string[]) => void;
}

const isFilled = (v: unknown) =>
  (typeof v === "string" && v.trim().length > 0) ||
  (v != null && typeof v === "object" && collectLexicalText(v).some((t) => t.trim()));

/**
 * Bangun patch untuk satu level field. `src` = data ID, `en` = data EN.
 * `full` = true bila kita sedang di dalam baris array/blocks — semua nilai
 * harus ikut disalin, bukan hanya yang diterjemahkan.
 */
function walk(
  fields: any[],
  src: Obj,
  en: Obj | undefined,
  out: Obj,
  jobs: Job[],
  overwrite: boolean,
  inLocalized: boolean,
  full: boolean,
): boolean {
  let touched = false;
  for (const f of fields) {
    // Field tata letak tanpa nama: isinya berada di level yang sama.
    if ((f.type === "row" || f.type === "collapsible") && Array.isArray(f.fields)) {
      if (walk(f.fields, src, en, out, jobs, overwrite, inLocalized, full)) touched = true;
      continue;
    }
    if (f.type === "tabs" && Array.isArray(f.tabs)) {
      for (const tab of f.tabs) {
        if (tab.name) {
          const sub: Obj = {};
          if (
            walk(tab.fields, src?.[tab.name] ?? {}, en?.[tab.name], sub, jobs, overwrite, inLocalized || !!tab.localized, full)
          ) {
            out[tab.name] = sub;
            touched = true;
          } else if (full && src?.[tab.name] !== undefined) {
            out[tab.name] = src[tab.name];
          }
        } else if (walk(tab.fields, src, en, out, jobs, overwrite, inLocalized, full)) {
          touched = true;
        }
      }
      continue;
    }
    if (!f.name || f.type === "ui") continue;

    const name: string = f.name;
    const loc = inLocalized || !!f.localized;
    const value = src?.[name];
    const enValue = en?.[name];

    if ((f.type === "text" || f.type === "textarea") && !f.hasMany) {
      if (loc && !SKIP_NAMES.has(name) && typeof value === "string" && value.trim()) {
        if (!overwrite && isFilled(enValue)) {
          if (full) out[name] = enValue;
          continue;
        }
        out[name] = value; // sementara; diganti hasil terjemahan
        jobs.push({ texts: [value], apply: ([t]) => (out[name] = t) });
        touched = true;
      } else if (full && value !== undefined) {
        out[name] = loc && isFilled(enValue) ? enValue : value;
      }
      continue;
    }

    if (f.type === "richText") {
      if (loc && value && typeof value === "object") {
        if (!overwrite && isFilled(enValue)) {
          if (full) out[name] = enValue;
          continue;
        }
        const texts = collectLexicalText(value);
        if (texts.some((t) => t.trim())) {
          out[name] = value;
          jobs.push({
            texts,
            apply: (tr) => {
              const replaced = replaceLexicalText(value, tr);
              if (replaced) out[name] = replaced;
            },
          });
          touched = true;
        }
      } else if (full && value !== undefined) {
        out[name] = value;
      }
      continue;
    }

    if (f.type === "group" && Array.isArray(f.fields)) {
      const sub: Obj = {};
      if (walk(f.fields, value ?? {}, enValue, sub, jobs, overwrite, loc, full)) {
        out[name] = sub;
        touched = true;
      } else if (full && value !== undefined) {
        out[name] = value;
      }
      continue;
    }

    if ((f.type === "array" || f.type === "blocks") && Array.isArray(value)) {
      const enRows: Obj[] = Array.isArray(enValue) ? enValue : [];
      let rowTouched = false;
      const rows = value.map((row: Obj) => {
        const rowFields =
          f.type === "blocks"
            ? (f.blocks ?? []).find((b: any) => b.slug === row.blockType)?.fields ?? []
            : f.fields ?? [];
        const enRow = enRows.find((r) => r?.id && r.id === row.id);
        const outRow: Obj = { ...row }; // salin semua nilai (id, relasi, angka…)
        if (walk(rowFields, row, enRow, outRow, jobs, overwrite, loc, true)) rowTouched = true;
        return outRow;
      });
      if (rowTouched) {
        out[name] = rows;
        touched = true;
      } else if (full) {
        out[name] = value;
      }
      continue;
    }

    if (full && value !== undefined) out[name] = value;
  }
  return touched;
}

export interface TranslateResult {
  translatedStrings: number;
  fields: string[];
}

export async function translateDocument(
  payload: Payload,
  integrations: ResolvedIntegrations,
  collection: TranslatableCollection,
  id: number | string,
  overwrite = false,
): Promise<TranslateResult> {
  const config = (payload.collections as any)[collection]?.config;
  if (!config) throw new Error(`Koleksi ${collection} tidak ditemukan.`);

  const [idDoc, enDoc] = await Promise.all([
    payload.findByID({ collection: collection as never, id: id as never, locale: "id" as never, depth: 0, overrideAccess: true }),
    payload.findByID({
      collection: collection as never,
      id: id as never,
      locale: "en" as never,
      fallbackLocale: false as never,
      depth: 0,
      overrideAccess: true,
    }),
  ]);

  const patch: Obj = {};
  const jobs: Job[] = [];
  walk(config.fields, idDoc as Obj, enDoc as Obj, patch, jobs, overwrite, false, false);

  if (jobs.length === 0) return { translatedStrings: 0, fields: [] };

  // Ratakan semua teks, terjemahkan per batch, lalu bagikan kembali.
  const flat = jobs.flatMap((j) => j.texts);
  const translated: string[] = [];
  const system = [
    "You translate Indonesian e-commerce content into natural, concise English for Noblekase, a phone-accessories brand.",
    "Rules: keep brand and product names, model numbers, units (W, mAh, cm), prices, URLs, emoji, and placeholders like {name} unchanged.",
    "Keep each item's leading/trailing spaces and punctuation style. Do not add or merge items.",
    'Reply ONLY with JSON: {"translations": string[]} — same length and order as the input array.',
  ].join("\n");

  for (const batch of chunkTexts(flat)) {
    // Teks kosong/spasi tidak perlu dikirim ke model.
    const idx = batch.map((t, i) => (t.trim() ? i : -1)).filter((i) => i >= 0);
    const input = idx.map((i) => batch[i]);
    let out: string[] = [];
    if (input.length) {
      const res = await groqJson<{ translations?: unknown }>(
        integrations,
        integrations.groqModelBlog,
        system,
        JSON.stringify(input),
        4000,
      );
      out = Array.isArray(res.translations) ? res.translations.map(String) : [];
      if (out.length !== input.length) {
        throw new Error(
          "Hasil terjemahan tidak lengkap (jumlah teks tidak cocok). Coba lagi.",
        );
      }
    }
    const merged = [...batch];
    idx.forEach((i, k) => {
      // Pertahankan spasi di awal/akhir (penting untuk teks Lexical bersambung).
      const lead = batch[i].match(/^\s*/)?.[0] ?? "";
      const trail = batch[i].match(/\s*$/)?.[0] ?? "";
      merged[i] = lead + out[k].trim() + trail;
    });
    translated.push(...merged);
  }

  let cursor = 0;
  for (const j of jobs) {
    j.apply(translated.slice(cursor, cursor + j.texts.length));
    cursor += j.texts.length;
  }

  await payload.update({
    collection: collection as never,
    id: id as never,
    locale: "en" as never,
    data: patch as never,
    overrideAccess: true,
  });

  return { translatedStrings: flat.length, fields: Object.keys(patch) };
}
