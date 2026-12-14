# Implementation Boundaries

Dokumen ini mencatat bagian yang tidak dapat diimplementasikan secara deterministik dari empat dokumen sumber:

- **Ingestion:** template kolom CSV/XLSX dan format ekstraksi PDF/OCR belum ditentukan. File asli disimpan di bucket private dan job dibuat `WAITING_REVIEW`; baris transaksi tidak ditebak.
- **External sync:** endpoint, autentikasi, dan payload SIKD/DJPK serta LKPP belum ditentukan. Internal endpoint tersedia, tetapi adapter berhenti dengan `503`/`501`.
- **Price benchmarking:** schema menetapkan embedding 1536 dimensi, cosine similarity `>= 0.85`, minimal tiga sampel, median nasional, dan IKK. Namun provider/model embedding dan sumber dataset median harga nasional belum ditentukan. Items baru ditandai `price_check_status=NOT_EVALUATED`; `publish_immediately=true` ditolak sampai adapter tersedia.
- **PII redaction:** engine/aturan redaksi PDF dan validasi hasil belum ditentukan. Klarifikasi tanpa lampiran dapat dibuat; upload lampiran ditolak agar file tidak keliru ditandai sudah disamarkan.
- **Admin bootstrap:** dataset master wilayah Kemendagri dan akun Admin awal tidak disertakan. Master wilayah dan akun pertama harus diprovisikan dari sumber resmi.
- **CAPTCHA/upvote:** API Contract menyebut Cloudflare Turnstile atau Google reCAPTCHA Siteverify untuk feedback. PRD menyebut CAPTCHA untuk upvote, tetapi API Contract tidak menyediakan field/header token CAPTCHA pada endpoint upvote; implementasi mengikuti API Contract dan tidak menambahkan field/header baru.

Rate limit mengikuti angka eksplisit API Contract: feedback 5 kiriman per 10 menit per user+IP, upvote 30 aksi per menit per user, dan login Admin 5 percobaan gagal per 15 menit.

Fitur AI Auditor dan Personal Tax Impact Simulator merupakan Fase 2 dan tidak termasuk MVP. Tidak ada Redis, Pub/Sub, Cloud Scheduler, atau Cloud Storage dalam implementasi ini.
