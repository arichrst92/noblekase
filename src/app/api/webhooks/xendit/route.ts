/**
 * /api/webhooks/xendit — callback status pembayaran Xendit (Fase 9.2).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Penjaga berlapis:
 *   1. Verifikasi 'x-callback-token' — tanpa ini order bisa dipalsukan lunas.
 *   2. IDEMPOTEN — Xendit bisa mengirim callback yang sama berkali-kali; order
 *      yang sudah "paid" tidak diproses ulang (stok tidak dikurangi dua kali,
 *      email tidak dikirim dua kali).
 *   3. Pengurangan stok ATOMIK lewat SQL kondisional, sehingga dua pembeli yang
 *      memperebutkan stok terakhir tidak sama-sama berhasil.
 *
 * Selalu membalas 200 untuk callback yang terverifikasi (bahkan saat order tidak
 * ditemukan atau sudah diproses), supaya Xendit berhenti mengulang. Hanya error
 * verifikasi yang dibalas 401/400.
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";
import { resolveIntegrations } from "@/lib/integrations";
import { verifyCallbackToken } from "@/lib/xendit";
import { createShipmentForOrder } from "@/lib/shipping";
import { releaseStock, reserveStock } from "@/lib/stock";
import { sendEmail } from "@/lib/email";

export const maxDuration = 30;

type ClaimResult =
  | { kind: "claimed"; stockWasReleased: boolean }
  | { kind: "duplicate" }
  | { kind: "blocked" };

/**
 * Klaim order jadi "paid" secara ATOMIK. Hanya SATU callback yang mendapat
 * "claimed"; callback duplikat/berbarengan mendapat "duplicate".
 *
 * Revisi audit: order yang sudah DIBATALKAN admin atau DI-REFUND tidak boleh
 * berubah jadi paid (stoknya sudah dikembalikan — bisa terjual dua kali).
 * Untuk itu hasilnya "blocked" dan admin diberi catatan untuk refund manual.
 * Order expired/failed tetap boleh diklaim, tapi pemanggil harus me-reserve
 * ulang stoknya (stockWasReleased = true).
 *
 * Nama kolom mengikuti Payload postgres (snake_case).
 */
async function claimOrderPaid(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  order: any,
): Promise<ClaimResult> {
  const pool = (
    payload.db as unknown as {
      pool?: {
        query: (
          q: string,
          v: unknown[],
        ) => Promise<{ rowCount: number; rows: Record<string, unknown>[] }>;
      };
    }
  ).pool;

  if (pool) {
    try {
      const r = await pool.query(
        `UPDATE orders SET payment_status = 'paid'
           WHERE id = $1
             AND payment_status NOT IN ('paid', 'refunded')
             AND (fulfillment_status IS NULL OR fulfillment_status <> 'cancelled')
         RETURNING stock_released`,
        [order.id],
      );
      if (r.rowCount === 1) {
        return {
          kind: "claimed",
          stockWasReleased: r.rows[0]?.stock_released === true,
        };
      }
      // Tidak terklaim: duplikat (sudah paid) atau diblokir (batal/refund).
      const cur = await pool.query(
        "SELECT payment_status, fulfillment_status FROM orders WHERE id = $1",
        [order.id],
      );
      const row = cur.rows[0] ?? {};
      return row.payment_status === "paid"
        ? { kind: "duplicate" }
        : { kind: "blocked" };
    } catch {
      /* jatuh ke jalur non-atomik */
    }
  }

  try {
    const cur: any = await payload.findByID({
      collection: "orders",
      id: order.id,
      depth: 0,
      overrideAccess: true,
    });
    if (cur?.paymentStatus === "paid") return { kind: "duplicate" };
    if (
      cur?.paymentStatus === "refunded" ||
      cur?.fulfillmentStatus === "cancelled"
    )
      return { kind: "blocked" };
    await payload.update({
      collection: "orders",
      id: order.id,
      overrideAccess: true,
      data: { paymentStatus: "paid" },
    });
    return { kind: "claimed", stockWasReleased: cur?.stockReleased === true };
  } catch {
    return { kind: "duplicate" };
  }
}

async function addAdminNote(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  order: any,
  note: string,
) {
  await payload
    .update({
      collection: "orders",
      id: order.id,
      overrideAccess: true,
      data: {
        adminNotes: `${order.adminNotes ? order.adminNotes + "\n" : ""}${note}`,
      },
    })
    .catch(() => {});
}

function orderConfirmationEmail(order: any): string {
  const rows = (order.items ?? [])
    .map(
      (i: any) =>
        `<tr><td style="padding:4px 8px">${i.nameSnapshot} × ${i.quantity}</td><td style="padding:4px 8px;text-align:right">Rp${i.lineTotal.toLocaleString("id-ID")}</td></tr>`,
    )
    .join("");
  return `
    <div style="font-family:system-ui,sans-serif;max-width:480px">
      <h2>Terima kasih, pesananmu sudah dibayar ✓</h2>
      <p>Nomor pesanan: <strong>${order.orderNumber}</strong></p>
      <table style="width:100%;border-collapse:collapse;margin:12px 0">${rows}</table>
      <p style="text-align:right">Total: <strong>Rp${order.total.toLocaleString("id-ID")}</strong></p>
      <p>Kami akan segera memproses pengiriman dan mengirimkan nomor resi.</p>
      <p style="color:#888;font-size:12px">Noblekase · PT Solusi Inovasi Bangsa</p>
    </div>`;
}

export async function POST(request: Request) {
  const integrations = await resolveIntegrations();

  // 1. Verifikasi token.
  const token = request.headers.get("x-callback-token");
  if (!verifyCallbackToken(token, integrations.xenditWebhookToken)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let event: any;
  try {
    event = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }

  const externalId: string | undefined = event?.external_id;
  const status: string = String(event?.status ?? "").toUpperCase();
  if (!externalId) return NextResponse.json({ received: true });

  const payload = await getPayloadClient();

  const found = await payload.find({
    collection: "orders",
    where: { orderNumber: { equals: externalId } },
    limit: 1,
    overrideAccess: true,
    // depth 0 WAJIB: tanpa ini Payload mempopulasi items[].product menjadi objek
    // Product, dan pengurangan stok (yang memakai product sebagai id di SQL)
    // jadi gagal diam-diam — stok tidak pernah berkurang.
    depth: 0,
  });
  const order: any = found.docs[0];
  if (!order) return NextResponse.json({ received: true }); // ack, jangan diulang

  // 2. Short-circuit murah bila jelas sudah final.
  if (order.paymentStatus === "paid")
    return NextResponse.json({ received: true });

  if (status === "PAID" || status === "SETTLED") {
    // 2a. Pertahanan berlapis: nominal yang dibayar harus cocok dengan total
    // order. Invoice dibuat server-side dengan amount tetap, jadi normalnya
    // selalu cocok — tapi mencocokkan di sini menolak callback yang (lewat
    // token bocor atau pembayaran sebagian) melunasi lebih kecil dari semestinya.
    const paidAmount = Number(event?.paid_amount ?? event?.amount);
    if (Number.isFinite(paidAmount) && paidAmount < Number(order.total)) {
      await payload
        .update({
          collection: "orders",
          id: order.id,
          overrideAccess: true,
          data: {
            adminNotes: `${order.adminNotes ? order.adminNotes + "\n" : ""}⚠ Nominal bayar (${paidAmount}) < total (${order.total}). Perlu cek manual.`,
          },
        })
        .catch(() => {});
      return NextResponse.json({ received: true });
    }

    // 2b. KLAIM ATOMIK: ubah pending→paid dalam satu UPDATE kondisional.
    // Inilah penjaga anti-duplikat yang sebenarnya — bukan sekadar cek baca
    // di atas. Dua callback PAID yang datang bersamaan sama-sama lolos cek
    // baca, tapi hanya SATU yang rowCount-nya 1 di sini; yang kalah berhenti,
    // sehingga stok, resi, dan email tidak diproses dua kali.
    const claim = await claimOrderPaid(payload, order);
    if (claim.kind === "duplicate") return NextResponse.json({ received: true });
    if (claim.kind === "blocked") {
      // Uang masuk untuk order yang sudah dibatalkan/di-refund — JANGAN kirim
      // barang; admin harus mengembalikan dana secara manual di dashboard Xendit.
      await addAdminNote(
        payload,
        order,
        `⚠ Pembayaran DITERIMA (${event?.paid_amount ?? event?.amount ?? "?"}) untuk order yang sudah dibatalkan/di-refund. Barang TIDAK dikirim — lakukan refund manual di Xendit.`,
      );
      const adminTo = process.env.ADMIN_EMAIL || integrations.emailReplyTo;
      if (adminTo) {
        await sendEmail({
          apiKey: integrations.resendApiKey,
          from: integrations.emailFrom,
          to: adminTo,
          subject: `[Perlu refund] ${order.orderNumber} dibayar setelah dibatalkan`,
          html: `<p>Order <strong>${order.orderNumber}</strong> menerima pembayaran padahal sudah dibatalkan/di-refund. Barang tidak dikirim otomatis. Lakukan refund manual di dashboard Xendit.</p>`,
        });
      }
      return NextResponse.json({ received: true });
    }

    // Order sempat expired/failed (stok sudah dilepas) lalu tetap terbayar —
    // ambil ulang stoknya. Bila stok sudah keburu terjual ke orang lain, jangan
    // buat resi; admin yang memutuskan (kirim belakangan atau refund).
    let canShip = true;
    if (claim.stockWasReleased) {
      const again = await reserveStock(payload, order.items ?? []);
      if (again.ok) {
        await payload
          .update({
            collection: "orders",
            id: order.id,
            overrideAccess: true,
            data: { stockReleased: false } as unknown as Record<string, unknown>,
          })
          .catch(() => {});
      } else {
        canShip = false;
        await addAdminNote(
          payload,
          order,
          `⚠ Dibayar setelah kedaluwarsa, tapi stok "${again.insufficient ?? "?"}" sudah habis. Resi TIDAK dibuat — hubungi pembeli atau refund.`,
        );
      }
    }

    // Lengkapi metadata pembayaran (idempoten).
    await payload
      .update({
        collection: "orders",
        id: order.id,
        overrideAccess: true,
        data: {
          payment: {
            ...(order.payment ?? {}),
            method:
              event?.payment_method ?? event?.payment_channel ?? undefined,
            paidAt: event?.paid_at ?? new Date().toISOString(),
          },
        },
      })
      .catch(() => {});

    // Stok TIDAK dikurangi di sini — sudah di-reserve saat checkout
    // (src/lib/stock.ts). Pembayaran hanya mengubah status; stok yang sudah
    // dipegang order ini memang menjadi terjual.

    // 3. Buat resi Biteship (gagal-aman — kegagalan dicatat, tidak membatalkan
    //    pembayaran yang sudah masuk).
    if (canShip) {
      try {
        const shipment = await createShipmentForOrder(
          payload,
          integrations.biteshipApiKey,
          order,
        );
        await payload.update({
          collection: "orders",
          id: order.id,
          overrideAccess: true,
          data: {
            fulfillmentStatus: "processing",
            shipping: {
              ...(order.shipping ?? {}),
              biteshipOrderId: shipment.id,
              waybillId: shipment.waybillId ?? order.shipping?.waybillId,
              trackingStatus: shipment.status ?? undefined,
            },
          },
        });
      } catch (err) {
        console.error("Gagal buat resi Biteship:", err);
        await payload
          .update({
            collection: "orders",
            id: order.id,
            overrideAccess: true,
            data: {
              adminNotes: `${order.adminNotes ? order.adminNotes + "\n" : ""}⚠ Resi Biteship gagal dibuat otomatis: ${err instanceof Error ? err.message : "error"}. Buat manual.`,
            },
          })
          .catch(() => {});
      }
    }

    // 4. Email konfirmasi (gagal-aman) — lewat Resend API pakai key hasil
    //    resolveIntegrations, supaya key yang diisi di CMS ikut terpakai.
    const html = orderConfirmationEmail(order);
    const adminTo = process.env.ADMIN_EMAIL || integrations.emailReplyTo;
    await sendEmail({
      apiKey: integrations.resendApiKey,
      from: integrations.emailFrom,
      replyTo: integrations.emailReplyTo,
      to: order.customerEmail,
      subject: `Pesanan ${order.orderNumber} sudah dibayar`,
      html,
    });
    if (adminTo) {
      await sendEmail({
        apiKey: integrations.resendApiKey,
        from: integrations.emailFrom,
        to: adminTo,
        subject: `[Order baru] ${order.orderNumber} — Rp${Number(order.total).toLocaleString("id-ID")}`,
        html,
      });
    }

    return NextResponse.json({ received: true });
  }

  if (status === "EXPIRED" || status === "FAILED") {
    await payload
      .update({
        collection: "orders",
        id: order.id,
        overrideAccess: true,
        data: { paymentStatus: status === "EXPIRED" ? "expired" : "failed" },
      })
      .catch(() => {});
    // Lepas stok yang di-reserve saat checkout — pembayaran tidak jadi.
    // releaseStock idempoten (flag stockReleased), aman dari callback ganda.
    await releaseStock(payload, order).catch(() => {});
    return NextResponse.json({ received: true });
  }

  // Status lain (mis. PENDING) — cukup di-ack.
  return NextResponse.json({ received: true });
}
