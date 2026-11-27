/**
 * savedAddress.ts — simpan alamat checkout ke akun pelanggan.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * SERVER-ONLY. Fungsi murni `mergeAddress` dipisah agar bisa diuji tanpa DB.
 */

export interface AddressInput {
  recipientName: string;
  phone: string;
  addressLine: string;
  province: string;
  city: string;
  district?: string;
  postalCode: string;
  biteshipAreaId?: string;
}

export interface StoredAddress extends AddressInput {
  id?: string;
  label?: string | null;
  isDefault?: boolean | null;
}

/** Batas jumlah alamat tersimpan per akun. */
export const MAX_SAVED_ADDRESSES = 5;

const norm = (v?: string | null) =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

function sameAddress(a: AddressInput, b: AddressInput) {
  return (
    norm(a.addressLine) === norm(b.addressLine) &&
    norm(a.postalCode) === norm(b.postalCode) &&
    norm(a.recipientName) === norm(b.recipientName)
  );
}

/**
 * Gabungkan alamat baru ke daftar tersimpan:
 *   - alamat yang sama (jalan + kode pos + penerima) diperbarui, bukan diduplikasi;
 *   - alamat baru masuk paling depan;
 *   - alamat pertama yang pernah disimpan otomatis jadi default;
 *   - daftar dipangkas ke MAX_SAVED_ADDRESSES (yang default tidak dibuang).
 */
export function mergeAddress(
  existing: StoredAddress[],
  incoming: AddressInput,
): StoredAddress[] {
  const list = [...existing];
  const idx = list.findIndex((a) => sameAddress(a, incoming));
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...incoming };
    return list;
  }
  const next: StoredAddress[] = [
    { ...incoming, isDefault: list.length === 0 },
    ...list,
  ];
  while (next.length > MAX_SAVED_ADDRESSES) {
    // Buang alamat non-default paling lama.
    let drop = -1;
    for (let i = next.length - 1; i >= 0; i--) {
      if (!next[i].isDefault) {
        drop = i;
        break;
      }
    }
    if (drop < 0) break;
    next.splice(drop, 1);
  }
  return next;
}
