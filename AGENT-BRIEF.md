# Noblekase — Brief untuk AI Agent

> Dokumen serah-terima konteks. Baca seluruhnya sebelum mengubah kode.
> Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia) · Status per 27 Nov 2026

---

## 1. Ringkasan

**Noblekase** adalah situs brand aksesoris HP (charger, kabel, holder, audio/casing) dengan
**toko online langsung**: katalog → keranjang → checkout → bayar (Xendit) → kirim (Biteship)
→ lacak. Dua bahasa (ID default, EN), CMS Payload untuk konten, chatbot AI, dan fitur AI admin.

- **Klien / pemilik:** Ari Christian (arichrst@ide.asia)
- **Pembuat:** PT Solusi Inovasi Bangsa — https://ide.asia
- **Domain produksi:** `noblekase.co.id` (www → apex)
- **Repo:** `git@github.com:arichrst92/noblekase.git`, branch `main`
- **Lokasi lokal:** `~/Projects/Noblekase` (MacBook baru, user `arichristian`)
- **Bahasa komunikasi dengan user:** Bahasa Indonesia, gaya santai-profesional, ringkas.

---

## 2. Aturan kerja (WAJIB dipatuhi)

1. **Komunikasi & komentar kode dalam Bahasa Indonesia.** Setiap file baru diberi header
   `Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)`. Semua dokumen mencantumkan kredit itu.
2. **Setiap perubahan kode di-commit & push ke git.** Beri user perintah commit yang siap tempel.
3. **Dev memakai schema push Payload, BUKAN migrate.** Jangan pernah menjalankan `pnpm migrate`
   di lokal. Setelah mengubah skema: `pnpm dev` (push otomatis) → `pnpm payload migrate:create`
   → commit file migrasi. Produksi memakai migrasi (`push` mati saat `NODE_ENV=production`).
4. **Pembayaran:** tidak boleh ada kode yang memproses data kartu atau memindahkan dana. Semua
   lewat halaman bayar Xendit. Verifikasi webhook + idempotensi wajib.
5. **Teks hukum** (privasi, syarat, pengembalian, pengiriman) adalah **tanggung jawab klien**.
   Agent hanya membuat kerangka judul bagian, tidak menulis isi hukum.
6. **Harga tidak pernah dipercaya dari klien.** Server selalu menghitung ulang harga, stok, dan ongkir.
7. Uang = **integer Rupiah**, tanpa desimal, **tanpa PPN** (keputusan Sprint 9). Berat dalam **gram**.

---

## 3. Stack

| Lapisan | Teknologi |
|---|---|
| Framework | Next.js **15.4.11** App Router, React 19, TypeScript 5.6 |
| CMS | Payload CMS **3.86.0** (admin di `/admin`, REST `/api/*`, GraphQL) |
| DB | PostgreSQL 16 (`@payloadcms/db-postgres`, Drizzle di bawahnya) |
| Cache / rate limit | Redis 7 (opsional; fallback memori) |
| Styling | Tailwind CSS |
| Pembayaran | **Xendit** Invoice API (hosted payment page) |
| Pengiriman | **Biteship** (area, rates, orders, webhook tracking) |
| Email | Resend (HTTP API, key dari CMS atau env) |
| AI | Groq (`llama-3.1-8b-instant` chatbot, `llama-3.3-70b-versatile` blog/translate/intel) |
| Test / lint | Vitest (`tests/`), ESLint 9 flat config |
| Deploy | Docker multi-stage + Docker Compose + Caddy (auto-HTTPS) di VPS `/opt/noblekase` |
| Package manager | **pnpm** (via corepack), Node 22 |

---

## 4. Struktur repo (yang penting)

```
src/
  app/(frontend)/[locale]/     Halaman publik (ID & EN via segmen [locale])
    produk/, journal/, tentang/, dukungan/, cari/, lacak/,
    checkout/ (+ sukses, gagal), akun/ (masuk, daftar, lupa, reset), [...slug] (Pages CMS)
  app/(payload)/               Admin & API bawaan Payload (importMap.js di-generate)
  app/api/                     Route handler custom:
    checkout/, cart/quote/, shipping/{areas,rates}/, orders/track/,
    account/{register,orders,orders/claim,profile,forgot}/,
    webhooks/{xendit,biteship}/, cron/expire-orders/,
    ai/chat/, ai/admin/{blog-draft,translate,market-intel}/, search/, health/
  collections/                 Products, Orders, Customers, Users, Articles, Pages, Media, …
  globals/                     SiteSettings, Integrations (API keys), ShippingSettings, Header, Footer, Page*
  components/                  UI (admin/, account/, cart/, checkout/, layout/, sections/, seo/ …)
  lib/                         Logika server: access, i18n, stock, xendit, biteship, shipping,
                               orderSweeper, commerce (konstanta), orderEmail, savedAddress,
                               ai/{admin,budget,lexical,translate,text,chatSanitize,retrieve,rateLimit}
  migrations/                  Migrasi Payload (dibuat lewat migrate:create)
  middleware.ts                Pemetaan locale (lihat §5.1)
  payload.config.ts
tests/                         Vitest (logika murni)
scripts/                       deploy.sh, backup.sh, restore.sh (+ versi native lama)
docs/                          ROADMAP-SPRINT.md, PANDUAN-DEPLOY.md, UAT-CHECKLIST.md, I18N.md, …
DEPLOYMENT.md                  Panduan deploy lengkap (sumber kebenaran operasional)
```

`src/payload-types.ts` dan `src/app/(payload)/admin/importMap.js` **di-gitignore**. Keduanya
dibuat ulang otomatis saat `pnpm dev` dan di-generate di Dockerfile.

---

## 5. Arsitektur kunci

### 5.1 Dua bahasa
- `src/lib/i18n.ts`: `locales = ["id","en"]`, `defaultLocale = "id"`, helper `localePath`,
  `localeHref`, `stripLocale`, `t`/`translator`. Kamus EN bertipe `Record<TranslationKey,string>`,
  jadi **key yang hilang = error build**. Tambah key selalu di ID **dan** EN.
- `middleware.ts`: URL tanpa prefix di-rewrite ke `/id/...`; `/id/...` di-redirect 308 ke tanpa
  prefix; `/en/...` diteruskan. Hreflang/canonical di `src/lib/seo.ts`.
- Konten CMS memakai localization Payload (`localized: true`). Seed EN: `pnpm seed:translations`.

### 5.2 Dua collection auth — PENTING untuk keamanan
- `users` = admin CMS (role: `superAdmin`, `contentEditor`, `seoAnalyst`).
- `customers` = pelanggan toko (opsional; checkout tamu tetap bisa).
- Id keduanya numerik berurutan dan **bisa sama**. Karena itu setiap cek akses admin **wajib**
  memakai `isCmsUser()` / `cmsRole()` dari `src/lib/access.ts` (memeriksa
  `user.collection === "users"`). Jangan pernah memakai `Boolean(user)` atau membandingkan id saja.
  Ini menutup celah kritis sebelumnya (pelanggan id 1 bisa mengubah password admin id 1).
- Admin dan pelanggan memakai cookie `payload-token` yang sama. Untuk UAT, pakai browser terpisah.

### 5.3 Alur e-commerce
1. Keranjang: React context + localStorage (`src/lib/cart/CartContext.tsx`). Saat checkout dibuka,
   harga dan stok disegarkan dari `/api/cart/quote`.
2. `/api/checkout`:
   - Klien mengirim slug + qty + data pembeli/alamat + kurir + `expectedSubtotal` /
     `expectedShippingCost`.
   - Server mengambil ulang harga dan stok dari DB dan menghitung ulang ongkir dari Biteship.
     Kalau angkanya beda dengan yang dilihat pembeli → **409** (`price-changed` atau tarif baru).
   - Batas: maks **10 unit/produk** dan 30 baris per order (`src/lib/commerce.ts`).
   - **Reservasi stok atomik** (`UPDATE … SET stock=stock-$1 WHERE id=$2 AND stock>=$1`), lalu buat
     Order `pending`, lalu buat Invoice Xendit (berlaku **2 jam**), lalu kembalikan `invoiceUrl`.
3. `/api/webhooks/xendit`:
   - Verifikasi `x-callback-token` (timing-safe), cek nominal bayar, lalu **klaim atomik**
     `pending → paid`.
   - Order yang sudah dibatalkan atau di-refund **tidak** bisa jadi paid; admin mendapat catatan
     dan email "Perlu refund".
   - Kalau dibayar setelah kedaluwarsa: stok di-reserve ulang. Kalau sudah habis, resi tidak dibuat.
   - Setelah paid: buat resi Biteship, lalu kirim email konfirmasi (dua bahasa, mengikuti
     `buyerLocale`).
   - EXPIRED/FAILED → stok dilepas.
4. Stok dilepas lewat `releaseStock()`, idempoten via flag `stockReleased`. Pemicunya:
   - webhook expired/failed,
   - hook Orders saat admin set `refunded`/`cancelled` (dijalankan **setelah commit** lewat
     `setTimeout` untuk menghindari deadlock; invoice Xendit ikut di-expire bila belum dibayar),
   - **sweeper** `src/lib/orderSweeper.ts`: order pending lebih dari 2j30m → expire invoice di
     Xendit dulu, lalu tandai expired dan lepas stok. Berjalan oportunistik saat checkout dan via
     cron `POST /api/cron/expire-orders` (Bearer `CRON_SECRET`).
5. `/api/webhooks/biteship?key=SECRET` memperbarui status pengiriman. Halaman `/lacak` untuk tamu
   memakai nomor order + email.
6. Stok produk di admin **read-only**. Perubahan stok lewat field virtual **Penyesuaian stok**
   (`stockAdjustment`, mis. +10/−2) yang diterapkan ke nilai DB terbaru di hook `beforeChange`.
   Jalur internal memakai `context: { allowStockWrite: true }`.
7. Nomor order: `NBK-YYYYMMDD-XXXXXX` (6 karakter acak, crypto). Nomor ini juga dipakai sebagai
   bukti kepemilikan untuk melacak dan menautkan order.

### 5.4 Akun pelanggan
- Daftar/masuk/keluar memakai endpoint bawaan Payload `/api/customers/*` dan
  `/api/account/register`.
- **Riwayat pesanan hanya memuat order yang tertaut via relasi `customer`**, tidak lagi lewat
  email, karena email belum diverifikasi. Order tamu ditautkan lewat `/api/account/orders/claim`
  (nomor order + email cocok). Pendaftaran dari halaman sukses checkout menautkan order otomatis.
- Lupa password: `/api/account/forgot` (token Payload + email Resend sendiri), lalu `/akun/reset`
  yang memanggil `/api/customers/reset-password`.
- Alamat tersimpan (maks 5) dipakai untuk prefill checkout (`/api/account/profile`).

### 5.5 AI
- **Chatbot** `/api/ai/chat`: RAG dari katalog, riwayat disanitasi (hanya role user/assistant,
  maks 1000 karakter, 8 pesan), rate limit per IP.
- **AI Studio** (`/admin/ai-studio`, menu "✦ AI Studio"):
  - Blog Draft: membuat artikel berstatus `ai_draft`, tidak langsung tayang.
  - Market Intel: hanya memakai data katalog dan penjualan sendiri.
- **Auto-Translate ID → EN:** tombol di sidebar Produk/Artikel/Halaman (`src/lib/ai/translate.ts`).
  Default hanya mengisi field EN yang kosong.
- Semua fitur AI berbagi satu **anggaran bulanan** (Site Settings `aiBudgetCapUsd`, reset otomatis
  tiap bulan WIB via `aiBudgetMonth`), flag env `FEATURE_AI_*`, dan `RATE_LIMIT_AI_ADMIN`.
  Fitur admin hanya untuk superAdmin/contentEditor.

### 5.6 Kredensial
`src/lib/integrations.ts` → `resolveIntegrations()` membaca nilai **CMS (global Integrations)
lebih dulu, lalu fallback ke env**. Ini berlaku untuk Groq, Xendit, Biteship, Resend, GA, dan Google
Indexing. Klien bisa mengisi key di Admin → API Keys tanpa mengubah `.env`.

---

## 6. Perintah

```bash
# Setup lokal (Mac): Node 22, corepack enable, PostgreSQL 16 (brew), DB & role "noblekase"
pnpm install
cp .env.example .env.local   # isi DATABASE_URI, PAYLOAD_SECRET, NEXT_PUBLIC_SITE_URL, SERVER_URL
pnpm dev                      # schema push + generate types/importMap
pnpm create:admin
pnpm seed && pnpm seed:content && pnpm seed:translations

pnpm payload migrate:create   # setelah ubah skema (di dev), lalu commit
pnpm test                     # vitest (29 test, logika murni)
pnpm lint                     # eslint src tests (0 error; ~70 peringatan `any`)
npx tsc --noEmit              # typecheck
```

Deploy VPS (detail di `DEPLOYMENT.md` dan `docs/PANDUAN-DEPLOY.md`):
```bash
cd /opt/noblekase && ./scripts/deploy.sh [--pull] [--seed]
```
Langkahnya: build image, nyalakan postgres/redis, migrate (service `tools`), chown uploads ke 1001,
lalu `up -d` app + caddy.

Env produksi penting: `PAYLOAD_SECRET`, `POSTGRES_*`, `NEXT_PUBLIC_SITE_URL=https://noblekase.co.id`,
`XENDIT_*`, `BITESHIP_*`, `RESEND_API_KEY`, `GROQ_API_KEY`, **`CRON_SECRET`**, `ADMIN_EMAIL`.

---

## 7. Status saat ini

### Sudah selesai
- Sprint 0–5: fondasi, integrasi CMS, search/filter, SEO, chatbot.
- Sprint 6: AI Studio (blog draft, market intel), auto-translate.
- Sprint 7 (sebagian): rate limit, email, backup, dan restore (`scripts/restore.sh`).
- Sprint 8: siap deploy Docker/Caddy, domain `.co.id`.
- Sprint 9.1–9.4: e-commerce lengkap.
- Tiga putaran audit keamanan/bug sudah ditutup: access control, deadlock, stok, harga, chatbot,
  dan anggaran.

### ⚠ Batch terakhir BELUM di-commit (di working tree)
Isinya: reset password, alamat tersimpan, email dua bahasa (`buyerLocale`), JSON-LD offers, kerangka
halaman `returns`/`shipping`, Sprint 6 (AI Studio + translate), vitest, eslint, restore.sh,
deploy.sh chown, dan update dokumen.

User perlu menjalankan:
```bash
rm -f .git/index.lock .git/HEAD.lock
pnpm add -D vitest            # menambah devDependency + lockfile (Docker pakai frozen lockfile)
pnpm dev                      # push kolom buyer_locale
pnpm payload migrate:create   # migrasi buyerLocale
pnpm test && pnpm lint
git add -A && git commit -m "…" && git push origin main
```

### Belum dikerjakan / terbuka
1. **Sprint 9.5 — UAT transaksi end-to-end** dengan key TEST Xendit/Biteship, lalu LIVE nominal kecil
   + refund. Ikuti `docs/UAT-CHECKLIST.md`.
2. **Nama field Biteship masih asumsi** (`src/lib/biteship.ts`, webhook). Verifikasi dengan
   respons API asli.
3. **Uji manual yang belum dilakukan:**
   - tombol Terjemahkan pada produk dengan galeri/array (pastikan data ID tidak hilang),
   - tampilan AI Studio di admin,
   - email reset password (butuh key Resend),
   - penyesuaian stok,
   - simpan order cancelled (pastikan tidak macet).
4. **VPS**: `/opt/noblekase` masih berisi deployment native lama (PM2, Mei), bukan repo git.
   Perlu keputusan: migrasi data lama atau mulai bersih. Lalu deploy via `deploy.sh`, isi
   `CRON_SECRET`, dan pasang crontab sweeper (DEPLOYMENT §10.7) serta backup.
5. **Tugas klien:**
   - isi konten EN,
   - key LIVE Xendit/Biteship,
   - Origin Area ID gudang (Admin → Shipping Settings),
   - daftarkan webhook Xendit & Biteship,
   - tulis teks halaman legal,
   - tambahkan tautan `returns`/`shipping` di Footer bila server sudah pernah di-seed.
6. Sisa minor:
   - Belum ada CSP di Caddy.
   - Status webhook Biteship bisa mundur kalau datang tidak berurutan; cancelled/returned belum
     dipetakan.
   - `/checkout/sukses` dan `/checkout/gagal` belum noindex.
   - Register memberi tahu "email sudah terdaftar".
   - URL redirect pembayaran diambil dari header `Origin`.
   - Penyesuaian stok punya celah race milidetik.

---

## 8. Jebakan yang sudah diketahui

- **Lock git:** git dari sandbox agent bisa meninggalkan `.git/index.lock` yang tidak bisa dihapus
  sandbox. User harus `rm -f .git/index.lock .git/HEAD.lock` sebelum commit. Hindari menjalankan
  perintah git yang menulis dari sandbox.
- **Deadlock Payload:** hook `afterChange`/`afterLogin` berjalan **di dalam transaksi**. Jangan
  meng-`await` query pool terpisah ke baris yang sama di dalam hook. Teruskan `req` ke
  `payload.update`, atau jadwalkan setelah commit.
- **`depth: 0`** wajib saat membaca order untuk operasi stok. Tanpa itu `items[].product` jadi objek
  dan SQL gagal diam-diam.
- **Route handler Next** hanya boleh meng-export handler HTTP dan config (`maxDuration`, `dynamic`).
  Fungsi utilitas taruh di `src/lib/`.
- **Field baru** butuh migrasi untuk produksi. Field `virtual: true` dan `type: "ui"` tidak butuh.
- **Label CMS kosong** saat ganti bahasa bisa membuat navbar blank. `TopNav`/`BottomNav` sudah
  menyaring label kosong dengan fallback ke kamus.
- Folder `uploads/` di-bind-mount dan harus dimiliki **UID 1001** (user `nextjs` di container).
- `tests/` dan `vitest.config.mts` sengaja di-exclude dari `tsconfig.json` supaya `next build` tidak
  butuh vitest.

---

## 9. Dokumen rujukan di repo

| File | Isi |
|---|---|
| `DEPLOYMENT.md` | Deploy Docker lengkap, operasi rutin, backup/restore, e-commerce (§10), AI (§11), verifikasi (§12) |
| `docs/PANDUAN-DEPLOY.md` | Langkah praktis VPS |
| `docs/ROADMAP-SPRINT.md` | Roadmap & status per sprint |
| `docs/UAT-CHECKLIST.md` | Checklist UAT dua bahasa + transaksi |
| `docs/I18N.md` | Detail sistem dua bahasa |
| `.env.example` | Semua variabel env + penjelasan |
