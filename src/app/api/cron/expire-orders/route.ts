/**
 * /api/cron/expire-orders — jalankan sweeper order pending basi.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Dipanggil cron di VPS, mis. tiap 15 menit:
 *   curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" \
 *     https://noblekase.co.id/api/cron/expire-orders
 *
 * Dilindungi CRON_SECRET (env). Tanpa env itu, endpoint mati (503).
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";
import { expireStalePendingOrders } from "@/lib/orderSweeper";
import { verifyCallbackToken } from "@/lib/xendit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret)
    return NextResponse.json({ error: "not-configured" }, { status: 503 });

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!verifyCallbackToken(token, secret))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const payload = await getPayloadClient();
  const result = await expireStalePendingOrders(payload);
  return NextResponse.json(result);
}
