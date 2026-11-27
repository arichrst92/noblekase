/**
 * /api/account/profile — data pelanggan yang login, untuk prefill checkout.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Mengembalikan nama, email, telepon, dan alamat tersimpan. Pengunjung yang
 * tidak login mendapat { authenticated: false } (200, bukan error) supaya
 * halaman checkout tamu tidak mencatat error di konsol.
 */

import { NextResponse } from "next/server";
import { getPayloadClient } from "@/lib/payload";

export async function GET(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: request.headers });
  if (!user || (user as { collection?: string }).collection !== "customers") {
    return NextResponse.json({ authenticated: false });
  }

  const c: any = await payload.findByID({
    collection: "customers",
    id: user.id,
    depth: 0,
    overrideAccess: true,
  });

  return NextResponse.json({
    authenticated: true,
    name: c?.name ?? "",
    email: c?.email ?? "",
    phone: c?.phone ?? "",
    addresses: (c?.addresses ?? []).map((a: any) => ({
      id: a.id,
      label: a.label ?? "",
      recipientName: a.recipientName ?? "",
      phone: a.phone ?? "",
      addressLine: a.addressLine ?? "",
      province: a.province ?? "",
      city: a.city ?? "",
      district: a.district ?? "",
      postalCode: a.postalCode ?? "",
      biteshipAreaId: a.biteshipAreaId ?? "",
      isDefault: Boolean(a.isDefault),
    })),
  });
}
