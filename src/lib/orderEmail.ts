/**
 * orderEmail.ts — template email konfirmasi pesanan dua bahasa.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Bahasa mengikuti `buyerLocale` yang disimpan di order saat checkout.
 * Email admin selalu Bahasa Indonesia. Fungsi murni (tanpa DB) agar mudah diuji.
 */

import type { Locale } from "@/lib/i18n";

export interface OrderEmailData {
  orderNumber: string;
  total: number;
  subtotal?: number;
  shipping?: { cost?: number | null; courierName?: string | null } | null;
  items?: { nameSnapshot: string; quantity: number; lineTotal: number }[] | null;
}

const COPY = {
  id: {
    subject: (n: string) => `Pesanan ${n} sudah dibayar`,
    heading: "Terima kasih, pesananmu sudah dibayar ✓",
    orderNo: "Nomor pesanan",
    shipping: "Ongkir",
    total: "Total",
    next: "Kami akan segera memproses pengiriman dan mengirimkan nomor resi.",
    track: "Lacak pesanan kapan saja di",
  },
  en: {
    subject: (n: string) => `Order ${n} has been paid`,
    heading: "Thank you — your order is paid ✓",
    orderNo: "Order number",
    shipping: "Shipping",
    total: "Total",
    next: "We'll process your shipment shortly and send you the tracking number.",
    track: "Track your order anytime at",
  },
} as const;

/** Escape HTML — nama produk berasal dari CMS, tetap jangan disisipkan mentah. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const rp = (n: number) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;

export function orderLocale(raw: unknown): Locale {
  return raw === "en" ? "en" : "id";
}

export function orderConfirmationSubject(
  order: OrderEmailData,
  locale: Locale,
): string {
  return COPY[locale].subject(order.orderNumber);
}

export function orderConfirmationHtml(
  order: OrderEmailData,
  locale: Locale,
  trackUrl?: string,
): string {
  const c = COPY[locale];
  const rows = (order.items ?? [])
    .map(
      (i) =>
        `<tr><td style="padding:4px 8px">${escapeHtml(i.nameSnapshot)} × ${i.quantity}</td><td style="padding:4px 8px;text-align:right">${rp(i.lineTotal)}</td></tr>`,
    )
    .join("");
  const shipCost = order.shipping?.cost;
  const shipRow =
    typeof shipCost === "number"
      ? `<tr><td style="padding:4px 8px;color:#666">${c.shipping}${order.shipping?.courierName ? ` (${escapeHtml(order.shipping.courierName)})` : ""}</td><td style="padding:4px 8px;text-align:right">${rp(shipCost)}</td></tr>`
      : "";
  return `
    <div style="font-family:system-ui,sans-serif;max-width:480px">
      <h2>${c.heading}</h2>
      <p>${c.orderNo}: <strong>${escapeHtml(order.orderNumber)}</strong></p>
      <table style="width:100%;border-collapse:collapse;margin:12px 0">${rows}${shipRow}</table>
      <p style="text-align:right">${c.total}: <strong>${rp(order.total)}</strong></p>
      <p>${c.next}</p>
      ${trackUrl ? `<p>${c.track} <a href="${escapeHtml(trackUrl)}">${escapeHtml(trackUrl)}</a></p>` : ""}
      <p style="color:#888;font-size:12px">Noblekase · PT Solusi Inovasi Bangsa</p>
    </div>`;
}
