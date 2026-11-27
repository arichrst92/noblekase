/**
 * /api/account/orders — riwayat pesanan milik pelanggan yang login (Fase akun).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * KEAMANAN (revisi audit): riwayat HANYA memuat order yang tertaut ke akun ini
 * lewat relasi `customer`. Sebelumnya order dicocokkan lewat email, padahal
 * email akun tidak diverifikasi — siapa pun bisa mendaftar memakai email orang
 * lain lalu melihat pesanannya.
 *
 * Order tamu lama bisa ditautkan lewat /api/account/orders/claim dengan nomor
 * order (bukti kepemilikan: nomor itu hanya dikirim ke email pembeli).
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";

export async function GET(request: Request) {
  const payload = await getPayloadClient();

  // Identitas dari cookie auth. Harus milik collection customers.
  const { user } = await payload.auth({ headers: request.headers });
  if (!user || (user as { collection?: string }).collection !== "customers") {
    return NextResponse.json(
      { authenticated: false, orders: [] },
      { status: 401 },
    );
  }

  const email = (user as { email?: string }).email?.toLowerCase() ?? "";

  const found = await payload.find({
    collection: "orders",
    where: { customer: { equals: user.id } },
    sort: "-createdAt",
    limit: 50,
    depth: 0,
    overrideAccess: true,
  });

  const orders = found.docs.map((o: any) => ({
    orderNumber: o.orderNumber,
    paymentStatus: o.paymentStatus,
    fulfillmentStatus: o.fulfillmentStatus,
    total: o.total,
    courierName: o.shipping?.courierName ?? "",
    waybillId: o.shipping?.waybillId ?? "",
    createdAt: o.createdAt,
    items: (o.items ?? []).map((i: any) => ({
      name: i.nameSnapshot,
      quantity: i.quantity,
      lineTotal: i.lineTotal,
    })),
  }));

  return NextResponse.json({
    authenticated: true,
    name: (user as { name?: string }).name ?? "",
    email,
    orders,
  });
}
