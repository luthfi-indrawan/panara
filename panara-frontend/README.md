# PANARA (Pantau Negara) — Frontend Web Application

Frontend *production-ready* untuk platform transparansi anggaran publik **PANARA (Pantau Negara)** berbasis **React 19 + Vite 6 + Tailwind CSS v4**.

## 1. Prasyarat
- **Node.js** `>= 20.x` (disarankan LTS 22.x)
- **npm** `>= 10.x`

## 2. Instalasi & Menjalankan (Windows PowerShell Friendly)
```powershell
Copy-Item .env.example .env
npm install
npm run dev
```
Untuk *build* produksi dan *preview*:
```powershell
npm run build
npm run preview
```

## 3. Variabel Lingkungan (`.env`)
| Variabel | Keterangan |
| :--- | :--- |
| `VITE_API_BASE_URL` | Base URL REST API (contoh: `https://panara-backend-plum.vercel.app/api/v1`). Untuk dev lokal dengan Vite proxy (`/api`), ubah ke `/api/v1`. |
| `VITE_GOOGLE_CLIENT_ID` | Client ID Google OAuth 2.0 untuk login warga di `/masuk`. |
| `VITE_CAPTCHA_SITE_KEY` | Site Key Cloudflare Turnstile untuk form feedback warga. |

> **Catatan `SameSite=Strict` Cookie saat Dev Lokal:**
> Karena backend mengirim cookie `panara_refresh_token` dengan atribut `HttpOnly; Secure; SameSite=Strict`, gunakan proxy Vite (`/api` di `vite.config.js`) dengan menyetel `VITE_API_BASE_URL=/api/v1` pada `.env` lokal apabila backend lintas-domain memblokir cookie.

## 4. Versi Library & Alasan Kompatibilitas
- **`three@0.134.0` + `vanta@^0.5.24`**: Di-pin ke `three@0.134.0` karena Vanta Waves 0.5.24 bergantung pada properti WebGL/buffer geometry Three.js seri 0.134; versi Three.js yang lebih baru berisiko menyebabkan *runtime error* pada shader/geometry.
- **`rough-notation@^0.5.1` (vanilla wrapper)**: Dibungkus langsung di `src/components/motion/RoughAccent.jsx` memakai `useRef` + `useEffect` agar bebas konflik *peer dependency* dengan React 19.
- **`tailwindcss@^4.1.3` + `@tailwindcss/vite@^4.1.3`**: Menggunakan konfigurasi CSS-first (`@import "tailwindcss";` + `@theme`) tanpa `tailwind.config.js`.
- **`lenis@^1.2.3` + `gsap@^3.12.7`**: Di-scope ketat hanya pada `PublicLayout` dan tidak diaktifkan di `AdminLayout`.

## 5. Mengganti Data Peta Indonesia
Aset peta offline berada di `public/geo/indonesia-islands.json` (berisi poligon pulau utama, `island_groups`, dan `province_centers`). Anda dapat menggantinya dengan GeoJSON batas provinsi/kab-kota penuh selama tetap mempertahankan properti `region_code` yang sesuai standar Kemendagri.

## 6. Catatan 4 Celah API Contract untuk Tim Backend
1. **`GET /api/v1/news/:slug/feedbacks`**: Path memakai `:slug`, namun deskripsi meminta UUID `news_id`. Isolasi ada di `src/services/feedback.service.js` (`NEWS_FEEDBACK_IDENTIFIER_MODE = 'slug'`).
2. **Tidak ada `GET /api/v1/admin/receipts/:id`**: Halaman edit `/admin/nota-kas/:id/edit` memakai `location.state`, dengan fallback ke endpoint publik `GET /api/v1/receipts/:id` bila berstatus `PUBLISHED`, dan pesan informatif bila draf `STAGING`/`ARCHIVED` di-refresh.
3. **Tidak ada `GET /api/v1/admin/news/:id`**: Strategi serupa diterapkan pada `/admin/berita/:id/edit`.
4. **Tidak ada `GET /api/v1/admin/feedbacks`**: Moderasi dilakukan inline pada halaman detail Nota Kas/Berita untuk Admin pemilik wilayah, serta tersedia form moderasi berbasis input UUID `feedback_id` pada tab Moderasi di `/admin/klarifikasi`.
