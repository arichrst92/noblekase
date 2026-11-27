/**
 * JsonLd — structured data (schema.org) untuk Google.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Product: sejak Sprint 9 Noblekase menjual langsung, jadi produk yang punya
 * harga dikirim lengkap dengan `offers` (harga IDR + ketersediaan dari stok).
 * Ini syarat rich result harga di Google. Produk tanpa harga tetap dikirim
 * tanpa `offers`.
 */

import { defaultLocale, localePath, type Locale } from "@/lib/i18n";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const abs = (path: string) => (path.startsWith("http") ? path : `${SITE.replace(/\/$/, "")}${path}`);

function JsonLdScript({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // Data berasal dari CMS kita sendiri, bukan input publik.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

/** Organisasi + WebSite (dengan SearchAction ke /cari) — dipasang di layout. */
export function SiteJsonLd({
  siteName = "Noblekase",
  logoUrl,
  socialUrls = [],
  locale = defaultLocale,
}: {
  siteName?: string;
  logoUrl?: string;
  socialUrls?: string[];
  locale?: Locale;
}) {
  // Entitas situs ikut bahasa halaman: SearchAction harus menunjuk rute cari
  // milik bahasa itu, kalau tidak Google mengarahkan pencari berbahasa Inggris
  // ke halaman hasil berbahasa Indonesia.
  const homePath = localePath(locale, "/");
  const searchPath = localePath(locale, "/cari");
  return (
    <>
      <JsonLdScript
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: siteName,
          url: abs(homePath),
          ...(logoUrl ? { logo: abs(logoUrl) } : {}),
          ...(socialUrls.length ? { sameAs: socialUrls } : {}),
        }}
      />
      <JsonLdScript
        data={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: siteName,
          url: abs(homePath),
          potentialAction: {
            "@type": "SearchAction",
            target: { "@type": "EntryPoint", urlTemplate: abs(`${searchPath}?q={search_term_string}`) },
            "query-input": "required name=search_term_string",
          },
        }}
      />
    </>
  );
}

export function BreadcrumbJsonLd({ items }: { items: { name: string; path: string }[] }) {
  return (
    <JsonLdScript
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((it, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: it.name,
          item: abs(it.path),
        })),
      }}
    />
  );
}

export function ProductJsonLd({
  name,
  description,
  imageUrl,
  path,
  category,
  sku,
  brand = "Noblekase",
  price,
  stock,
}: {
  name: string;
  description?: string;
  imageUrl?: string;
  path: string;
  category?: string;
  sku?: string;
  brand?: string;
  /** Harga Rupiah (integer). Tanpa harga → tanpa offers. */
  price?: number;
  /** Stok saat ini; 0 → OutOfStock. */
  stock?: number;
}) {
  const offers =
    typeof price === "number" && price > 0
      ? {
          offers: {
            "@type": "Offer",
            url: abs(path),
            priceCurrency: "IDR",
            price: String(price),
            availability:
              typeof stock === "number" && stock <= 0
                ? "https://schema.org/OutOfStock"
                : "https://schema.org/InStock",
            itemCondition: "https://schema.org/NewCondition",
            seller: { "@type": "Organization", name: brand },
          },
        }
      : {};
  return (
    <JsonLdScript
      data={{
        "@context": "https://schema.org",
        "@type": "Product",
        name,
        url: abs(path),
        ...(description ? { description } : {}),
        ...(imageUrl ? { image: [abs(imageUrl)] } : {}),
        ...(category ? { category } : {}),
        ...(sku ? { sku } : {}),
        brand: { "@type": "Brand", name: brand },
        ...offers,
      }}
    />
  );
}

export function ArticleJsonLd({
  headline,
  description,
  imageUrl,
  path,
  publishedAt,
  siteName = "Noblekase",
}: {
  headline: string;
  description?: string;
  imageUrl?: string;
  path: string;
  publishedAt?: string;
  siteName?: string;
}) {
  return (
    <JsonLdScript
      data={{
        "@context": "https://schema.org",
        "@type": "Article",
        headline,
        url: abs(path),
        mainEntityOfPage: abs(path),
        ...(description ? { description } : {}),
        ...(imageUrl ? { image: [abs(imageUrl)] } : {}),
        ...(publishedAt ? { datePublished: publishedAt } : {}),
        author: { "@type": "Organization", name: siteName },
        publisher: { "@type": "Organization", name: siteName },
      }}
    />
  );
}
