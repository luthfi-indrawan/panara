# 🏛️ PANARA — Pantau Negara

> **Platform Transparansi & Akuntabilitas Anggaran Publik End-to-End**  
> Mengubah data APBN/APBD menjadi **Nota Kas (Digital Public Receipt)** yang mudah dipahami warga, memisahkan **Dana Disalurkan vs. Dibelanjakan**, dilengkapi **AI Forensic Auditor** dan ruang **Klarifikasi Resmi Pemerintah**.

---

## 📸 Tangkapan Layar (Preview)

|          Dashboard Makro & Peta Sebaran          |           Rincian Nota Kas & Cek Harga           |
| :----------------------------------------------: | :----------------------------------------------: |
| ![Dashboard Makro](./public/01-landing-page.png) | ![Detail Nota Kas](./public/06-receipt-page.png) |

|            Civic Budget News             |               Portal Admin & Ingestion CSV               |
| :--------------------------------------: | :------------------------------------------------------: |
| ![Civic News](./public/09-news-page.png) | ![Admin Dashboard](./public/01-admin-dashboard-page.png) |

---

## 🔑 Akun Demo untuk Juri (Credentials)

Agar dewan juri dapat langsung mencoba seluruh alur (baik dari sisi **Masyarakat Umum** maupun **Admin Pemerintah Multi-Tier**), silakan gunakan kredensial berikut:

### 1. Sisi Masyarakat Umum (Public Citizen)

- **Metode Login:** Google OAuth 2.0 (login warga yang tersedia)
- **Akses:** Eksplorasi seluruh data anggaran nasional hingga daerah, baca _Civic News_, kirim _feedback_ & _upvote_, serta gunakan simulator pajak pribadi **"Uangmu Jadi Apa?"**.

### 2. Sisi Admin Pemerintah (Multi-Tier Jurisdiction-Scoped RBAC)

| Tingkatan                     | Yurisdiksi (`region_code`) | Email Dinas               | Password       |
| ----------------------------- | -------------------------- | ------------------------- | -------------- |
| **Admin Pemerintah Pusat**    | Nasional (`00`)            | `admin.00@panara.go.id`   | `admin1234567` |
| **Admin Pemerintah Provinsi** | Jawa Barat (`32`)          | `admin.32@panara.go.id`   | `admin1234567` |
| **Admin Kab/Kota**            | Kota Bekasi (`32.75`)      | `admin.3275@panara.go.id` | `admin1234567` |

---

## 🎯 Masalah yang Diselesaikan

1. **Fragmentasi Data:** Data anggaran tersebar di berbagai portal dengan format berbeda (CSV, XLSX, PDF pindaian).
2. **Kurangnya Keterlacakan Makro ke Mikro:** Sulit membedakan antara anggaran yang baru **disalurkan** (pagu/transfer) dan yang sudah **dibelanjakan** (realisasi kas).
3. **Ketiadaan Pembanding Kewajaran Harga:** Warga tidak punya alat untuk menilai apakah harga satuan barang/jasa pengadaan wajar dibanding standar pasar zona wilayahnya.
4. **Keterasingan Warga & Jargon Birokrasi:** Angka triliunan rupiah terasa abstrak dan tidak terhubung dengan kontribusi pajak pribadi.
5. **Buntu Komunikasi Dua Arah:** Tidak ada ruang diskusi terstruktur yang menautkan keluhan warga langsung ke item belanja spesifik beserta klarifikasi resmi instansi.

---

## ✨ Fitur Utama

### 👥 Sisi Masyarakat (Public Citizen)

- **Interactive Macro Dashboard:** Peta sebaran (_Choropleth Map_) & _Sankey Diagram_ aliran dana (Pusat $\rightarrow$ Daerah $\rightarrow$ Sektor $\rightarrow$ Dibelanjakan / Sisa Mengendap).
- **Nota Kas (Digital Public Receipt):** Rincian belanja pemerintah layaknya struk ritel lengkap dengan nomor SP2D, kode RUP, spesifikasi item, vendor, dan **Zone-Adjusted Price Reality Check**.
- **Civic Budget News:** Berita realisasi anggaran yang tertaut langsung ke ID Nota Kas terkait.
- **Citizen Feedback & Upvote:** Ruang apresiasi, pertanyaan, atau pelaporan kejanggalan pada setiap Nota Kas/Berita dengan sistem _1 akun = 1 suara_.
- **"Uangmu Jadi Apa?" (Personal Tax Impact Simulator):** Kalkulator estimasi kontribusi pajak pribadi (PPh 21 & PPN) yang berjalan **100% di sisi klien (_client-side_)** tanpa mengirim data penghasilan ke server.
- **Contextual Forensic Co-Pilot:** Rangkuman cerdas ramah orang awam pada halaman detail Nota Kas untuk menjelaskan kewajaran harga dan istilah teknis birokrasi (SP2D, RUP, KBKI).

### 🏢 Sisi Pemerintah (Multi-Tier Admin)

- **Jurisdiction-Scoped RBAC:** Isolasi akses tulis berbasis kode wilayah Kemendagri (`00` Pusat, 2 digit Provinsi, 4 digit Kab/Kota).
- **Staged CSV Ingestion Pipeline:** Unggah berkas CSV $\rightarrow$ ekstraksi otomatis menjadi _raw JSON_ berstatus `STAGING` $\rightarrow$ tinjauan & persetujuan Admin (`APPROVED`) $\rightarrow$ sinkronisasi permanen terjadwal pukul `00.00 WIB` (`SYNCED`).
- **Official Clarification System:** Penerbitan klarifikasi resmi terverifikasi (_pinned_ di atas diskusi) disertai lampiran bukti PDF yang otomatis melalui penyamaran data pribadi (_PII Redaction_ sesuai UU PDP).
- **Government News Publisher:** CMS ringkas untuk memublikasikan berita realisasi anggaran.
- **Immutable Audit Trail:** Seluruh mutasi data Admin tercatat _append-only_ di tabel `audit_logs`.

### 🤖 AI Forensic Auditor & Automated Civic Newsroom

- **Event-Driven Anomaly Detection:** Dipicu oleh **PostgreSQL Trigger (`pg_net`)** setiap kali Nota Kas dipublikasikan.
- **Pure Tool-Calling:** Terhubung ke database dengan role khusus _Strict Read-Only_ (`PANARA_ai_ro`).
- **Auto-Publish Civic News:** Jika terdeteksi deviasi harga tinggi (`HIGH_DEVIATION`, $> 25\%$ di atas _Adjusted Benchmark_ zona wilayah), sistem otomatis menerbitkan artikel _Civic News_ netral berbasis data.

---

## 🧠 Rumus Zone-Adjusted Price Reality Check

Perbandingan harga dilakukan antar-barang sepadan menggunakan kode **KBKI / e-Katalog** dan kemiripan vektor spesifikasi (`pgvector`), dikalibrasi dengan **Indeks Kemahalan Konstruksi (IKK) BPS**:

$$\text{Adjusted Benchmark} = \text{Median Harga Nasional} \times \text{IKK Wilayah}$$

$$\text{Price Deviation (\%)} = \left(\frac{\text{Harga Satuan} - \text{Adjusted Benchmark}}{\text{Adjusted Benchmark}}\right) \times 100\%$$

Item dengan deviasi $> 25\%$ otomatis diberi penanda **"Perlu Klarifikasi: Deviasi Harga Tinggi"**.

---

## 🛠️ Arsitektur Teknologi (Tech Stack)

| Lapisan              | Teknologi                                                                                               |
| :------------------- | :------------------------------------------------------------------------------------------------------ |
| **Frontend**         | React.js (Vite SPA), deployed on Vercel / Netlify                                                       |
| **Backend REST API** | Go (Golang) + Gin Framework                                                                             |
| **Database**         | PostgreSQL (Supabase / Cloud SQL) + `pgvector` + `pg_net`                                               |
| **Object Storage**   | Supabase Storage / Google Cloud Storage (raw CSV, staging JSON, bukti PDF)                              |
| **Autentikasi**      | Short-lived JWT Access Token (15 menit) + Refresh Token Rotation (`HttpOnly` Cookie) + Google OAuth 2.0 |
| **AI Integration**   | External LLM API via HTTPS SDK (Pure Tool-Calling, Read-Only DB Role)                                   |

---

## 🔗 Tautan Penting

- **Live Backend API:** `https://panara-backend-plum.vercel.app/api/v1`
- **Dokumentasi API:** Lihat file `04-API_CONTRACT.md`
- **Product Requirements Document:** Lihat file `01-PRD.md`

---

## 🚀 Menjalankan Secara Lokal

### 1. Clone Repository

```bash
git clone https://github.com/luthfi-indrawan/panara.git
cd panara
```

### 2. Frontend (React + Vite)

```bash
npm install
npm run dev
```

### 3. Backend (Go + Gin)

```bash
go mod tidy
go run main.go
```

_(Pastikan file `.env` sudah terkonfigurasi sesuai variabel lingkungan yang dibutuhkan: koneksi PostgreSQL, JWT secret, Google OAuth Client ID, dll.)_

---

## 🛡️ Keamanan & Kepatuhan

- **Strict Jurisdiction Isolation:** Validasi `claims.region_code` di level middleware dan database trigger.
- **UU PDP (UU No. 27 Tahun 2022):** Penyamaran NPWP vendor (`SHA-256` hash), _PII Redaction_ pada lampiran PDF klarifikasi, dan eksekusi simulator pajak 100% _client-side_.
- **Immutable Audit Logs:** Admin tidak dapat melakukan _hard delete_ maupun mengubah riwayat `audit_logs`.

---

Dibuat untuk mewujudkan transparansi anggaran negara dan daerah yang lebih terbuka dan mudah diakses oleh seluruh masyarakat Indonesia.
