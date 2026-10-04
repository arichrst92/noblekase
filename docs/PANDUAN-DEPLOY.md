# Noblekase — Panduan Deploy Produksi

**Disusun oleh:** PT Solusi Inovasi Bangsa ([https://ide.asia](https://ide.asia))

Panduan praktis dari VPS kosong sampai toko live, memakai skrip
`scripts/deploy.sh` (Docker Compose). Untuk detail arsitektur & troubleshooting
mendalam, lihat `DEPLOYMENT.md`. Untuk pengujian, lihat `docs/UAT-CHECKLIST.md`.

Domain produksi: **noblekase.co.id**.

---

## Ringkasan alur

```
Laptop:  buat migrasi → push
VPS:     pasang Docker → clone → isi .env → DNS → ./scripts/deploy.sh --seed → isi key di /admin
```

Satu skrip (`deploy.sh`) menjalankan: build image → nyalakan DB → migrasi →
(opsional) seed → nyalakan app + Caddy (HTTPS otomatis).

---

## 0. Di laptop — buat migrasi lebih dulu (WAJIB, sekali)

Produksi memakai **migrasi**, bukan dev-push. Tabel e-commerce (orders,
customers, harga/stok/berat, dll) belum masuk migrasi, jadi buat dulu dan push —
agar ikut ter-clone di VPS:

```bash
cd ~/Projects/Noblekase
pnpm payload migrate:create
git add -A && git commit -m "chore: migrasi skema e-commerce" && git push
```

> Tanpa langkah ini, database di server baru akan kekurangan tabel dan aplikasi
> gagal start. `migrate:create` hanya membuat berkas; tidak menyentuh DB dev.

---

## 1. Prasyarat server

| Hal | Rekomendasi |
|---|---|
| OS | Ubuntu 22.04 / 24.04 LTS |
| RAM | ≥ 2 GB (4 GB nyaman untuk build) |
| Disk | ≥ 20 GB |
| Domain | `noblekase.co.id` + `www` mengarah ke IP VPS (A record) |

---

## 2. Pasang Docker

SSH ke VPS, lalu:

```bash
sudo apt update && sudo apt install -y git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker        # pakai docker tanpa sudo di sesi ini
```

---

## 3. Ambil kode

```bash
sudo mkdir -p /opt/noblekase && sudo chown $USER:$USER /opt/noblekase
git clone git@github.com:arichrst92/noblekase.git /opt/noblekase
cd /opt/noblekase
```

Bila VPS belum punya kunci SSH ke GitHub, pakai HTTPS:
`git clone https://github.com/arichrst92/noblekase.git /opt/noblekase`.

---

## 4. Konfigurasi `.env`

```bash
cp .env.example .env

# Bangkitkan rahasia (salin hasilnya ke .env):
echo "PAYLOAD_SECRET=$(openssl rand -base64 32)"
echo "POSTGRES_PASSWORD=$(openssl rand -base64 24)"
echo "BITESHIP_WEBHOOK_SECRET=$(openssl rand -hex 16)"

nano .env
```

Yang **wajib** diisi di `.env`:

| Variabel | Nilai |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://noblekase.co.id` |
| `SERVER_URL` | `https://noblekase.co.id` |
| `PAYLOAD_SECRET` | hasil generate |
| `POSTGRES_PASSWORD` | hasil generate |
| `ADMIN_EMAIL` | email admin pertama |
| `ADMIN_PASSWORD` | password sementara (dikosongkan setelah admin dibuat) |
| `RESEND_API_KEY` | key Resend (agar email transaksional terkirim) |
| `BITESHIP_WEBHOOK_SECRET` | hasil generate |

Key **Xendit** & **Biteship** boleh dikosongkan di `.env` — lebih aman diisi
lewat `/admin` nanti. Simpan: `Ctrl+O`, `Enter`, `Ctrl+X`.

> **Jangan** isi `DATABASE_URI` di `.env`. Compose menyusunnya otomatis dari
> `POSTGRES_USER/PASSWORD/DB` dan menunjuk ke service `postgres`.

---

## 5. Firewall & verifikasi DNS

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw --force enable

dig +short noblekase.co.id       # harus = IP VPS ini
dig +short www.noblekase.co.id   # harus = IP VPS ini
```

**Jangan lanjut** sebelum kedua `dig` mengembalikan IP VPS — Caddy butuh DNS
sudah resolve untuk menerbitkan sertifikat HTTPS.

---

## 6. Deploy (server baru + seed)

```bash
./scripts/deploy.sh --seed
```

Skrip akan: memeriksa `.env` → build image → nyalakan PostgreSQL & Redis →
**migrasi** → **seed** konten (`seed`, `seed:content`, `seed:translations`) →
**buat admin** → nyalakan app + Caddy. Build pertama butuh beberapa menit.

---

## 7. Pasca-deploy

1. **Tunggu HTTPS terbit:**
   ```bash
   docker compose logs -f caddy      # tunggu "certificate obtained", lalu Ctrl+C
   ```
2. **Amankan admin:**
   ```bash
   nano .env                         # KOSONGKAN ADMIN_PASSWORD, simpan
   ```
3. **Isi konfigurasi di `https://noblekase.co.id/admin`:**
   - Menu **API Keys & Integrasi** → key **LIVE** Xendit & Biteship, token
     webhook Xendit, dan `biteshipWebhookSecret` yang sama dengan `.env`.
   - Menu **Pengaturan Pengiriman** → alamat gudang asal + **Origin Area ID**
     Biteship (wajib; tanpa ini ongkir tidak bisa dihitung).
4. **Daftarkan webhook** di dashboard masing-masing:
   | Layanan | URL webhook |
   |---|---|
   | Xendit | `https://noblekase.co.id/api/webhooks/xendit` |
   | Biteship | `https://noblekase.co.id/api/webhooks/biteship?key=<BITESHIP_WEBHOOK_SECRET>` |
5. **UAT:** jalankan `docs/UAT-CHECKLIST.md`, termasuk satu transaksi test
   end-to-end (bayar → resi → lacak) sebelum mengumumkan toko.

---

## 8. Operasi rutin

| Tugas | Perintah |
|---|---|
| Update setelah ada perubahan kode | `cd /opt/noblekase && ./scripts/deploy.sh --pull` |
| Deploy ulang tanpa git pull | `./scripts/deploy.sh` |
| Lihat status | `docker compose ps` |
| Log aplikasi | `docker compose logs -f app` |
| Log Caddy (HTTPS) | `docker compose logs -f caddy` |
| Restart app saja | `docker compose restart app` |
| Matikan semua | `docker compose down` |
| Migrasi manual | `docker compose --profile tools run --rm tools pnpm payload migrate` |

> `./scripts/deploy.sh` (tanpa `--seed`) aman diulang: migrasi yang sudah jalan
> dilewati, dan konten TIDAK di-seed ulang. Pakai `--seed` hanya di server baru.

---

## 9. Persistensi & backup

- **Folder `uploads/`** (bind mount) dan **volume Postgres** bertahan saat
  container dibangun ulang — gambar & database tidak hilang saat redeploy.
- Backup rutin: `scripts/backup.sh` (dump DB + arsip uploads). Uji **restore**
  ke database kosong **sebelum** go-live — backup yang belum pernah dicoba
  restore belum bisa disebut backup. Prosedur restore manual ada di
  `docs/UAT-CHECKLIST.md`.

---

## 10. Masalah umum

| Gejala | Penyebab & solusi |
|---|---|
| Build gagal: "NEXT_PUBLIC_SITE_URL wajib di-set" | `NEXT_PUBLIC_SITE_URL` kosong di `.env`. Isi, lalu ulangi. |
| App start tapi tabel tidak ada | Migrasi belum dibuat di laptop (Langkah 0) atau belum dijalankan. |
| Caddy gagal dapat sertifikat | DNS apex/`www` belum menunjuk ke IP VPS. Cek `dig`, tunggu propagasi. |
| Pembayaran selesai tapi order tetap `pending` | Webhook Xendit belum didaftarkan / token salah. |
| Ongkir tidak muncul di checkout | Origin Area ID / key Biteship belum diisi di admin. |
| Email konfirmasi tidak terkirim | `RESEND_API_KEY` belum diisi di `.env`. |
| Resi tidak terbit otomatis | Cek adminNotes order; alamat gudang/kurir belum lengkap di admin. |

---

*Dokumen ini disusun oleh PT Solusi Inovasi Bangsa ([https://ide.asia](https://ide.asia)).*
