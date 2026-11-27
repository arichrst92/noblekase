/**
 * budget.ts — anggaran & pencatatan biaya AI bersama (chatbot + fitur admin).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * SERVER-ONLY. Satu batas anggaran bulanan (Site Settings → aiBudgetCapUsd)
 * berlaku untuk SEMUA fitur AI. Pemakaian otomatis mulai dari 0 tiap bulan
 * (WIB) lewat field aiBudgetMonth.
 */

import { getPayloadClient } from "@/lib/payload";

/** Harga Groq perkiraan (USD per 1 juta token) per keluarga model. */
const PRICES: { match: RegExp; inPerM: number; outPerM: number }[] = [
  { match: /70b/i, inPerM: 0.59, outPerM: 0.79 },
  { match: /8b/i, inPerM: 0.05, outPerM: 0.08 },
];
const DEFAULT_PRICE = { inPerM: 0.59, outPerM: 0.79 }; // asumsi konservatif

/** Periode anggaran (YYYY-MM) menurut zona waktu Jakarta. */
export function budgetMonth(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "0000";
  const mo = parts.find((p) => p.type === "month")?.value ?? "00";
  return `${y}-${mo}`;
}

/** Perkiraan biaya USD dari jumlah karakter (≈4 karakter per token). */
export function estimateCostUsd(
  model: string,
  inputChars: number,
  outputChars: number,
): number {
  const p = PRICES.find((x) => x.match.test(model)) ?? DEFAULT_PRICE;
  return (
    (inputChars / 4 / 1_000_000) * p.inPerM +
    (outputChars / 4 / 1_000_000) * p.outPerM
  );
}

interface BudgetFields {
  aiBudgetCapUsd?: number | null;
  aiBudgetUsedThisMonth?: number | null;
  aiBudgetMonth?: string | null;
}

/** Pemakaian bulan berjalan (0 bila periode tersimpan sudah lewat). */
export function usedThisMonth(s: BudgetFields | null | undefined): number {
  return s?.aiBudgetMonth === budgetMonth()
    ? Number(s?.aiBudgetUsedThisMonth ?? 0)
    : 0;
}

/** True bila batas anggaran (>0) sudah tercapai. */
export function budgetExceeded(s: BudgetFields | null | undefined): boolean {
  const cap = Number(s?.aiBudgetCapUsd ?? 0);
  return cap > 0 && usedThisMonth(s) >= cap;
}

/** Baca anggaran terkini langsung dari DB (tanpa cache halaman). */
export async function readBudget(): Promise<BudgetFields> {
  const payload = await getPayloadClient();
  return (await payload.findGlobal({
    slug: "site-settings" as never,
    depth: 0,
  })) as BudgetFields;
}

/**
 * Tambahkan biaya ke pemakaian bulan ini. Dibaca ulang tepat sebelum
 * menulis agar request yang berjalan bersamaan tidak saling menimpa.
 * Gagal-aman: pencatatan biaya tidak boleh mengganggu fitur.
 */
export async function recordUsage(
  model: string,
  inputChars: number,
  outputChars: number,
): Promise<void> {
  try {
    const cost = estimateCostUsd(model, inputChars, outputChars);
    const payload = await getPayloadClient();
    const current = await readBudget();
    await payload.updateGlobal({
      slug: "site-settings" as never,
      data: {
        aiBudgetUsedThisMonth: Number(
          (usedThisMonth(current) + cost).toFixed(6),
        ),
        aiBudgetMonth: budgetMonth(),
      } as never,
    });
  } catch {
    /* gagal-aman */
  }
}

/** Feature flag dari env: hanya nilai "false"/"0"/"off" yang mematikan. */
export function featureEnabled(envName: string): boolean {
  const v = String(process.env[envName] ?? "").trim().toLowerCase();
  return !(v === "false" || v === "0" || v === "off");
}
