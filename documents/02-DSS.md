# Database Schema Specification (DSS): PANARA

## 1. Ringkasan Arsitektur Data

1. **Presisi Finansial Mutlak:** Seluruh nilai mata uang menggunakan tipe _fixed-point decimal_ `NUMERIC(18,2)` untuk mencegah galat pembulatan _floating-point_. Metrik turunan seperti sisa mengendap dan rasio serapan dihitung otomatis oleh database (`GENERATED ALWAYS AS ... STORED`).
2. **Hierarki Wilayah Standar Kemendagri:** Tabel `regions` menggunakan kode wilayah resmi (`00` = Pusat, 2 digit = Provinsi seperti `32`, 4 digit = Kab/Kota seperti `32.75`) untuk mendukung agregasi hierarki via _prefix matching_.
3. **Anti-Duplikasi Hybrid Ingestion:** Menggunakan _partial unique index_ pada `(region_code, fiscal_year, sp2d_number)` agar data input manual Admin daerah otomatis terekonsiliasi dengan sinkronisasi API pusat tanpa duplikasi.
4. **Isolasi Yurisdiksi & Keamanan Berlapis:**
   - _Trigger_ database memblokir klarifikasi apabila `region_code` Admin tidak sama dengan `region_code` Nota Kas.
   - Kredensial database dipisah antara layanan inti (`PANARA_app_rw`) dan agen AI (`PANARA_ai_ro` yang bersifat _strict read-only_ tanpa akses ke data pengguna maupun log audit).
5. **Immutable Audit Trail:** Tabel `audit_logs` dikunci sebagai _append-only_ (menolak operasi `UPDATE` dan `DELETE`).

---

## 2. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    regions {
        varchar region_code PK
        varchar parent_code FK
        varchar name
        smallint level
        numeric ikk_index
    }

    users {
        uuid id PK
        varchar email UK
        varchar full_name
        varchar auth_provider
        boolean is_verified
        boolean is_banned
    }

    admins {
        uuid id PK
        varchar region_code FK
        varchar email UK
        varchar full_name
        varchar nip
        varchar department_name
        boolean is_active
    }

    ingestion_jobs {
        uuid id PK
        varchar region_code FK
        uuid admin_id FK
        enum source_type
        varchar original_filename
        text gcs_raw_uri
        enum status
        integer total_rows_extracted
    }

    budgets {
        uuid id PK
        varchar region_code FK
        smallint fiscal_year
        enum budget_cycle
        varchar sector_code
        varchar sector_name
        numeric allocated_amount
        numeric spent_amount
        numeric unspent_amount
        numeric absorption_rate
    }

    receipts {
        uuid id PK
        varchar region_code FK
        uuid budget_id FK
        uuid ingestion_job_id FK
        smallint fiscal_year
        enum budget_cycle
        varchar sp2d_number
        varchar rup_code
        varchar title
        varchar vendor_name
        date transaction_date
        numeric total_amount
        enum payment_status
        enum source_type
        enum status
        uuid created_by FK
        uuid verified_by FK
    }

    receipt_items {
        uuid id PK
        uuid receipt_id FK
        varchar kbki_code
        varchar item_name
        jsonb specs_jsonb
        vector specs_embedding
        numeric qty
        varchar unit
        numeric unit_price
        numeric total_price
        numeric benchmark_price
        numeric deviation_pct
        enum flag_status
    }

    news {
        uuid id PK
        varchar region_code FK
        smallint fiscal_year
        uuid author_admin_id FK
        varchar title
        varchar slug UK
        enum status
        timestamptz published_at
    }

    news_receipts {
        uuid news_id PK,FK
        uuid receipt_id PK,FK
    }

    feedbacks {
        uuid id PK
        uuid receipt_id FK
        uuid news_id FK
        uuid user_id FK
        enum category
        text content
        integer upvote_count
        enum status
    }

    feedback_votes {
        uuid feedback_id PK,FK
        uuid user_id PK,FK
        timestamptz created_at
    }

    clarifications {
        uuid id PK
        uuid receipt_id FK
        uuid feedback_id FK
        uuid admin_id FK
        varchar region_code FK
        text statement
        text attachment_url
        boolean is_pii_redacted
        boolean is_verified
    }

    audit_logs {
        uuid id PK
        uuid admin_id FK
        varchar region_code FK
        enum action
        varchar entity_type
        uuid entity_id
        jsonb diff_payload
        inet ip_address
    }

    refresh_tokens {
        uuid id PK
        uuid family_id
        uuid user_id FK
        uuid admin_id FK
        varchar token_hash UK
        uuid replaced_by_id FK
        boolean is_revoked
        varchar revoked_reason
        text user_agent
        inet ip_address
        timestamptz expires_at
    }

    users ||--o{ refresh_tokens : "memiliki_sesi"
    admins ||--o{ refresh_tokens : "memiliki_sesi"
    refresh_tokens ||--o| refresh_tokens : "replaced_by_id"

    regions ||--o{ regions : "parent_code"
    regions ||--o{ admins : "memiliki"
    regions ||--o{ ingestion_jobs : "menginisiasi"
    regions ||--o{ budgets : "mengelola"
    regions ||--o{ receipts : "menerbitkan"
    regions ||--o{ news : "memublikasikan"
    regions ||--o{ clarifications : "yurisdiksi"
    regions ||--o{ audit_logs : "tercatat_pada"

    admins ||--o{ ingestion_jobs : "mengunggah"
    admins ||--o{ receipts : "membuat_verifikasi"
    admins ||--o{ news : "menulis"
    admins ||--o{ clarifications : "menerbitkan"
    admins ||--o{ audit_logs : "pelaku_aksi"

    budgets ||--o{ receipts : "mendanai"
    ingestion_jobs ||--o{ receipts : "menghasilkan"

    receipts ||--|{ receipt_items : "berisi"
    receipts ||--o{ feedbacks : "dikomentari"
    receipts ||--o{ clarifications : "diklarifikasi"
    receipts ||--o{ news_receipts : "ditautkan"

    news ||--o{ feedbacks : "dikomentari"
    news ||--o{ news_receipts : "menautkan"

    users ||--o{ feedbacks : "mengirim"
    users ||--o{ feedback_votes : "memberi_suara"
    feedbacks ||--o{ feedback_votes : "menerima_suara"
    feedbacks ||--o{ clarifications : "ditanggapi"
```

---

## 3. Tipe Data Kustom (PostgreSQL ENUMs)

| Nama ENUM                | Nilai yang Diizinkan                                             | Keterangan Penggunaan                                                    |
| :----------------------- | :--------------------------------------------------------------- | :----------------------------------------------------------------------- |
| `budget_cycle_enum`      | `MURNI`, `PERUBAHAN`                                             | Membedakan APBN/APBD awal tahun dengan APBN-P/APBD-P.                    |
| `payment_status_enum`    | `BELUM_DIBAYAR`, `TERMIN`, `LUNAS`                               | Status pencairan kas pada Nota Kas.                                      |
| `source_type_enum`       | `API_SYNC`, `MANUAL_ENTRY`, `FILE_UPLOAD`                        | Asal sumber data transaksi atau pekerjaan _ingestion_.                   |
| `receipt_status_enum`    | `STAGING`, `PUBLISHED`, `ARCHIVED`                               | Siklus hidup Nota Kas sebelum dan sesudah verifikasi Admin.              |
| `item_flag_status_enum`  | `NORMAL`, `HIGH_DEVIATION`, `CLARIFIED`                          | Status hasil pemeriksaan kewajaran harga satuan (_Price Reality Check_). |
| `ingestion_status_enum`  | `QUEUED`, `PROCESSING`, `WAITING_REVIEW`, `COMPLETED`, `FAILED`  | Status antrean _worker_ ekstraksi dokumen CSV/XLSX/PDF.                  |
| `news_status_enum`       | `DRAFT`, `PUBLISHED`, `ARCHIVED`                                 | Status publikasi berita anggaran daerah/pusat.                           |
| `feedback_category_enum` | `APRESIASI`, `PERTANYAAN`, `LAPORKAN_KEJANGGALAN`                | Klasifikasi masukan warga pada Nota Kas atau Berita.                     |
| `feedback_status_enum`   | `VISIBLE`, `HIDDEN_MODERATION`                                   | Visibilitas komentar warga di portal publik.                             |
| `audit_action_enum`      | `CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE` | Jenis aktivitas perubahan data oleh Admin di tabel `audit_logs`.         |

---

## 4. Spesifikasi Detail Tabel (Satu per Satu)

### Domain A: Master Wilayah & Autentikasi

#### 4.1 Tabel `regions`

Menyimpan master hierarki pemerintahan Indonesia berdasarkan kode wilayah standar Kemendagri beserta faktor pengali kemahalan daerah dari BPS.

| Kolom         | Tipe Data      | Constraint & Key                                                   | Default  | Deskripsi                                                              |
| :------------ | :------------- | :----------------------------------------------------------------- | :------- | :--------------------------------------------------------------------- |
| `region_code` | `VARCHAR(10)`  | **PK**, `NOT NULL`                                                 | -        | Kode wilayah Kemendagri (`00` Pusat, `32` Provinsi, `32.75` Kab/Kota). |
| `parent_code` | `VARCHAR(10)`  | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`) | `NULL`   | Kode wilayah induk (`NULL` khusus untuk Pemerintah Pusat `00`).        |
| `name`        | `VARCHAR(150)` | `NOT NULL`                                                         | -        | Nama resmi entitas pemerintahan (misal: `Pemerintah Kota Bekasi`).     |
| `level`       | `SMALLINT`     | `NOT NULL`, `CHECK (level IN (1, 2, 3))`                           | -        | Tingkat hierarki: `1` (Pusat), `2` (Provinsi), `3` (Kabupaten/Kota).   |
| `ikk_index`   | `NUMERIC(6,4)` | `NOT NULL`, `CHECK (ikk_index > 0)`                                | `1.0000` | Indeks Kemahalan Konstruksi/Wilayah BPS untuk kalibrasi harga satuan.  |
| `created_at`  | `TIMESTAMPTZ`  | `NOT NULL`                                                         | `NOW()`  | Waktu pembuatan record.                                                |
| `updated_at`  | `TIMESTAMPTZ`  | `NOT NULL`                                                         | `NOW()`  | Waktu pembaruan terakhir.                                              |

- **Indeks & Aturan Bisnis:**
  - `idx_regions_parent_code` pada `(parent_code)` dan `idx_regions_level` pada `(level)`.
  - **Check Constraint (`chk_region_hierarchy`):** Memastikan `level = 1` wajib memiliki `parent_code IS NULL`, sedangkan `level > 1` wajib memiliki `parent_code IS NOT NULL`.

---

#### 4.2 Tabel `users`

Menyimpan akun masyarakat umum (_Public Citizen_) yang terautentikasi untuk berpartisipasi dalam diskusi, pelaporan, dan _upvote_.

| Kolom                 | Tipe Data      | Constraint & Key       | Default             | Deskripsi                                                        |
| :-------------------- | :------------- | :--------------------- | :------------------ | :--------------------------------------------------------------- |
| `id`                  | `UUID`         | **PK**, `NOT NULL`     | `gen_random_uuid()` | Identitas unik pengguna warga.                                   |
| `email`               | `VARCHAR(255)` | **UNIQUE**, `NOT NULL` | -                   | Alamat email terverifikasi pengguna.                             |
| `full_name`           | `VARCHAR(150)` | `NOT NULL`             | -                   | Nama tampilan pengguna pada thread diskusi.                      |
| `avatar_url`          | `TEXT`         | -                      | `NULL`              | URL foto profil dari penyedia OAuth.                             |
| `auth_provider`       | `VARCHAR(50)`  | `NOT NULL`             | `'GOOGLE'`          | Penyedia autentikasi (`GOOGLE`, `EMAIL`).                        |
| `provider_subject_id` | `VARCHAR(255)` | -                      | `NULL`              | ID unik pengguna dari penyedia OAuth eksternal.                  |
| `is_verified`         | `BOOLEAN`      | `NOT NULL`             | `FALSE`             | Penanda warga dengan verifikasi identitas tambahan.              |
| `is_banned`           | `BOOLEAN`      | `NOT NULL`             | `FALSE`             | Status pemblokiran akun apabila terdeteksi aktivitas _spam/bot_. |
| `created_at`          | `TIMESTAMPTZ`  | `NOT NULL`             | `NOW()`             | Waktu registrasi akun.                                           |
| `updated_at`          | `TIMESTAMPTZ`  | `NOT NULL`             | `NOW()`             | Waktu pembaruan profil terakhir.                                 |

---

#### 4.3 Tabel `admins`

Menyimpan akun perwakilan instansi pemerintah yang hak akses tulisnya dikunci pada satu kode wilayah (`region_code`).

| Kolom             | Tipe Data      | Constraint & Key                                                               | Default             | Deskripsi                                                           |
| :---------------- | :------------- | :----------------------------------------------------------------------------- | :------------------ | :------------------------------------------------------------------ |
| `id`              | `UUID`         | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik akun Admin pemerintah.                               |
| `region_code`     | `VARCHAR(10)`  | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Yurisdiksi wilayah yang dikelola Admin (contoh: `32.75`).           |
| `email`           | `VARCHAR(255)` | **UNIQUE**, `NOT NULL`                                                         | -                   | Email dinas resmi Admin (misal: `@bekasikota.go.id`).               |
| `password_hash`   | `TEXT`         | `NOT NULL`                                                                     | -                   | Hash kata sandi (Argon2id / bcrypt).                                |
| `full_name`       | `VARCHAR(150)` | `NOT NULL`                                                                     | -                   | Nama lengkap pejabat/operator pengelola.                            |
| `nip`             | `VARCHAR(30)`  | -                                                                              | `NULL`              | Nomor Induk Pegawai untuk validasi internal instansi.               |
| `department_name` | `VARCHAR(150)` | -                                                                              | `NULL`              | Nama OPD/Unit kerja (contoh: `BPKAD Kota Bekasi`).                  |
| `is_active`       | `BOOLEAN`      | `NOT NULL`                                                                     | `TRUE`              | Status aktif akun (dapat dinonaktifkan instan saat mutasi pejabat). |
| `last_login_at`   | `TIMESTAMPTZ`  | -                                                                              | `NULL`              | Waktu masuk terakhir ke dashboard Admin.                            |
| `created_at`      | `TIMESTAMPTZ`  | `NOT NULL`                                                                     | `NOW()`             | Waktu pembuatan akun Admin.                                         |
| `updated_at`      | `TIMESTAMPTZ`  | `NOT NULL`                                                                     | `NOW()`             | Waktu pembaruan akun terakhir.                                      |

- **Indeks & Aturan Bisnis:**
  - `idx_admins_region_code` pada `(region_code)` untuk memfilter daftar Admin per instansi.

---

### Domain B: Anggaran Makro, Ingestion Pipeline, & Nota Kas

#### 4.4 Tabel `ingestion_jobs`

Melacak status pemrosesan asinkron untuk unggahan file massal (CSV, XLSX, PDF) maupun sinkronisasi API eksternal.

| Kolom                  | Tipe Data               | Constraint & Key                                                               | Default             | Deskripsi                                                                                                   |
| :--------------------- | :---------------------- | :----------------------------------------------------------------------------- | :------------------ | :---------------------------------------------------------------------------------------------------------- |
| `id`                   | `UUID`                  | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik pekerjaan _ingestion_.                                                                       |
| `region_code`          | `VARCHAR(10)`           | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Wilayah pemilik dataset yang sedang diproses.                                                               |
| `admin_id`             | `UUID`                  | **FK** $\rightarrow$ `admins(id)` (`ON DELETE SET NULL`)                       | `NULL`              | Admin pengunggah file (`NULL` jika dipicu otomatis oleh _cron API sync_).                                   |
| `source_type`          | `source_type_enum`      | `NOT NULL`                                                                     | -                   | Sumber data (`API_SYNC`, `MANUAL_ENTRY`, `FILE_UPLOAD`).                                                    |
| `original_filename`    | `VARCHAR(255)`          | -                                                                              | `NULL`              | Nama asli berkas yang diunggah Admin.                                                                       |
| `gcs_raw_uri`          | `TEXT`                  | -                                                                              | `NULL`              | Path berkas mentah di _bucket_ privat `PANARA-raw-staging`.                                                 |
| `status`               | `ingestion_status_enum` | `NOT NULL`                                                                     | `'STAGING'`         | Status pemrosesan saat ini (`STAGING` hingga , `APPROVED` / `REJECTED`, `PROCESSING`, `SYNCED` / `FAILED`). |
| `total_rows_extracted` | `INTEGER`               | -                                                                              | `0`                 | Jumlah transaksi Nota Kas yang berhasil diekstrak ke _staging_.                                             |
| `error_message`        | `TEXT`                  | -                                                                              | `NULL`              | Detail pesan galat apabila ekstraksi gagal.                                                                 |
| `created_at`           | `TIMESTAMPTZ`           | `NOT NULL`                                                                     | `NOW()`             | Waktu pekerjaan dimasukkan ke antrean Pub/Sub.                                                              |
| `completed_at`         | `TIMESTAMPTZ`           | -                                                                              | `NULL`              | Waktu selesainya pemrosesan oleh _worker_.                                                                  |

- **Indeks & Aturan Bisnis:**
  - `idx_ingestion_jobs_region_status` pada `(region_code, status)` untuk menampilkan antrean unggahan di dashboard Admin.

---

#### 4.5 Tabel `budgets`

Menyimpan data agregat pagu anggaran (**Dana Disalurkan**) dan realisasi belanja (**Dana Dibelanjakan**) per sektor dan tahun anggaran.

| Kolom              | Tipe Data           | Constraint & Key                                                               | Default             | Deskripsi                                                           |
| :----------------- | :------------------ | :----------------------------------------------------------------------------- | :------------------ | :------------------------------------------------------------------ |
| `id`               | `UUID`              | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik pos anggaran makro.                                  |
| `region_code`      | `VARCHAR(10)`       | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Kode wilayah pemilik anggaran.                                      |
| `fiscal_year`      | `SMALLINT`          | `NOT NULL`, `CHECK (2000..2100)`                                               | -                   | Tahun anggaran (misal: `2026`).                                     |
| `budget_cycle`     | `budget_cycle_enum` | `NOT NULL`                                                                     | `'MURNI'`           | Siklus anggaran (`MURNI` atau `PERUBAHAN`).                         |
| `sector_code`      | `VARCHAR(30)`       | `NOT NULL`                                                                     | -                   | Kode urusan/fungsi pemerintahan (misal: `1.02` Kesehatan).          |
| `sector_name`      | `VARCHAR(150)`      | `NOT NULL`                                                                     | -                   | Nama sektor/urusan (misal: `Urusan Pemerintahan Bidang Kesehatan`). |
| `allocated_amount` | `NUMERIC(18,2)`     | `NOT NULL`, `CHECK (>= 0)`                                                     | `0.00`              | Total dana yang dialokasikan/disalurkan (Rupiah).                   |
| `spent_amount`     | `NUMERIC(18,2)`     | `NOT NULL`, `CHECK (>= 0)`                                                     | `0.00`              | Total dana yang telah dibelanjakan (Rupiah).                        |
| `unspent_amount`   | `NUMERIC(18,2)`     | `GENERATED ALWAYS AS ... STORED`                                               | Otomatis            | Sisa mengendap: `allocated_amount - spent_amount`.                  |
| `absorption_rate`  | `NUMERIC(6,2)`      | `GENERATED ALWAYS AS ... STORED`                                               | Otomatis            | Rasio serapan (%): `(spent_amount / allocated_amount) * 100`.       |
| `created_at`       | `TIMESTAMPTZ`       | `NOT NULL`                                                                     | `NOW()`             | Waktu pembuatan record.                                             |
| `updated_at`       | `TIMESTAMPTZ`       | `NOT NULL`                                                                     | `NOW()`             | Waktu pembaruan terakhir.                                           |

- **Indeks & Aturan Bisnis:**
  - **Composite Unique Constraint (`uq_budgets_scope`):** `(region_code, fiscal_year, budget_cycle, sector_code)` menjamin tidak ada duplikasi sektor dalam satu tahun dan siklus anggaran yang sama.
  - `idx_budgets_region_year` pada `(region_code, fiscal_year, budget_cycle)`.

---

#### 4.6 Tabel `receipts`

Tabel inti **Nota Kas (_Digital Public Receipt_)** yang merepresentasikan satu transaksi pencairan/belanja pemerintah beserta metadata vendor dan status verifikasinya.

| Kolom              | Tipe Data             | Constraint & Key                                                               | Default             | Deskripsi                                                                                 |
| :----------------- | :-------------------- | :----------------------------------------------------------------------------- | :------------------ | :---------------------------------------------------------------------------------------- |
| `id`               | `UUID`                | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik Nota Kas.                                                                  |
| `region_code`      | `VARCHAR(10)`         | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Wilayah pelaksana belanja.                                                                |
| `budget_id`        | `UUID`                | **FK** $\rightarrow$ `budgets(id)` (`ON DELETE SET NULL`)                      | `NULL`              | Relasi ke pos anggaran makro terkait.                                                     |
| `ingestion_job_id` | `UUID`                | **FK** $\rightarrow$ `ingestion_jobs(id)` (`ON DELETE SET NULL`)               | `NULL`              | Relasi ke _job_ unggahan jika berasal dari berkas massal.                                 |
| `fiscal_year`      | `SMALLINT`            | `NOT NULL`, `CHECK (2000..2100)`                                               | -                   | Tahun anggaran transaksi.                                                                 |
| `budget_cycle`     | `budget_cycle_enum`   | `NOT NULL`                                                                     | `'MURNI'`           | Siklus anggaran (`MURNI` atau `PERUBAHAN`).                                               |
| `sp2d_number`      | `VARCHAR(100)`        | -                                                                              | `NULL`              | Nomor Surat Perintah Pencairan Dana (kunci utama rekonsiliasi data).                      |
| `rup_code`         | `VARCHAR(50)`         | -                                                                              | `NULL`              | Kode Rencana Umum Pengadaan (SIRUP LKPP).                                                 |
| `opd_name`         | `VARCHAR(200)`        | -                                                                              | `NULL`              | Nama Dinas/Kementerian pelaksana (misal: `Dinas Kesehatan Kota Bekasi`).                  |
| `title`            | `VARCHAR(255)`        | `NOT NULL`                                                                     | -                   | Judul paket pekerjaan atau kegiatan belanja.                                              |
| `vendor_name`      | `VARCHAR(200)`        | `NOT NULL`                                                                     | -                   | Nama badan usaha/rekanan penyedia barang/jasa.                                            |
| `vendor_npwp_hash` | `VARCHAR(64)`         | -                                                                              | `NULL`              | Hash SHA-256 NPWP vendor untuk deteksi pola pemecahan paket tanpa mengekspos NPWP mentah. |
| `transaction_date` | `DATE`                | `NOT NULL`                                                                     | -                   | Tanggal realisasi pembayaran/pencairan kas.                                               |
| `total_amount`     | `NUMERIC(18,2)`       | `NOT NULL`, `CHECK (>= 0)`                                                     | -                   | Nilai total transaksi Nota Kas (Rupiah).                                                  |
| `payment_status`   | `payment_status_enum` | `NOT NULL`                                                                     | `'LUNAS'`           | Status pembayaran (`BELUM_DIBAYAR`, `TERMIN`, `LUNAS`).                                   |
| `source_type`      | `source_type_enum`    | `NOT NULL`                                                                     | -                   | Sumber data (`API_SYNC`, `MANUAL_ENTRY`, `FILE_UPLOAD`).                                  |
| `status`           | `receipt_status_enum` | `NOT NULL`                                                                     | `'STAGING'`         | Status publikasi (`STAGING` menunggu konfirmasi Admin, `PUBLISHED` tayang publik).        |
| `created_by`       | `UUID`                | **FK** $\rightarrow$ `admins(id)` (`ON DELETE SET NULL`)                       | `NULL`              | Admin yang membuat data manual/unggah.                                                    |
| `verified_by`      | `UUID`                | **FK** $\rightarrow$ `admins(id)` (`ON DELETE SET NULL`)                       | `NULL`              | Admin yang menyetujui publikasi dari _staging_.                                           |
| `verified_at`      | `TIMESTAMPTZ`         | -                                                                              | `NULL`              | Waktu publikasi resmi ke portal publik.                                                   |
| `created_at`       | `TIMESTAMPTZ`         | `NOT NULL`                                                                     | `NOW()`             | Waktu pembuatan record.                                                                   |
| `updated_at`       | `TIMESTAMPTZ`         | `NOT NULL`                                                                     | `NOW()`             | Waktu pembaruan terakhir.                                                                 |

- **Indeks & Aturan Bisnis:**
  - **Partial Unique Index (`uq_receipts_idempotency_sp2d`):** `(region_code, fiscal_year, sp2d_number)` dengan syarat `WHERE sp2d_number IS NOT NULL AND status != 'ARCHIVED'`. Mencegah duplikasi saat _API sync_ berjalan di atas data input manual.
  - `idx_receipts_region_year_status` pada `(region_code, fiscal_year, status)`.
  - `idx_receipts_transaction_date` pada `(transaction_date DESC)`.
  - `idx_receipts_vendor_hash` pada `(vendor_npwp_hash)`.

---

#### 4.7 Tabel `receipt_items`

Menyimpan rincian barang/jasa (_line-items_) di dalam setiap Nota Kas beserta hasil analisis kewajaran harga berbasis zona (_Zone-Adjusted Price Reality Check_).

| Kolom              | Tipe Data               | Constraint & Key                                                      | Default             | Deskripsi                                                                         |
| :----------------- | :---------------------- | :-------------------------------------------------------------------- | :------------------ | :-------------------------------------------------------------------------------- |
| `id`               | `UUID`                  | **PK**, `NOT NULL`                                                    | `gen_random_uuid()` | Identitas unik item belanja.                                                      |
| `receipt_id`       | `UUID`                  | **FK** $\rightarrow$ `receipts(id)` (`ON DELETE CASCADE`), `NOT NULL` | -                   | Referensi ke header Nota Kas induk.                                               |
| `kbki_code`        | `VARCHAR(30)`           | -                                                                     | `NULL`              | Kode Klasifikasi Baku Komoditas Indonesia / e-Katalog LKPP.                       |
| `item_name`        | `VARCHAR(255)`          | `NOT NULL`                                                            | -                   | Nama spesifik barang atau jasa yang dibeli.                                       |
| `specs_jsonb`      | `JSONB`                 | `NOT NULL`                                                            | `'{}'`              | Atribut spesifikasi teknis dinamis (misal: `{"ram": "16GB", "processor": "i7"}`). |
| `specs_embedding`  | `VECTOR(1536)`          | -                                                                     | `NULL`              | Vektor semantik spesifikasi untuk pencocokan kemiripan barang sepadan.            |
| `qty`              | `NUMERIC(14,4)`         | `NOT NULL`, `CHECK (qty > 0)`                                         | -                   | Kuantitas barang/jasa yang dibeli.                                                |
| `unit`             | `VARCHAR(50)`           | `NOT NULL`                                                            | -                   | Satuan ukur (misal: `Unit`, `Paket`, `Meter`, `Rim`).                             |
| `unit_price`       | `NUMERIC(18,2)`         | `NOT NULL`, `CHECK (>= 0)`                                            | -                   | Harga satuan realisasi (Rupiah).                                                  |
| `total_price`      | `NUMERIC(18,2)`         | `GENERATED ALWAYS AS ... STORED`                                      | Otomatis            | Total harga item: `ROUND(qty * unit_price, 2)`.                                   |
| `benchmark_price`  | `NUMERIC(18,2)`         | -                                                                     | `NULL`              | Harga referensi terkalibrasi zona: `Median Nasional * ikk_index`.                 |
| `deviation_pct`    | `NUMERIC(8,2)`          | -                                                                     | `NULL`              | Persentase selisih harga terhadap `benchmark_price`.                              |
| `similarity_score` | `NUMERIC(5,4)`          | -                                                                     | `NULL`              | Skor kemiripan kosinus (`0.0000` - `1.0000`) dengan kelompok pembanding.          |
| `flag_status`      | `item_flag_status_enum` | `NOT NULL`                                                            | `'NORMAL'`          | Status kewajaran (`NORMAL`, `HIGH_DEVIATION` jika $> 25\%$, `CLARIFIED`).         |
| `created_at`       | `TIMESTAMPTZ`           | `NOT NULL`                                                            | `NOW()`             | Waktu pembuatan record.                                                           |
| `updated_at`       | `TIMESTAMPTZ`           | `NOT NULL`                                                            | `NOW()`             | Waktu pembaruan terakhir.                                                         |

- **Indeks & Aturan Bisnis:**
  - `idx_receipt_items_receipt_id` pada `(receipt_id)` dan `idx_receipt_items_kbki_code` pada `(kbki_code)`.
  - **Partial Index (`idx_receipt_items_flag_status`):** `(flag_status) WHERE flag_status = 'HIGH_DEVIATION'` untuk mempercepat antrean audit Admin.
  - **GIN Index (`idx_receipt_items_specs_gin`):** Menggunakan `jsonb_path_ops` pada `specs_jsonb`.
  - **HNSW Index (`idx_receipt_items_embedding_hnsw`):** Menggunakan `vector_cosine_ops` pada `specs_embedding` untuk pencarian kemiripan spesifikasi berkecepatan tinggi.

---

### Domain C: Civic News, Partisipasi Warga, & Klarifikasi Resmi

#### 4.8 Tabel `news`

Menyimpan artikel berita, pengumuman realisasi proyek, dan rilis transparansi resmi yang diterbitkan oleh Admin Pusat atau Daerah.

| Kolom             | Tipe Data          | Constraint & Key                                                               | Default             | Deskripsi                                                    |
| :---------------- | :----------------- | :----------------------------------------------------------------------------- | :------------------ | :----------------------------------------------------------- |
| `id`              | `UUID`             | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik berita anggaran.                              |
| `region_code`     | `VARCHAR(10)`      | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Wilayah penerbit berita.                                     |
| `fiscal_year`     | `SMALLINT`         | `NOT NULL`, `CHECK (2000..2100)`                                               | -                   | Tahun anggaran yang dibahas dalam berita.                    |
| `author_admin_id` | `UUID`             | **FK** $\rightarrow$ `admins(id)` (`ON DELETE RESTRICT`), `NOT NULL`           | -                   | Admin penulis berita.                                        |
| `title`           | `VARCHAR(255)`     | `NOT NULL`                                                                     | -                   | Judul berita anggaran.                                       |
| `slug`            | `VARCHAR(280)`     | **UNIQUE**, `NOT NULL`                                                         | -                   | URL-friendly slug untuk SEO dan tautan publik.               |
| `summary`         | `TEXT`             | `NOT NULL`                                                                     | -                   | Ringkasan singkat berita untuk kartu pratinjau.              |
| `content`         | `TEXT`             | `NOT NULL`                                                                     | -                   | Isi lengkap artikel dalam format Markdown/HTML ter-sanitasi. |
| `cover_image_url` | `TEXT`             | -                                                                              | `NULL`              | URL gambar sampul berita di Cloud Storage.                   |
| `status`          | `news_status_enum` | `NOT NULL`                                                                     | `'DRAFT'`           | Status publikasi (`DRAFT`, `PUBLISHED`, `ARCHIVED`).         |
| `published_at`    | `TIMESTAMPTZ`      | -                                                                              | `NULL`              | Waktu penayangan berita ke publik.                           |
| `created_at`      | `TIMESTAMPTZ`      | `NOT NULL`                                                                     | `NOW()`             | Waktu pembuatan draf.                                        |
| `updated_at`      | `TIMESTAMPTZ`      | `NOT NULL`                                                                     | `NOW()`             | Waktu pembaruan terakhir.                                    |

- **Indeks & Aturan Bisnis:**
  - **Partial Index (`idx_news_region_published`):** `(region_code, published_at DESC) WHERE status = 'PUBLISHED'`.

---

#### 4.9 Tabel `news_receipts`

Tabel penghubung (_junction table_) relasi _many-to-many_ yang menautkan artikel `news` dengan satu atau lebih `receipts` terkait.

| Kolom        | Tipe Data | Constraint & Key                                                              | Default | Deskripsi                      |
| :----------- | :-------- | :---------------------------------------------------------------------------- | :------ | :----------------------------- |
| `news_id`    | `UUID`    | **PK**, **FK** $\rightarrow$ `news(id)` (`ON DELETE CASCADE`), `NOT NULL`     | -       | Referensi ke artikel berita.   |
| `receipt_id` | `UUID`    | **PK**, **FK** $\rightarrow$ `receipts(id)` (`ON DELETE CASCADE`), `NOT NULL` | -       | Referensi ke Nota Kas terkait. |

---

#### 4.10 Tabel `feedbacks`

Menyimpan masukan, pertanyaan, dan laporan kejanggalan warga pada halaman Nota Kas maupun Berita Anggaran.

| Kolom          | Tipe Data                | Constraint & Key                                                    | Default             | Deskripsi                                                           |
| :------------- | :----------------------- | :------------------------------------------------------------------ | :------------------ | :------------------------------------------------------------------ |
| `id`           | `UUID`                   | **PK**, `NOT NULL`                                                  | `gen_random_uuid()` | Identitas unik masukan warga.                                       |
| `receipt_id`   | `UUID`                   | **FK** $\rightarrow$ `receipts(id)` (`ON DELETE CASCADE`)           | `NULL`              | Diisi apabila _feedback_ ditujukan pada Nota Kas.                   |
| `news_id`      | `UUID`                   | **FK** $\rightarrow$ `news(id)` (`ON DELETE CASCADE`)               | `NULL`              | Diisi apabila _feedback_ ditujukan pada Berita Anggaran.            |
| `user_id`      | `UUID`                   | **FK** $\rightarrow$ `users(id)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Warga pengirim masukan.                                             |
| `category`     | `feedback_category_enum` | `NOT NULL`                                                          | -                   | Label kategori (`APRESIASI`, `PERTANYAAN`, `LAPORKAN_KEJANGGALAN`). |
| `content`      | `TEXT`                   | `NOT NULL`, `CHECK (length 5..2000)`                                | -                   | Isi pesan/pertanyaan/laporan warga.                                 |
| `upvote_count` | `INTEGER`                | `NOT NULL`, `CHECK (>= 0)`                                          | `0`                 | Jumlah dukungan suara (diperbarui otomatis via _trigger_).          |
| `status`       | `feedback_status_enum`   | `NOT NULL`                                                          | `'VISIBLE'`         | Status moderasi (`VISIBLE` atau `HIDDEN_MODERATION`).               |
| `created_at`   | `TIMESTAMPTZ`            | `NOT NULL`                                                          | `NOW()`             | Waktu pengiriman masukan.                                           |
| `updated_at`   | `TIMESTAMPTZ`            | `NOT NULL`                                                          | `NOW()`             | Waktu pembaruan terakhir.                                           |

- **Indeks & Aturan Bisnis:**
  - **Exclusive Arc Check (`chk_feedback_target`):** Memastikan setiap baris wajib tertaut ke salah satu target saja (`receipt_id IS NOT NULL` XOR `news_id IS NOT NULL`).
  - `idx_feedbacks_receipt_upvotes` pada `(receipt_id, upvote_count DESC, created_at DESC) WHERE receipt_id IS NOT NULL AND status = 'VISIBLE'`.
  - `idx_feedbacks_news_upvotes` pada `(news_id, upvote_count DESC, created_at DESC) WHERE news_id IS NOT NULL AND status = 'VISIBLE'`.

---

#### 4.11 Tabel `feedback_votes`

Mencatat hubungan suara unik antara warga dan _feedback_ untuk mencegah manipulasi _upvote_ berulang oleh akun yang sama.

| Kolom         | Tipe Data     | Constraint & Key                                                               | Default | Deskripsi                              |
| :------------ | :------------ | :----------------------------------------------------------------------------- | :------ | :------------------------------------- |
| `feedback_id` | `UUID`        | **PK**, **FK** $\rightarrow$ `feedbacks(id)` (`ON DELETE CASCADE`), `NOT NULL` | -       | Referensi ke _feedback_ yang didukung. |
| `user_id`     | `UUID`        | **PK**, **FK** $\rightarrow$ `users(id)` (`ON DELETE CASCADE`), `NOT NULL`     | -       | Referensi ke warga pemberi suara.      |
| `created_at`  | `TIMESTAMPTZ` | `NOT NULL`                                                                     | `NOW()` | Waktu pemberian suara.                 |

- **Indeks & Aturan Bisnis:**
  - Composite Primary Key `(feedback_id, user_id)` membatasi secara mutlak 1 akun = 1 suara per _feedback_.
  - Terhubung dengan _trigger_ `trg_sync_feedback_upvote_count` yang otomatis menambah/mengurangi `feedbacks.upvote_count`.

---

#### 4.12 Tabel `clarifications`

Menyimpan penjelasan resmi pemerintah yang disematkan (_pinned_) pada Nota Kas yang memiliki deviasi harga tinggi atau laporan warga.

| Kolom             | Tipe Data     | Constraint & Key                                                               | Default             | Deskripsi                                                                               |
| :---------------- | :------------ | :----------------------------------------------------------------------------- | :------------------ | :-------------------------------------------------------------------------------------- |
| `id`              | `UUID`        | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik klarifikasi resmi.                                                       |
| `receipt_id`      | `UUID`        | **FK** $\rightarrow$ `receipts(id)` (`ON DELETE CASCADE`), `NOT NULL`          | -                   | Nota Kas yang sedang diklarifikasi.                                                     |
| `feedback_id`     | `UUID`        | **FK** $\rightarrow$ `feedbacks(id)` (`ON DELETE SET NULL`)                    | `NULL`              | Opsional: merujuk komentar warga spesifik yang dijawab.                                 |
| `admin_id`        | `UUID`        | **FK** $\rightarrow$ `admins(id)` (`ON DELETE RESTRICT`), `NOT NULL`           | -                   | Admin pemerintah penerbit klarifikasi.                                                  |
| `region_code`     | `VARCHAR(10)` | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Kode wilayah instansi penerbit klarifikasi.                                             |
| `statement`       | `TEXT`        | `NOT NULL`, `CHECK (length >= 10)`                                             | -                   | Pernyataan resmi penjelasan anggaran/spesifikasi harga.                                 |
| `attachment_url`  | `TEXT`        | -                                                                              | `NULL`              | Tautan dokumen bukti di _bucket_ publik `PANARA-public-evidence`.                       |
| `is_pii_redacted` | `BOOLEAN`     | `NOT NULL`                                                                     | `FALSE`             | Penanda bahwa lampiran telah lolos pemindaian penyamaran NIK/rekening pribadi (UU PDP). |
| `is_verified`     | `BOOLEAN`     | `NOT NULL`                                                                     | `TRUE`              | Status lencana **"Klarifikasi Resmi Pemerintah Terverifikasi"**.                        |
| `created_at`      | `TIMESTAMPTZ` | `NOT NULL`                                                                     | `NOW()`             | Waktu penerbitan klarifikasi.                                                           |
| `updated_at`      | `TIMESTAMPTZ` | `NOT NULL`                                                                     | `NOW()`             | Waktu pembaruan terakhir.                                                               |

- **Indeks & Aturan Bisnis:**
  - `idx_clarifications_receipt_id` pada `(receipt_id, created_at DESC)`.
  - **Trigger Isolasi Yurisdiksi (`trg_enforce_clarification_jurisdiction`):** Memverifikasi bahwa `clarifications.region_code == admins.region_code == receipts.region_code` sebelum data disimpan.

---

### Domain D: Audit Keamanan & Analitik Makro

#### 4.13 Tabel `audit_logs`

Mencatat seluruh rekam jejak aktivitas mutasi data yang dilakukan oleh Admin pemerintah secara permanen (_immutable_).

| Kolom          | Tipe Data           | Constraint & Key                                                               | Default             | Deskripsi                                                                      |
| :------------- | :------------------ | :----------------------------------------------------------------------------- | :------------------ | :----------------------------------------------------------------------------- |
| `id`           | `UUID`              | **PK**, `NOT NULL`                                                             | `gen_random_uuid()` | Identitas unik entri log audit.                                                |
| `admin_id`     | `UUID`              | **FK** $\rightarrow$ `admins(id)` (`ON DELETE RESTRICT`), `NOT NULL`           | -                   | Admin yang melakukan perubahan data.                                           |
| `region_code`  | `VARCHAR(10)`       | **FK** $\rightarrow$ `regions(region_code)` (`ON DELETE RESTRICT`), `NOT NULL` | -                   | Wilayah terdampak perubahan.                                                   |
| `action`       | `audit_action_enum` | `NOT NULL`                                                                     | -                   | Jenis aksi (`CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE`). |
| `entity_type`  | `VARCHAR(50)`       | `NOT NULL`                                                                     | -                   | Nama entitas target (`RECEIPT`, `BUDGET`, `CLARIFICATION`, `NEWS`).            |
| `entity_id`    | `UUID`              | `NOT NULL`                                                                     | -                   | ID baris entitas yang diubah.                                                  |
| `diff_payload` | `JSONB`             | `NOT NULL`                                                                     | -                   | Rekaman perubahan nilai `{"before": {...}, "after": {...}}`.                   |
| `ip_address`   | `INET`              | -                                                                              | `NULL`              | Alamat IP sumber permintaan Admin.                                             |
| `user_agent`   | `TEXT`              | -                                                                              | `NULL`              | Informasi peramban/klien API Admin.                                            |
| `created_at`   | `TIMESTAMPTZ`       | `NOT NULL`                                                                     | `NOW()`             | Stempel waktu peristiwa (tidak dapat diubah).                                  |

- **Indeks & Aturan Bisnis:**
  - `idx_audit_logs_entity` pada `(entity_type, entity_id, created_at DESC)` dan `idx_audit_logs_region_time` pada `(region_code, created_at DESC)`.
  - **Trigger Immutability (`trg_immutable_audit_logs`):** Memblokir seluruh perintah `UPDATE` dan `DELETE` pada level database, melengkapi pencabutan hak akses (`REVOKE UPDATE, DELETE`) dari peran aplikasi.

---

#### 4.14 Materialized View `mv_macro_budget_summary`

Tampilan terwujud (_Materialized View_) yang menggabungkan tabel `regions`, `budgets`, `receipts`, dan `receipt_items` untuk menyajikan data agregat Peta Sebaran Indonesia (_Choropleth Map_) dan _Sankey Diagram_ dalam hitungan milidetik.

| Kolom Output                  | Tipe Data           | Sumber / Rumus Agregasi                 | Deskripsi                                                                |
| :---------------------------- | :------------------ | :-------------------------------------- | :----------------------------------------------------------------------- |
| `region_code`                 | `VARCHAR(10)`       | `regions.region_code`                   | Kode wilayah Kemendagri.                                                 |
| `parent_code`                 | `VARCHAR(10)`       | `regions.parent_code`                   | Kode wilayah induk untuk menggambar aliran _Sankey Diagram_.             |
| `region_name`                 | `VARCHAR(150)`      | `regions.name`                          | Nama wilayah.                                                            |
| `region_level`                | `SMALLINT`          | `regions.level`                         | Tingkat wilayah (`1` Pusat, `2` Provinsi, `3` Kab/Kota).                 |
| `fiscal_year`                 | `SMALLINT`          | `budgets.fiscal_year`                   | Tahun anggaran.                                                          |
| `budget_cycle`                | `budget_cycle_enum` | `budgets.budget_cycle`                  | Siklus anggaran (`MURNI` / `PERUBAHAN`).                                 |
| `total_allocated`             | `NUMERIC(18,2)`     | `SUM(budgets.allocated_amount)`         | Total pagu anggaran disalurkan pada wilayah & tahun tersebut.            |
| `total_spent`                 | `NUMERIC(18,2)`     | `SUM(budgets.spent_amount)`             | Total realisasi belanja pada wilayah & tahun tersebut.                   |
| `total_unspent`               | `NUMERIC(18,2)`     | `SUM(budgets.unspent_amount)`           | Total dana mengendap.                                                    |
| `overall_absorption_rate`     | `NUMERIC(6,2)`      | `(total_spent / total_allocated) * 100` | Persentase serapan anggaran keseluruhan wilayah.                         |
| `total_published_receipts`    | `BIGINT`            | `COUNT(DISTINCT receipts.id)`           | Jumlah Nota Kas berstatus `PUBLISHED`.                                   |
| `unclarified_anomalies_count` | `BIGINT`            | `COUNT(DISTINCT receipt_items.id)`      | Jumlah item belanja berstatus `HIGH_DEVIATION` yang belum diklarifikasi. |

- **Indeks & Strategi Pembaruan:**
  - **Unique Index (`uq_mv_macro_budget_summary`):** `(region_code, fiscal_year, budget_cycle)` memungkinkan eksekusi `REFRESH MATERIALIZED VIEW CONCURRENTLY mv_macro_budget_summary` tanpa mengunci akses baca publik.

#### 4.15 Tabel `refresh_tokens`

Menyimpan hash _refresh token_ untuk manajemen sesi jangka panjang, rotasi token (_Refresh Token Rotation_), deteksi pencurian sesi (_reuse detection_), serta pencabutan akses instan lintas perangkat untuk warga maupun Admin pemerintah.

| Kolom            | Tipe Data      | Constraint & Key                                                 | Default             | Deskripsi                                                                             |
| :--------------- | :------------- | :--------------------------------------------------------------- | :------------------ | :------------------------------------------------------------------------------------ |
| `id`             | `UUID`         | **PK**, `NOT NULL`                                               | `gen_random_uuid()` | Identitas unik record _refresh token_.                                                |
| `family_id`      | `UUID`         | `NOT NULL`                                                       | -                   | Mengelompokkan rantai rotasi token dalam satu sesi login untuk deteksi _token reuse_. |
| `user_id`        | `UUID`         | **FK** $\rightarrow$ `users(id)` (`ON DELETE CASCADE`)           | `NULL`              | Diisi apabila pemilik sesi adalah masyarakat umum (_Public Citizen_).                 |
| `admin_id`       | `UUID`         | **FK** $\rightarrow$ `admins(id)` (`ON DELETE CASCADE`)          | `NULL`              | Diisi apabila pemilik sesi adalah Admin pemerintah.                                   |
| `token_hash`     | `VARCHAR(64)`  | **UNIQUE**, `NOT NULL`                                           | -                   | Hash `SHA-256` dari string _refresh token_ asli (token mentah tidak disimpan di DB).  |
| `replaced_by_id` | `UUID`         | **FK** $\rightarrow$ `refresh_tokens(id)` (`ON DELETE SET NULL`) | `NULL`              | Merujuk ke ID token pengganti saat proses rotasi token berhasil.                      |
| `is_revoked`     | `BOOLEAN`      | `NOT NULL`                                                       | `FALSE`             | Penanda apakah token sudah tidak berlaku (dicabut atau sudah dirotasi).               |
| `revoked_reason` | `VARCHAR(100)` | -                                                                | `NULL`              | Alasan pencabutan sesi (`LOGOUT`, `ROTATED`, `REUSE_DETECTED`, `ADMIN_DEACTIVATED`).  |
| `user_agent`     | `TEXT`         | -                                                                | `NULL`              | Informasi peramban/perangkat klien untuk daftar perangkat aktif.                      |
| `ip_address`     | `INET`         | -                                                                | `NULL`              | Alamat IP klien saat token diterbitkan atau dirotasi.                                 |
| `expires_at`     | `TIMESTAMPTZ`  | `NOT NULL`                                                       | -                   | Batas waktu kedaluwarsa _refresh token_.                                              |
| `created_at`     | `TIMESTAMPTZ`  | `NOT NULL`                                                       | `NOW()`             | Stempel waktu penerbitan token.                                                       |

- **Indeks & Aturan Bisnis:**
  - **Exclusive Arc Check (`chk_refresh_token_owner`):** Memastikan setiap baris token wajib dimiliki oleh salah satu aktor saja (`user_id IS NOT NULL` XOR `admin_id IS NOT NULL`).
  - `idx_refresh_tokens_family_id` pada `(family_id)` untuk memblokir seluruh rantai sesi dalam satu klik jika terdeteksi pemakaian ulang token lama (_reuse attack_).
  - **Partial Indexes:** `idx_refresh_tokens_user_active` pada `(user_id, expires_at) WHERE user_id IS NOT NULL AND is_revoked = FALSE` dan `idx_refresh_tokens_admin_active` pada `(admin_id, expires_at) WHERE admin_id IS NOT NULL AND is_revoked = FALSE`.
  - **Keamanan AI Role:** Hak akses tabel `refresh_tokens` dicabut sepenuhnya (`REVOKE ALL`) dari peran `PANARA_ai_ro`.

---

## 5. Matriks Otomasi & Hak Akses Database

### 5.1 Daftar Database Triggers

| Nama Trigger                             | Tabel Target     | Waktu Eksekusi            | Fungsi Utama                                                                                                    |
| :--------------------------------------- | :--------------- | :------------------------ | :-------------------------------------------------------------------------------------------------------------- |
| `trg_sync_feedback_upvote_count`         | `feedback_votes` | `AFTER INSERT OR DELETE`  | Menambah atau mengurangi `feedbacks.upvote_count` secara atomik setiap kali warga menekan/membatalkan _upvote_. |
| `trg_enforce_clarification_jurisdiction` | `clarifications` | `BEFORE INSERT OR UPDATE` | Mencegah Admin wilayah A menerbitkan atau mengubah klarifikasi pada Nota Kas milik wilayah B.                   |
| `trg_immutable_audit_logs`               | `audit_logs`     | `BEFORE UPDATE OR DELETE` | Menjamin jejak audit tidak dapat dimanipulasi atau dihapus oleh siapa pun melalui koneksi aplikasi.             |

### 5.2 Pemisahan Hak Akses Peran (_Database Roles_)

| Objek Database                                                                               | `PANARA_app_rw` (Core Backend Golang)  | `PANARA_ai_ro` (AI Forensic Auditor Agent) |
| :------------------------------------------------------------------------------------------- | :------------------------------------- | :----------------------------------------- |
| `regions`, `budgets`, `receipts`, `receipt_items`, `news`, `news_receipts`, `clarifications` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT` (_Read-Only_)                     |
| `mv_macro_budget_summary`                                                                    | `SELECT`                               | `SELECT` (_Read-Only_)                     |
| `feedbacks`                                                                                  | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | `SELECT` terbatas (tanpa kolom `user_id`)  |
| `users`, `admins`, `ingestion_jobs`, `feedback_votes`                                        | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | **Dilarang (`NO ACCESS`)**                 |
| `audit_logs`                                                                                 | `SELECT`, `INSERT` (_Append-Only_)     | **Dilarang (`NO ACCESS`)**                 |
