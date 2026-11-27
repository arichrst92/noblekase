/**
 * commerce.ts — konstanta aturan toko yang dipakai server & klien.
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Aman diimpor dari komponen client (tanpa secret / modul server).
 */

/**
 * Batas kuantitas per produk dalam satu order. Mencegah satu orang
 * "menyandera" seluruh stok lewat checkout tanpa membayar.
 */
export const MAX_QTY_PER_ITEM = 10;

/** Batas jumlah baris produk berbeda dalam satu order. */
export const MAX_LINES_PER_ORDER = 30;

/**
 * Masa berlaku invoice Xendit. Stok di-reserve selama ini; makin pendek,
 * makin cepat stok kembali bila pembeli tidak jadi bayar.
 */
export const INVOICE_DURATION_SECONDS = 2 * 60 * 60; // 2 jam

/**
 * Jeda tambahan sebelum order pending dianggap basi oleh sweeper — memberi
 * waktu webhook Xendit (EXPIRED/PAID) yang terlambat untuk tiba lebih dulu.
 */
export const SWEEP_GRACE_SECONDS = 30 * 60; // 30 menit
