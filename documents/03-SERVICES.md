# SERVICES: PANARA (HTTP-Only Architecture)

## 1. Peta Domain & Arsitektur Layanan

Seluruh sistem dibagi ke dalam **10 domain fungsional** berbentuk **HTTP Service** (REST & SSE) yang berkomunikasi secara sinkron melalui HTTP (eksternal via `api-gateway` dan internal antar-layanan via _internal HTTP endpoints_), tanpa ketergantungan pada layanan GCP seperti Pub/Sub, Cloud Scheduler, maupun Cloud Storage:

1. **`auth`** — Autentikasi, rotasi _refresh token_, dan pencabutan sesi instan.
2. **`users`** — Profil masyarakat umum (_citizen_) dan manajemen operator Admin wilayah.
3. **`regions`** — Master hierarki wilayah Kemendagri dan faktor pengali kemahalan daerah (`ikk_index`).
4. **`budgets`** — Data pagu vs. realisasi makro untuk Peta Indonesia dan _Sankey Diagram_.
5. **`receipts`** — Transaksi belanja pemerintah (_Nota Kas / Digital Public Receipt_) dan _Price Reality Check_.
6. **`ingestion`** — Unggah berkas CSV ke _storage_, ekstraksi ke _raw JSON_ berstatus `STAGING`, peninjauan Admin, dan sinkronisasi permanen terjadwal pukul `00.00 WIB`.
7. **`news`** — Publikasi berita realisasi anggaran (_Civic News_) yang tertaut ke Nota Kas.
8. **`feedbacks`** — Komentar/laporan warga, sistem _upvote_, klarifikasi resmi Admin, dan penyamaran PII via HTTP.
9. **`audit`** — Pencatatan rekam jejak perubahan data Admin secara permanen (_immutable_) melalui HTTP internal & publik.
10. **`ai`** — Asisten audit forensik berbasis AI (_Fase 2 / V2_).

```mermaid
flowchart TD
    Client[Frontend Web - React] --> Gateway[api-gateway<br/>HTTP Reverse Proxy & Rate Limiter]

    subgraph HTTP_Services [HTTP REST & SSE Services]
        Gateway --> AuthSvc[1. auth-service<br/>HTTP REST]
        Gateway --> UserSvc[2. user-service<br/>HTTP REST]
        Gateway --> RegionSvc[3. region-service<br/>HTTP REST]
        Gateway --> BudgetSvc[4. budget-service<br/>HTTP REST]
        Gateway --> ReceiptSvc[5. receipt-service<br/>HTTP REST]
        Gateway --> IngestSvc[6. ingestion-service<br/>HTTP REST]
        Gateway --> NewsSvc[7. news-service<br/>HTTP REST]
        Gateway --> FeedbackSvc[8. feedback-service<br/>HTTP REST]
        Gateway --> AuditSvc[9. audit-service<br/>HTTP REST]
        Gateway --> AISvc[10. ai-auditor-service - V2<br/>HTTP REST & SSE]

        ReceiptSvc -.->|Internal HTTP| AuditSvc
        BudgetSvc -.->|Internal HTTP| AuditSvc
        NewsSvc -.->|Internal HTTP| AuditSvc
        FeedbackSvc -.->|Internal HTTP| AuditSvc
        UserSvc -.->|Internal HTTP| AuditSvc
        IngestSvc -.->|Internal HTTP| AuditSvc
    end

    HTTP_Services --> PG[(PostgreSQL + pgvector)]
    HTTP_Services --> Redis[(Redis Cache & Denylist)]

```

---

## 2. Daftar Layanan & Detail Endpoint per Domain

### Domain 1: `auth` — `auth-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `users`, `admins`, `refresh_tokens` (+ Redis untuk _blacklist_ `jti`).
- **Deskripsi:**
- **Apa itu:** Layanan gerbang autentikasi dan manajemen sesi untuk warga maupun Admin pemerintah.
- **Untuk apa:** Mengatur proses login, penerbitan _Access Token_ JWT berumur pendek (15 menit), rotasi _Refresh Token_ melalui `HttpOnly Cookie`, deteksi pencurian token (_reuse detection_), serta _logout_ paksa per perangkat.
- **Bagaimana cara kerjanya:** Saat login berhasil, token lama di-hash (`SHA-256`) dan disimpan ke tabel `refresh_tokens` dalam satu `family_id`. Setiap kali _refresh_ dipanggil, token lama ditandai `ROTATED` dan diganti token baru. Jika token lama dipakai ulang, seluruh `family_id` langsung dicabut (`REUSE_DETECTED`). Saat _logout_, klaim `jti` dari _access token_ dimasukkan ke Redis dengan TTL 15 menit agar akses langsung mati seketika.

#### Daftar HTTP Endpoint (`auth-service`)

| Method   | Endpoint Path                       | Hak Akses       | Deskripsi & Cara Kerja                                                                                                              |
| -------- | ----------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `POST`   | `/api/v1/auth/user/oauth`           | Public          | Login/registrasi warga menggunakan token Google OAuth; menyetel `HttpOnly` cookie _refresh token_ dan mengembalikan _access token_. |
| `POST`   | `/api/v1/auth/admin/login`          | Public          | Login Admin instansi menggunakan email dinas dan kata sandi; mengembalikan _access token_ berisi klaim `region_code`.               |
| `POST`   | `/api/v1/auth/refresh`              | Public (Cookie) | Memvalidasi `HttpOnly` cookie _refresh token_, melakukan rotasi token di database, dan menerbitkan _access token_ baru.             |
| `POST`   | `/api/v1/auth/logout`               | User / Admin    | Mencabut _refresh token_ sesi berjalan di database, menghapus cookie, dan memasukkan `jti` _access token_ ke Redis _denylist_.      |
| `GET`    | `/api/v1/auth/sessions`             | User / Admin    | Menampilkan daftar perangkat/sesi yang sedang aktif (`is_revoked = FALSE`) milik akun tersebut.                                     |
| `DELETE` | `/api/v1/auth/sessions/:session_id` | User / Admin    | Mencabut sesi pada perangkat tertentu secara jarak jauh (_remote logout_).                                                          |

---

### Domain 2: `users` — `user-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `users`, `admins`, `refresh_tokens`.
- **Deskripsi:**
- **Apa itu:** Layanan manajemen profil masyarakat umum (_citizen_) dan akun operator Admin pemerintah.
- **Untuk apa:** Mengelola biodata tampilan warga dan mengatur siklus hidup akun Admin instansi (pembuatan akun operator daerah baru serta penonaktifan instan apabila pejabat dimutasi).
- **Bagaimana cara kerjanya:** Memisahkan isolasi antara tabel `users` dan `admins`. Ketika akun Admin dinonaktifkan (`is_active = FALSE`), layanan otomatis mencabut seluruh `refresh_tokens` aktif milik Admin tersebut dan mengirimkan catatan mutasi ke `audit-service` via HTTP internal.

#### Daftar HTTP Endpoint (`user-service`)

| Method  | Endpoint Path               | Hak Akses              | Deskripsi & Cara Kerja                                                                                                                                 |
| ------- | --------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`   | `/api/v1/users/me`          | User                   | Mengambil profil lengkap warga yang sedang login.                                                                                                      |
| `PATCH` | `/api/v1/users/me`          | User                   | Memperbarui nama tampilan (`full_name`) atau URL foto profil warga.                                                                                    |
| `GET`   | `/api/v1/admins/me`         | Admin                  | Mengambil profil Admin yang sedang login beserta detail yurisdiksi (`region_code`, `department_name`).                                                 |
| `GET`   | `/api/v1/admins`            | Admin Pusat / Provinsi | Mengambil daftar operator Admin di bawah hierarki wilayahnya (mendukung filter `?region_code=`).                                                       |
| `POST`  | `/api/v1/admins`            | Admin Pusat / Provinsi | Mendaftarkan akun Admin baru untuk wilayah tertentu (`region_code` wajib berada di bawah yurisdiksi pembuat) dan mengirim log ke `audit-service`.      |
| `PATCH` | `/api/v1/admins/:id/status` | Admin Pusat / Provinsi | Mengaktifkan atau menonaktifkan akun Admin (`is_active`); otomatis mencabut seluruh sesi aktif jika dinonaktifkan dan mengirim log ke `audit-service`. |

---

### Domain 3: `regions` — `region-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `regions`.
- **Deskripsi:**
- **Apa itu:** Layanan penyedia master data wilayah pemerintahan Indonesia dan indeks kemahalan daerah.
- **Untuk apa:** Menyediakan data navigasi hierarki wilayah (`Pusat` $\rightarrow$ `Provinsi` $\rightarrow$ `Kabupaten/Kota`) dan mengelola nilai **Indeks Kemahalan Konstruksi/Wilayah (`ikk_index`)** dari BPS sebagai kalibrator harga wajar.
- **Bagaimana cara kerjanya:** Menggunakan kode wilayah standar Kemendagri (`00`, `32`, `32.75`) dan meng-cache struktur pohon wilayah di Redis karena data wilayah jarang berubah.

#### Daftar HTTP Endpoint (`region-service`)

| Method  | Endpoint Path                      | Hak Akses   | Deskripsi & Cara Kerja                                                                                                             |
| ------- | ---------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/api/v1/regions`                  | Public      | Mengambil daftar wilayah datar dengan filter opsional `?level=1                                                                    |
| `GET`   | `/api/v1/regions/tree`             | Public      | Mengambil struktur pohon hierarki wilayah lengkap (Pusat $\rightarrow$ Provinsi $\rightarrow$ Kab/Kota) untuk navigasi _dropdown_. |
| `GET`   | `/api/v1/regions/:region_code`     | Public      | Mengambil detail wilayah tertentu beserta nilai `ikk_index` yang sedang berlaku.                                                   |
| `PATCH` | `/api/v1/regions/:region_code/ikk` | Admin Pusat | Memperbarui nilai faktor pengali kemahalan daerah (`ikk_index`) berdasarkan rilis tahunan BPS dan memperbarui _cache_ wilayah.     |

---

### Domain 4: `budgets` — `budget-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel / View Database:** `budgets`, `mv_macro_budget_summary` (+ Redis Cache).
- **Deskripsi:**
- **Apa itu:** Layanan analitik anggaran makro yang membandingkan **Dana Disalurkan (`allocated_amount`)** dengan **Dana Dibelanjakan (`spent_amount`)**.
- **Untuk apa:** Menyajikan data agregat berkecepatan tinggi untuk komponen visualisasi utama: **Peta Sebaran Indonesia (_Choropleth Map_)**, **Sankey Diagram** aliran dana, sisa mengendap (`unspent_amount`), dan rasio serapan (`absorption_rate`).
- **Bagaimana cara kerjanya:** Membaca hasil agregasi dari _Materialized View_ `mv_macro_budget_summary` yang di-cache di Redis agar waktu respons berada di bawah 250 ms. Pembaruan _materialized view_ dan _cache_ dilakukan melalui _endpoint_ HTTP internal (`POST /internal/v1/budgets/refresh`) yang dapat dipanggil setelah perubahan data atau secara terjadwal via _cron_ HTTP.

#### Daftar HTTP Endpoint (`budget-service`)

| Method | Endpoint Path                   | Hak Akses        | Deskripsi & Cara Kerja                                                                                                                                                |
| ------ | ------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/budgets/macro-summary` | Public           | Mengambil ringkasan pagu, realisasi, rasio serapan, dan jumlah anomali per wilayah untuk **Peta Sebaran Indonesia** (`?fiscal_year=2026&budget_cycle=MURNI&level=2`). |
| `GET`  | `/api/v1/budgets/sankey`        | Public           | Mengambil data _nodes_ dan _links_ aliran dana dari Pusat $\rightarrow$ Provinsi $\rightarrow$ Kab/Kota $\rightarrow$ Sektor untuk **Sankey Diagram**.                |
| `GET`  | `/api/v1/budgets`               | Public           | Mengambil rincian pagu dan realisasi per sektor urusan pada wilayah tertentu (`?region_code=32.75&fiscal_year=2026&budget_cycle=MURNI`).                              |
| `POST` | `/api/v1/budgets`               | Admin (Scoped)   | Menambah atau memperbarui (_upsert_) pos pagu & realisasi makro sektor untuk yurisdiksi `region_code` milik Admin dan mengirim log ke `audit-service`.                |
| `PUT`  | `/api/v1/budgets/:id`           | Admin (Scoped)   | Mengoreksi nominal pagu/realisasi pada pos anggaran tertentu dan mengirim log mutasi ke `audit-service` via HTTP internal.                                            |
| `POST` | `/internal/v1/budgets/refresh`  | Internal / Admin | Menjalankan `REFRESH MATERIALIZED VIEW CONCURRENTLY mv_macro_budget_summary` dan memperbarui _cache_ Redis untuk dashboard makro.                                     |

---

### Domain 5: `receipts` — `receipt-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `receipts`, `receipt_items`, `clarifications`.
- **Deskripsi:**
- **Apa itu:** Layanan inti **Nota Kas (_Digital Public Receipt_)** dan mesin evaluasi **Zone-Adjusted Price Reality Check**.
- **Untuk apa:** Mengelola pencatatan transaksi belanja hingga rincian _line-items_, memvalidasi data dari tahap _staging_ ke publik, serta mendeteksi item dengan deviasi harga $> 25\%$ terhadap standar harga zona wilayahnya.
- **Bagaimana cara kerjanya:** Saat item disimpan/diperbarui, layanan menghitung median harga nasional item sepadan (berdasarkan `kbki_code` dan kemiripan vektor `specs_embedding` via `pgvector`), mengalikannya dengan `ikk_index` wilayah, lalu melabeli item berdeviasi tinggi sebagai `HIGH_DEVIATION`. Seluruh mutasi data dikirim ke `audit-service` via HTTP internal.

#### Daftar HTTP Endpoint (`receipt-service`)

| Method   | Endpoint Path                    | Hak Akses      | Deskripsi & Cara Kerja                                                                                                                               |
| -------- | -------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/receipts`               | Public         | Mencari dan menampilkan daftar Nota Kas publik (`status=PUBLISHED`) dengan filter `region_code`, `fiscal_year`, `flag_status`, `vendor`, dan `q`.    |
| `GET`    | `/api/v1/receipts/:id`           | Public         | Mengambil struk lengkap satu Nota Kas beserta rincian `receipt_items`, indikator kewajaran harga, dan klarifikasi resmi yang disematkan.             |
| `GET`    | `/api/v1/receipts/anomalies`     | Public / Admin | Mengambil daftar item belanja berstatus `HIGH_DEVIATION` yang diurutkan dari persentase deviasi tertinggi.                                           |
| `GET`    | `/api/v1/admin/receipts`         | Admin (Scoped) | Mengambil daftar Nota Kas milik wilayah Admin termasuk yang masih berstatus `STAGING` (menunggu review) dan `ARCHIVED`.                              |
| `POST`   | `/api/v1/admin/receipts`         | Admin (Scoped) | Input manual Nota Kas baru beserta daftar item belanjanya; otomatis menjalankan kalkulasi _Price Reality Check_ dan mengirim log ke `audit-service`. |
| `PUT`    | `/api/v1/admin/receipts/:id`     | Admin (Scoped) | Mengubah data header atau rincian item Nota Kas pada wilayah Admin, menghitung ulang kewajaran harga, dan mengirim log ke `audit-service`.           |
| `POST`   | `/api/v1/admin/receipts/publish` | Admin (Scoped) | Menyetujui dan mempublikasikan satu atau beberapa Nota Kas dari status `STAGING` menjadi `PUBLISHED` serta mengirim log ke `audit-service`.          |
| `DELETE` | `/api/v1/admin/receipts/:id`     | Admin (Scoped) | Melakukan _soft-delete_ (mengubah status menjadi `ARCHIVED`, bukan hapus permanen) dan mencatat ke `audit-service` via HTTP internal.                |

---

### Domain 6: `ingestion` — `ingestion-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `ingestion_jobs` (+ _Object Storage_ untuk berkas CSV mentah & _raw JSON_ hasil ekstraksi, serta akses ke `budgets`, `receipts`, dan `receipt_items` saat sinkronisasi permanen).
- **Deskripsi:**
- **Apa itu:** Layanan gerbang unggah berkas anggaran/belanja berformat **CSV**, ekstraksi data menjadi **raw JSON** di _storage_ dengan status `STAGING`, peninjauan dan persetujuan Admin (`APPROVED`), serta sinkronisasi permanen terjadwal pada pukul `00.00 WIB`.
- **Untuk apa:** Memastikan seluruh data unggahan CSV dari Admin wilayah melewati tahap verifikasi _staging_ berbasis _raw JSON_ terlebih dahulu, sehingga hanya data yang telah disetujui (`APPROVED`) yang dimasukkan secara permanen ke tabel produksi utama pada jadwal harian.
- **Bagaimana cara kerjanya:**

1. **Unggah & Ekstraksi ke Staging (`http-upload-ingestion-file`):** Admin mengunggah berkas CSV; layanan menyimpan berkas CSV mentah ke _object storage_, mencatat entri pada `ingestion_jobs`, mengekstrak isi CSV menjadi berkas **raw JSON** yang disimpan kembali ke _object storage_, lalu memperbarui status _job_ menjadi **`STAGING`**.
2. **Daftar & Inspeksi Detail Staging (`http-list-ingestion-jobs` & `http-get-ingestion-job-detail`):** Admin memantau daftar antrean _job_ pada wilayahnya dan membuka detail _job_ untuk meninjau isi **raw JSON** hasil ekstraksi yang tersimpan di _storage_, kemudian memperbarui status _job_ menjadi **`APPROVED`** (atau `REJECTED`).
3. **Sinkronisasi Permanen Terjadwal Pukul 00.00 (`http-sync-ingestion-data`):** Sebuah _automation / cron scheduler_ berjalan setiap hari pada pukul **`00.00 WIB`** dan memanggil `http-sync-ingestion-data` untuk membaca seluruh `ingestion_jobs` berstatus **`APPROVED`**, mengambil **raw JSON** terverifikasi dari _storage_, melakukan _insert_ permanen yang idempoten (mengunci `(region_code, fiscal_year, sp2d_number)` serta menjalankan kalkulasi _Price Reality Check_) ke tabel produksi (`budgets`, `receipts` berstatus `PUBLISHED`, dan `receipt_items`), memperbarui status _job_ menjadi **`SYNCED`**, dan mengirimkan log ke `audit-service`.

#### Daftar HTTP Endpoint (`ingestion-service`)

| Method  | Endpoint Path                             | Hak Akses             | Deskripsi & Cara Kerja                                                                                                                                                                                                                                                                        |
| ------- | ----------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`  | `/api/v1/admin/ingestion/upload`          | Admin (Scoped)        | **`http-upload-ingestion-file`** — Menerima berkas **CSV**, menyimpannya ke _storage_, membuat record `ingestion_jobs`, mengekstrak data menjadi **raw JSON** yang disimpan kembali ke _storage_, dan memperbarui status _job_ menjadi `STAGING`.                                             |
| `GET`   | `/api/v1/admin/ingestion/jobs`            | Admin (Scoped)        | **`http-list-ingestion-jobs`** — Menampilkan daftar riwayat dan antrean pekerjaan _ingestion_ pada yurisdiksi Admin beserta status terkininya (`PROCESSING`, `STAGING`, `APPROVED`, `REJECTED`, `SYNCED`, `FAILED`).                                                                          |
| `GET`   | `/api/v1/admin/ingestion/jobs/:id`        | Admin (Scoped)        | **`http-get-ingestion-job-detail`** — Mengambil detail status _ingestion job_ beserta isi **raw JSON** hasil ekstraksi yang tersimpan di _storage_ untuk ditinjau oleh Admin.                                                                                                                 |
| `PATCH` | `/api/v1/admin/ingestion/jobs/:id/status` | Admin (Scoped)        | Menyimpan pembaruan hasil tinjauan Admin pada berkas **raw JSON** di _storage_ (jika ada penyesuaian) dan memperbarui status _job_ dari `STAGING` menjadi `APPROVED` atau `REJECTED`, lalu mengirim log ke `audit-service`.                                                                   |
| `POST`  | `/internal/v1/ingestion/sync-data`        | Internal (Cron 00.00) | **`http-sync-ingestion-data`** — Berjalan terjadwal pada pukul `00.00 WIB` untuk membaca _job_ berstatus `APPROVED`, mengambil **raw JSON** dari _storage_, melakukan _insert_ permanen secara idempoten ke database utama, memperbarui status `SYNCED`, dan mengirim log ke `audit-service`. |

---

### Domain 7: `news` — `news-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `news`, `news_receipts`.
- **Deskripsi:**
- **Apa itu:** Layanan manajemen konten (_CMS_) dan distribusi **Berita Anggaran (_Civic News_)**.
- **Untuk apa:** Memungkinkan Admin Pusat dan Daerah memublikasikan kabar realisasi anggaran atau progres proyek fisik yang tertaut langsung ke rincian **Nota Kas** terkait.
- **Bagaimana cara kerjanya:** Menyediakan API publik berfilter untuk pembacaan berita dan API terproteksi yurisdiksi bagi Admin untuk menulis, menyunting, serta menautkan `receipt_id` ke dalam artikel sambil mengirimkan catatan mutasi ke `audit-service` via HTTP internal.

#### Daftar HTTP Endpoint (`news-service`)

| Method | Endpoint Path            | Hak Akses      | Deskripsi & Cara Kerja                                                                                                                         |
| ------ | ------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/v1/news`           | Public         | Mengambil feed berita anggaran berstatus `PUBLISHED` dengan filter `region_code`, `fiscal_year`, dan pencarian `q`.                            |
| `GET`  | `/api/v1/news/:slug`     | Public         | Mengambil isi lengkap satu berita anggaran beserta daftar ringkas Nota Kas yang tertaut (`news_receipts`).                                     |
| `GET`  | `/api/v1/admin/news`     | Admin (Scoped) | Mengambil seluruh daftar berita (termasuk `DRAFT` dan `ARCHIVED`) yang diterbitkan oleh wilayah Admin.                                         |
| `POST` | `/api/v1/admin/news`     | Admin (Scoped) | Membuat artikel berita anggaran baru, menautkannya ke satu atau lebih `receipt_id`, dan mengirim log ke `audit-service`.                       |
| `PUT`  | `/api/v1/admin/news/:id` | Admin (Scoped) | Memperbarui isi berita, status publikasi (`DRAFT`/`PUBLISHED`/`ARCHIVED`), atau daftar tautan Nota Kas, serta mengirim log ke `audit-service`. |

---

### Domain 8: `feedbacks` — `feedback-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `feedbacks`, `feedback_votes`, `clarifications` (+ penyimpanan berkas bukti klarifikasi).
- **Deskripsi:**
- **Apa itu:** Layanan komunikasi dua arah antara pengawasan masyarakat dan klarifikasi resmi instansi pemerintah.
- **Untuk apa:** Mengelola kiriman komentar/laporan warga, penghitungan dukungan suara unik (_upvote_), moderasi komentar, serta penerbitan klarifikasi resmi pemerintah daerah/pusat lengkap dengan penyamaran data pribadi (_PII redaction_).
- **Bagaimana cara kerjanya:** Menyediakan _endpoint_ publik dan terautentikasi untuk masukan serta _upvote_ (`feedback_votes`). Saat Admin mengunggah dokumen bukti klarifikasi melalui _endpoint_ HTTP, layanan menjalankan deteksi & penyamaran PII (NIK, nomor rekening pribadi, alamat rumah, tanda tangan basah sesuai UU PDP) secara langsung pada proses HTTP sebelum menyimpan berkas publik dan menandai `is_pii_redacted = TRUE`, lalu mengirim log mutasi ke `audit-service`.

#### Daftar HTTP Endpoint (`feedback-service`)

| Method  | Endpoint Path                               | Hak Akses        | Deskripsi & Cara Kerja                                                                                                                                                                                                        |
| ------- | ------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/api/v1/receipts/:id/feedbacks`            | Public           | Mengambil daftar masukan warga pada Nota Kas tertentu (urut berdasarkan `upvote_count` tertinggi atau terbaru).                                                                                                               |
| `GET`   | `/api/v1/news/:id/feedbacks`                | Public           | Mengambil daftar komentar warga pada suatu artikel Berita Anggaran.                                                                                                                                                           |
| `POST`  | `/api/v1/feedbacks`                         | User (+ CAPTCHA) | Mengirim masukan baru (`APRESIASI`, `PERTANYAAN`, atau `LAPORKAN_KEJANGGALAN`) pada `receipt_id` atau `news_id`.                                                                                                              |
| `POST`  | `/api/v1/feedbacks/:id/upvote`              | User             | Menambah atau membatalkan dukungan suara unik (`feedback_votes`); jumlah suara di-update otomatis oleh _trigger_ DB.                                                                                                          |
| `PATCH` | `/api/v1/admin/feedbacks/:id/moderation`    | Admin (Scoped)   | Menyembunyikan komentar yang melanggar aturan (`HIDDEN_MODERATION`) dan mencatatnya ke `audit-service` via HTTP internal.                                                                                                     |
| `POST`  | `/api/v1/admin/receipts/:id/clarifications` | Admin (Scoped)   | Menerbitkan **Klarifikasi Resmi Pemerintah** (tersemat di atas diskusi), menjalankan penyamaran PII pada PDF bukti pendukung secara langsung di HTTP, menandai `is_pii_redacted = TRUE`, dan mengirim log ke `audit-service`. |
| `PUT`   | `/api/v1/admin/clarifications/:id`          | Admin (Scoped)   | Memperbarui pernyataan atau dokumen bukti klarifikasi resmi (termasuk penyamaran PII jika ada lampiran baru) milik wilayah Admin dan mengirim log ke `audit-service`.                                                         |

---

### Domain 9: `audit` — `audit-service`

- **Tipe Layanan:** HTTP REST Service (_Synchronous_ — Public Read + Internal Write)
- **Fase Rilis:** Fase 1 (MVP)
- **Tabel Database:** `audit_logs` (_Append-Only / Immutable_).
- **Deskripsi:**
- **Apa itu:** Layanan pencatat rekam jejak audit permanen untuk seluruh perubahan data yang dilakukan oleh akun Admin pemerintah.
- **Untuk apa:** Menjamin transparansi dan akuntabilitas bahwa tidak ada perubahan, publikasi, klarifikasi, rekonsiliasi, atau pengarsipan data yang terjadi tanpa rekam jejak.
- **Bagaimana cara kerjanya:** Menerima catatan mutasi secara sinkron melalui _endpoint_ HTTP internal (`POST /internal/v1/audit-logs`) dari layanan lain dan menyimpannya secara _append-only_ ke `audit_logs`. _Endpoint_ pembacaan menyediakan riwayat perubahan terfilter yurisdiksi untuk Admin serta jejak kronologis entitas/Nota Kas untuk publik.

#### Daftar HTTP Endpoint (`audit-service`)

| Method | Endpoint Path                            | Hak Akses      | Deskripsi & Cara Kerja                                                                                                                                            |
| ------ | ---------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/internal/v1/audit-logs`                | Internal HTTP  | Menerima catatan mutasi (`CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE`) dari layanan lain dan menulisnya secara _append-only_ ke `audit_logs`. |
| `GET`  | `/api/v1/admin/audit-logs`               | Admin (Scoped) | Mengambil daftar riwayat perubahan data (`CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE`) di wilayah Admin.                                      |
| `GET`  | `/api/v1/audit-logs/entities/:entity_id` | Public / Admin | Mengambil jejak kronologis perubahan suatu entitas atau Nota Kas secara transparan untuk publik.                                                                  |

---

### Domain 10: `ai` — `ai-auditor-service` (Fase 2 / V2)

- **Tipe Layanan:** HTTP REST Service (_Synchronous & Event-Driven Internal Webhook_)
- **Fase Rilis:** Fase 2 (V2)
- **Akses Database:** Menggunakan kredensial khusus **`PANARA_ai_ro`** (_Strict READ-ONLY_, tanpa akses ke tabel `users`, `admins`, `refresh_tokens`, `ingestion_jobs`, `feedback_votes`, dan `audit_logs`), serta berkomunikasi via HTTP internal ke `news-service` untuk pembuatan langsung **Civic News** (tanpa Redis).
- **Deskripsi:**
  - **Apa itu:** Layanan kecerdasan buatan **AI Forensic Auditor & Automated Civic Newsroom** berbasis arsitektur **Pure Tool-Calling** yang beroperasi tanpa ketergantungan Redis.
  - **Untuk apa:**
    1. **Automated Civic Newsroom:** Memeriksa keberadaan anomali pada transaksi Nota Kas yang dipicu oleh _PostgreSQL Trigger_ (`pg_net`), dan apabila terdeteksi anomali, langsung membuat serta memublikasikan artikel **Civic News** (`PUBLISHED`) secara otomatis tanpa proses draf.
    2. **Contextual Forensic Co-Pilot:** Menyajikan rangkuman **Detail Nota Kas** dalam bahasa sehari-hari yang ramah bagi orang awam (termasuk penjelasan kewajaran harga zona dan terjemahan istilah birokrasi seperti SP2D, RUP, dan KBKI).
  - **Bagaimana cara kerjanya:**
    - **Alur Automated Civic Newsroom:** _PostgreSQL Trigger_ (`pg_net`) memanggil _endpoint_ internal `ai-auditor-service` saat Nota Kas dipublikasikan. Layanan memeriksa keberadaan item anomali (`HIGH_DEVIATION` / deviasi harga signifikan) melalui koneksi `PANARA_ai_ro`. Jika **tidak ada anomali**, proses berhenti. Jika **ada anomali** dan belum memiliki artikel berita pada `news_receipts`, agen AI menghimpun fakta via _Pure Tool-Calling_, menyusun artikel netral berbasis data, dan langsung menyimpannya sebagai berita **`PUBLISHED`** melalui `news-service` (tanpa draf).
    - **Alur Contextual Forensic Co-Pilot:** Saat warga membuka halaman **Detail Nota Kas**, frontend memanggil _endpoint_ publik `GET /api/v1/ai/receipts/:id/summary`. Layanan membaca data terpublikasi via `PANARA_ai_ro` (dengan _in-memory cache_ ringan di proses Go untuk mencegah pemanggilan LLM berulang pada Nota Kas yang sama) dan menghasilkan rangkuman yang ramah untuk orang awam.

#### Daftar HTTP Endpoint (`ai-auditor-service`)

| Method | Endpoint Path                                     | Hak Akses                      | Deskripsi & Cara Kerja                                                                                                                                                                                                                                                                                |
| ------ | ------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/internal/v1/ai/forensic/check-and-publish-news` | Internal (`PostgreSQL pg_net`) | **`http-forensic-check-and-publish-news`** — Dipicu oleh _PostgreSQL Trigger_ (`pg_net`) untuk memeriksa apakah transaksi Nota Kas memiliki anomali; jika terdeteksi anomali, agen AI menghimpun fakta (`PANARA_ai_ro`) dan langsung membuat artikel **Civic News** berstatus `PUBLISHED` tanpa draf. |
| `GET`  | `/api/v1/ai/receipts/:id/summary`                 | Public                         | **`http-get-receipt-layman-summary`** — Menghasilkan rangkuman isi **Detail Nota Kas**, penjelasan kewajaran harga terhadap standar zona, serta terjemahan istilah teknis birokrasi dalam bahasa yang sangat ramah untuk orang awam.                                                                  |

> **Catatan Fitur _"Uangmu Jadi Apa?" (Personal Tax Impact Simulator - V2)_:**
> Kalkulator estimasi pajak pribadi (PPh 21 & PPN) dijalankan **100% di sisi browser (Client-Side)** demi menjaga privasi penghasilan warga sesuai UU PDP. Frontend cukup memanggil `GET /api/v1/receipts?region_code=...` pada `receipt-service` untuk memetakan nominal pajak hasil perhitungan lokal ke item Nota Kas nyata.
