/**
 * /api/account/orders/claim — tautkan order tamu ke akun pelanggan.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Syarat order bisa ditautkan (semuanya wajib):
 *   1. Pelanggan login (collection customers).
 *   2. Nomor order diketahui — nomor ini acak dan hanya dikirim ke email
 *      pembeli, jadi berfungsi sebagai bukti kepemilikan.
 *   3. Email order sama dengan email akun.
 *   4. Order belum tertaut ke akun lain.
 *
 * Jawaban gagal selalu sama ("not-found") agar endpoint tidak bisa dipakai
 * menebak nomor order milik orang lain. Rate limit ketat.
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";
import { clientKey, rateLimit } from "@/lib/ai/rateLimit";

export async function POST(request: Request) {
  const rl = await rateLimit(clientKey(request, "order-claim"), 10);
  if (!rl.allowed)
    return NextResponse.json({ error: "rate-limited" }, { status: 429 });

  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: request.headers });
  if (!user || (user as { collection?: string }).collection !== "customers") {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { orderNumber?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const orderNumber = body.orderNumber?.trim().toUpperCase();
  if (!orderNumber)
    return NextResponse.json({ error: "missing" }, { status: 400 });

  const email = (user as { email?: string }).email?.toLowerCase() ?? "";

  const found = await payload.find({
    collection: "orders",
    where: { orderNumber: { equals: orderNumber } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  });
  const o: any = found.docs[0];

  const ownerEmail = String(o?.customerEmail ?? "").toLowerCase();
  const linkedTo = o?.customer ?? null;
  const notFound = () =>
    NextResponse.json({ ok: false, error: "not-found" }, { status: 404 });

  if (!o || !email || ownerEmail !== email) return notFound();
  if (linkedTo != null && String(linkedTo) !== String(user.id))
    return notFound();

  if (linkedTo == null) {
    await payload.update({
      collection: "orders",
      id: o.id,
      overrideAccess: true,
      data: { customer: Number(user.id) },
    });
  }

  return NextResponse.json({ ok: true });
}
