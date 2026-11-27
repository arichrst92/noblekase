/**
 * /api/ai/admin/market-intel — analisis katalog & penjualan dengan AI (Sprint 6).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Sumber data HANYA milik kita sendiri: katalog (harga, harga coret, stok,
 * kategori) + agregat penjualan order lunas N hari terakhir. Model dilarang
 * mengarang data pasar/kompetitor yang tidak ada — setiap klaim harus bisa
 * ditelusuri ke data yang dikirim. Hasil berupa markdown untuk dibaca admin;
 * tidak ada yang otomatis diubah.
 */

import { NextResponse } from "next/server";
import { guardAdminAI, groqJson } from "@/lib/ai/admin";

export const maxDuration = 90;

interface IntelJson {
  report?: string;
}

export async function POST(request: Request) {
  const ctx = await guardAdminAI(request, "FEATURE_AI_MARKET_INTEL");
  if (ctx instanceof NextResponse) return ctx;
  const { payload, integrations } = ctx;

  let body: { question?: string; days?: number };
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const question = String(body.question ?? "").trim().slice(0, 500);
  const days = Math.min(365, Math.max(7, Math.round(Number(body.days) || 90)));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [products, orders] = await Promise.all([
    payload.find({
      collection: "products",
      where: { status: { equals: "published" } },
      depth: 1,
      limit: 500,
      locale: "id",
    }),
    payload.find({
      collection: "orders",
      where: {
        and: [
          { paymentStatus: { equals: "paid" } },
          { createdAt: { greater_than: since } },
        ],
      },
      depth: 0,
      limit: 5000,
      overrideAccess: true,
    }),
  ]);

  // Agregat penjualan per produk.
  const sales = new Map<string, { qty: number; revenue: number }>();
  let revenue = 0;
  for (const o of orders.docs as any[]) {
    revenue += Number(o.total) || 0;
    for (const it of o.items ?? []) {
      const key = String(
        typeof it.product === "object" ? it.product?.id : it.product,
      );
      const s = sales.get(key) ?? { qty: 0, revenue: 0 };
      s.qty += Number(it.quantity) || 0;
      s.revenue += Number(it.lineTotal) || 0;
      sales.set(key, s);
    }
  }

  const rows = (products.docs as any[]).map((p) => {
    const s = sales.get(String(p.id)) ?? { qty: 0, revenue: 0 };
    // depth 1: subCategory terpopulasi (nama sub-kategori).
    const cat =
      typeof p.subCategory === "object" ? p.subCategory?.name ?? "" : "";
    return [
      p.name,
      cat,
      p.price ?? "",
      p.compareAtPrice ?? "",
      p.stock ?? 0,
      s.qty,
      s.revenue,
    ].join(" | ");
  });

  if (rows.length === 0)
    return NextResponse.json(
      { error: "Belum ada produk published untuk dianalisis." },
      { status: 400 },
    );

  const data = [
    `Periode penjualan: ${days} hari terakhir. Order lunas: ${orders.docs.length}. Omzet: Rp${revenue.toLocaleString("id-ID")}.`,
    "Kolom: nama | kategori | harga (Rp) | harga coret (Rp) | stok | terjual (unit) | omzet (Rp)",
    ...rows,
  ].join("\n");

  const system = [
    "Kamu analis e-commerce untuk Noblekase (aksesoris HP, Indonesia). Tulis dalam Bahasa Indonesia, ringkas dan bisa ditindaklanjuti.",
    "ATURAN KERAS:",
    "- Gunakan HANYA data yang diberikan. Jangan mengarang harga kompetitor, tren pasar, atau angka yang tidak ada.",
    "- Bila data kurang (mis. belum ada penjualan), katakan terus terang dan sarankan data apa yang perlu dikumpulkan.",
    "- Sebut angka spesifik dari data untuk tiap temuan.",
    "Struktur laporan (markdown): ## Ringkasan, ## Produk terlaris & lambat, ## Risiko stok (habis/menumpuk), ## Harga & diskon, ## Rekomendasi (maks 5, berurutan prioritas).",
    'Balas HANYA JSON: {"report": string (markdown)}',
  ].join("\n");
  const user = `${question ? `Pertanyaan admin: ${question}\n\n` : ""}DATA:\n${data}`;

  try {
    const res = await groqJson<IntelJson>(
      integrations,
      integrations.groqModelMarketIntel,
      system,
      user.slice(0, 60_000),
      2500,
    );
    const report = String(res.report ?? "").trim();
    if (!report) throw new Error("AI tidak menghasilkan laporan. Coba lagi.");
    return NextResponse.json({
      report,
      meta: {
        days,
        products: rows.length,
        paidOrders: orders.docs.length,
        model: integrations.groqModelMarketIntel,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memanggil AI." },
      { status: 502 },
    );
  }
}
