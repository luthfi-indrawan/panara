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
  - Mengunggah berkas data anggaran dan belanja daerah berformat **CSV** (`http-upload-ingestion-file`), memantau antrean pekerjaan ekstraksi (`http-list-ingestion-jobs`), meninjau hasil ekstraksi _raw JSON_ pada tahap _staging_ (`http-get-ingestion-job-detail`), serta memperbarui status persetujuan (`APPROVED`) sebelum data dimasukkan secara permanen ke portal publik.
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

1. **Jurisdiction Budget & Cash Management (_CSV Ingestion + Staging Approval Pipeline_):**
   - Unggah berkas **CSV** (`http-upload-ingestion-file`) yang otomatis diarsipkan ke _storage_, diekstrak menjadi **raw JSON** di _storage_ dengan status `STAGING`, dan ditinjau oleh Admin melalui daftar pekerjaan (`http-list-ingestion-jobs`) serta detail hasil ekstraksi (`http-get-ingestion-job-detail`) untuk diperbarui statusnya menjadi `APPROVED` sebelum diproses permanen secara terjadwal pada pukul `00.00` (`http-sync-ingestion-data`).
2. **Official Clarification System (_Tanggapan & Klarifikasi Resmi_):**
   - Membalas _feedback_ warga atau memberikan pernyataan klarifikasi pada item Nota Kas yang terkena penanda deviasi harga tinggi.
   - Mendukung unggah lampiran bukti pendukung (PDF spesifikasi teknis e-Katalog atau berita acara negosiasi) yang otomatis dipindai untuk penyamaran data pribadi, serta menyematkan lencana **"Klarifikasi Resmi Pemerintah Terverifikasi"**.
3. **Government News & Transparency Publisher:**
   - CMS ringkas untuk memublikasikan berita realisasi anggaran yang terhubung dengan ID anggaran/Nota Kas.
4. **Admin Oversight Dashboard:**
   - Ringkasan serapan anggaran wilayah, antrean item dengan deviasi harga tinggi, antrean _feedback_ warga, dan log audit perubahan data.

### Lainnya

1. **AI Forensic Auditor & Automated Civic Newsroom:**
   - **Automated Civic Newsroom (Event-Driven via PostgreSQL Trigger):** Pengecekan anomali otomatis yang dipicu langsung oleh _database trigger_ PostgreSQL (`pg_net`) setiap kali data Nota Kas dipublikasikan; apabila terdeteksi anomali harga (`HIGH_DEVIATION`), sistem langsung membuat dan memublikasikan artikel **Civic News** (`PUBLISHED`) secara otomatis tanpa melalui proses draf.
   - **Contextual Forensic Co-Pilot (Rangkuman Nota Kas Ramah Awam):** Fitur rangkuman cerdas yang tertanam langsung pada halaman **Detail Nota Kas** untuk menyajikan ringkasan isi transaksi, kewajaran harga terhadap standar zona wilayah, serta penjelasan istilah birokrasi dalam bahasa sehari-hari yang mudah dipahami oleh masyarakat awam.
2. **"Uangmu Jadi Apa?" (_Personal Tax Impact Simulator_):**
   - Kalkulator estimasi kontribusi pajak pribadi warga (PPh 21 & PPN) yang berjalan 100% di sisi klien (_client-side_, tanpa menyimpan data penghasilan pengguna ke server) dan memetakannya secara proporsional ke item-item Nota Kas nyata di wilayah pilihan pengguna.

---

## 4. Arsitektur & Alur Kerja Sistem

Sistem bekerja dalam empat lapisan terintegrasi yang dipisahkan antara jalur pemrosesan latar belakang (_asynchronous worker_), gerbang verifikasi _staging_ berbasis _object storage_, dan jalur baca publik berkecepatan tinggi.

### 4.1 Tahap 1: Ingestion CSV, Staging Raw JSON, & Sinkronisasi Permanen

Proses masuknya data anggaran dan rincian Nota Kas ke **PANARA** dirancang menggunakan mekanisme _staged ingestion_ berbasis berkas **CSV** dan _raw JSON_ di _object storage_, sehingga setiap baris data melewati validasi struktur otomatis maupun peninjauan Admin sebelum masuk ke tabel produksi utama:

1. **Unggah Berkas CSV & Ekstraksi ke Staging (`http-upload-ingestion-file`):**
   - **Upload & Simpan CSV Mentah ke Storage:** Admin wilayah (Pusat, Provinsi, maupun Kab/Kota) mengunggah berkas data berformat **CSV** melalui layanan `http-upload-ingestion-file`. Sistem mencatat entri pekerjaan baru pada tabel `ingestion_jobs` dan menyimpan berkas CSV mentah ke _bucket_ privat **Google Cloud Storage (`PANARA-raw-staging`)** dengan struktur _path_ `{region_code}/{fiscal_year}/{job_id}/raw_{sanitized_filename}.csv`.
   - **Ekstraksi Data & Penyimpanan Raw JSON:** Layanan ekstraksi menguraikan isi berkas CSV, melakukan validasi skema serta normalisasi tipe data, lalu menyimpan hasil ekstraksi tersebut dalam format **raw JSON** kembali ke _bucket_ `PANARA-raw-staging` pada _path_ `{region_code}/{fiscal_year}/{job_id}/extracted_staging.json`.
   - **Pembaruan Status ke `STAGING`:** Setelah berkas _raw JSON_ berhasil tersimpan di _storage_, sistem memperbarui status _job_ pada `ingestion_jobs` menjadi **`STAGING`** (siap ditinjau Admin).

2. **Pemantauan Antrean & Peninjauan Hasil Ekstraksi oleh Admin (`http-list-ingestion-jobs` & `http-get-ingestion-job-detail`):**
   - **Daftar Pekerjaan Ingestion (`http-list-ingestion-jobs`):** Admin wilayah dapat melihat seluruh daftar riwayat dan antrean _ingestion job_ sesuai kode yurisdiksinya (`region_code`), lengkap dengan status terkini (`PROCESSING`, `STAGING`, `APPROVED`, `REJECTED`, `SYNCED`).
   - **Inspeksi Detail & Raw JSON (`http-get-ingestion-job-detail`):** Admin membuka detail _job_ berstatus `STAGING` untuk memeriksa langsung isi **raw JSON** hasil ekstraksi yang tersimpan di _storage_.
   - **Review & Pembaruan Status (`APPROVED` / `REJECTED`):** Admin meninjau kewajaran dan kelengkapan data hasil ekstraksi. Apabila terdapat penyesuaian hasil tinjauan, pembaruan disimpan kembali sebagai **raw JSON** terkurasi di _storage_ dan Admin memperbarui status _job_ menjadi **`APPROVED`** (atau `REJECTED` jika berkas ditolak). Data pada tahap ini belum masuk ke tabel produksi publik sampai jadwal sinkronisasi berjalan.

3. **Sinkronisasi & Penyimpanan Permanen Terjadwal Pukul 00.00 (`http-sync-ingestion-data`):**
   - **Otomasi Terjadwal Harian (`00.00 WIB`):** Sebuah _automation_ / _cron scheduler_ (seperti Cloud Scheduler atau GitHub Actions) berjalan setiap hari pada pukul **`00.00 WIB`** dan memicu layanan **`http-sync-ingestion-data`** menggunakan kredensial layanan internal.
   - **Pemindaian Job Berstatus `APPROVED`:** Layanan `http-sync-ingestion-data` membaca daftar pekerjaan pada tabel `ingestion_jobs` yang telah berstatus **`APPROVED`**.
   - **Insert Permanen & Idempotensi:** Untuk setiap _job_ yang sudah `APPROVED`, layanan mengambil berkas **raw JSON** terverifikasi dari _storage_, lalu melakukan operasi **insert permanen** ke tabel produksi utama (`budgets`, `receipts` dengan status `PUBLISHED`, dan `receipt_items`) di dalam transaksi database atomik. Setiap Nota Kas dikunci menggunakan _composite unique key_ `(region_code, fiscal_year, sp2d_number)` disertai _job locking_ agar proses sinkronisasi bersifat idempoten dan bebas duplikasi. Setelah proses _insert_ selesai, status _job_ diperbarui menjadi **`SYNCED`**.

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
   - Sankey Diagram aliran dana (Pusat $\rightarrow$ Daerah $\rightarrow$ Sektor) dan Peta Sebaran Indonesia (_Choropleth Map_) hingga level Kab/Kota disajikan melalui PostgreSQL Materialized Views (mv_macro_budget_summary) yang terindeks untuk menjamin respons cepat..
2. **Nota Kas & Thread Akuntabilitas:**
   - Menampilkan daftar **Feedback Warga** (dapat diurutkan berdasarkan _upvote_ tertinggi atau terbaru).
   - Menampilkan kotak **Klarifikasi Resmi Instansi** yang disematkan (_pinned_) di bagian paling atas diskusi apabila Admin wilayah telah menerbitkan penjelasan resmi beserta dokumen pendukung.
3. **Portal Civic News:**
   - Feed berita anggaran yang dapat difilter berdasarkan wilayah, tahun anggaran, dan kategori, serta tertaut langsung ke rincian Nota Kas program tersebut.

### 4.4 Tahap 4: AI Forensic Auditor & Automated Civic Newsroom (Fase 2)

Integrasi kecerdasan buatan pada **PANARA** berbasis **Pure Tool-Calling** yang terhubung ke database PostgreSQL melalui kredensial khusus berhak akses `READ-ONLY` (`PANARA_ai_ro`) dan fungsi/API backend yang terparameterisasi (bukan _raw SQL generation_ dari LLM), dibagi menjadi dua alur kerja utama:

#### 1. Automated Civic Newsroom (_Deteksi Anomali & Publikasi Berita Otomatis via PostgreSQL Trigger_)

- **Pemicu Otomatis Berbasis PostgreSQL Trigger (`pg_net`):** Setiap kali data transaksi Nota Kas berstatus `PUBLISHED` masuk atau diperbarui, **PostgreSQL Trigger** secara asinkron memanggil _endpoint_ internal pengecekan anomali pada backend Go melalui ekstensi **`pg_net`** dengan membawa konteks `receipt_id` dan `region_code`.
- **Pemeriksaan Anomali & Validasi Idempotensi:** Layanan melakukan pemeriksaan otomatis apakah Nota Kas tersebut mengandung item berdeviasi harga tinggi (`HIGH_DEVIATION`) atau indikasi anomali pengadaan. Jika **tidak ditemukan anomali**, proses berhenti tanpa membuat berita. Jika **terdeteksi anomali** (dan Nota Kas tersebut belum pernah dibuatkan beritanya), agen AI memanggil _tool_ pembacaan data (`READ-ONLY`) untuk menghimpun rincian Nota Kas, perbandingan harga satuan terhadap _Adjusted Benchmark_ zona wilayah, serta status klarifikasi instansi.
- **Direct Auto-Publish Civic News (Tanpa Draf):** Berdasarkan fakta terverifikasi tersebut, AI menyusun artikel **Civic News** berformat jurnalistik netral berbasis data (memuat judul informatif, ringkasan temuan anomali, identitas OPD & nomor SP2D, serta tautan langsung ke `receipt_id` terkait) dan **langsung membuat serta memublikasikannya (`status = 'PUBLISHED'`)** ke portal publik tanpa melewati tahapan draf.

#### 2. Contextual Forensic Co-Pilot (_Rangkuman Ramah Awam pada Detail Nota Kas_)

Fitur asisten kontekstual yang tertanam langsung pada halaman **Detail Nota Kas** untuk membantu masyarakat umum memahami dokumen belanja pemerintah secara instan:

- **Rangkuman Nota Kas Ramah Orang Awam:** Saat pengguna membuka halaman **Detail Nota Kas**, sistem menyajikan rangkuman transaksi dalam bahasa sehari-hari yang ringkas, jelas, dan bebas jargon birokrasi—menjelaskan instansi pelaksana belanja, barang/jasa yang dibeli, total nilai transaksi, perbandingan kewajaran harga satuan terhadap patokan zona wilayahnya (`ikk_index`), serta menerjemahkan istilah teknis keuangan negara/daerah (seperti SP2D, RUP, KBKI, dan Belanja Modal) agar mudah dicerna warga awam.

---

## 5. Spesifikasi Model Data Inti (_Core Data Schema_)

Seluruh nominal mata uang wajib menggunakan tipe data _fixed-point decimal_ (`NUMERIC(18,2)`) untuk mencegah galat pembulatan _floating-point_.

| Nama Tabel       | Deskripsi & Kolom Kunci                                                                                                                                                                | Indeks & Aturan Penting                                                                                                    |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `regions`        | Master data wilayah (`region_code` PK, `parent_code`, `name`, `level`, `ikk_index`).                                                                                                   | Menggunakan kode standar Kemendagri (`00`, `32`, `32.75`).                                                                 |
| `ingestion_jobs` | Pelacak proses unggah & tinjauan CSV (`id`, `region_code`, `fiscal_year`, `uploaded_by`, `raw_csv_path`, `staging_json_path`, `status`, `reviewed_by`, `created_at`, `updated_at`).    | Indeks pada `(region_code, status, created_at DESC)`. Status: `PROCESSING`, `STAGING`, `APPROVED`, `REJECTED`, `SYNCED`.   |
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
- **Data Ingestion & Scheduled Sync:** Layanan pemrosesan CSV menjadi _raw JSON_ di _storage_ serta penjadwalan _cron_ harian pukul `00.00 WIB` untuk menjalankan sinkronisasi permanen (`http-sync-ingestion-data`).
- **Database Utama:** **PostgreSQL** (Google Cloud SQL) dengan ekstensi `pgvector` untuk pencarian kemiripan spesifikasi barang.
- **Penyimpanan Objek (_Object Storage_):** **Google Cloud Storage (GCS)** yang dipisah menjadi dua _bucket_:
  - `PANARA-raw-staging` (_Private_): Menyimpan berkas CSV mentah unggahan Admin serta berkas **raw JSON** hasil ekstraksi dan tinjauan pada tahap _staging_.
  - `PANARA-public-evidence` (_Public Read-Only_): Menyimpan lampiran bukti klarifikasi resmi yang telah melalui proses penyamaran data pribadi.
- **Autentikasi & Otorisasi:**
  - **Admin:** _Short-lived JWT Access Token_ (15 menit) + _Refresh Token Rotation_ yang tersimpan di tabel refresh_tokens PostgreSQL (memungkinkan pencabutan sesi instan jika akun diretas atau pejabat dimutasi) dengan klaim `role` dan `region_code`.
  - **Warga:** OAuth 2.0 (Google/Email) + proteksi CAPTCHA pada titik aksi tulis.
- **Integrasi Kecerdasan Buatan (Fase 2):** External LLM API melalui HTTPS SDK dengan mekanisme **Pure Tool-Calling** yang dipicu secara _event-driven_ oleh **PostgreSQL Trigger (`pg_net`)** untuk publikasi otomatis _Civic News_ maupun dipanggil secara kontekstual melalui _endpoint_ `READ-ONLY` pada backend Go.

---

## 7. Non-Functional Requirements (NFR), Keamanan, & Kepatuhan

### 7.1 Performa & Ketersediaan

- **Target Latensi:** Waktu respons API publik (_p95_) $< 250\text{ ms}$ untuk pembacaan dashboard makro dan detail Nota Kas.
- **Ketersediaan (_Availability_):** Target _uptime_ $99.9\%$ dengan replikasi database otomatis dan _daily automated snapshot_.

### 7.2 Keamanan & Mitigasi Penyalahgunaan (_Anti-Abuse_)

- **Proteksi Anti-Bot / Anti-Buzzer:** Seluruh _endpoint_ tulis publik (`POST /feedbacks`, `POST /upvote`) dilindungi oleh rate limiting berbasis kombinasi user_id dan IP address pada level aplikasi/API Gateway.
- **Pertahanan Prompt Injection & Kontrol Biaya AI:** Input teks pengguna dan isi _feedback_ publik disanitasi sebelum diproses oleh LLM. Setiap pengguna dibatasi kuota harian (_daily token/request quota_) untuk interaksi _AI Forensic Auditor_.
- **Isolasi Yurisdiksi Ketat (_Middleware Enforcement_):** Setiap permintaan mutasi data dari Admin wajib melewati _middleware_ validasi yang mencocokkan `claims.region_code` pada JWT dengan `region_code` target entitas di database.

### 7.3 Auditabilitas & Kepatuhan UU PDP

- **Immutable Audit Trail:** Setiap aktivitas `CREATE`, `UPDATE`, atau `ARCHIVE` data anggaran dan Nota Kas oleh Admin tercatat secara permanen di tabel `audit_logs` lengkap dengan nilai sebelum dan sesudah perubahan (`diff_payload`). Admin tidak dapat menghapus jejak transaksi secara permanen (_hard delete_ dinonaktifkan).
- **Perlindungan Data Pribadi (UU No. 27 Tahun 2022 tentang UU PDP):**
  - Dokumen PDF bukti pendukung yang diunggah Admin wajib melewati layanan pemindaian otomatis (_PII Redaction Worker_) untuk menyamarkan Nomor Induk Kependudukan (NIK), nomor rekening pribadi, alamat rumah pribadi, dan tanda tangan basah sebelum dipindahkan ke _bucket_ publik.
  - Simulator pajak pribadi (_"Uangmu Jadi Apa?"_) dieksekusi sepenuhnya di browser pengguna tanpa mengirimkan data penghasilan ke server backend.
