# PANARA Backend (Go Monolith)

Backend PANARA mengikuti implementasi Fase 1 (MVP) dari PRD, DSS, SERVICES, dan API Contract.

## Stack

- Go 1.23+
- Gin HTTP framework
- Satu proses dan satu HTTP server (monolith modular)
- PostgreSQL + `pgvector`
- Supabase Storage untuk file
- JWT RS256 (access token 15 menit)
- Refresh token rotation, SHA-256 token hash, Argon2id untuk password Admin
- Tidak menggunakan Redis

## Layering

```text
cmd/api
  └── internal/router       # deklarasi endpoint saja
       └── internal/handler # parsing request, validasi dasar, response envelope
            └── internal/controller
                 ├── auth.go
                 ├── users_regions.go
                 ├── budgets.go
                 ├── receipts.go
                 ├── ingestion.go
                 ├── news.go
                 ├── feedback.go
                 └── audit.go
       └── internal/middleware
internal/database
internal/security
internal/storage
internal/response
migrations
```

Controller berbentuk struct `Controllers` dengan dependency injection untuk PostgreSQL, Supabase Storage, JWT manager, dan in-memory security controls.

## Fase yang diimplementasikan

- Fase 1 (MVP): Auth, Users/Admins, Regions, Budgets, Receipts, Ingestion, News, Feedbacks, Audit.
- Fase 2 (V2): AI Auditor dan Personal Tax Impact Simulator tidak dimasukkan ke backend MVP karena PRD menempatkannya pada fase lanjutan. Tax simulator memang ditetapkan berjalan di browser.

Semua route Fase 1 yang tercantum pada SERVICES/API Contract didaftarkan. Endpoint internal menggunakan `Authorization: Bearer <INTERNAL_SERVICE_TOKEN>`.

## Setup lokal

### 1. Prasyarat

- Go 1.23 atau lebih baru
- PostgreSQL dengan ekstensi `pgvector`
- Supabase project dan bucket:
  - `PANARA-raw-staging` (private)
  - `PANARA-public-evidence` (public setelah proses redaksi)
- OpenSSL untuk membuat pasangan kunci RS256

### 2. Buat key JWT

Linux/macOS:

```bash
mkdir -p keys
openssl genpkey -algorithm RSA -out keys/private.pem -pkeyopt rsa_keygen_bits:3072
openssl rsa -pubout -in keys/private.pem -out keys/public.pem
```

Windows PowerShell (OpenSSL harus tersedia di PATH):

```powershell
New-Item -ItemType Directory -Force keys | Out-Null
openssl genpkey -algorithm RSA -out keys/private.pem -pkeyopt rsa_keygen_bits:3072
openssl rsa -pubout -in keys/private.pem -out keys/public.pem
```

### 3. Konfigurasi environment

```bash
cp .env.example .env
```

Isi minimal:

- `DATABASE_URL`
- `JWT_PRIVATE_KEY_PATH` dan `JWT_PUBLIC_KEY_PATH`
- `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_CLIENT_ID` untuk Google OAuth
- `INTERNAL_SERVICE_TOKEN` untuk endpoint internal
- `SYSTEM_PEPPER_SALT` untuk hashing NPWP vendor (gunakan secret acak terpisah; wajib jika `vendor_npwp` dikirim)
- `CAPTCHA_VERIFY_URL` dan `CAPTCHA_SECRET` untuk Siteverify Cloudflare Turnstile atau Google reCAPTCHA
- `CORS_ALLOWED_ORIGINS` dengan origin frontend yang benar
- `COOKIE_SECURE=true` pada HTTPS production

Jangan commit `.env`, service role key, atau private key.

### 4. Jalankan migration

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/001_init.sql
```

Migration membuat enum, tabel DSS, indeks, trigger, append-only audit log, dan materialized view.

### 5. Isi master wilayah

Dokumen tidak menyertakan dataset master wilayah Kemendagri. Isi tabel `regions` menggunakan dataset resmi yang sesuai sebelum mengoperasikan aplikasi. Struktur level:

- `00`: Pusat, `level=1`, `parent_code=NULL`
- kode provinsi: `level=2`, `parent_code='00'`
- kode kabupaten/kota: `level=3`, `parent_code` berisi kode provinsi

Aplikasi tidak menyisipkan daftar wilayah contoh atau data anggaran fiktif.

Setelah master wilayah tersedia, buat hash password Admin:

```bash
go run ./cmd/hash-password
```

Gunakan hash hasilnya pada template `scripts/bootstrap-admin.sql.example` setelah mengganti seluruh placeholder.

### 6. Jalankan server

```bash
go mod tidy
go run ./cmd/api
```

Server default: `http://localhost:8080`.

Health check:

```http
GET /health
```

## Docker

```bash
docker compose up --build
```

Compose menyediakan PostgreSQL lokal dengan pgvector dan satu container API. Supabase tetap layanan eksternal yang dikonfigurasi melalui `.env`.

## API

Base URL: `http://localhost:8080/api/v1`

Response sukses:

```json
{
  "code": 200,
  "message": "Pesan deskriptif",
  "result": {}
}
```

Response error:

```json
{
  "code": 422,
  "message": "Parameter tidak valid",
  "error": "VALIDATION_ERROR"
}
```

List endpoint menggunakan:

```json
{
  "code": 200,
  "message": "Daftar data berhasil diambil",
  "result": {
    "data": [],
    "metadata": {
      "page": 1,
      "limit": 20,
      "total_items": 0,
      "total_pages": 0,
      "has_next": false,
      "has_prev": false
    }
  }
}
```

## Penggantian Redis

Semua fungsi Redis pada kontrak dipetakan sebagai berikut:

- Access-token `jti` denylist: in-memory map dengan expiry sampai access token habis.
- Rate limiting login, feedback, dan upvote: in-memory limiter dalam satu proses (login 5 gagal/15 menit per IP; feedback 5/10 menit per user+IP; upvote 30/menit per user).
- Cache materialized view: tidak ada cache eksternal; query membaca PostgreSQL materialized view.
- AI daily quota: tidak diterapkan karena AI berada pada V2.

In-memory state hilang saat proses restart dan tidak dibagi antar-replica. Ini konsisten dengan target satu HTTP server/satu proses yang diminta, tetapi perlu solusi bersama jika deployment kelak memakai lebih dari satu replica.

## Integrasi yang sengaja fail-closed / belum dapat diaktifkan dari dokumen

Bagian berikut tidak memiliki kontrak provider, format data, atau algoritma operasional yang cukup rinci. Implementasi tidak mengarangnya:

1. **Ingestion CSV/XLSX/PDF:** file diunggah ke bucket private dan job dibuat dengan `WAITING_REVIEW`. Dokumen belum menentukan header/template CSV/XLSX atau aturan pemetaan kolom dan OCR PDF, sehingga tidak dibuat receipt palsu/hasil ekstraksi hasil tebakan.
2. **External SIKD/DJPK dan LKPP sync:** endpoint internal tersedia, tetapi mengembalikan `503`/`501` sampai URL provider dan schema payload resminya diberikan. `SIKD_SYNC_URL` / `LKPP_SYNC_URL` bukan kontrak payload.
3. **Price Reality Check:** schema menyediakan `specs_embedding`, benchmark, similarity, dan deviation. Pembuatan Nota Kas tetap masuk `STAGING`; `publish_immediately=true` ditolak sampai adapter tersedia. Dokumen tidak menetapkan embedding provider/model atau sumber dataset median harga nasional. Backend tidak mengarang embedding, benchmark, atau menyimpulkan harga wajar dari data yang tidak sepadan. Kolom harga benchmark tetap `NULL` sampai integrasi sumber/embedding ditentukan.
4. **PII redaction:** klarifikasi tanpa lampiran dapat dibuat. Upload lampiran ditolak dengan `503` sampai mekanisme redaksi PDF (NIK, rekening, alamat, tanda tangan) ditetapkan. File tidak pernah ditandai `is_pii_redacted=true` tanpa redaksi.
5. **CAPTCHA:** feedback membutuhkan `captcha_token`. Adapter Siteverify memakai form fields `secret`, `response`, `remoteip` dan response `success`; atur URL serta secret provider yang dipilih.
6. **Audit atomicity:** audit log ditulis append-only. Untuk sistem produksi dengan jaminan atomik lintas setiap mutasi, operasi bisnis dan insert audit sebaiknya dipindahkan ke transaksi DB yang sama; beberapa jalur mutasi pada scaffold ini menulis audit setelah mutasi utama.
7. **Admin bootstrap:** DSS tidak menyediakan kredensial Admin awal. Buat master region dan akun Admin awal melalui prosedur provisioning internal, bukan kredensial default yang ditebak.

Keterbatasan di atas sengaja dinyatakan eksplisit agar hasil implementasi tidak menyamar sebagai integrasi yang belum memiliki spesifikasi.

## Catatan keamanan operasional

- Gunakan HTTPS dan `COOKIE_SECURE=true` di production.
- Batasi `CORS_ALLOWED_ORIGINS` ke origin frontend yang benar.
- Simpan Supabase service-role key hanya di backend.
- Bucket `PANARA-raw-staging` harus private.
- Bucket bukti publik hanya menerima file setelah pipeline redaksi tersedia.
- Jangan memberikan akses `UPDATE`/`DELETE` pada `audit_logs` ke role aplikasi.
- Berikan hak database minimum yang diperlukan kepada role aplikasi.
- Master data wilayah harus berasal dari sumber resmi dan diperbarui terkontrol.
