# Product Requirements Document (PRD): PANARA - Pantau Negara

## 1. Latar Belakang, Pernyataan Masalah, & Tujuan Produk

### 1.1 Masalah yang Diselesaikan

Anggaran Pendapatan dan Belanja Negara (APBN) maupun Anggaran Pendapatan dan Belanja Daerah (APBD) merupakan instrumen vital pembangunan publik. Namun, ekosistem pengawasan publik saat ini menghadapi lima hambatan utama:

1. **Fragmentasi Data:** Data anggaran tersebar di berbagai portal kementerian/daerah dengan format yang berbeda-beda (API terbuka, CSV, XLSX, hingga dokumen PDF hasil pindaian ratusan halaman).
2. **Kurangnya Keterlacakan Makro ke Mikro:** Masyarakat sulit membedakan antara anggaran yang baru berstatus **disalurkan** (pagu/alokasi/transfer) dengan anggaran yang sudah **dibelanjakan** (realisasi kas), serta tidak dapat melihat rincian pembelian item nyata (_nota kas_) di baliknya.
3. **Ketiadaan Pembanding Kewajaran Harga:** Warga tidak memiliki alat untuk mengetahui apakah harga satuan barang/jasa dalam pengadaan pemerintah wajar atau mengalami deviasi harga signifikan dibandingkan standar pasar dan zona wilayahnya.
4. **Rasa Keterasingan Warga & Jargon Birokrasi:** Angka triliunan rupiah terasa abstrak bagi warga karena tidak terhubung langsung dengan kontribusi pajak pribadi mereka dan dipenuhi istilah teknis birokrasi.
5. **Buntu Komunikasi Dua Arah (Warga vs. Pemerintah):** Ketika warga menemukan kejanggalan anggaran atau ingin bertanya, tidak ada ruang diskusi terstruktur yang menautkan keluhan langsung ke item belanja spesifik, dan pemerintah daerah pun kesulitan memberikan klarifikasi resmi yang terverifikasi di satu tempat.

### 1.2 Solusi yang Ditawarkan

**PANARA** adalah platform transparansi dan akuntabilitas anggaran publik _end-to-end_ yang menghubungkan **Masyarakat** dan **Instansi Pemerintah (Pusat hingga Kota/Kabupaten)**. Aplikasi ini mengubah data APBN/APBD menjadi **Nota Kas / Struk Belanja Negara (_Digital Public Receipt_)**, memisahkan aliran dana (**Disalurkan vs. Dibelanjakan**), menyediakan kanal **Berita Anggaran (_Civic News_)**, membuka ruang **Feedback Warga & Klarifikasi Resmi Admin Daerah**, serta dilengkapi **AI Forensic Auditor** untuk mendeteksi anomali harga secara proaktif.

### 1.3 Metrik Keberhasilan (Success Metrics / KPI)

- **Akurasi & Kesegaran Data:** $> 95\%$ data transaksi hasil unggahan dokumen tervalidasi, dan input manual.
- **Tingkat Responsivitas Pemerintah:** Rata-rata waktu respons (_Mean Time to Clarify_) Admin wilayah terhadap item berstatus deviasi harga tinggi atau laporan warga terverifikasi di bawah 7 hari kerja.
- **Performa Sistem:** Waktu muat halaman dashboard makro dan pencarian Nota Kas berada di bawah 250 ms (_p95 latency_).

---

## 2. Target Pengguna & Hak Akses (_Role-Based Access Control_)

Sistem membagi pengguna menjadi dua aktor utama dengan isolasi akses berbasis kode wilayah standar Kemendagri (_Jurisdiction-Scoped RBAC_):

### 2.1 User — Masyarakat Umum & Wajib Pajak (_Public Citizen_)

- **Akses Global (Read-Only Data Publik):** Dapat melihat seluruh informasi anggaran, berita (_news_), dan rincian **Nota Kas** dari tingkat Pemerintah Pusat, seluruh Provinsi, hingga seluruh Kota/Kabupaten tanpa batas wilayah.
- **Partisipasi Aktif (Authenticated Citizen):** Warga yang terautentikasi dapat memberikan **Feedback / Komentar / Pertanyaan / Tanda Pengawasan** pada item Nota Kas maupun berita anggaran, melakukan _upvote_, menggunakan simulator pajak pribadi.

### 2.2 Admin — Perwakilan Pemerintah (_Multi-Tier Government Admin_)

Akun Admin terikat secara ketat pada kode yurisdiksi instansinya (`region_code`). Contoh: **Admin Pemerintah Kota Bekasi (`32.75`)** hanya dapat mengelola data APBD, Nota Kas, Berita, dan Klarifikasi milik **Kota Bekasi** (tidak memiliki akses tulis ke data Kota Semarang `33.74` maupun Pemerintah Pusat `00`).

- **Tingkatan Admin:**
  1. **Admin Pemerintah Pusat (`00`):** Mengelola data APBN Nasional, Transfer ke Daerah dan Dana Desa (TKDD), dan belanja Kementerian/Lembaga.
  2. **Admin Pemerintah Provinsi (Kode 2 digit, misal `32`):** Mengelola data APBD Provinsi dan penyaluran ke Kabupaten/Kota di bawahnya.
  3. **Admin Pemerintah Kabupaten/Kota (Kode 4 digit, misal `32.75`):** Mengelola data APBD Kab/Kota, Organisasi Perangkat Daerah (OPD) terkait, hingga rincian Nota Kas daerahnya.
- **Tanggung Jawab Utama Admin:**
  - Melakukan **Input Manual** (form satuan atau unggah massal CSV/XLSX/PDF) untuk data kas dan belanja daerah, serta memvalidasi hasil ekstraksi dokumen pada tahap _staging_.
  - Memublikasikan **News / Pembaruan Program Anggaran** resmi daerahnya.
  - Memantau _feedback_ warga serta peringatan deviasi harga pada instansinya, lalu menerbitkan **Klarifikasi Resmi (_Official Clarification_)** beserta dokumen bukti pendukung.

---

## 3. Ruang Lingkup Fitur & Fase Rilis (_Release Scoping_)

Untuk mencegah _scope creep_ dan memastikan stabilitas fondasi data, pengembangan dibagi ke dalam dua fase rilis:

### 3.1 Fase 1: Minimum Viable Product (MVP)

#### Sisi User (Masyarakat)

1. **Eksplorasi Anggaran & Nota Kas (_Digital Public Receipt_):**
   - Menelusuri hierarki anggaran (Pusat $\rightarrow$ Provinsi $\rightarrow$ Kota/Kabupaten) berdasarkan **Tahun Anggaran (`fiscal_year`)** dan **Siklus Anggaran (Murni / Perubahan)** lengkap dengan status **Dana Disalurkan** vs. **Dana Dibelanjakan**.
   - Membuka **Nota Kas** layaknya struk belanja ritel: memuat Nama Barang/Jasa, Kategori Terstandar (KBKI/e-Katalog), Spesifikasi, Kuantitas (`qty`), Harga Satuan (`unit_price`), Total Harga, Vendor/Rekanan, Tanggal Transaksi, Nomor SP2D/Kontrak, serta indikator **Zone-Adjusted Price Reality Check**.
2. **Civic Budget News & Update:**
   - Membaca berita, pengumuman realisasi proyek, dan rilis transparansi dari Admin Pusat maupun Daerah yang tertaut langsung ke ID Nota Kas terkait.
3. **Citizen Feedback & Community Watch:**
   - Mengirimkan _feedback_ pada setiap halaman **Nota Kas** atau **News** dengan kategori label: **Apresiasi**, **Pertanyaan**, atau **Laporkan Kejanggalan**.
   - Mendukung fitur _upvote_ (1 akun = 1 suara per _feedback_) agar isu prioritas naik ke antrean teratas Admin daerah.

#### Sisi Admin (Pemerintah)

1. **Jurisdiction Budget & Cash Management (_Hybrid Ingestion + Staging_):**
   - Form input manual satuan dan unggah massal (CSV/XLSX/PDF) dengan antarmuka **Pratinjau & Konfirmasi (_Human-in-the-Loop Verification_)** sebelum data dipublikasikan ke portal publik.
2. **Official Clarification System (_Tanggapan & Klarifikasi Resmi_):**
   - Membalas _feedback_ warga atau memberikan pernyataan klarifikasi pada item Nota Kas yang terkena penanda deviasi harga tinggi.
   - Mendukung unggah lampiran bukti pendukung (PDF spesifikasi teknis e-Katalog atau berita acara negosiasi) yang otomatis dipindai untuk penyamaran data pribadi, serta menyematkan lencana **"Klarifikasi Resmi Pemerintah Terverifikasi"**.
3. **Government News & Transparency Publisher:**
   - CMS ringkas untuk memublikasikan berita realisasi anggaran yang terhubung dengan ID anggaran/Nota Kas.
4. **Admin Oversight Dashboard:**
   - Ringkasan serapan anggaran wilayah, antrean item dengan deviasi harga tinggi, antrean _feedback_ warga, dan log audit perubahan data.

### Lainnya

1. **AI Forensic Auditor:**
   - Pemindai anomali proaktif (_mark-up_, indikasi pecah paket pengadaan, serapan rendah), kueri anggaran berbasis bahasa alami (_Natural Language Query_), penerjemah jargon birokrasi, dan generator draf surat permohonan informasi publik (PPID / SP4N-LAPOR!).
2. **"Uangmu Jadi Apa?" (_Personal Tax Impact Simulator_):**
   - Kalkulator estimasi kontribusi pajak pribadi warga (PPh 21 & PPN) yang berjalan 100% di sisi klien (_client-side_, tanpa menyimpan data penghasilan pengguna ke server) dan memetakannya secara proporsional ke item-item Nota Kas nyata di wilayah pilihan pengguna.

---

## 4. Arsitektur & Alur Kerja Sistem

Sistem bekerja dalam empat lapisan terintegrasi yang dipisahkan antara jalur pemrosesan latar belakang (_asynchronous worker_) dan jalur baca publik berkecepatan tinggi.

Mengingat keterbatasan API terbuka pemerintah yang umumnya hanya menyediakan agregat anggaran makro tanpa rincian transaksi per item, proses masuknya data ke **PANARA** dirancang melalui kombinasi **input terkurasi oleh Admin wilayah** dan **sinkronisasi terjadwal di luar jam sibuk** yang dijalankan secara asinkron oleh _background worker_:

1. **Input Satuan, Ekspor/Unggah CSV, & Arsip Staging (`MANUAL_ENTRY` & `FILE_UPLOAD`):**
   - **Input Satuan & Unggah Berkas:** Admin wilayah (Pusat, Provinsi, maupun Kab/Kota) dapat mencatat rincian Nota Kas secara satuan melalui formulir dashboard maupun mengunggah berkas ekspor berformat **CSV, XLSX, atau PDF** (seperti laporan realisasi SP2D/LPJ dari SIPD atau SAKTI). Sistem juga menyediakan fitur **ekspor ke CSV** sebagai templat pengisian massal maupun arsip audit luring (_offline_) instansi.
   - **Penyimpanan Berkas Mentah (Supabase Storage):** Setiap berkas yang diunggah otomatis diarsipkan terlebih dahulu ke _bucket_ privat **Supabase Storage (`PANARA-raw-staging`)** dengan struktur _path_ `{region_code}/{fiscal_year}/{job_id}_{sanitized_filename}` sebelum diuraikan oleh _parser_ Go (`CSV/XLSX`) maupun layanan ekstraksi dokumen (`pdfplumber` + _OCR fallback_ untuk PDF hasil pindaian).
   - **Staging & Verification Gate:** Seluruh hasil input maupun ekstraksi berkas masuk ke status `STAGING` (`WAITING_REVIEW`). Admin wilayah wajib meninjau dan menyetujui data pada antarmuka pratinjau sebelum dipublikasikan (`PUBLISHED`) ke portal warga.

2. **Sinkronisasi Terjadwal via GitHub Actions (`API_SYNC` Cron Scheduler):**
   - **Penjadwalan Terpusat di Luar Jam Sibuk:** Alih-alih menarik API eksternal secara _real-time_ saat pengguna mengakses aplikasi, penarikan data otomatis dijadwalkan pada jam tertentu (misalnya dini hari pukul `02.00 WIB`) menggunakan _cron workflow_ **GitHub Actions**.
   - **Pemicu Endpoint Internal:** Pada jadwal yang ditentukan, _runner_ GitHub Actions memanggil _endpoint_ internal backend (`POST /internal/v1/ingestion/sync-external`) menggunakan kredensial layanan (`INTERNAL_SERVICE_TOKEN`).
   - **Fokus Data Makro:** Proses sinkronisasi ini bertugas memperbarui pagu dan realisasi anggaran makro dari sumber pemerintah yang stabil (**SIKD DJPK Kemenkeu** untuk APBD Provinsi/Kabupaten/Kota serta **BPS WebAPI** untuk indikator APBN).

3. **Mekanisme Anti-Tabrakan & Rekonsiliasi Data (_Non-Collision & Idempotency_):**
   - **Pemisahan Jalur Pembaruan:** Sinkronisasi terjadwal dari GitHub Actions difokuskan pada tabel anggaran makro (`budgets` dengan kunci unik `region_code` + `fiscal_year` + `budget_cycle` + `sector_code`), sedangkan rincian belanja mikro (`receipts` & `receipt_items`) bersumber dari input satuan dan unggahan CSV/XLSX/PDF Admin wilayah sehingga kedua jalur tidak saling menimpa.
   - **Idempotensi & Prioritas Verifikasi Admin:** Setiap Nota Kas dikunci menggunakan _composite unique key_ `(region_code, fiscal_year, sp2d_number)`. Apabila proses sinkronisasi menemukan nomor SP2D yang sudah lebih dulu diinput atau diverifikasi (`PUBLISHED`) oleh Admin daerah, sistem hanya melengkapi metadata yang kosong tanpa menimpa rincian item maupun status publikasi yang telah disahkan Admin.
   - **Job Locking:** Setiap eksekusi `sync-external` memeriksa status antrean aktif pada tabel `ingestion_jobs` agar jadwal GitHub Actions tidak bertabrakan dengan pemrosesan unggahan CSV Admin yang sedang berlangsung.

### 4.2 Tahap 2: Pemrosesan, Grouping, & Zone-Adjusted Price Reality Check

1. **Grouping Berdasarkan Hierarki Kode Wilayah Kemendagri & Tahun Anggaran:**
   - Setiap entitas anggaran diindeks berdasarkan `region_code` (dengan _prefix matching_ untuk agregasi hierarki), `fiscal_year` (misal `2026`), dan `budget_cycle` (`MURNI` / `PERUBAHAN`):
     - `Level 1`: **Pemerintah Pusat** (`00`)
     - `Level 2`: **Pemerintah Provinsi** (2 digit, misal `32`)
     - `Level 3`: **Pemerintah Kabupaten / Kota** (4 digit, misal `32.75`)
2. **Pemisahan Aliran Dana (_Dual-Track Flow_):**
   - **Dana Disalurkan (`allocated_amount`):** Pagu anggaran yang ditetapkan atau ditransfer ke instansi/daerah.
   - **Dana Dibelanjakan (`spent_amount`):** Realisasi kas yang benar-benar telah dibayarkan sesuai Nota Kas terverifikasi.
   - **Metrik Otomatis:**
     - $\text{Sisa Mengendap (unspent\_amount)} = \text{Disalurkan} - \text{Dibelanjakan}$
     - $\text{Rasio Serapan (absorption\_rate)} = \left(\frac{\text{Dibelanjakan}}{\text{Disalurkan}}\right) \times 100\%$
3. **Zone-Adjusted Price Reality Check (_Benchmarking Harga Satuan_):**
   - Item belanja dinormalisasi ke dalam kode klasifikasi standar (**KBKI / e-Katalog LKPP**) dan dicocokkan kemiripan spesifikasinya menggunakan _vector similarity_ (`pgvector`) agar perbandingan dilakukan antar-barang yang sepadan (_apples-to-apples_).
   - Harga referensi nasional dikalibrasi dengan **Indeks Kemahalan Konstruksi (IKK) / Indeks Kemahalan Wilayah BPS** untuk mengakomodasi perbedaan biaya logistik antar-daerah:

$$\text{Adjusted Benchmark} = \text{Median Harga Nasional} \times \text{IKK Wilayah}$$

$$\text{Price Deviation (\%)} = \left(\frac{\text{Harga Satuan} - \text{Adjusted Benchmark}}{\text{Adjusted Benchmark}}\right) \times 100\%$$

- Item dengan deviasi $> 25\%$ dan tingkat kemiripan spesifikasi tinggi akan mendapat label netral berbasis data: **"Perlu Klarifikasi: Deviasi Harga Tinggi (+X% dari standar zona)"**, serta memicu notifikasi wajib tindak lanjut di dashboard Admin wilayah terkait.

### 4.3 Tahap 3: Visualisasi Publik & Feedback-Clarification Loop

1. **Interactive Macro Dashboard (Cached Aggregation):**
   - Sankey Diagram aliran dana (Pusat $\rightarrow$ Daerah $\rightarrow$ Sektor) dan Peta Sebaran Indonesia (_Choropleth Map_) hingga level Kab/Kota disajikan melalui **PostgreSQL Materialized Views** yang di-_cache_ di **Redis** untuk menjamin respons cepat.
2. **Nota Kas & Thread Akuntabilitas:**
   - Menampilkan daftar **Feedback Warga** (dapat diurutkan berdasarkan _upvote_ tertinggi atau terbaru).
   - Menampilkan kotak **Klarifikasi Resmi Instansi** yang disematkan (_pinned_) di bagian paling atas diskusi apabila Admin wilayah telah menerbitkan penjelasan resmi beserta dokumen pendukung.
3. **Portal Civic News:**
   - Feed berita anggaran yang dapat difilter berdasarkan wilayah, tahun anggaran, dan kategori, serta tertaut langsung ke rincian Nota Kas program tersebut.

### 4.4 Tahap 4: AI Forensic Auditor Agent (Fase 2)

Asisten audit berbasis **Pure Tool-Calling** & **RAG** yang terhubung ke database PostgreSQL menggunakan kredensial khusus berhak akses `READ-ONLY`:

1. **Proactive Anomaly Hunter:** Meringkas item belanja dengan deviasi harga tertinggi, indikasi pemecahan paket pengadaan (_split procurement_) pada vendor dan waktu yang berdekatan, atau rasio serapan rendah di wilayah yang sedang dibuka pengguna.
2. **Natural Language Budget Query:** Menerjemahkan pertanyaan warga menjadi pemanggilan fungsi/API backend yang terparameterisasi (bukan _raw SQL generation_ dari LLM) untuk membandingkan data belanja antar-wilayah secara akurat.
3. **Jargon & Document Simplifier:** Menjelaskan istilah teknis keuangan negara/daerah (seperti SILPA, DAK Fisik, Belanja Modal, SP2D) ke dalam bahasa sehari-hari.
4. **Auto-Draft Laporan Pengawasan (PPID / SP4N-LAPOR!):** Menyusun draf surat permohonan informasi publik atau aduan resmi berbasis fakta Nota Kas apabila suatu item berdeviasi tinggi belum mendapatkan klarifikasi memadai melewati batas waktu SLA.

---

## 5. Spesifikasi Model Data Inti (_Core Data Schema_)

Seluruh nominal mata uang wajib menggunakan tipe data _fixed-point decimal_ (`NUMERIC(18,2)`) untuk mencegah galat pembulatan _floating-point_.

| Nama Tabel       | Deskripsi & Kolom Kunci                                                                                                                                                                | Indeks & Aturan Penting                                                                                                    |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `regions`        | Master data wilayah (`region_code` PK, `parent_code`, `name`, `level`, `ikk_index`).                                                                                                   | Menggunakan kode standar Kemendagri (`00`, `32`, `32.75`).                                                                 |
| `budgets`        | Pagu dan realisasi makro (`id`, `region_code`, `fiscal_year`, `budget_cycle`, `sector_code`, `allocated_amount`, `spent_amount`).                                                      | Composite unique index pada `(region_code, fiscal_year, budget_cycle, sector_code)`.                                       |
| `receipts`       | Header Nota Kas (`id`, `region_code`, `fiscal_year`, `sp2d_number`, `rup_code`, `vendor_name`, `vendor_npwp_hash`, `transaction_date`, `total_amount`, `source_type`, `status`).       | Unique index pada `(region_code, fiscal_year, sp2d_number)` untuk idempotensi. Status: `STAGING`, `PUBLISHED`, `ARCHIVED`. |
| `receipt_items`  | Rincian item belanja (`id`, `receipt_id`, `kbki_code`, `item_name`, `specs_jsonb`, `specs_embedding`, `qty`, `unit`, `unit_price`, `benchmark_price`, `deviation_pct`, `flag_status`). | GIN index pada `specs_jsonb` dan HNSW index (`pgvector`) pada `specs_embedding`.                                           |
| `feedbacks`      | Komentar/laporan warga (`id`, `receipt_id`, `news_id`, `user_id`, `category`, `content`, `upvote_count`, `created_at`).                                                                | Indeks pada `(receipt_id, upvote_count DESC)`.                                                                             |
| `feedback_votes` | Pencatat suara unik warga (`feedback_id`, `user_id`, `created_at`).                                                                                                                    | Composite PK `(feedback_id, user_id)` untuk mencegah _double voting_.                                                      |
| `clarifications` | Klarifikasi resmi Admin (`id`, `receipt_id`, `admin_id`, `region_code`, `statement`, `attachment_url`, `is_verified`, `created_at`).                                                   | Terikat validasi `clarifications.region_code == receipts.region_code`.                                                     |
| `audit_logs`     | Log perubahan data Admin (`id`, `admin_id`, `region_code`, `action`, `entity_type`, `entity_id`, `diff_payload`, `ip_address`, `created_at`).                                          | Bersifat **Append-Only (Immutable)**; peran database aplikasi tidak diberi hak `UPDATE` atau `DELETE` pada tabel ini.      |

---

## 6. Arsitektur Teknologi (_Tech Stack_)

- **Frontend:** React.js (Next.js / Vite SPA-SSR), di-hosting pada **Vercel** atau **Netlify**.
- **Core Backend REST API:** **Golang** dengan _framework_ **Gin**, di-hosting pada **Google Cloud Run** (_stateless auto-scaling_).
- **Document Ingestion Worker:** Layanan mikro **Python** (`pdfplumber`, `openpyxl`, OCR) yang berjalan sebagai _subscriber_ **Google Cloud Pub/Sub**.
- **Database Utama:** **PostgreSQL** (Google Cloud SQL) dengan ekstensi `pgvector` untuk pencarian kemiripan spesifikasi barang.
- **In-Memory Store & Cache:** **Redis** (Google Cloud Memorystore) untuk caching agregasi Peta/Sankey, _rate limiting_, dan _token revocation list_.
- **Penyimpanan Objek (_Object Storage_):** **Google Cloud Storage (GCS)** yang dipisah menjadi dua _bucket_:
  - `PANARA-raw-staging` (_Private_): Menyimpan file mentah unggahan Admin (CSV, XLSX, PDF).
  - `PANARA-public-evidence` (_Public Read-Only_): Menyimpan lampiran bukti klarifikasi resmi yang telah melalui proses penyamaran data pribadi.
- **Autentikasi & Otorisasi:**
  - **Admin:** _Short-lived JWT Access Token_ (15 menit) + _Refresh Token Rotation_ yang tersimpan di Redis (memungkinkan pencabutan sesi instan jika akun diretas atau pejabat dimutasi) dengan klaim `role` dan `region_code`.
  - **Warga:** OAuth 2.0 (Google/Email) + proteksi CAPTCHA pada titik aksi tulis.
- **Integrasi Kecerdasan Buatan (Fase 2):** External LLM API melalui HTTPS SDK dengan mekanisme **Pure Tool-Calling** yang memanggil _endpoint_ `READ-ONLY` pada backend Go.

---

## 7. Non-Functional Requirements (NFR), Keamanan, & Kepatuhan

### 7.1 Performa & Ketersediaan

- **Target Latensi:** Waktu respons API publik (_p95_) $< 250\text{ ms}$ untuk pembacaan dashboard makro dan detail Nota Kas.
- **Ketersediaan (_Availability_):** Target _uptime_ $99.9\%$ dengan replikasi database otomatis dan _daily automated snapshot_.

### 7.2 Keamanan & Mitigasi Penyalahgunaan (_Anti-Abuse_)

- **Proteksi Anti-Bot / Anti-Buzzer:** Seluruh _endpoint_ tulis publik (`POST /feedbacks`, `POST /upvote`) dilindungi oleh _rate limiting_ berbasis kombinasi `user_id` dan IP address di Redis serta verifikasi CAPTCHA.
- **Pertahanan Prompt Injection & Kontrol Biaya AI:** Input teks pengguna dan isi _feedback_ publik disanitasi sebelum diproses oleh LLM. Setiap pengguna dibatasi kuota harian (_daily token/request quota_) untuk interaksi _AI Forensic Auditor_.
- **Isolasi Yurisdiksi Ketat (_Middleware Enforcement_):** Setiap permintaan mutasi data dari Admin wajib melewati _middleware_ validasi yang mencocokkan `claims.region_code` pada JWT dengan `region_code` target entitas di database.

### 7.3 Auditabilitas & Kepatuhan UU PDP

- **Immutable Audit Trail:** Setiap aktivitas `CREATE`, `UPDATE`, atau `ARCHIVE` data anggaran dan Nota Kas oleh Admin tercatat secara permanen di tabel `audit_logs` lengkap dengan nilai sebelum dan sesudah perubahan (`diff_payload`). Admin tidak dapat menghapus jejak transaksi secara permanen (_hard delete_ dinonaktifkan).
- **Perlindungan Data Pribadi (UU No. 27 Tahun 2022 tentang UU PDP):**
  - Dokumen PDF bukti pendukung yang diunggah Admin wajib melewati layanan pemindaian otomatis (_PII Redaction Worker_) untuk menyamarkan Nomor Induk Kependudukan (NIK), nomor rekening pribadi, alamat rumah pribadi, dan tanda tangan basah sebelum dipindahkan ke _bucket_ publik.
  - Simulator pajak pribadi (_"Uangmu Jadi Apa?"_) dieksekusi sepenuhnya di browser pengguna tanpa mengirimkan data penghasilan ke server backend.
