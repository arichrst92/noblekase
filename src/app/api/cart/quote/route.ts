/**
 * /api/cart/quote — harga & stok TERKINI untuk isi keranjang.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Keranjang tamu disimpan di localStorage bersama harga saat produk
 * ditambahkan. Bila admin mengubah harga sesudahnya, halaman checkout akan
 * menampilkan angka lama padahal invoice Xendit menagih harga baru. Endpoint
 * ini dipanggil saat checkout dibuka untuk menyegarkan harga, nama, dan stok
 * dari database sebelum pembeli melihat total.
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";
import { defaultLocale, isLocale } from "@/lib/i18n";
import { clientKey, rateLimit } from "@/lib/ai/rateLimit";

export interface QuoteProduct {
  slug: string;
  name: string;
  price: number;
  stock: number;
  /** false bila produk tidak ada / tidak published / belum punya harga. */
  available: boolean;
}

export async function POST(request: Request) {
  const rl = await rateLimit(clientKey(request, "cart-quote"), 60);
  if (!rl.allowed)
    return NextResponse.json({ error: "rate-limited" }, { status: 429 });

  let body: { slugs?: unknown; locale?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const locale = isLocale(body.locale) ? body.locale : defaultLocale;
  const slugs = Array.isArray(body.slugs)
    ? [...new Set(body.slugs.filter((s): s is string => typeof s === "string"))]
        .slice(0, 50)
    : [];
  if (slugs.length === 0) return NextResponse.json({ products: [] });

  const payload = await getPayloadClient();
  const res = await payload.find({
    collection: "products",
    where: {
      and: [{ slug: { in: slugs } }, { status: { equals: "published" } }],
    },
    depth: 0,
    limit: slugs.length,
    locale,
  });
  const bySlug = new Map(res.docs.map((d: any) => [d.slug, d]));

  const products: QuoteProduct[] = slugs.map((slug) => {
    const p: any = bySlug.get(slug);
    const price = typeof p?.price === "number" ? p.price : 0;
    return {
      slug,
      name: p?.name ?? "",
      price,
      stock: typeof p?.stock === "number" ? p.stock : 0,
      available: Boolean(p) && price > 0,
    };
  });

  return NextResponse.json({ products });
}
