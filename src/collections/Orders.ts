/**
 * Orders Collection — pesanan penjualan langsung (Sprint 9).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Catatan desain:
 *   - Item disimpan sebagai SNAPSHOT (nama, harga, berat disalin saat order
 *     dibuat), bukan hanya relasi ke produk. Kalau harga/nama produk diubah
 *     nanti, riwayat order tetap mencerminkan kondisi saat pembelian.
 *   - Nilai uang disimpan sebagai BILANGAN BULAT Rupiah (tanpa desimal).
 *   - Field Xendit & Biteship sudah disiapkan sejak sekarang meski baru diisi
 *     di Fase 9.2/9.3 — supaya tidak perlu migrasi skema tambahan nanti.
 *   - Bukan `localized`: order adalah transaksi, bukan konten editorial.
 *
 * Akses: admin-only. Order dibuat oleh sistem lewat Local API dengan
 * `overrideAccess: true` (server-side), jadi publik tidak perlu akses tulis.
 */

import { randomBytes } from "crypto";
import type { CollectionConfig } from "payload";
import { isAdminOrEditor } from "@/lib/access";

/** Nomor order ramah-manusia, mis. NBK-20261002-7F3A. */
function generateOrderNumber(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate(),
  ).padStart(2, "0")}`;
  // 6 karakter acak (~2 miliar kombinasi) agar tabrakan sangat kecil; constraint
  // unique tetap menjaga, tapi tabrakan akan menggagalkan checkout satu pembeli.
  // Memakai crypto (bukan Math.random) karena nomor order juga berfungsi
  // sebagai bukti kepemilikan saat melacak & menautkan order ke akun.
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const rand = Array.from(
    randomBytes(6),
    (b) => alphabet[b % alphabet.length],
  ).join("");
  return `NBK-${ymd}-${rand}`;
}

export const Orders: CollectionConfig = {
  slug: "orders",
  admin: {
    useAsTitle: "orderNumber",
    defaultColumns: [
      "orderNumber",
      "customerName",
      "total",
      "paymentStatus",
      "fulfillmentStatus",
      "createdAt",
    ],
    group: "Penjualan",
  },
  access: {
    read: isAdminOrEditor,
    create: isAdminOrEditor,
    update: isAdminOrEditor,
    delete: isAdminOrEditor,
  },
  fields: [
    {
      name: "orderNumber",
      type: "text",
      unique: true,
      index: true,
      admin: {
        readOnly: true,
        position: "sidebar",
        description: "Dibuat otomatis saat order dibuat.",
      },
    },

    {
      // Bahasa pembeli saat checkout — menentukan bahasa email konfirmasi.
      name: "buyerLocale",
      type: "select",
      defaultValue: "id",
      options: [
        { label: "Indonesia", value: "id" },
        { label: "English", value: "en" },
      ],
      admin: { position: "sidebar", readOnly: true },
    },

    // === STATUS (sidebar, untuk operasional cepat) ===
    {
      name: "paymentStatus",
      type: "select",
      required: true,
      defaultValue: "pending",
      options: [
        { label: "Menunggu pembayaran", value: "pending" },
        { label: "Dibayar", value: "paid" },
        { label: "Kedaluwarsa", value: "expired" },
        { label: "Gagal", value: "failed" },
        { label: "Dikembalikan (refund)", value: "refunded" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "fulfillmentStatus",
      type: "select",
      required: true,
      defaultValue: "pending",
      options: [
        { label: "Belum diproses", value: "pending" },
        { label: "Diproses", value: "processing" },
        { label: "Dikirim", value: "shipped" },
        { label: "Diterima", value: "delivered" },
        { label: "Dibatalkan", value: "cancelled" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "customer",
      type: "relationship",
      relationTo: "customers",
      admin: {
        position: "sidebar",
        description:
          "Terisi bila pembeli memilih menyimpan akun. Boleh kosong (checkout tamu).",
      },
    },

    // === PEMBELI ===
    {
      name: "customerName",
      type: "text",
      required: true,
    },
    {
      name: "customerEmail",
      type: "email",
      required: true,
    },
    {
      name: "customerPhone",
      type: "text",
      required: true,
      admin: {
        description: "Nomor WhatsApp/HP aktif untuk konfirmasi & kurir.",
      },
    },

    // === ALAMAT KIRIM ===
    {
      name: "shippingAddress",
      type: "group",
      fields: [
        { name: "recipientName", type: "text", required: true },
        { name: "phone", type: "text", required: true },
        {
          name: "addressLine",
          type: "textarea",
          required: true,
          admin: { description: "Nama jalan, nomor rumah, RT/RW, patokan." },
        },
        { name: "province", type: "text", required: true },
        { name: "city", type: "text", required: true },
        {
          name: "district",
          type: "text",
          admin: { description: "Kecamatan." },
        },
        { name: "postalCode", type: "text", required: true },
        {
          name: "biteshipAreaId",
          type: "text",
          admin: {
            description:
              "ID area Biteship hasil pemetaan alamat (diisi sistem di Fase 9.3).",
          },
        },
        {
          name: "notes",
          type: "textarea",
          admin: { description: "Catatan pengiriman dari pembeli (opsional)." },
        },
      ],
    },

    // === ITEM (snapshot) ===
    {
      name: "items",
      type: "array",
      minRows: 1,
      labels: { singular: "Item", plural: "Item Pesanan" },
      admin: {
        description:
          "Snapshot saat pembelian — tidak berubah meski produk diedit kemudian.",
      },
      fields: [
        {
          name: "product",
          type: "relationship",
          relationTo: "products",
          admin: {
            description:
              "Referensi produk (boleh tetap ada untuk tautan admin).",
          },
        },
        { name: "nameSnapshot", type: "text", required: true },
        { name: "skuSnapshot", type: "text" },
        {
          name: "unitPrice",
          type: "number",
          required: true,
          min: 0,
          admin: { description: "Harga satuan (Rupiah) saat dibeli." },
        },
        { name: "quantity", type: "number", required: true, min: 1 },
        {
          name: "weightGrams",
          type: "number",
          required: true,
          min: 0,
          admin: { description: "Berat satuan (gram) saat dibeli." },
        },
        {
          name: "lineTotal",
          type: "number",
          required: true,
          min: 0,
          admin: { description: "unitPrice × quantity." },
        },
      ],
    },

    // === RINGKASAN BIAYA ===
    {
      name: "subtotal",
      type: "number",
      required: true,
      min: 0,
      admin: { description: "Jumlah seluruh lineTotal (Rupiah)." },
    },
    {
      name: "shipping",
      type: "group",
      label: "Pengiriman",
      fields: [
        {
          name: "courierCompany",
          type: "text",
          admin: { description: "Mis. jne, jnt, sicepat (kode Biteship)." },
        },
        {
          name: "courierType",
          type: "text",
          admin: { description: "Mis. reg, yes, best." },
        },
        {
          name: "courierName",
          type: "text",
          admin: { description: "Nama tampil, mis. 'JNE Reguler'." },
        },
        {
          name: "cost",
          type: "number",
          defaultValue: 0,
          min: 0,
          admin: { description: "Ongkir (Rupiah)." },
        },
        {
          name: "etaText",
          type: "text",
          admin: { description: "Estimasi, mis. '2-3 hari'." },
        },
        {
          name: "totalWeightGrams",
          type: "number",
          min: 0,
          admin: { description: "Total berat kiriman (gram)." },
        },
        {
          name: "biteshipOrderId",
          type: "text",
          admin: {
            readOnly: true,
            description: "ID order Biteship (Fase 9.3).",
          },
        },
        {
          name: "waybillId",
          type: "text",
          admin: { description: "Nomor resi." },
        },
        {
          name: "trackingStatus",
          type: "text",
          admin: {
            readOnly: true,
            description: "Status tracking terakhir dari Biteship.",
          },
        },
      ],
    },
    {
      name: "total",
      type: "number",
      required: true,
      min: 0,
      admin: {
        description:
          "subtotal + ongkir (Rupiah). Tanpa PPN (keputusan Sprint 9).",
      },
    },

    // === PEMBAYARAN (Xendit) ===
    {
      name: "payment",
      type: "group",
      label: "Pembayaran",
      fields: [
        {
          name: "method",
          type: "text",
          admin: {
            readOnly: true,
            description: "Metode yang dipakai pembeli di Xendit.",
          },
        },
        { name: "xenditInvoiceId", type: "text", admin: { readOnly: true } },
        {
          name: "xenditInvoiceUrl",
          type: "text",
          admin: { readOnly: true, description: "URL halaman bayar Xendit." },
        },
        { name: "paidAt", type: "date", admin: { readOnly: true } },
      ],
    },

    // === CATATAN INTERNAL ===
    {
      name: "adminNotes",
      type: "textarea",
      admin: { description: "Catatan internal, tidak tampil ke pembeli." },
    },
    {
      name: "stockReleased",
      type: "checkbox",
      defaultValue: false,
      admin: {
        position: "sidebar",
        readOnly: true,
        description:
          "Penanda internal: true bila stok order ini sudah dikembalikan (expired/refund/cancel). Mencegah pengembalian ganda.",
      },
    },
  ],
  hooks: {
    beforeChange: [
      ({ data, operation }) => {
        if (operation === "create" && !data.orderNumber) {
          data.orderNumber = generateOrderNumber();
        }
        return data;
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req, operation }) => {
        // Kembalikan stok saat order menjadi dibatalkan/refund dari sisi ADMIN.
        //
        // Stok di-reserve saat checkout (lihat src/lib/stock.ts), jadi order
        // apa pun yang berakhir refunded/cancelled harus melepas reservasinya.
        // releaseStock() idempoten lewat flag stockReleased, jadi aman meski
        // webhook juga memanggilnya atau order disimpan ulang berkali-kali.
        if (operation !== "update") return;
        const wasPay = (previousDoc as { paymentStatus?: string })
          ?.paymentStatus;
        const nowPay = (doc as { paymentStatus?: string })?.paymentStatus;
        const wasFul = (previousDoc as { fulfillmentStatus?: string })
          ?.fulfillmentStatus;
        const nowFul = (doc as { fulfillmentStatus?: string })
          ?.fulfillmentStatus;

        const becameRefunded = wasPay !== "refunded" && nowPay === "refunded";
        const becameCancelled =
          wasFul !== "cancelled" && nowFul === "cancelled";
        if (!becameRefunded && !becameCancelled) return;

        // JANGAN di-await. Hook ini berjalan DI DALAM transaksi Payload yang
        // masih memegang kunci baris order ini. releaseStock() meng-UPDATE
        // baris yang sama lewat koneksi pool terpisah — bila ditunggu di sini,
        // query itu menunggu commit, sedangkan commit menunggu hook selesai:
        // deadlock, dan simpan di admin menggantung selamanya.
        //
        // Dengan dijadwalkan di luar alur hook, transaksi commit dulu; query
        // pelepasan stok sempat menunggu kunci sebentar lalu jalan normal.
        // releaseStock idempoten (klaim flag stockReleased), jadi aman.
        const payload = req.payload;
        const snapshot = doc;
        setTimeout(() => {
          void (async () => {
            try {
              // Order dibatalkan sebelum dibayar: matikan invoice Xendit dulu
              // supaya pembeli tidak bisa membayar order yang sudah batal.
              const invoiceId = (
                snapshot as { payment?: { xenditInvoiceId?: string } }
              ).payment?.xenditInvoiceId;
              if (
                becameCancelled &&
                (snapshot as { paymentStatus?: string }).paymentStatus ===
                  "pending" &&
                invoiceId
              ) {
                const [{ resolveIntegrations }, { expireInvoice }] =
                  await Promise.all([
                    import("@/lib/integrations"),
                    import("@/lib/xendit"),
                  ]);
                const { xenditSecretKey } = await resolveIntegrations();
                if (xenditSecretKey) {
                  const r = await expireInvoice(xenditSecretKey, invoiceId);
                  if (r === "error")
                    console.warn(
                      `Invoice ${invoiceId} gagal dimatikan saat order dibatalkan — mungkin sudah dibayar.`,
                    );
                }
              }
              const { releaseStock } = await import("@/lib/stock");
              await releaseStock(payload, snapshot);
            } catch (err) {
              console.error("Gagal memproses pembatalan order (hook):", err);
            }
          })();
        }, 0);
      },
    ],
  },
};
