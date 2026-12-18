---
name: PANARA Design System
description: Editorial civic-trust design system for PANARA (Pantau Negara) — public budget transparency portal and multi-tier government admin console.
version: 1.0.0
mode: light-only

colors:
canvas:
warm_white: "#FAF8F4"
pure_white: "#FFFFFF"
paper_receipt: "#FCFBF7"
surface_subtle: "#F3EFE8"
surface_navy_deep: "#0B1628"
ink:
primary: "#111318"
secondary: "#4A4F5A"
muted: "#737885"
inverse: "#FAF8F4"
brand:
navy: "#0F2544"
navy_hover: "#16335E"
navy_soft: "#EBF0F6"
gold: "#B8892E"
gold_bright: "#C99A3B"
gold_soft: "#F7F1E1"
border:
hairline: "#E4DFD5"
strong: "#C9C2B6"
receipt_dash: "#C4BEB2"
accent_semantic:
allocated: "#0F2544"
spent: "#1C5D4B"
unspent: "#8A8F99"
normal: "#1C5D4B"
normal_bg: "#EBF4F1"
anomaly_high: "#B42318"
anomaly_high_bg: "#FDECEC"
anomaly_warn: "#B45309"
anomaly_warn_bg: "#FEF3E2"
clarified: "#1D4ED8"
clarified_bg: "#EEF3FF"
distinct_emphasis: "#0E7490"

typography:
fontFamily:
sans: "'Public Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
scale:
display: { size: "3.5rem", lineHeight: "1.08", letterSpacing: "-0.025em", weight: 700 }
h1: { size: "2.5rem", lineHeight: "1.15", letterSpacing: "-0.02em", weight: 700 }
h2: { size: "1.75rem", lineHeight: "1.22", letterSpacing: "-0.015em", weight: 600 }
h3: { size: "1.25rem", lineHeight: "1.3", letterSpacing: "-0.01em", weight: 600 }
body_lg: { size: "1.125rem", lineHeight: "1.6", weight: 400 }
body: { size: "0.9375rem", lineHeight: "1.6", weight: 400 }
body_sm: { size: "0.875rem", lineHeight: "1.5", weight: 400 }
caption: { size: "0.75rem", lineHeight: "1.4", letterSpacing: "0.02em", weight: 500 }
receipt_mono: { size: "0.8125rem", lineHeight: "1.55", letterSpacing: "0.01em", weight: 400 }

spacing:
base: "4px"
container_public: "1280px"
container_receipt: "460px"
section_y_desktop: "88px"
section_y_mobile: "52px"
admin_sidebar: "248px"

rounded:
none: "0px"
editorial: "2px"
sm: "4px"
md: "6px"
pill: "9999px"

shadow:
none: "none"
float_soft: "0 12px 32px -12px rgba(15, 37, 68, 0.08), 0 4px 12px -4px rgba(17, 19, 24, 0.04)"
receipt_paper: "0 18px 40px -16px rgba(17, 19, 24, 0.12), 0 2px 6px rgba(17, 19, 24, 0.04)"
popover: "0 16px 40px -8px rgba(15, 37, 68, 0.14)"

motion:
duration:
fast: "180ms"
base: "280ms"
slow: "420ms"
timingFunction:
editorial: "cubic-bezier(0.22, 1, 0.36, 1)"
ui: "cubic-bezier(0.4, 0, 0.2, 1)"
reducedMotion: "respect"

---

# DESIGN.md — PANARA (Pantau Negara)

Dokumen ini adalah sumber kebenaran tunggal (_single source of truth_) untuk seluruh keputusan visual, tipografi, tata letak, gerak, dan komponen **PANARA**. Digunakan oleh developer dan AI coding agent agar tampilan portal publik maupun console Admin tetap konsisten, berwibawa, dan jauh dari estetika template generik.

---

## 1. Overview

**PANARA** adalah platform transparansi dan akuntabilitas anggaran publik Indonesia. Arah visualnya adalah **Editorial Institutional Trust** — terasa seperti gabungan jurnal investigasi data nasional, laporan tahunan lembaga negara modern, dan dokumen finansial yang sangat rapi.

- **Skema Tema:** **Light-Only**. Tidak ada _dark mode toggle_. Seluruh halaman berdiri di atas kanvas **putih hangat** (`#FAF8F4`) untuk menghindari kesan silau putih klinis sekaligus menumbuhkan rasa tepercaya dan nyaman dibaca lama.
- **Karakter Visual:** Tenang, bersih, minim kotak (_minimal cards_). Hirarki dibangun lewat **tipografi tegas, ruang kosong lega, garis pemisah tipis (_hairline rules_), dan _float soft shadow_ yang sangat hemat**.
- **Dua Dunia, Satu Sistem:**
  - **Portal Publik (`/` sampai `/uangmu-jadi-apa`):** Editorial, lega, memakai Vanta.js Waves di hero, Lenis + GSAP ScrollTrigger halus, Rough Notation untuk penekanan, dan **Nota Kas** bergaya struk kertas fisik.
  - **Console Admin (`/admin/*`):** Tetap memakai token warna & tipografi yang sama, namun **tanpa Lenis/GSAP/Vanta** agar navigasi sidebar, tabel data, dan _staging review_ terasa instan dan presisi.

---

## 2. Colors

Palet utama bertumpu pada empat warna otoritas (**Warm White, Biru Navy, Gold, Black**) dengan satu warna penegas yang sengaja berbeda untuk membedakan data anggaran dan aksi penting.

### 2.1 Warna Inti (Brand & Surface)

| Peran                  | Nama Token      | Hex       | Penggunaan                                                                                                                                                                             |
| :--------------------- | :-------------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Background Utama**   | `warm_white`    | `#FAF8F4` | Latar belakang utama seluruh halaman publik dan admin.                                                                                                                                 |
| **Surface Bersih**     | `pure_white`    | `#FFFFFF` | Area tabel utama, panel mengambang (_float_), modal, input form.                                                                                                                       |
| **Kertas Nota Kas**    | `paper_receipt` | `#FCFBF7` | Khusus komponen struk kertas fisik **Nota Kas**.                                                                                                                                       |
| **Primary (Otoritas)** | `navy`          | `#0F2544` | Tombol utama, header tabel/sidebar aktif, link aktif, dan aliran data utama (`Disalurkan`).                                                                                            |
| **Secondary / Ink**    | `primary`       | `#111318` | Judul utama, angka KPI besar, garis penekanan editorial.                                                                                                                               |
| **Accent Prestise**    | `gold`          | `#B8892E` | Aksen tipis (border aktif 2px, penanda _Official Clarification_, highlight kecil **Rough Notation**, lencana verifikasi). **Jangan** dipakai sebagai warna teks panjang di atas putih. |
| **Garis Pemisah**      | `hairline`      | `#E4DFD5` | Pembatas antar-seksi dan baris tabel agar tidak perlu membungkus semuanya dengan _card_.                                                                                               |

### 2.2 Warna Penegas & Semantik Data

Untuk menjaga ketenangan visual, gunakan **warna penegas berbeda (`#0E7490` — Deep Teal)** hanya pada tautan silang/CTA sekunder penting atau indikator **AI Forensic Co-Pilot**, sementara indikator harga dan serapan memakai warna semantik tegas:

- **Dana Disalurkan (`allocated`):** `#0F2544` (Biru Navy)
- **Dana Dibelanjakan (`spent`):** `#1C5D4B` (Deep Emerald)
- **Sisa Mengendap (`unspent`):** `#8A8F99` (Warm Slate)
- **Flag `NORMAL`:** Teks `#1C5D4B` di atas latar `#EBF4F1`
- **Flag `HIGH_DEVIATION` (Anomali > 25%):** Teks `#B42318` (Merah Tegas) di atas latar `#FDECEC`
- **Peringatan / Perlu Tinjauan:** Teks `#B45309` (Amber) di atas latar `#FEF3E2`
- **Flag `CLARIFIED` (Sudah Diklarifikasi):** Teks `#1D4ED8` di atas latar `#EEF3FF`
- **Penegas Khusus (`distinct_emphasis`):** `#0E7490` (Deep Teal) — dipakai hemat untuk rangkuman AI Co-Pilot, filter aktif tertentu, atau link verifikasi.

---

## 3. Typography

Seluruh aplikasi memakai **Public Sans** (keluarga font yang dirancang khusus untuk layanan publik digital karena sangat jernih dan tepercaya) dipadukan dengan **JetBrains Mono** khusus untuk struk Nota Kas, nomor SP2D, kode wilayah Kemendagri, dan nominal angka agar lurus sejajar.

- **Aturan Angka Wajib:** Semua nilai Rupiah, persentase serapan, `deviation_pct`, dan `ikk_index` **wajib** memakai `font-variant-numeric: tabular-nums`.
- **Minimalisasi Warna Teks:** Judul dan angka utama memakai `#111318`, paragraf memakai `#4A4F5A`, metadata memakai `#737885`.

| Level            | Ukuran             | Weight | Line Height | Tracking   | Peruntukan                                                      |
| :--------------- | :----------------- | :----- | :---------- | :--------- | :-------------------------------------------------------------- |
| **Display**      | `3.5rem` (56px)    | `700`  | `1.08`      | `-0.025em` | Hero judul utama di `/`                                         |
| **H1**           | `2.5rem` (40px)    | `700`  | `1.15`      | `-0.02em`  | Judul halaman publik (`/nota-kas`, `/berita`, `/wilayah/:code`) |
| **H2**           | `1.75rem` (28px)   | `600`  | `1.22`      | `-0.015em` | Judul seksi editorial & KPI utama                               |
| **H3**           | `1.25rem` (20px)   | `600`  | `1.30`      | `-0.01em`  | Sub-judul bagian, judul berita, header panel                    |
| **Body Lg**      | `1.125rem` (18px)  | `400`  | `1.60`      | `0`        | Lead paragraph di hero & ringkasan artikel                      |
| **Body**         | `0.9375rem` (15px) | `400`  | `1.60`      | `0`        | Teks utama, isi artikel, tabel                                  |
| **Caption**      | `0.75rem` (12px)   | `500`  | `1.40`      | `0.02em`   | Label kolom, metadata tanggal, badge status (UPPERCASE tipis)   |
| **Receipt Mono** | `0.8125rem` (13px) | `400`  | `1.55`      | `0.01em`   | Seluruh isi struk kertas **Nota Kas**, SP2D, RUP, KBKI          |

---

## 4. Layout

**Prinsip Utama: Minimalisir Card.** Jangan membungkus setiap potongan informasi dalam kotak ber-border. Susun konten seperti halaman majalah/jurnal editorial: gunakan grid terbuka, margin lega, dan garis tipis horizontal (`border-b border-[#E4DFD5]`).

- **Public Container:** Maksimal `1280px` dengan padding horizontal `24px` (mobile) / `48px` (desktop).
- **Jarak Antar-Seksi:** `52px` di mobile, `88px` di desktop.
- **Admin Layout:** Sidebar tetap di kiri (`248px`, latar `#0F2544` Navy atau `#FFFFFF` dengan garis kanan `#E4DFD5` dan indikator aktif Gold `#B8892E`). Area kerja di kanan berlatar `#FAF8F4` dengan _padding_ `28px–32px`.
- **Halaman Detail Nota Kas (`/nota-kas/:id`):** Grid asimetris 2 kolom di desktop:
  - **Kolom Kiri (420px–460px, `sticky`):** Struk kertas fisik **Nota Kas**.
  - **Kolom Kanan (sisa ruang):** **Klarifikasi Resmi Pemerintah** (di-pin paling atas bila ada), **AI Forensic Co-Pilot**, Jejak Audit Publik, dan **Thread Feedback Warga**.

---

## 5. Elevation and Depth

PANARA tidak memakai tumpukan _glassmorphism_ atau _shadow_ tebal. Kedalaman dibangun dalam 3 tingkat saja:

1. **Level 0 — Flat Canvas (`#FAF8F4`):** Mayoritas seksi, KPI strip (hanya dipisah garis vertikal/horizontal tipis), daftar berita, dan daftar pencarian Nota Kas.
2. **Level 1 — Float Soft Shadow (`shadow-float-soft`):** Dipakai **khusus** pada elemen yang memang perlu terangkat dari kanvas, seperti panel filter mengambang, container **Peta/Sankey**, modal, dan panel Admin utama:
   `0 12px 32px -12px rgba(15, 37, 68, 0.08), 0 4px 12px -4px rgba(17, 19, 24, 0.04)`
3. **Level 2 — Paper Receipt Shadow (`shadow-receipt-paper`):** Khusus untuk **Struk Kertas Fisik Nota Kas** agar benar-benar terasa seperti dokumen fisik yang diletakkan di atas meja:
   `0 18px 40px -16px rgba(17, 19, 24, 0.12), 0 2px 6px rgba(17, 19, 24, 0.04)`

---

## 6. Shapes

Seluruh sudut dibuat **editorial — tegas namun tidak kasar**, menghindari sudut bulat ekstrem seperti aplikasi _playful_ atau startup konsumen.

- **Tombol, Input, Select, Tabel, Panel Utama:** `2px`–`4px` (`rounded-editorial` / `rounded-sm`).
- **Container Float / Modal / Drawer:** `6px` (`rounded-md`).
- **Struk Kertas Nota Kas:** Atas `0px` (lurus rapi), **bawah bertepi gerigi (_serrated receipt edge_)** menggunakan SVG mask atau CSS `radial-gradient` zigzag halus.
- **Badge Status / Filter Tag:** `2px` (kotak kecil tegas dengan huruf `11px–12px` _medium/semibold_), bukan kapsul penuh, kecuali tombol avatar pengguna (`9999px`).

---

## 7. Components

### 7.1 Struk Kertas Fisik — **Nota Kas** (`ReceiptPaper.jsx`)

Ini adalah _signature component_ PANARA.

- Latar `#FCFBF7` (lebih hangat sedikit dari kanvas), lebar optimal `420px–460px`, _shadow_ `receipt_paper`, tepi bawah bergerigi halus.
- Seluruh angka, kuantitas, harga satuan, dan kode referensi memakai **JetBrains Mono** (`tabular-nums`).
- Header struk: Logo/wordmark **PANARA** rata tengah, nama wilayah & OPD, nomor **SP2D**, kode **RUP**, tanggal transaksi, dan stempel teks tipis status bayar (`LUNAS` dengan border `#1C5D4B`).
- Pemisah antar-blok memakai garis putus-putus horizontal (`border-b border-dashed border-[#C4BEB2]`).
- Setiap item deviasi tinggi (`HIGH_DEVIATION`) diberi penanda baris kiri merah tipis `2px` (`#B42318`) dan keterangan deviasi harga vs patokan zona (`+X%`).

### 7.2 Buttons & Links

- **Primary Button:** Latar `#0F2544` (Navy), teks `#FAF8F4`, sudut `2px`, padding `12px 20px`. Hover: `#16335E`.
- **Secondary / Outline Button:** Transparan, border `1px solid #111318`, teks `#111318`. Hover: latar `#111318` teks `#FAF8F4`.
- **Editorial Accent Action:** Garis bawah tipis `2px solid #B8892E` (Gold) untuk aksi sekunder seperti _"Lihat Semua Nota Kas →"_.

### 7.3 Tables & Catalog Rows (Minim Card)

- Untuk `/nota-kas`, `/radar-anomali`, dan `/admin/*`, gunakan **tabel terbuka / list rows** berlatar transparan atau `#FFFFFF` dengan `border-b border-[#E4DFD5]`, **bukan grid kartu berkotak-kotak**.
- Header tabel: `12px` uppercase, `tracking-wider`, warna `#737885`, garis bawah `1px solid #111318`.
- Hover baris: latar `#F3EFE8` (halus, tanpa _lift_ atau _scale_).

### 7.4 Visualisasi Data (Sankey Diagram & Peta Indonesia)

Palet **monokrom / 2–3 warna + sorotan merah-amber khusus anomali**:

- **Sankey Diagram:**
  - Node Wilayah / Sektor: `#0F2544` (Navy) & gradasi netral abu-slate (`#334155`, `#64748B`).
  - Aliran **Dibelanjakan**: `#1C5D4B` (Deep Emerald) atau Navy solid.
  - Aliran **Sisa Mengendap**: `#D6D1C6` (Warm Gray).
- **Peta Choropleth Indonesia:**
  - Skala netral 3–4 tingkat berbasis **Navy pucat ke Navy pekat** (`#EBF0F6` → `#9DB2CE` → `#496A96` → `#0F2544`) untuk tingkat serapan anggaran.
  - **Sorotan Anomali:** Wilayah atau titik dengan item `HIGH_DEVIATION` yang belum diklarifikasi diberi _marker/outline_ **Merah (`#B42318`)** atau **Amber (`#B45309`)** agar langsung menonjol di atas peta netral.

### 7.5 Klarifikasi Resmi & AI Forensic Co-Pilot

- **Klarifikasi Resmi (Pinned):** Latar `#FFFFFF` dengan garis kiri tegas `3px solid #B8892E` (Gold) dan `shadow-float-soft`. Dilengkapi lencana _"Klarifikasi Resmi Pemerintah Terverifikasi"_.
- **AI Forensic Co-Pilot:** Tanpa border berat — cukup blok `#F3EFE8` dengan aksen garis atas/kiri `2px solid #0E7490` (Deep Teal), rangkuman bahasa sehari-hari, dan _accordion_ kamus mini istilah teknis (`SP2D`, `RUP`, `KBKI`).

---

## 8. Motion & Efek Visual (Termasuk Rekomendasi Vanta.js Waves)

Intensitas animasi: **halus dan cepat (`180ms–420ms`)**, memakai kurva `cubic-bezier(0.22, 1, 0.36, 1)`. Wajib menghormati `prefers-reduced-motion`.

### Rekomendasi Penempatan **Vanta.js Waves**

Agar terasa berwibawa dan **tidak** bikin halaman berat atau teks susah dibaca:

1. **Lokasi Utama — Hero Section di Landing Page (`/`):**
   - Pasang Vanta `WAVES` sebagai _background_ penuh hanya di area Hero (`min-h-[78vh]` sampai `85vh`).
   - **Konfigurasi warna agar selaras:** `backgroundColor: 0x0B1628` (Deep Navy), `color: 0x16335E` (Navy Surface) — ombak bergerak sangat pelan (`waveSpeed: 0.45`, `waveHeight: 14`, `shininess: 22`, `zoom: 0.85`). Teks hero putih hangat `#FAF8F4` dengan aksen garis bawah Gold `#C99A3B` akan terlihat sangat tajam dan premium.
   - **Transisi ke bawah:** Section di bawah hero langsung masuk ke kanvas putih hangat `#FAF8F4` sehingga kontras dramatisnya hanya terjadi di pembuka.
2. **Lokasi Opsional Kedua — Banner Login Admin (`/admin/login`):**
   - Dipasang tipis di panel sisi kiri layar login (`split-screen`) dengan ombak sangat pelan. **Jangan** dipasang di `/nota-kas`, `/berita`, atau dashboard `/admin/*`.

### Pembagian Tugas Animasi Lainnya

- **Lenis + GSAP ScrollTrigger (hanya sisi publik):** Smooth scroll halus (`lerp: 0.08`) dan _word/line reveal_ cepat pada judul editorial serta angka KPI.
- **Rough Notation (`react-rough-notation`):** Dipakai sangat hemat — hanya 1 garis bawah/highlight **Gold (`#C99A3B`)** pada kata kunci hero dan 1 lingkaran/coretan **Merah (`#B42318`)** pada angka deviasi harga tinggi.
- **Framer Motion:** Untuk perpindahan tab, _drawer_, modal JSON Diff, dan mikro-interaksi hover.
- **Lottie (`lottie-react`):** Khusus halaman `404`, _empty state_ pencarian kosong, dan indikator loading ringkas AI Co-Pilot.

---

## 9. Do's and Don'ts (Anti AI-Slop Checklist)

### Do's

- **DO** biarkan kanvas putih hangat `#FAF8F4` bernapas — gunakan garis tipis `#E4DFD5` untuk memisahkan konten, bukan membungkus semuanya dengan kotak.
- **DO** jadikan **Nota Kas** benar-benar terasa seperti struk kertas fisik (`#FCFBF7`, JetBrains Mono, garis putus-putus, tepi bawah gerigi).
- **DO** gunakan `tabular-nums` pada seluruh nominal uang, persen, dan kode referensi.
- **DO** jaga warna **Gold (`#B8892E`)** tetap sebagai aksen tipis (1–5% luas layar), bukan warna blok besar.
- **DO** pisahkan fokus `/admin`: cepat, rapat, zero Vanta, zero Lenis.

### Don'ts

- **DON'T** tambahkan toggle Dark Mode — aplikasi ini sengaja Light-Only.
- **DON'T** gunakan _gradient_ ungu-biru neon, efek _glow_ berlebihan, atau _glassmorphism_ kabur pada setiap kartu.
- **DON'T** menaruh Vanta.js di belakang tabel data, artikel berita, atau struk Nota Kas.
- **DON'T** pakai Bento Grid 3 kolom seragam dengan border + shadow di semua seksi.
- **DON'T** warnai Sankey Diagram atau Peta Indonesia seperti pelangi — patuhi palet monokrom/Navy-Emerald + highlight Merah-Amber khusus anomali.
- **DON'T** gunakan sudut `rounded-2xl` / `rounded-3xl` yang membuat aplikasi terasa terlalu kasual untuk portal transparansi negara.
