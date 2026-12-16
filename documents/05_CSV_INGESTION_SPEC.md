# CSV Ingestion Schema Specification: PANARA

## 1. Tujuan & Konsep Umum

Dokumen ini mendefinisikan standar format berkas **CSV (Comma-Separated Values)** yang diunggah oleh Admin instansi pemerintah melalui *endpoint* `POST /api/v1/admin/ingestion/upload` (`http-upload-ingestion-file`).

Agar satu berkas CSV dapat memasukkan data anggaran secara utuh mulai dari pos makro (`budgets`), header transaksi Nota Kas (`receipts`), hingga rincian barang/jasa level terbawah (`receipt_items`), sistem menggunakan pendekatan **Denormalized Flat Line-Item CSV**:

- **1 baris CSV = 1 item belanja (`receipt_items`).**
- Atribut induk (`budgets` dan `receipts`) diulang pada setiap baris item yang tergabung dalam pos anggaran dan nomor SP2D yang sama.
- Saat ekstraksi berjalan, *parser* mengelompokkan baris berdasarkan kunci uniknya (`budget_cycle` + `sector_code` untuk `budgets`, serta `sp2d_number` untuk `receipts`) untuk membentuk berkas terstruktur `extracted_staging.json` di *storage* dengan status `STAGING`.

---

## 2. Ketentuan Teknis Berkas

| Parameter | Spesifikasi Wajib |
| :--- | :--- |
| **Ekstensi & MIME Type** | `.csv` (`text/csv` atau `application/csv`) |
| **Encoding Karakter** | `UTF-8` (tanpa BOM atau dengan BOM standar) |
| **Delimiter & Quote** | Pemisah koma (`,`) dan tanda kutip ganda (`"`) sesuai standar **RFC-4180** |
| **Ukuran Maksimal** | `50 MB` (`52.428.800` bytes) per unggahan |
| **Format Angka & Desimal** | Gunakan titik (`.`) sebagai pemisah desimal tanpa pemisah ribuan maupun simbol mata uang (contoh valid: `22000000.00`, tidak valid: `Rp 22.000.000,00`) |
| **Format Tanggal** | ISO-8601 `YYYY-MM-DD` (contoh: `2026-11-18`) |

---

## 3. Spesifikasi Kolom Header (`v1`)

Seluruh nama kolom header menggunakan `snake_case` dan wajib berada pada baris pertama berkas CSV.

| No | Nama Kolom CSV | Target Tabel & Kolom DB | Wajib | Tipe & Format Data | Aturan Validasi & Transformasi Parser |
| :- | :--- | :--- | :-: | :--- | :--- |
| 1 | `budget_cycle` | `budgets.budget_cycle`<br>`receipts.budget_cycle` | **Ya** | `ENUM` (`MURNI` / `PERUBAHAN`) | Harus bernilai `MURNI` atau `PERUBAHAN` (huruf kapital). |
| 2 | `sector_code` | `budgets.sector_code` | **Ya** | `VARCHAR(30)` (misal: `1.02`) | Kode urusan/sektor pemerintahan. Menjadi kunci pengelompokan pos anggaran makro. |
| 3 | `sector_name` | `budgets.sector_name` | **Ya** | `VARCHAR(150)` | Nama resmi urusan/sektor pemerintahan (diambil dari kemunculan pertama `sector_code`). |
| 4 | `sector_allocated_amount` | `budgets.allocated_amount` | **Ya** | `NUMERIC(18,2)` (`>= 0`) | Total pagu anggaran sektor (Rupiah). |
| 5 | `sector_spent_amount` | `budgets.spent_amount` | Tidak | `NUMERIC(18,2)` (`>= 0`) | Total realisasi makro sektor. Jika dikosongkan, dihitung otomatis dari total belanja pada sektor terkait. |
| 6 | `sp2d_number` | `receipts.sp2d_number` | **Ya** | `VARCHAR(100)` | Nomor Surat Perintah Pencairan Dana. Menjadi **kunci grouping** untuk menyatukan banyak baris item ke dalam 1 Nota Kas sekaligus kunci idempotensi `(region_code, fiscal_year, sp2d_number)`. |
| 7 | `rup_code` | `receipts.rup_code` | Tidak | `VARCHAR(50)` | Kode Rencana Umum Pengadaan (SIRUP LKPP). Boleh kosong jika pengadaan dikecualikan. |
| 8 | `opd_name` | `receipts.opd_name` | **Ya** | `VARCHAR(200)` | Nama Dinas/Kementerian/OPD pelaksana belanja. |
| 9 | `receipt_title` | `receipts.title` | **Ya** | `VARCHAR(255)` | Judul paket pekerjaan atau kegiatan belanja pada header Nota Kas. |
| 10 | `vendor_name` | `receipts.vendor_name` | **Ya** | `VARCHAR(200)` | Nama badan usaha/rekanan penyedia barang atau jasa. |
| 11 | `vendor_npwp` | `receipts.vendor_npwp_hash` | Tidak | `VARCHAR(25)` | Nomor NPWP rekanan. *Parser* menormalisasi digit angka lalu melakukan *hash* `SHA-256 + SYSTEM_PEPPER_SALT` menjadi `vendor_npwp_hash` (NPWP mentah tidak pernah disimpan demi kepatuhan UU PDP). |
| 12 | `transaction_date` | `receipts.transaction_date` | **Ya** | `DATE` (`YYYY-MM-DD`) | Tanggal realisasi pembayaran/pencairan kas. |
| 13 | `payment_status` | `receipts.payment_status` | Tidak | `ENUM` (`BELUM_DIBAYAR` / `TERMIN` / `LUNAS`) | Status pembayaran transaksi. Default `LUNAS` apabila dikosongkan. |
| 14 | `kbki_code` | `receipt_items.kbki_code` | Tidak | `VARCHAR(30)` | Kode Klasifikasi Baku Komoditas Indonesia / e-Katalog LKPP untuk pembandingan kewajaran harga. |
| 15 | `item_name` | `receipt_items.item_name` | **Ya** | `VARCHAR(255)` | Nama spesifik barang atau jasa pada level terbawah. |
| 16 | `item_specs_json` | `receipt_items.specs_jsonb` | Tidak | `JSON Object String` | Objek JSON berisi spesifikasi teknis barang (default `{}`). Wajib diapit tanda kutip ganda dan menggunakan `""` untuk *escape* kutip di dalam JSON sesuai RFC-4180. |
| 17 | `qty` | `receipt_items.qty` | **Ya** | `NUMERIC(14,4)` (`> 0`) | Kuantitas barang/jasa yang dibeli (mendukung desimal hingga 4 angka di belakang koma). |
| 18 | `unit` | `receipt_items.unit` | **Ya** | `VARCHAR(50)` | Satuan ukur item (contoh: `Unit`, `Paket`, `Box`, `Set`, `Meter`). |
| 19 | `unit_price` | `receipt_items.unit_price` | **Ya** | `NUMERIC(18,2)` (`>= 0`) | Harga satuan realisasi (Rupiah). |

---

## 4. Kolom yang Diisi Otomatis oleh Sistem

Admin tidak perlu (dan tidak diperbolehkan) mengisi kolom-kolom berikut di dalam berkas CSV karena dikendalikan langsung oleh sistem untuk menjaga keamanan yurisdiksi dan presisi kalkulasi:

1. **`region_code`:** Diambil secara otomatis dari klaim JWT Admin (`claims.region_code`) agar Admin wilayah tidak dapat menyisipkan data untuk daerah lain.
2. **`fiscal_year`:** Diambil dari parameter *form-data* saat unggah (`POST /api/v1/admin/ingestion/upload`).
3. **`receipt_items.total_price`:** Dihitung otomatis oleh database (`ROUND(qty * unit_price, 2)`).
4. **`receipts.total_amount`:** Dijumlahkan otomatis oleh *parser* dari seluruh `total_price` item yang berada di bawah `sp2d_number` yang sama.
5. **`budgets.unspent_amount` & `budgets.absorption_rate`:** Dihitung otomatis oleh database (`GENERATED ALWAYS AS ... STORED`).
6. **`benchmark_price`, `deviation_pct`, `similarity_score`, & `flag_status`:** Dihitung otomatis oleh mesin *Zone-Adjusted Price Reality Check* saat proses sinkronisasi permanen (`http-sync-ingestion-data`).

---

## 5. Transformasi Data (`CSV` $\rightarrow$ `Staging JSON` $\rightarrow$ `Database`)

1. **Tahap 1 — Unggah & Ekstraksi (`http-upload-ingestion-file`):**
   - Berkas CSV mentah diarsipkan ke `PANARA-raw-staging/{region_code}/{fiscal_year}/{job_id}/raw_{filename}.csv`.
   - *Parser* mengelompokkan baris berdasarkan `sector_code` (menjadi array `budgets`) dan `sp2d_number` (menjadi array `receipts` dengan *nested* array `items`).
   - Hasil ekstraksi disimpan ke `PANARA-raw-staging/{region_code}/{fiscal_year}/{job_id}/extracted_staging.json` dan status *job* diperbarui menjadi **`STAGING`**.
2. **Tahap 2 — Peninjauan Admin (`http-get-ingestion-job-detail` & `PATCH .../status`):**
   - Admin meninjau isi `extracted_staging.json` dan mengubah status *job* menjadi **`APPROVED`** (atau `REJECTED`).
3. **Tahap 3 — Sinkronisasi Permanen Pukul `00.00 WIB` (`http-sync-ingestion-data`):**
   - *Cron job* harian membaca *job* berstatus `APPROVED`, meng-*upsert* tabel `budgets`, menyisipkan `receipts` berstatus `PUBLISHED` beserta seluruh `receipt_items` ke PostgreSQL secara atomik, dan mengubah status *job* menjadi **`SYNCED`**.