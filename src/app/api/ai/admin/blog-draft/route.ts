/**
 * /api/ai/admin/blog-draft — buat draf artikel Journal dengan AI (Sprint 6).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Hasilnya SELALU berstatus "ai_draft" (AI Draft — Pending Review) dan tidak
 * pernah tampil di situs sampai editor meninjau & mengubahnya ke Published.
 * Produk yang disebut hanya diambil dari katalog kita (RAG), dan model
 * dilarang mengarang spesifikasi/harga di luar data itu.
 */

import { NextResponse } from "next/server";
import { guardAdminAI, groqJson } from "@/lib/ai/admin";
import { markdownToLexical } from "@/lib/ai/lexical";
import { retrieveContext } from "@/lib/ai/retrieve";
import { slugify } from "@/lib/ai/text";

export const maxDuration = 60;

interface DraftJson {
  title?: string;
  intro?: string;
  body?: string;
  seoTitle?: string;
  seoDescription?: string;
  relatedProductSlugs?: string[];
}

export async function POST(request: Request) {
  const ctx = await guardAdminAI(request, "FEATURE_AI_BLOG_DRAFT");
  if (ctx instanceof NextResponse) return ctx;
  const { payload, integrations, userId } = ctx;

  let body: { topic?: string; keywords?: unknown; categoryId?: number | string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }
  const topic = String(body.topic ?? "").trim().slice(0, 200);
  if (topic.length < 5)
    return NextResponse.json(
      { error: "Tulis topik minimal 5 karakter." },
      { status: 400 },
    );
  const keywords = Array.isArray(body.keywords)
    ? body.keywords
        .filter((k): k is string => typeof k === "string" && !!k.trim())
        .map((k) => k.trim().slice(0, 40))
        .slice(0, 8)
    : [];

  const { context, products } = await retrieveContext(
    `${topic} ${keywords.join(" ")}`,
    "id",
    4,
  );

  const system = [
    "Kamu penulis editorial Journal Noblekase, brand aksesoris HP Indonesia.",
    "Gaya: hangat, praktis, tidak lebay, kalimat pendek, Bahasa Indonesia baku santai.",
    "ATURAN KERAS:",
    "- Sebut produk HANYA dari DATA KATALOG. Jangan mengarang spesifikasi, harga, atau klaim yang tidak ada di data.",
    "- Jangan menyebut merek/kompetitor lain.",
    "- Jangan menulis klaim medis, keamanan, atau garansi yang tidak ada di data.",
    'Balas HANYA JSON: {"title": string, "intro": string (1-2 kalimat), "body": string (markdown, 500-800 kata, pakai subjudul ##, boleh daftar "- "), "seoTitle": string (<=60 karakter), "seoDescription": string (<=155 karakter), "relatedProductSlugs": string[] (slug dari data katalog yang benar-benar dibahas)}',
    "",
    "DATA KATALOG:",
    context,
  ].join("\n");
  const user = `Topik: ${topic}${keywords.length ? `\nKata kunci: ${keywords.join(", ")}` : ""}`;

  let draft: DraftJson;
  try {
    draft = await groqJson<DraftJson>(
      integrations,
      integrations.groqModelBlog,
      system,
      user,
      3000,
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memanggil AI." },
      { status: 502 },
    );
  }

  const title = String(draft.title ?? "").trim().slice(0, 150) || topic;
  const markdown = String(draft.body ?? "").trim();
  if (!markdown)
    return NextResponse.json(
      { error: "AI tidak menghasilkan isi artikel. Coba lagi." },
      { status: 502 },
    );

  // Produk terkait: hanya slug yang memang ada di hasil retrieval.
  const allowed = new Set(products.map((p) => p.slug));
  const relSlugs = (draft.relatedProductSlugs ?? []).filter((s) =>
    allowed.has(s),
  );
  const rel = relSlugs.length
    ? await payload.find({
        collection: "products",
        where: { slug: { in: relSlugs } },
        depth: 0,
        limit: relSlugs.length,
      })
    : { docs: [] as any[] };

  // Kategori: pilihan admin, atau kategori Journal pertama.
  let categoryId = body.categoryId;
  if (!categoryId) {
    const cat = await payload.find({
      collection: "article-categories",
      limit: 1,
      depth: 0,
      sort: "order",
    });
    categoryId = cat.docs[0]?.id;
  }
  if (!categoryId)
    return NextResponse.json(
      { error: "Buat minimal satu Kategori Artikel dulu." },
      { status: 400 },
    );

  // Gambar cover wajib di Articles: pakai foto produk terkait, atau media
  // terbaru sebagai placeholder (editor menggantinya saat review).
  let heroImage: number | string | undefined = (rel.docs as any[])
    .map((p) => (typeof p.mainImage === "object" ? p.mainImage?.id : p.mainImage))
    .find(Boolean);
  if (!heroImage) {
    const media = await payload.find({
      collection: "media",
      limit: 1,
      depth: 0,
      sort: "-createdAt",
    });
    heroImage = media.docs[0]?.id;
  }
  if (!heroImage)
    return NextResponse.json(
      { error: "Upload minimal satu gambar ke Media dulu (dipakai sebagai cover sementara)." },
      { status: 400 },
    );

  // Slug unik.
  let slug = slugify(title) || `draf-ai-${Date.now()}`;
  const clash = await payload.find({
    collection: "articles",
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
  });
  if (clash.docs.length) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  const words = markdown.split(/\s+/).length;

  try {
    const doc = await payload.create({
      collection: "articles",
      locale: "id",
      overrideAccess: true,
      data: {
        title,
        slug,
        category: Number(categoryId),
        intro: String(draft.intro ?? "").trim().slice(0, 400),
        heroImage: Number(heroImage),
        body: markdownToLexical(markdown),
        relatedProducts: (rel.docs as any[]).map((p) => Number(p.id)),
        readingTime: Math.max(1, Math.round(words / 200)),
        author: Number(userId),
        status: "ai_draft",
        aiMeta: {
          topic,
          keywords: keywords.map((keyword) => ({ keyword })),
          model: integrations.groqModelBlog,
          generatedAt: new Date().toISOString(),
        },
        seo: {
          title: String(draft.seoTitle ?? "").trim().slice(0, 70) || undefined,
          description:
            String(draft.seoDescription ?? "").trim().slice(0, 170) || undefined,
        },
      } as never,
    });
    return NextResponse.json({
      id: doc.id,
      title,
      editUrl: `/admin/collections/articles/${doc.id}`,
    });
  } catch (err) {
    console.error("Gagal menyimpan draf AI:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan draf artikel." },
      { status: 500 },
    );
  }
}
