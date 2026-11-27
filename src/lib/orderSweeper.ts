/**
 * orderSweeper.ts — kedaluwarsakan order "pending" yang basi & lepas stoknya.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * SERVER-ONLY.
 *
 * Kenapa perlu: stok di-reserve saat checkout dan normalnya dikembalikan oleh
 * webhook EXPIRED dari Xendit. Bila webhook itu tidak pernah sampai (salah
 * konfigurasi, server mati saat callback, dsb.), stok tertahan selamanya.
 * Sweeper ini jaring pengamannya.
 *
 * Urutan aman per order:
 *   1. Matikan invoice di Xendit dulu. Bila Xendit menolak (mis. invoice SUDAH
 *      dibayar tapi webhook-nya telat), order DILEWATI — jangan pernah
 *      membatalkan order yang mungkin sudah lunas.
 *   2. Ubah status pending → expired secara atomik (hanya bila masih pending).
 *   3. Lepas stok (idempoten).
 *
 * Dijalankan dari:
 *   - /api/cron/expire-orders (cron host, mis. tiap 15 menit), dan
 *   - secara oportunistik saat ada checkout (maks. sekali per 5 menit/proses).
 */

import type { getPayloadClient } from "@/lib/payload";
import { resolveIntegrations } from "@/lib/integrations";
import { expireInvoice } from "@/lib/xendit";
import { releaseStock } from "@/lib/stock";
import { INVOICE_DURATION_SECONDS, SWEEP_GRACE_SECONDS } from "@/lib/commerce";

type Payload = Awaited<ReturnType<typeof getPayloadClient>>;

export interface SweepResult {
  checked: number;
  expired: number;
  skipped: number;
}

export async function expireStalePendingOrders(
  payload: Payload,
  limit = 50,
): Promise<SweepResult> {
  const cutoff = new Date(
    Date.now() - (INVOICE_DURATION_SECONDS + SWEEP_GRACE_SECONDS) * 1000,
  ).toISOString();

  const found = await payload.find({
    collection: "orders",
    where: {
      and: [
        { paymentStatus: { equals: "pending" } },
        { createdAt: { less_than: cutoff } },
      ],
    },
    sort: "createdAt",
    limit,
    depth: 0,
    overrideAccess: true,
  });

  const integrations = await resolveIntegrations();
  const pool = (
    payload.db as unknown as {
      pool?: {
        query: (q: string, v: unknown[]) => Promise<{ rowCount: number }>;
      };
    }
  ).pool;

  const result: SweepResult = { checked: found.docs.length, expired: 0, skipped: 0 };

  for (const order of found.docs as any[]) {
    // 1. Pastikan invoice tidak bisa dibayar lagi.
    const invoiceId: string | undefined = order.payment?.xenditInvoiceId;
    if (invoiceId && integrations.xenditSecretKey) {
      const r = await expireInvoice(integrations.xenditSecretKey, invoiceId);
      if (r === "error") {
        result.skipped++;
        continue; // mungkin sudah dibayar — biarkan webhook yang memutuskan
      }
    } else if (invoiceId && !integrations.xenditSecretKey) {
      result.skipped++;
      continue; // tidak bisa memastikan status invoice — jangan sentuh
    }

    // 2. pending → expired, atomik.
    let claimed = false;
    if (pool) {
      try {
        const r = await pool.query(
          "UPDATE orders SET payment_status = 'expired' WHERE id = $1 AND payment_status = 'pending'",
          [order.id],
        );
        claimed = r.rowCount === 1;
      } catch {
        claimed = false;
      }
    } else {
      try {
        await payload.update({
          collection: "orders",
          id: order.id,
          overrideAccess: true,
          data: { paymentStatus: "expired" },
        });
        claimed = true;
      } catch {
        claimed = false;
      }
    }
    if (!claimed) {
      result.skipped++;
      continue;
    }

    // 3. Kembalikan stok.
    await releaseStock(payload, order).catch(() => {});
    result.expired++;
  }

  return result;
}

let lastSweepAt = 0;

/** Sweep oportunistik, dibatasi sekali per 5 menit per proses. Gagal-aman. */
export function maybeSweepStaleOrders(payload: Payload) {
  const now = Date.now();
  if (now - lastSweepAt < 5 * 60 * 1000) return;
  lastSweepAt = now;
  void expireStalePendingOrders(payload).catch((err) =>
    console.error("Sweep order basi gagal:", err),
  );
}
