# API Contract Specification: PANARA (HTTP-Only Architecture)

| Metadata Dokumen      | Keterangan                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| **Versi Dokumen**     | `v1.1.0-http-only`                                                                               |
| **Base URL (Local)**  | `http://localhost:8080/api/v1`                                                                   |
| **Protokol & Format** | HTTP / REST JSON (`Content-Type: application/json; charset=utf-8`)                               |
| **Konvensi Penamaan** | `snake_case` untuk seluruh _field_ JSON dan parameter kueri; komunikasi sinkron via HTTP Service |
| **Arsitektur**        | HTTP-Only Services (tanpa GCP Pub/Sub, Cloud Scheduler, atau Cloud Storage)                      |

---

## Standar Autentikasi & HTTP Response Envelope

### 1.1 Struktur JWT Access Token (`Authorization: Bearer <token>`)

Token akses memiliki masa berlaku singkat **15 menit (`900` detik)** dan disimpan di memori sisi klien (_in-memory_)[cite: 1, 2].

```json
{
  "iss": "panara-auth-service",
  "sub": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "jti": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "role": "ADMIN",
  "region_code": "32.75",
  "iat": 1796391480,
  "exp": 1796392380
}
```

### 1.2 Standard Response Envelope

Seluruh _endpoint_ HTTP REST wajib mengikuti format berikut:

#### A. Sukses — Single Resource / Action (`200 OK`, `201 Created`)

```json
{
  "code": 200,
  "message": "Pesan deskriptif keberhasilan operasi",
  "result": {}
}
```

#### B. Sukses — Paginated List (`200 OK`)

```json
{
  "code": 200,
  "message": "Daftar data berhasil diambil",
  "result": {
    "data": [],
    "metadata": {
      "page": 1,
      "limit": 20,
      "total_items": 42,
      "total_pages": 3,
      "has_next": true,
      "has_prev": false
    }
  }
}
```

#### C. Gagal — Error Envelope (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`)

```json
{
  "code": 400,
  "message": "Ringkasan penyebab kegagalan",
  "error": "Detail penyebab error atau informasi validasi"
}
```

---

## 1. Domain 1: `auth-service`

Layanan HTTP gerbang autentikasi dan manajemen sesi terpusat untuk masyarakat umum (_Public Citizen_) maupun perwakilan pemerintah (_Multi-Tier Government Admin_).

### 1.1 `http-user-oauth-login`

- **name:** `http-user-oauth-login`
- **endpoint:** `/api/v1/auth/user/oauth`
- **method:** `POST`
- **bearer:** `false` (Public Endpoint)
- **description:**
- **Apa & Tujuan:** Mengautentikasi atau mendaftarkan akun masyarakat umum (_Public Citizen_) menggunakan Google OAuth 2.0 `id_token`, lalu menerbitkan pasangan sesi berupa _Access Token_ JWT berumur 15 menit dan _Refresh Token_ melalui `HttpOnly` cookie.
- **Sumber Data:**
- Eksternal: Google OAuth2 Public JWKS & Token Verification.
- PostgreSQL `users`: `id`, `email`, `full_name`, `avatar_url`, `auth_provider`, `provider_subject_id`, `is_verified`, `is_banned`.
- PostgreSQL `refresh_tokens`: `id`, `family_id`, `user_id`, `token_hash`, `user_agent`, `ip_address`, `expires_at`.

- **Algoritma & Alur Eksekusi:**

1. Validasi keberadaan dan format string `id_token` pada _request body_.
2. Verifikasi tanda tangan kriptografi JWT `id_token` terhadap Google Public JWKS; pastikan klaim `aud` sesuai dengan `GOOGLE_CLIENT_ID`, `iss` berasal dari `accounts.google.com`, dan waktu kedaluwarsa `exp > now`. Ekstrak klaim `sub`, `email`, `name`, dan `picture`.
3. Cari baris di tabel `users` berdasarkan `email`.
4. **Registrasi Otomatis / Validasi Status:**

- Jika belum terdaftar: jalankan `INSERT` ke `users` dengan `auth_provider = 'GOOGLE'`, `provider_subject_id = sub`, `is_verified = FALSE`, `is_banned = FALSE`.
- Jika sudah terdaftar: periksa kolom `is_banned`. Jika `is_banned == TRUE`, tolak permintaan dengan status `403 Forbidden`. Jika aktif, mutakhirkan `provider_subject_id` dan `avatar_url` bila ada perubahan.

5. **Penerbitan Sesi:** Bangkitkan 32-byte _cryptographically secure random bytes_ (encode Base64URL) sebagai `raw_refresh_token`, hitung hash `SHA-256` (`token_hash`), buat UUID baru untuk `family_id`, dan simpan baris baru ke `refresh_tokens` dengan `user_id = user.id` serta `expires_at = NOW() + INTERVAL '7 days'`.
6. Bangkitkan JWT _Access Token_ (TTL 900 detik) dengan klaim `sub = user.id`, `role = "USER"`, `region_code = null`, dan `jti` UUIDv4 unik.
7. Pasang cookie `panara_refresh_token` melalui header `Set-Cookie` (`HttpOnly; Secure; SameSite=Strict`) dan kembalikan `access_token` beserta objek profil warga di dalam `result`.

- **request:**
- **Headers:**

```http
Content-Type: application/json
User-Agent: Mozilla/5.0 (...)

```

- **Body:**

```json
{
  "id_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6IjFlOWdkazcifQ..."
}
```

- **response:**
- **Success (`200 OK`):**
- **Response Headers:**

```http
Set-Cookie: panara_refresh_token=dGhpcy1pcy1hLXJhbmRvbS1yZWZyZXNoLXRva2Vu...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=604800

```

- **Body:**

```json
{
  "code": 200,
  "message": "Autentikasi warga berhasil",
  "result": {
    "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
    "token_type": "Bearer",
    "expires_in": 900,
    "actor_type": "USER",
    "user": {
      "id": "a1b2c3d4-e5f6-4789-a012-3456789abcde",
      "email": "budi.santoso@gmail.com",
      "full_name": "Budi Santoso",
      "avatar_url": "[https://lh3.googleusercontent.com/a/ACg8ocK](https://lh3.googleusercontent.com/a/ACg8ocK)...",
      "is_verified": false
    }
  }
}
```

- **Error (`401 Unauthorized` — Token OAuth Tidak Valid):**

```json
{
  "code": 401,
  "message": "Gagal melakukan autentikasi OAuth",
  "error": "INVALID_OAUTH_TOKEN: Token Google OAuth tidak valid atau telah kedaluwarsa"
}
```

- **Error (`403 Forbidden` — Akun Diblokir):**

```json
{
  "code": 403,
  "message": "Akses akun ditolak",
  "error": "ACCOUNT_BANNED: Akun Anda dinonaktifkan karena melanggar kebijakan komunitas"
}
```

---

### 1.2 `http-admin-login`

- **name:** `http-admin-login`
- **endpoint:** `/api/v1/auth/admin/login`
- **method:** `POST`
- **bearer:** `false` (Public Endpoint — Dilindungi Rate Limiter Redis)
- **description:**
- **Apa & Tujuan:** Mengautentikasi operator atau pejabat instansi pemerintah (_Multi-Tier Government Admin_) menggunakan email dinas dan kata sandi, serta mengikat klaim yurisdiksi `region_code` ke dalam JWT _Access Token_.
- **Sumber Data:**
- Redis: `ratelimit:admin_login:{ip}` (pencegahan serangan _brute-force_).
- PostgreSQL `admins`: `id`, `region_code`, `email`, `password_hash`, `full_name`, `nip`, `department_name`, `is_active`, `last_login_at`.
- PostgreSQL `regions`: `region_code`, `name`, `level`.
- PostgreSQL `refresh_tokens`: `id`, `family_id`, `admin_id`, `token_hash`, `user_agent`, `ip_address`, `expires_at`.

- **Algoritma & Alur Eksekusi:**

1. Periksa kunci Redis `ratelimit:admin_login:{ip}`; jika percobaan gagal melebihi 5 kali dalam jendela 15 menit, tolak dengan `429 Too Many Requests`.
2. Normalisasi `email` (`strings.ToLower(strings.TrimSpace(email))`), lalu lakukan kueri `SELECT` pada tabel `admins` dengan `JOIN` ke tabel `regions` berdasarkan `region_code`.
3. Jika baris tidak ditemukan, jalankan perbandingan _dummy hash_ Argon2id (mitigasi _timing side-channel attack_) lalu kembalikan `401 Unauthorized`.
4. Verifikasi kecocokan `password` terhadap `admins.password_hash` menggunakan **Argon2id**. Jika tidak cocok, inkremen penghitung gagal di Redis dan kembalikan `401 Unauthorized`.
5. Periksa `admins.is_active`. Jika `FALSE`, kembalikan `403 Forbidden`.
6. Dalam transaksi database atomik: perbarui `admins.last_login_at = NOW()`, bangkitkan `raw_refresh_token`, hitung hash `SHA-256`, buat `family_id` baru, dan simpan ke `refresh_tokens` dengan `admin_id = admin.id`.
7. Bangkitkan JWT _Access Token_ (15 menit) dengan klaim `sub = admin.id`, `role = "ADMIN"`, `region_code = admin.region_code`, dan `jti`.
8. Pasang `HttpOnly` cookie `panara_refresh_token` dan kembalikan _access token_ beserta detail instansi Admin di dalam `result`.

- **request:**
- **Headers:**

```http
Content-Type: application/json

```

- **Body:**

```json
{
  "email": "operator.bpkad@bekasikota.go.id",
  "password": "Str0ngGovPassword!2026"
}
```

- **response:**
- **Success (`200 OK`):**
- **Response Headers:**

```http
Set-Cookie: panara_refresh_token=YWRtaW4tcmVmcmVzaC10b2tlbi1zZWN1cmU...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=604800

```

- **Body:**

```json
{
  "code": 200,
  "message": "Autentikasi Admin instansi berhasil",
  "result": {
    "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
    "token_type": "Bearer",
    "expires_in": 900,
    "actor_type": "ADMIN",
    "admin": {
      "id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
      "email": "operator.bpkad@bekasikota.go.id",
      "full_name": "Raden Dimas Pratama, S.E.",
      "nip": "198805142015031004",
      "department_name": "BPKAD Kota Bekasi",
      "region": {
        "region_code": "32.75",
        "name": "Pemerintah Kota Bekasi",
        "level": 3
      }
    }
  }
}
```

- **Error (`401 Unauthorized` — Kredensial Salah):**

```json
{
  "code": 401,
  "message": "Autentikasi Admin gagal",
  "error": "INVALID_CREDENTIALS: Email dinas atau kata sandi tidak sesuai"
}
```

- **Error (`403 Forbidden` — Akun Admin Dinonaktifkan):**

```json
{
  "code": 403,
  "message": "Akses Admin ditolak",
  "error": "ADMIN_INACTIVE: Akun Admin ini telah dinonaktifkan oleh administrator tingkat atas"
}
```

---

### 1.3 `http-refresh-token`

- **name:** `http-refresh-token`
- **endpoint:** `/api/v1/auth/refresh`
- **method:** `POST`
- **bearer:** `false` (Memerlukan `HttpOnly` Cookie: `panara_refresh_token`)
- **description:**
- **Apa & Tujuan:** Memperbarui JWT _Access Token_ menggunakan mekanisme **Refresh Token Rotation** sekaligus mendeteksi pencurian sesi apabila token lama yang telah dirotasi digunakan kembali (_Token Reuse Detection_).
- **Sumber Data:**
- Cookie: `panara_refresh_token`.
- PostgreSQL `refresh_tokens`: `id`, `family_id`, `user_id`, `admin_id`, `token_hash`, `replaced_by_id`, `is_revoked`, `revoked_reason`, `expires_at`.
- PostgreSQL `users` dan `admins` (untuk verifikasi status aktif pemilik sesi).

- **Algoritma & Alur Eksekusi:**

1. Ekstrak cookie `panara_refresh_token`. Jika tidak ada, kembalikan `401 Unauthorized`.
2. Hitung hash `SHA-256` dari nilai cookie tersebut (`incoming_hash`), lalu mulai transaksi database dan kunci baris terkait menggunakan `SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`.
3. Jika tidak ditemukan, _rollback_ dan kembalikan `401 Unauthorized`.
4. **Deteksi Token Reuse Attack:** Jika `record.is_revoked == TRUE`, sistem mendeteksi bahwa token lama dipakai kembali secara tidak sah. Segera cabut seluruh rantai sesi dalam keluarga yang sama (`UPDATE refresh_tokens SET is_revoked = TRUE, revoked_reason = 'REUSE_DETECTED' WHERE family_id = $1 AND is_revoked = FALSE`), _commit_ transaksi, hapus cookie klien, dan kembalikan `401 Unauthorized`.
5. Periksa `record.expires_at <= NOW()`. Jika kedaluwarsa, kembalikan `401 Unauthorized`.
6. Validasi status pemilik sesi di tabel `users` (`is_banned == FALSE`) atau `admins` (`is_active == TRUE` beserta pengambilan `region_code` terbaru). Jika diblokir/nonaktif, cabut token dan kembalikan `403 Forbidden`.
7. **Rotasi Token:** Bangkitkan `new_raw_token` dan `new_token_hash`, sisipkan baris baru di `refresh_tokens` dengan `family_id` yang sama (`expires_at = NOW() + 7 days`), lalu perbarui baris lama menjadi `is_revoked = TRUE`, `revoked_reason = 'ROTATED'`, dan `replaced_by_id = new_record.id`.
8. Terbitkan JWT _Access Token_ baru (TTL 900 detik) dan pasang cookie `panara_refresh_token` baru.

- **request:**
- **Headers & Cookies:**

```http
Cookie: panara_refresh_token=YWRtaW4tcmVmcmVzaC10b2tlbi1zZWN1cmU...

```

- **Body:** Kosong.

- **response:**
- **Success (`200 OK`):**
- **Response Headers:**

```http
Set-Cookie: panara_refresh_token=bmV3LXJvdGF0ZWQtcmVmcmVzaC10b2tlbi...; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=604800

```

- **Body:**

```json
{
  "code": 200,
  "message": "Sesi berhasil diperbarui",
  "result": {
    "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
    "token_type": "Bearer",
    "expires_in": 900
  }
}
```

- **Error (`401 Unauthorized` — Pemakaian Ulang Token Terdeteksi):**

```json
{
  "code": 401,
  "message": "Sesi tidak valid",
  "error": "TOKEN_REUSE_DETECTED: Anomali keamanan terdeteksi: token sesi telah digunakan sebelumnya. Seluruh sesi terkait telah dicabut"
}
```

---

### 1.4 `http-logout`

- **name:** `http-logout`
- **endpoint:** `/api/v1/auth/logout`
- **method:** `POST`
- **bearer:** `true` (`User` atau `Admin`)
- **description:**
- **Apa & Tujuan:** Mengakhiri sesi aktif saat ini secara seketika (_immediate revocation_) dengan mencabut _refresh token_ di PostgreSQL, menghapus cookie klien, dan memasukkan klaim `jti` _access token_ ke Redis _denylist_.
- **Sumber Data:**
- JWT Claims: `jti`, `exp`.
- Redis: `denylist:jti:{jti}`.
- PostgreSQL `refresh_tokens`: `token_hash`, `is_revoked`, `revoked_reason`.

- **Algoritma & Alur Eksekusi:**

1. Validasi JWT _Access Token_ pada header `Authorization` dan ambil nilai `jti` serta `exp`.
2. Hitung sisa masa berlaku token: `remaining_ttl = exp - time.Now().Unix()`. Jika `remaining_ttl > 0`, simpan kunci `denylist:jti:{jti}` ke Redis dengan nilai `"1"` dan `EX = remaining_ttl` sehingga _access token_ tersebut langsung ditolak oleh _middleware_ API Gateway pada permintaan berikutnya.
3. Jika cookie `panara_refresh_token` ada, hitung hash `SHA-256`-nya dan jalankan `UPDATE refresh_tokens SET is_revoked = TRUE, revoked_reason = 'LOGOUT' WHERE token_hash = $1 AND is_revoked = FALSE`.
4. Kirim header `Set-Cookie` dengan `Max-Age=0` untuk menghapus cookie dari peramban klien.

- **request:**
- **Headers & Cookies:**

```http
Authorization: Bearer <access_token>
Cookie: panara_refresh_token=bmV3LXJvdGF0ZWQtcmVmcmVzaC10b2tlbi...

```

- **Body:** Kosong.

- **response:**
- **Success (`200 OK`):**
- **Response Headers:**

```http
Set-Cookie: panara_refresh_token=; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=0

```

- **Body:**

```json
{
  "code": 200,
  "message": "Berhasil keluar dan mencabut sesi aktif",
  "result": null
}
```

- **Error (`401 Unauthorized` — Token Tidak Valid / Sudah Dicabut):**

```json
{
  "code": 401,
  "message": "Gagal keluar dari sesi",
  "error": "UNAUTHORIZED: Token akses tidak valid atau sesi telah berakhir"
}
```

---

### 1.5 `http-get-active-sessions`

- **name:** `http-get-active-sessions`
- **endpoint:** `/api/v1/auth/sessions`
- **method:** `GET`
- **bearer:** `true` (`User` atau `Admin`)
- **description:**
- **Apa & Tujuan:** Menampilkan daftar seluruh perangkat/peramban yang masih memiliki sesi login aktif (`is_revoked = FALSE`) milik akun yang sedang masuk.
- **Sumber Data:** PostgreSQL `refresh_tokens` (`id`, `user_id`, `admin_id`, `token_hash`, `user_agent`, `ip_address`, `created_at`, `expires_at`) menggunakan _partial index_ `idx_refresh_tokens_user_active` atau `idx_refresh_tokens_admin_active`.
- **Algoritma & Alur Eksekusi:**

1. Ekstrak `sub` dan `role` dari JWT _Access Token_.
2. Jika cookie `panara_refresh_token` dikirimkan, hitung hash `SHA-256` sebagai `current_hash` untuk menandai perangkat yang sedang digunakan saat ini.
3. Kueri tabel `refresh_tokens` dengan syarat `is_revoked = FALSE AND expires_at > NOW()` serta filter `user_id = sub` (bila `role == USER`) atau `admin_id = sub` (bila `role == ADMIN`), diurutkan berdasarkan `created_at DESC`.
4. Petakan setiap baris ke objek respons dengan atribut boolean `is_current_session` (`row.token_hash == current_hash`), tanpa mengekspos `token_hash`, lalu kembalikan di dalam `result`.

- **request:**
- **Headers & Cookies:**

```http
Authorization: Bearer <access_token>
Cookie: panara_refresh_token=bmV3LXJvdGF0ZWQtcmVmcmVzaC10b2tlbi...

```

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Daftar sesi aktif berhasil diambil",
  "result": [
    {
      "session_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0",
      "ip_address": "103.147.8.42",
      "is_current_session": true,
      "created_at": "2026-12-04T20:39:00+07:00",
      "expires_at": "2026-12-11T20:39:00+07:00"
    },
    {
      "session_id": "8c9d2e10-1234-4abc-9def-0123456789ab",
      "user_agent": "Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36",
      "ip_address": "182.2.45.119",
      "is_current_session": false,
      "created_at": "2026-12-02T09:15:22+07:00",
      "expires_at": "2026-12-09T09:15:22+07:00"
    }
  ]
}
```

---

### 1.6 `http-revoke-session`

- **name:** `http-revoke-session`
- **endpoint:** `/api/v1/auth/sessions/:session_id`
- **method:** `DELETE`
- **bearer:** `true` (`User` atau `Admin`)
- **description:**
- **Apa & Tujuan:** Mencabut sesi login pada perangkat tertentu secara jarak jauh (_remote logout_).
- **Sumber Data:** PostgreSQL `refresh_tokens` (`id`, `user_id`, `admin_id`, `is_revoked`, `revoked_reason`).
- **Algoritma & Alur Eksekusi:**

1. Validasi format UUID pada parameter path `:session_id`.
2. Ambil record `refresh_tokens` berdasarkan `id = :session_id`. Jika tidak ada, kembalikan `404 Not Found`.
3. **Validasi Kepemilikan:** Pastikan baris tersebut dimiliki oleh aktor yang sedang login (`(role == 'USER' && row.user_id == sub)` atau `(role == 'ADMIN' && row.admin_id == sub)`). Jika bukan miliknya, tolak dengan `403 Forbidden`.
4. Jika `row.is_revoked == FALSE`, jalankan `UPDATE refresh_tokens SET is_revoked = TRUE, revoked_reason = 'LOGOUT' WHERE id = :session_id`.

- **request:**
- **Headers:**

```http
Authorization: Bearer <access_token>

```

- **Path Parameters:**
- `session_id` (`UUID`, wajib): ID sesi perangkat yang akan dicabut.

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Sesi perangkat target berhasil dicabut",
  "result": {
    "revoked_session_id": "8c9d2e10-1234-4abc-9def-0123456789ab"
  }
}
```

- **Error (`403 Forbidden` — Akses Lintas Akun):**

```json
{
  "code": 403,
  "message": "Akses sesi ditolak",
  "error": "FORBIDDEN_SESSION_ACCESS: Anda tidak memiliki hak akses untuk mencabut sesi ini"
}
```

- **Error (`404 Not Found` — Sesi Tidak Ditemukan):**

```json
{
  "code": 404,
  "message": "Sesi tidak ditemukan",
  "error": "SESSION_NOT_FOUND: Sesi dengan ID tersebut tidak ditemukan"
}
```

---

## 2. Domain 2: `user-service`

Layanan HTTP manajemen profil masyarakat umum (_Public Citizen_) dan siklus hidup akun operator Admin instansi pemerintah dengan penegakan isolasi yurisdiksi berbasis kode wilayah Kemendagri serta pencatatan log audit melalui HTTP internal ke `audit-service`.

### 2.1 `http-get-current-user`

- **name:** `http-get-current-user`
- **endpoint:** `/api/v1/users/me`
- **method:** `GET`
- **bearer:** `true` (`User` — `role == "USER"`)
- **description:**
- **Apa & Tujuan:** Mengambil detail profil warga yang sedang terautentikasi.
- **Sumber Data:** PostgreSQL `users` (`id`, `email`, `full_name`, `avatar_url`, `auth_provider`, `is_verified`, `is_banned`, `created_at`, `updated_at`).
- **Algoritma & Alur Eksekusi:**

1. Verifikasi klaim JWT memiliki `role == "USER"`; jika tidak, kembalikan `403 Forbidden`.
2. Kueri tabel `users` berdasarkan `id = claims.sub`.
3. Jika tidak ditemukan, kembalikan `404 Not Found`; jika `is_banned == TRUE`, kembalikan `403 Forbidden`.
4. Kembalikan objek profil warga di dalam `result` tanpa menyertakan kolom internal `provider_subject_id`.

- **request:**
- **Headers:**

```http
Authorization: Bearer <user_access_token>

```

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Profil warga berhasil diambil",
  "result": {
    "id": "a1b2c3d4-e5f6-4789-a012-3456789abcde",
    "email": "budi.santoso@gmail.com",
    "full_name": "Budi Santoso",
    "avatar_url": "[https://lh3.googleusercontent.com/a/ACg8ocK](https://lh3.googleusercontent.com/a/ACg8ocK)...",
    "auth_provider": "GOOGLE",
    "is_verified": false,
    "created_at": "2026-11-15T10:20:00+07:00",
    "updated_at": "2026-12-01T14:12:00+07:00"
  }
}
```

---

### 2.2 `http-update-current-user`

- **name:** `http-update-current-user`
- **endpoint:** `/api/v1/users/me`
- **method:** `PATCH`
- **bearer:** `true` (`User` — `role == "USER"`)
- **description:**
- **Apa & Tujuan:** Memperbarui nama tampilan (`full_name`) atau URL foto profil (`avatar_url`) milik warga yang sedang masuk.
- **Sumber Data:** PostgreSQL `users` (`id`, `full_name`, `avatar_url`, `is_banned`, `updated_at`).
- **Algoritma & Alur Eksekusi:**

1. Validasi payload parsial JSON: minimal salah satu dari `full_name` atau `avatar_url` wajib disertakan.
2. Jika `full_name` diisi: sanitasi karakter HTML/script (pencegahan XSS) dan pastikan panjang berada di rentang `2..150` karakter.
3. Jika `avatar_url` diisi: pastikan berupa URL `https://` yang valid.
4. Pastikan akun aktif (`is_banned == FALSE`).
5. Jalankan `UPDATE users SET full_name = COALESCE($1, full_name), avatar_url = COALESCE($2, avatar_url), updated_at = NOW() WHERE id = $3 RETURNING *` dan kembalikan profil yang telah diperbarui di dalam `result`.

- **request:**
- **Headers:**

```http
Authorization: Bearer <user_access_token>
Content-Type: application/json

```

- **Body:**

```json
{
  "full_name": "Budi Santoso, S.Kom.",
  "avatar_url": "[https://lh3.googleusercontent.com/a/ACg8ocK-updated](https://lh3.googleusercontent.com/a/ACg8ocK-updated)"
}
```

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Profil warga berhasil diperbarui",
  "result": {
    "id": "a1b2c3d4-e5f6-4789-a012-3456789abcde",
    "email": "budi.santoso@gmail.com",
    "full_name": "Budi Santoso, S.Kom.",
    "avatar_url": "[https://lh3.googleusercontent.com/a/ACg8ocK-updated](https://lh3.googleusercontent.com/a/ACg8ocK-updated)",
    "auth_provider": "GOOGLE",
    "is_verified": false,
    "created_at": "2026-11-15T10:20:00+07:00",
    "updated_at": "2026-12-04T21:12:00+07:00"
  }
}
```

- **Error (`422 Unprocessable Entity` — Validasi Input Gagal):**

```json
{
  "code": 422,
  "message": "Data profil tidak memenuhi ketentuan validasi",
  "error": "VALIDATION_ERROR (full_name): Nama lengkap harus terdiri dari 2 hingga 150 karakter"
}
```

---

### 2.3 `http-get-current-admin`

- **name:** `http-get-current-admin`
- **endpoint:** `/api/v1/admins/me`
- **method:** `GET`
- **bearer:** `true` (`Admin` — `role == "ADMIN"`)
- **description:**
- **Apa & Tujuan:** Mengambil informasi profil lengkap operator/pejabat Admin instansi yang sedang masuk beserta detail wilayah yurisdiksinya.
- **Sumber Data:** PostgreSQL `admins` (`id`, `region_code`, `email`, `full_name`, `nip`, `department_name`, `is_active`, `last_login_at`, `created_at`) yang di-_join_ dengan `regions` (`region_code`, `parent_code`, `name`, `level`, `ikk_index`).
- **Algoritma & Alur Eksekusi:**

1. Validasi klaim JWT memiliki `role == "ADMIN"`.
2. Kueri `SELECT a.*, r.name AS region_name, r.level AS region_level, r.parent_code, r.ikk_index FROM admins a JOIN regions r ON a.region_code = r.region_code WHERE a.id = $1`.
3. Pastikan `a.is_active == TRUE`; jika `FALSE`, kembalikan `403 Forbidden`.
4. Kembalikan profil Admin beserta objek `region` di dalam `result` tanpa mengekspos kolom `password_hash`.

- **request:**
- **Headers:**

```http
Authorization: Bearer <admin_access_token>

```

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Profil Admin instansi berhasil diambil",
  "result": {
    "id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
    "email": "operator.bpkad@bekasikota.go.id",
    "full_name": "Raden Dimas Pratama, S.E.",
    "nip": "198805142015031004",
    "department_name": "BPKAD Kota Bekasi",
    "is_active": true,
    "last_login_at": "2026-12-04T20:39:00+07:00",
    "created_at": "2026-10-01T08:00:00+07:00",
    "region": {
      "region_code": "32.75",
      "parent_code": "32",
      "name": "Pemerintah Kota Bekasi",
      "level": 3,
      "ikk_index": "1.0450"
    }
  }
}
```

---

### 2.4 `http-list-admins`

- **name:** `http-list-admins`
- **endpoint:** `/api/v1/admins`
- **method:** `GET`
- **bearer:** `true` (`Admin Pusat` `00` atau `Admin Provinsi` 2-digit)
- **description:**
- **Apa & Tujuan:** Mengambil daftar operator Admin di bawah hierarki wilayah pemohon. Admin Pusat (`00`) dapat melihat seluruh instansi nasional; Admin Provinsi (2 digit) hanya dapat melihat instansi provinsinya dan seluruh Kabupaten/Kota di bawahnya.
- **Sumber Data:** PostgreSQL `admins` (`id`, `region_code`, `email`, `full_name`, `nip`, `department_name`, `is_active`, `last_login_at`, `created_at`) dan `regions` (`region_code`, `name`, `level`).
- **Algoritma & Alur Eksekusi:**

1. Periksa cakupan `claims.region_code`:

- Jika Level 3 Kab/Kota (panjang 5 karakter, contoh `"32.75"`): kembalikan `403 Forbidden` karena tingkat Kab/Kota tidak memiliki sub-yurisdiksi.
- Jika Level 1 Pusat (`"00"`): akses baca berlaku untuk seluruh `region_code`.
- Jika Level 2 Provinsi (panjang 2 karakter, contoh `"32"`): batasi kueri pada `a.region_code = '32' OR a.region_code LIKE '32.%'`.

2. Jika parameter `?region_code=` diberikan, pastikan kode tersebut berada di dalam cakupan yurisdiksi pemohon. Jika di luar yurisdiksi (misal Admin `32` meminta `?region_code=33.74`), kembalikan `403 Forbidden`.
3. Terapkan filter opsional `?is_active=` dan pencarian `?q=` (`ILIKE` pada `full_name`, `email`, `nip`, atau `department_name`).
4. Jalankan kueri berpaginasi (`LIMIT` & `OFFSET`) serta hitung `total_items`, lalu kembalikan array di `result.data` dan informasi paginasi di `result.metadata`.

- **request:**
- **Headers:**

```http
Authorization: Bearer <admin_provinsi_or_pusat_token>

```

- **Query Parameters:**
- `region_code` (`string`, opsional): Filter kode wilayah spesifik (misal `32.75`).
- `is_active` (`boolean`, opsional): Filter status aktif akun (`true` atau `false`).
- `q` (`string`, opsional): Kata kunci pencarian nama, email, NIP, atau OPD.
- `page` (`integer`, opsional, default: `1`): Nomor halaman.
- `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman.

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Daftar operator Admin wilayah berhasil diambil",
  "result": {
    "data": [
      {
        "id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
        "email": "operator.bpkad@bekasikota.go.id",
        "full_name": "Raden Dimas Pratama, S.E.",
        "nip": "198805142015031004",
        "department_name": "BPKAD Kota Bekasi",
        "is_active": true,
        "last_login_at": "2026-12-04T20:39:00+07:00",
        "created_at": "2026-10-01T08:00:00+07:00",
        "region": {
          "region_code": "32.75",
          "name": "Pemerintah Kota Bekasi",
          "level": 3
        }
      }
    ],
    "metadata": {
      "page": 1,
      "limit": 20,
      "total_items": 1,
      "total_pages": 1,
      "has_next": false,
      "has_prev": false
    }
  }
}
```

- **Error (`403 Forbidden` — Pelanggaran Yurisdiksi):**

```json
{
  "code": 403,
  "message": "Akses daftar Admin ditolak",
  "error": "JURISDICTION_VIOLATION: Anda tidak memiliki kewenangan untuk mengakses daftar Admin pada yurisdiksi tersebut"
}
```

---

### 2.5 `http-create-admin`

- **name:** `http-create-admin`
- **endpoint:** `/api/v1/admins`
- **method:** `POST`
- **bearer:** `true` (`Admin Pusat` `00` atau `Admin Provinsi` 2-digit)
- **description:**
- **Apa & Tujuan:** Mendaftarkan akun operator Admin instansi baru untuk kode wilayah yang berada di bawah hierarki yurisdiksi Admin pembuat.
- **Sumber Data:**
- PostgreSQL `regions`: `region_code`, `name`, `level`.
- PostgreSQL `admins`: `id`, `region_code`, `email`, `password_hash`, `full_name`, `nip`, `department_name`, `is_active`.
- Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.

- **Algoritma & Alur Eksekusi:**

1. Validasi seluruh _field_ wajib (`region_code`, `email`, `password`, `full_name`) dan kebijakan kekuatan kata sandi (minimal 12 karakter dengan kombinasi huruf besar, huruf kecil, angka, dan simbol).
2. **Validasi Hierarki Yurisdiksi:**

- Jika pembuat adalah Level 3 Kab/Kota: kembalikan `403 Forbidden`.
- Periksa keberadaan `target.region_code` di tabel `regions`. Jika tidak ada, kembalikan `404 Not Found`.
- Jika pembuat adalah Level 2 Provinsi (misal `"32"`): wajib memenuhi `target.region_code == "32"` atau `strings.HasPrefix(target.region_code, "32.")`. Jika mencoba membuat akun di luar provinsinya, kembalikan `403 Forbidden`.

3. Periksa keunikan `email` pada tabel `admins`. Jika sudah terdaftar, kembalikan `409 Conflict`.
4. Hash `password` menggunakan algoritma **Argon2id**.
5. Simpan record baru ke tabel `admins` dengan `is_active = TRUE`.
6. Kirim catatan audit secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "CREATE"`, `entity_type: "ADMIN"`, tanpa menyertakan `password_hash` di `diff_payload`).

- **request:**
- **Headers:**

```http
Authorization: Bearer <admin_provinsi_or_pusat_token>
Content-Type: application/json

```

- **Body:**

```json
{
  "region_code": "32.75",
  "email": "verifikator.inspektorat@bekasikota.go.id",
  "password": "GovSecure#Password2026",
  "full_name": "Dra. Siti Nurhaliza, M.Si.",
  "nip": "197911202006042011",
  "department_name": "Inspektorat Daerah Kota Bekasi"
}
```

- **response:**
- **Success (`201 Created`):**

```json
{
  "code": 201,
  "message": "Akun Admin instansi baru berhasil didaftarkan",
  "result": {
    "id": "9a8b7c6d-5e4f-4321-8765-abcdef123456",
    "email": "verifikator.inspektorat@bekasikota.go.id",
    "full_name": "Dra. Siti Nurhaliza, M.Si.",
    "nip": "197911202006042011",
    "department_name": "Inspektorat Daerah Kota Bekasi",
    "is_active": true,
    "created_at": "2026-12-04T21:20:00+07:00",
    "region": {
      "region_code": "32.75",
      "name": "Pemerintah Kota Bekasi",
      "level": 3
    }
  }
}
```

- **Error (`403 Forbidden` — Yurisdiksi Tidak Sah):**

```json
{
  "code": 403,
  "message": "Pelanggaran cakupan yurisdiksi wilayah",
  "error": "JURISDICTION_VIOLATION (region_code): Admin Provinsi Jawa Barat (32) tidak dapat mendaftarkan Admin untuk wilayah di luar Provinsi Jawa Barat"
}
```

- **Error (`409 Conflict` — Email Duplikat):**

```json
{
  "code": 409,
  "message": "Registrasi akun Admin gagal",
  "error": "EMAIL_ALREADY_REGISTERED (email): Alamat email dinas tersebut sudah terdaftar pada sistem"
}
```

### 2.6 `http-update-admin-status`

- **name:** `http-update-admin-status`
- **endpoint:** `/api/v1/admins/:id/status`
- **method:** `PATCH`
- **bearer:** `true` (`Admin Pusat` `00` atau `Admin Provinsi` 2-digit)
- **description:**
- **Apa & Tujuan:** Mengaktifkan kembali atau menonaktifkan akun Admin instansi (`is_active`) saat terjadi mutasi pejabat, serta mencabut seluruh _refresh token_ aktifnya secara otomatis ketika dinonaktifkan.
- **Sumber Data:**
- PostgreSQL `admins`: `id`, `region_code`, `is_active`, `updated_at`.
- PostgreSQL `refresh_tokens`: `admin_id`, `is_revoked`, `revoked_reason`.
- Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.

- **Algoritma & Alur Eksekusi:**

1. Validasi UUID pada `:id` dan boolean `is_active` pada _request body_.
2. **Pencegahan Self-Lockout:** Pastikan `:id != claims.sub`. Jika Admin mencoba mengubah status akunnya sendiri, kembalikan `400 Bad Request`.
3. Ambil data Admin target dari tabel `admins`. Jika tidak ditemukan, kembalikan `404 Not Found`.
4. **Validasi Hierarki Yurisdiksi:** Pastikan `target.region_code` berada di bawah cakupan `claims.region_code` pemohon. Jika di luar yurisdiksi, kembalikan `403 Forbidden`.
5. Eksekusi dalam transaksi database atomik:

- Simpan nilai lama `previous_status = target.is_active`.
- Perbarui status akun: `UPDATE admins SET is_active = $1, updated_at = NOW() WHERE id = $2`.
- Apabila `is_active == FALSE`: cabut seluruh sesi perangkat Admin tersebut secara instan: `UPDATE refresh_tokens SET is_revoked = TRUE, revoked_reason = 'ADMIN_DEACTIVATED' WHERE admin_id = $2 AND is_revoked = FALSE`.

6. Kirim catatan perubahan secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` dengan `diff_payload` berisi `{"before": {"is_active": previous_status}, "after": {"is_active": new_status}}`.

- **request:**
- **Headers:**

```http
Authorization: Bearer <admin_provinsi_or_pusat_token>
Content-Type: application/json

```

- **Path Parameters:**
- `id` (`UUID`, wajib): ID akun Admin target.

- **Body:**

```json
{
  "is_active": false,
  "reason": "Mutasi jabatan ke instansi lain per SK No. 821/2026"
}
```

- **response:**
- **Success (`200 OK`):**

```json
{
  "code": 200,
  "message": "Status akun Admin berhasil diperbarui dan seluruh sesi aktif telah dicabut",
  "result": {
    "id": "9a8b7c6d-5e4f-4321-8765-abcdef123456",
    "email": "verifikator.inspektorat@bekasikota.go.id",
    "full_name": "Dra. Siti Nurhaliza, M.Si.",
    "region_code": "32.75",
    "is_active": false,
    "revoked_sessions_count": 2,
    "updated_at": "2026-12-04T21:25:00+07:00"
  }
}
```

- **Error (`400 Bad Request` — Mengubah Status Akun Sendiri):**

```json
{
  "code": 400,
  "message": "Perubahan status akun tidak diizinkan",
  "error": "SELF_STATUS_CHANGE_FORBIDDEN: Anda tidak dapat menonaktifkan akun Admin milik Anda sendiri"
}
```

- **Error (`403 Forbidden` — Pelanggaran Yurisdiksi):**

```json
{
  "code": 403,
  "message": "Akses perubahan status ditolak",
  "error": "JURISDICTION_VIOLATION: Anda tidak memiliki kewenangan mengubah status Admin pada yurisdiksi tersebut"
}
```

```

```

## 3. Domain 3: `region-service`

Layanan HTTP penyedia master hierarki pemerintahan Indonesia berdasarkan kode wilayah standar Kemendagri (`00` = Pusat, 2 digit = Provinsi, 4 digit = Kabupaten/Kota) serta pengelola faktor kalibrasi kemahalan daerah (**Indeks Kemahalan Konstruksi/Wilayah — `ikk_index`**) dari BPS, tanpa ketergantungan pada layanan GCP[cite: 1, 2].

### 3.1 `http-list-regions`

- **name:** `http-list-regions`
- **endpoint:** `/api/v1/regions`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar datar (_flat list_) entitas wilayah pemerintahan Indonesia dengan dukungan filter tingkat hierarki (`level`), wilayah induk (`parent_code`), serta pencarian nama atau kode wilayah (`q`) untuk fitur _autocomplete_ dan filter dashboard.
  - **Sumber Data:**
    - Redis Cache: `regions:list:{level}:{parent_code}:{q}:{page}:{limit}` (TTL 24 jam).
    - PostgreSQL `regions`: `region_code`, `parent_code`, `name`, `level`, `ikk_index`, `created_at`, `updated_at` (memanfaatkan indeks `idx_regions_parent_code` dan `idx_regions_level`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter kueri opsional: `level` harus bernilai `1`, `2`, atau `3`; `page >= 1`; `limit` berada pada rentang `1..100` (default `20`).
    2. Bangun kunci _cache_ Redis deterministik dari kombinasi seluruh parameter kueri. Jika _cache hit_, langsung kembalikan respons JSON dari Redis.
    3. Jika _cache miss_, susun kueri SQL terparameterisasi pada tabel `regions`:
       - Filter `level = $1` jika parameter `level` diberikan.
       - Filter `parent_code = $2` jika parameter `parent_code` diberikan.
       - Filter `(name ILIKE '%' || $3 || '%' OR region_code ILIKE $3 || '%')` jika parameter pencarian `q` diisi.
    4. Urutkan hasil berdasarkan `level ASC, region_code ASC`, hitung total baris (`COUNT(*)`), simpan hasil ke Redis dengan TTL 86.400 detik, dan kembalikan di dalam `result.data` beserta `result.metadata`[cite: 2].

- **request:**
  - **Query Parameters:**
    - `level` (`integer`, opsional): Tingkat wilayah (`1` = Pusat, `2` = Provinsi, `3` = Kabupaten/Kota).
    - `parent_code` (`string`, opsional): Kode wilayah induk (contoh: `00` untuk semua Provinsi, atau `32` untuk semua Kab/Kota di Jawa Barat).
    - `q` (`string`, opsional): Kata kunci pencarian nama daerah atau kode wilayah (contoh: `bekasi` atau `32.75`).
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Daftar wilayah pemerintahan berhasil diambil",
      "result": {
        "data": [
          {
            "region_code": "32.75",
            "parent_code": "32",
            "name": "Pemerintah Kota Bekasi",
            "level": 3,
            "ikk_index": "1.0450"
          },
          {
            "region_code": "32.16",
            "parent_code": "32",
            "name": "Pemerintah Kabupaten Bekasi",
            "level": 3,
            "ikk_index": "1.0380"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 2,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Parameter Level Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Parameter pencarian wilayah tidak valid",
      "error": "VALIDATION_ERROR (level): Nilai level wilayah harus berupa 1 (Pusat), 2 (Provinsi), atau 3 (Kabupaten/Kota)"
    }
    ```

---

### 3.2 `http-get-regions-tree`

- **name:** `http-get-regions-tree`
- **endpoint:** `/api/v1/regions/tree`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil seluruh struktur pohon hierarki pemerintahan Indonesia secara bersarang (_nested tree_: Pemerintah Pusat `00` $\rightarrow$ Provinsi $\rightarrow$ Kabupaten/Kota) untuk kebutuhan komponen navigasi _cascading dropdown_ dan penelusuran makro.
  - **Sumber Data:**
    - Redis Cache: `regions:hierarchy:tree:v1` (TTL 24 jam).
    - PostgreSQL `regions`: `region_code`, `parent_code`, `name`, `level`, `ikk_index`.
  - **Algoritma & Alur Eksekusi:**
    1. Periksa keberadaan kunci `regions:hierarchy:tree:v1` di Redis. Jika tersedia, langsung kembalikan _payload_ ter-cache (`< 5 ms`).
    2. Jika _cache miss_, ambil seluruh baris tabel `regions` dalam satu kueri datar (`SELECT region_code, parent_code, name, level, ikk_index FROM regions ORDER BY level ASC, region_code ASC`).
    3. **Konstruksi Pohon In-Memory ($O(N)$):** Buat _hash map_ `nodeMap[region_code] = &RegionNode{...}` untuk seluruh ~550 entitas wilayah, lalu lakukan satu iterasi untuk menautkan setiap node anak ke `nodeMap[node.parent_code].children`.
    4. Simpan hasil serialisasi JSON pohon ke Redis dengan TTL 24 jam dan kembalikan node akar (`00`) di dalam `result`[cite: 2].

- **request:**
  - **Query Parameters:** Tidak ada[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Struktur hierarki wilayah berhasil diambil",
      "result": {
        "region_code": "00",
        "parent_code": null,
        "name": "Pemerintah Pusat Republik Indonesia",
        "level": 1,
        "ikk_index": "1.0000",
        "children": [
          {
            "region_code": "32",
            "parent_code": "00",
            "name": "Pemerintah Provinsi Jawa Barat",
            "level": 2,
            "ikk_index": "1.0120",
            "children": [
              {
                "region_code": "32.75",
                "parent_code": "32",
                "name": "Pemerintah Kota Bekasi",
                "level": 3,
                "ikk_index": "1.0450",
                "children": []
              }
            ]
          }
        ]
      }
    }
    ```

---

### 3.3 `http-get-region-detail`

- **name:** `http-get-region-detail`
- **endpoint:** `/api/v1/regions/:region_code`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil profil detail satu wilayah pemerintahan beserta informasi wilayah induknya (`parent`) dan nilai Indeks Kemahalan Konstruksi/Wilayah (`ikk_index`) yang digunakan untuk menghitung harga patokan zona.
  - **Sumber Data:**
    - Redis Cache: `regions:detail:{region_code}` (TTL 24 jam).
    - PostgreSQL `regions` (self-join `r` dengan `p` pada `r.parent_code = p.region_code`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi format `region_code` menggunakan regex standar Kemendagri (`^(00|\d{2}|\d{2}\.\d{2})$`). Jika format salah, kembalikan `422 Unprocessable Entity`.
    2. Periksa Redis `regions:detail:{region_code}`. Jika _hit_, kembalikan respons.
    3. Jalankan kueri `SELECT r.*, p.name AS parent_name FROM regions r LEFT JOIN regions p ON r.parent_code = p.region_code WHERE r.region_code = $1`.
    4. Jika tidak ditemukan, kembalikan `404 Not Found`.
    5. Simpan ke Redis dan kembalikan objek wilayah beserta metadata `parent` di dalam `result`[cite: 2].

- **request:**
  - **Path Parameters:**
    - `region_code` (`string`, wajib): Kode wilayah Kemendagri (contoh: `00`, `32`, atau `32.75`)[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Detail wilayah berhasil diambil",
      "result": {
        "region_code": "32.75",
        "name": "Pemerintah Kota Bekasi",
        "level": 3,
        "ikk_index": "1.0450",
        "parent": {
          "region_code": "32",
          "name": "Pemerintah Provinsi Jawa Barat"
        },
        "updated_at": "2026-01-10T09:00:00+07:00"
      }
    }
    ```

  - **Error (`404 Not Found` — Kode Wilayah Tidak Terdaftar):**
    ```json
    {
      "code": 404,
      "message": "Wilayah tidak ditemukan",
      "error": "REGION_NOT_FOUND: Wilayah dengan kode tersebut tidak ditemukan"
    }
    ```

---

### 3.4 `http-update-region-ikk`

- **name:** `http-update-region-ikk`
- **endpoint:** `/api/v1/regions/:region_code/ikk`
- **method:** `PATCH`
- **bearer:** `true` (`Admin Pusat` — `role == "ADMIN"` dan `claims.region_code == "00"`)
- **description:**
  - **Apa & Tujuan:** Memperbarui nilai **Indeks Kemahalan Konstruksi/Wilayah (`ikk_index`)** pada suatu daerah berdasarkan rilis data tahunan resmi BPS, memicu invalidasi _cache_ wilayah, serta mencatat log audit secara sinkron melalui HTTP internal ke `audit-service`.
  - **Sumber Data:**
    - PostgreSQL `regions`: `region_code`, `name`, `ikk_index`, `updated_at`.
    - Redis Cache: `regions:detail:{region_code}`, `regions:hierarchy:tree:v1`, dan `regions:list:*`.
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. **Otorisasi Ketat Pusat:** Pastikan `claims.role == "ADMIN"` dan `claims.region_code == "00"`. Admin Provinsi atau Kab/Kota dilarang mengubah indeks kemahalan secara sepihak (`403 Forbidden`).
    2. Validasi payload `ikk_index`: wajib berupa angka desimal positif (`> 0` dan `<= 10.0000`, maksimal 4 angka di belakang koma sesuai tipe `NUMERIC(6,4)`).
    3. Dalam transaksi database: ambil nilai lama `old_ikk`, jalankan `UPDATE regions SET ikk_index = $1, updated_at = NOW() WHERE region_code = $2 RETURNING *`. Jika tidak ditemukan, kembalikan `404 Not Found`.
    4. Hapus kunci _cache_ Redis `regions:detail:{region_code}`, `regions:hierarchy:tree:v1`, dan pola `regions:list:*`.
    5. Kirim catatan audit secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` dengan `action: "UPDATE"`, `entity_type: "REGION_IKK"`, dan `diff_payload` berisi `{"before": {"ikk_index": old_ikk}, "after": {"ikk_index": new_ikk}}`[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <central_admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `region_code` (`string`, wajib): Kode wilayah yang akan diperbarui nilai IKK-nya (contoh: `94.71` Kota Jayapura).
  - **Body:**
    ```json
    {
      "ikk_index": "1.3850",
      "bps_reference_note": "Publikasi IKK BPS Tahun 2026"
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Indeks kemahalan wilayah (IKK) berhasil diperbarui",
      "result": {
        "region_code": "94.71",
        "name": "Pemerintah Kota Jayapura",
        "level": 3,
        "previous_ikk_index": "1.3420",
        "ikk_index": "1.3850",
        "updated_at": "2026-12-04T21:30:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Bukan Admin Pemerintah Pusat):**
    ```json
    {
      "code": 403,
      "message": "Akses pembaruan IKK ditolak",
      "error": "CENTRAL_ADMIN_ONLY: Hanya Admin Pemerintah Pusat (00) yang berwenang memperbarui indeks kemahalan wilayah"
    }
    ```

---

## 4. Domain 4: `budget-service`

Layanan HTTP analitik anggaran makro yang memisahkan **Dana Disalurkan (`allocated_amount`)** dan **Dana Dibelanjakan (`spent_amount`)**, menghitung sisa mengendap serta rasio serapan, dan menyajikan data agregat berkecepatan tinggi (`p95 < 250 ms`) untuk **Peta Sebaran Indonesia** dan **Sankey Diagram**, dengan penyegaran agregasi dan log audit melalui HTTP internal[cite: 1, 2].

### 4.1 `http-get-macro-budget-summary`

- **name:** `http-get-macro-budget-summary`
- **endpoint:** `/api/v1/budgets/macro-summary`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil ringkasan agregat pagu, realisasi belanja, dana mengendap, rasio serapan, jumlah Nota Kas terpublikasi, dan jumlah anomali harga per wilayah untuk komponen visualisasi **Peta Sebaran Indonesia (_Choropleth Map_)** dan kartu statistik makro.
  - **Sumber Data:**
    - Redis Cache: `budgets:macro:{fiscal_year}:{budget_cycle}:{level}:{parent_code}` (TTL 15 menit, diperbarui saat `POST /internal/v1/budgets/refresh` dipanggil).
    - PostgreSQL Materialized View `mv_macro_budget_summary`: `region_code`, `parent_code`, `region_name`, `region_level`, `fiscal_year`, `budget_cycle`, `total_allocated`, `total_spent`, `total_unspent`, `overall_absorption_rate`, `total_published_receipts`, `unclarified_anomalies_count`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter kueri:
       - `fiscal_year` (`integer`, wajib, rentang `2000..2100`, contoh: `2026`).
       - `budget_cycle` (`enum`, opsional, default: `MURNI`, nilai valid: `MURNI` | `PERUBAHAN`).
       - `level` (`integer`, opsional, default: `2` untuk tampilan peta seluruh Provinsi; nilai valid `1`, `2`, `3`).
       - `parent_code` (`string`, opsional): Digunakan saat pengguna melakukan _drill-down_ peta ke satu Provinsi (misal `level=3&parent_code=32` untuk melihat seluruh Kab/Kota di Jawa Barat).
    2. Cek Redis _cache_ menggunakan kunci `budgets:macro:...`. Jika _hit_, langsung kembalikan respons JSON.
    3. Jika _cache miss_, jalankan kueri pembacaan langsung pada `mv_macro_budget_summary` yang terindeks unik pada `(region_code, fiscal_year, budget_cycle)`.
    4. Hitung pula total agregat cakupan (`scope_totals`) dari baris yang dikembalikan agar frontend tidak perlu menjumlahkan ulang dengan risiko _floating-point drift_.
    5. Simpan hasil ke Redis dengan TTL 900 detik dan kembalikan di dalam `result`[cite: 1, 2].

- **request:**
  - **Query Parameters:**
    - `fiscal_year` (`integer`, wajib): Tahun anggaran (contoh: `2026`).
    - `budget_cycle` (`string`, opsional, default: `MURNI`): Siklus anggaran (`MURNI` atau `PERUBAHAN`).
    - `level` (`integer`, opsional, default: `2`): Tingkat hierarki wilayah (`1`, `2`, atau `3`).
    - `parent_code` (`string`, opsional): Filter wilayah induk (contoh: `32`)[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Ringkasan anggaran makro wilayah berhasil diambil",
      "result": {
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "scope_totals": {
          "total_allocated": "84520000000000.00",
          "total_spent": "52402400000000.00",
          "total_unspent": "32117600000000.00",
          "overall_absorption_rate": "62.00",
          "total_published_receipts": 14820,
          "unclarified_anomalies_count": 47
        },
        "regions": [
          {
            "region_code": "32",
            "parent_code": "00",
            "region_name": "Pemerintah Provinsi Jawa Barat",
            "region_level": 2,
            "total_allocated": "36450000000000.00",
            "total_spent": "24120000000000.00",
            "total_unspent": "12330000000000.00",
            "overall_absorption_rate": "66.17",
            "total_published_receipts": 6310,
            "unclarified_anomalies_count": 19
          }
        ]
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Tahun Anggaran Kosong atau Invalid):**
    ```json
    {
      "code": 422,
      "message": "Parameter kueri ringkasan makro tidak valid",
      "error": "VALIDATION_ERROR (fiscal_year): Parameter fiscal_year wajib diisi dengan tahun antara 2000 hingga 2100"
    }
    ```

---

### 4.2 `http-get-budget-sankey`

- **name:** `http-get-budget-sankey`
- **endpoint:** `/api/v1/budgets/sankey`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Menghasilkan struktur graf berarah (_nodes_ dan _links_) aliran dana dari **Wilayah Daerah (`region_code`) $\rightarrow$ Sektor Urusan (`sector_code`) $\rightarrow$ Status Dana (`Dibelanjakan` vs. `Sisa Mengendap`)** untuk visualisasi **Sankey Diagram**.
  - **Sumber Data:**
    - Redis Cache: `budgets:sankey:{region_code}:{fiscal_year}:{budget_cycle}` (TTL 15 menit).
    - PostgreSQL `regions` (`region_code`, `parent_code`, `name`, `level`).
    - PostgreSQL `budgets` (`region_code`, `fiscal_year`, `budget_cycle`, `sector_code`, `sector_name`, `allocated_amount`, `spent_amount`, `unspent_amount`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter kueri: `fiscal_year` (wajib), `budget_cycle` (opsional, default `MURNI`), dan `region_code` (opsional, default `"00"`).
    2. Cek _cache_ Redis `budgets:sankey:...`. Jika _hit_, langsung kembalikan respons.
    3. **Konstruksi Graf Aliran Dana:**
       - Ambil profil wilayah target (`region_code`) dan daftar sektornya dari tabel `budgets` (`WHERE region_code = $1 AND fiscal_year = $2 AND budget_cycle = $3`).
       - Bentuk simpul (_nodes_) unik:
         - Simpul wilayah (`REGION:{region_code}`).
         - Simpul sektor (`SECTOR:{sector_code}` untuk setiap sektor urusan yang memiliki alokasi `> 0`).
         - Dua simpul terminal aliran kas: `STATUS:SPENT` (_Dana Dibelanjakan_) dan `STATUS:UNSPENT` (_Sisa Mengendap_).
       - Bentuk sisi (_links_) dengan nilai nominal pasti (`NUMERIC(18,2)`):
         - Link 1: `REGION:{region_code}` $\rightarrow$ `SECTOR:{sector_code}` bernilai `allocated_amount`.
         - Link 2: `SECTOR:{sector_code}` $\rightarrow$ `STATUS:SPENT` bernilai `spent_amount` (jika `> 0`).
         - Link 3: `SECTOR:{sector_code}` $\rightarrow$ `STATUS:UNSPENT` bernilai `unspent_amount` (jika `> 0`).
    4. Simpan graf JSON ke Redis selama 15 menit dan kembalikan di dalam `result`[cite: 2].

- **request:**
  - **Query Parameters:**
    - `region_code` (`string`, opsional, default: `00`): Kode wilayah yang ingin ditelusuri aliran dananya (contoh: `32.75`).
    - `fiscal_year` (`integer`, wajib): Tahun anggaran (contoh: `2026`).
    - `budget_cycle` (`string`, opsional, default: `MURNI`): Siklus anggaran (`MURNI` atau `PERUBAHAN`)[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Data aliran dana Sankey Diagram berhasil diambil",
      "result": {
        "region_code": "32.75",
        "region_name": "Pemerintah Kota Bekasi",
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "nodes": [
          {
            "id": "REGION:32.75",
            "label": "Pemerintah Kota Bekasi (APBD)",
            "category": "REGION"
          },
          {
            "id": "SECTOR:1.01",
            "label": "Urusan Pendidikan",
            "category": "SECTOR"
          },
          {
            "id": "SECTOR:1.02",
            "label": "Urusan Kesehatan",
            "category": "SECTOR"
          },
          {
            "id": "STATUS:SPENT",
            "label": "Dana Dibelanjakan (Realisasi Kas)",
            "category": "OUTCOME"
          },
          {
            "id": "STATUS:UNSPENT",
            "label": "Sisa Mengendap (Belum Terserap)",
            "category": "OUTCOME"
          }
        ],
        "links": [
          {
            "source": "REGION:32.75",
            "target": "SECTOR:1.01",
            "value": "1450000000000.00"
          },
          {
            "source": "REGION:32.75",
            "target": "SECTOR:1.02",
            "value": "980000000000.00"
          },
          {
            "source": "SECTOR:1.01",
            "target": "STATUS:SPENT",
            "value": "1015000000000.00"
          },
          {
            "source": "SECTOR:1.01",
            "target": "STATUS:UNSPENT",
            "value": "435000000000.00"
          },
          {
            "source": "SECTOR:1.02",
            "target": "STATUS:SPENT",
            "value": "710000000000.00"
          },
          {
            "source": "SECTOR:1.02",
            "target": "STATUS:UNSPENT",
            "value": "270000000000.00"
          }
        ]
      }
    }
    ```

---

### 4.3 `http-list-sector-budgets`

- **name:** `http-list-sector-budgets`
- **endpoint:** `/api/v1/budgets`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil rincian daftar pos anggaran per sektor/urusan pemerintahan (`sector_code`) beserta pagu disalurkan, realisasi dibelanjakan, sisa mengendap, dan persentase serapan pada wilayah dan tahun anggaran tertentu.
  - **Sumber Data:**
    - PostgreSQL `budgets`: `id`, `region_code`, `fiscal_year`, `budget_cycle`, `sector_code`, `sector_name`, `allocated_amount`, `spent_amount`, `unspent_amount`, `absorption_rate`, `updated_at` (memanfaatkan indeks `idx_budgets_region_year`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter wajib `region_code` dan `fiscal_year`, serta parameter opsional `budget_cycle` (default `MURNI`), `q` (pencarian kode/nama sektor), `sort_by` (`sector_code` | `allocated_amount` | `absorption_rate`), `order` (`asc` | `desc`), `page`, dan `limit`.
    2. Susun kueri SQL terparameterisasi pada tabel `budgets` dengan filter `region_code = $1 AND fiscal_year = $2 AND budget_cycle = $3`.
    3. Jika `q` diisi, tambahkan filter `(sector_code ILIKE $4 || '%' OR sector_name ILIKE '%' || $4 || '%')`.
    4. Terapkan pengurutan berdasarkan _whitelist_ kolom `sort_by` (mencegah _SQL injection_ pada klausa `ORDER BY`), jalankan kueri paginasi, dan kembalikan hasilnya dalam `result.data` dan `result.metadata`[cite: 2].

- **request:**
  - **Query Parameters:**
    - `region_code` (`string`, wajib): Kode wilayah (contoh: `32.75`).
    - `fiscal_year` (`integer`, wajib): Tahun anggaran (contoh: `2026`).
    - `budget_cycle` (`string`, opsional, default: `MURNI`): `MURNI` atau `PERUBAHAN`.
    - `q` (`string`, opsional): Filter nama atau kode sektor (contoh: `Kesehatan` atau `1.02`).
    - `sort_by` (`string`, opsional, default: `sector_code`): `sector_code`, `allocated_amount`, atau `absorption_rate`.
    - `order` (`string`, opsional, default: `asc`): `asc` atau `desc`.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Rincian anggaran per sektor berhasil diambil",
      "result": {
        "data": [
          {
            "id": "b1c2d3e4-f5a6-4789-b012-3456789abcde",
            "region_code": "32.75",
            "fiscal_year": 2026,
            "budget_cycle": "MURNI",
            "sector_code": "1.02",
            "sector_name": "Urusan Pemerintahan Bidang Kesehatan",
            "allocated_amount": "980000000000.00",
            "spent_amount": "710000000000.00",
            "unspent_amount": "270000000000.00",
            "absorption_rate": "72.45",
            "updated_at": "2026-12-01T10:15:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 4.4 `http-upsert-sector-budget`

- **name:** `http-upsert-sector-budget`
- **endpoint:** `/api/v1/budgets`
- **method:** `POST`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menambahkan pos anggaran sektor baru atau memperbarui pos anggaran yang sudah ada (_idempotent upsert_) pada kombinasi `(region_code, fiscal_year, budget_cycle, sector_code)` khusus untuk wilayah yurisdiksi milik Admin yang sedang masuk, serta mengirim log mutasi ke `audit-service` via HTTP internal.
  - **Sumber Data:**
    - PostgreSQL `budgets`: `id`, `region_code`, `fiscal_year`, `budget_cycle`, `sector_code`, `sector_name`, `allocated_amount`, `spent_amount`, `unspent_amount`, `absorption_rate` (memanfaatkan _unique constraint_ `uq_budgets_scope`).
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
    - Redis Cache: `budgets:macro:*` dan `budgets:sankey:*` (di-invalidasi saat data berubah).
  - **Algoritma & Alur Eksekusi:**
    1. **Isolasi Yurisdiksi Ketat:** Ambil `region_code` dari klaim JWT `claims.region_code` (apabila _body_ menyertakan `region_code` yang berbeda dari klaim JWT, tolak dengan `403 Forbidden`).
    2. Validasi input numerik menggunakan tipe desimal presisi tinggi (`shopspring/decimal`):
       - `allocated_amount >= 0` dan `spent_amount >= 0`.
       - `spent_amount <= allocated_amount` (realisasi kas tidak boleh melebihi pagu yang ditetapkan pada pos tersebut).
    3. Dalam transaksi database:
       - Cek apakah baris dengan `(claims.region_code, fiscal_year, budget_cycle, sector_code)` sudah ada untuk menangkap nilai lama (`before_state`).
       - Jalankan `INSERT INTO budgets (...) VALUES (...) ON CONFLICT (region_code, fiscal_year, budget_cycle, sector_code) DO UPDATE SET sector_name = EXCLUDED.sector_name, allocated_amount = EXCLUDED.allocated_amount, spent_amount = EXCLUDED.spent_amount, updated_at = NOW() RETURNING *`.
       - Kolom `unspent_amount` dan `absorption_rate` otomatis dihitung secara atomik oleh PostgreSQL (`GENERATED ALWAYS AS ... STORED`).
    4. Invalidasi _cache_ Redis terkait di `budget-service` dan kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`CREATE` atau `UPDATE`).
    5. Kembalikan status `201 Created` jika record baru atau `200 OK` jika memperbarui record lama[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "fiscal_year": 2026,
      "budget_cycle": "MURNI",
      "sector_code": "1.03",
      "sector_name": "Urusan Pemerintahan Bidang Pekerjaan Umum dan Penataan Ruang",
      "allocated_amount": "1250000000000.00",
      "spent_amount": "812500000000.00"
    }
    ```

- **response:**
  - **Success (`201 Created` / `200 OK`):**

    ```json
    {
      "code": 201,
      "message": "Data anggaran sektor berhasil disimpan",
      "result": {
        "id": "d4e5f6a7-b8c9-4012-d345-6789abcdef01",
        "region_code": "32.75",
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "sector_code": "1.03",
        "sector_name": "Urusan Pemerintahan Bidang Pekerjaan Umum dan Penataan Ruang",
        "allocated_amount": "1250000000000.00",
        "spent_amount": "812500000000.00",
        "unspent_amount": "437500000000.00",
        "absorption_rate": "65.00",
        "updated_at": "2026-12-04T21:35:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Yurisdiksi Tidak Cocok):**

    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Anda hanya dapat mengelola data anggaran untuk wilayah yurisdiksi Anda sendiri"
    }
    ```

  - **Error (`422 Unprocessable Entity` — Realisasi Melebihi Pagu):**
    ```json
    {
      "code": 422,
      "message": "Nominal anggaran tidak valid",
      "error": "VALIDATION_ERROR (spent_amount): Dana dibelanjakan (spent_amount) tidak boleh melebihi dana disalurkan (allocated_amount)"
    }
    ```

---

### 4.5 `http-update-sector-budget`

- **name:** `http-update-sector-budget`
- **endpoint:** `/api/v1/budgets/:id`
- **method:** `PUT`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Mengoreksi nama sektor atau nominal pagu (`allocated_amount`) dan realisasi (`spent_amount`) pada satu pos anggaran spesifik berdasarkan ID-nya, disertai pencatatan rekam jejak perubahan (`before` dan `after`) ke `audit-service` via HTTP internal.
  - **Sumber Data:**
    - PostgreSQL `budgets`: `id`, `region_code`, `fiscal_year`, `budget_cycle`, `sector_code`, `sector_name`, `allocated_amount`, `spent_amount`, `unspent_amount`, `absorption_rate`, `updated_at`.
    - Redis Cache: `budgets:macro:*` dan `budgets:sankey:*`.
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi UUID pada `:id` dan aturan desimal pada payload (`allocated_amount >= 0`, `spent_amount >= 0`, `spent_amount <= allocated_amount`).
    2. Mulai transaksi database dan ambil baris eksisting dengan `SELECT * FROM budgets WHERE id = $1 FOR UPDATE`. Jika tidak ditemukan, kembalikan `404 Not Found`.
    3. **Validasi Kepemilikan Yurisdiksi:** Periksa apakah `existing.region_code == claims.region_code`. Jika berbeda, _rollback_ dan kembalikan `403 Forbidden`.
    4. Simpan snapshot nilai lama `before_payload`, jalankan `UPDATE budgets SET sector_name = $1, allocated_amount = $2, spent_amount = $3, updated_at = NOW() WHERE id = $4 RETURNING *`, lalu _commit_ transaksi.
    5. Invalidasi _cache_ Redis terkait dan kirim catatan audit secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "UPDATE"`, `entity_type: "BUDGET"`, `entity_id: id`, `diff_payload: {"before": before_payload, "after": after_payload}`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik pos anggaran sektor.
  - **Body:**
    ```json
    {
      "sector_name": "Urusan Pemerintahan Bidang Pekerjaan Umum dan Penataan Ruang",
      "allocated_amount": "1250000000000.00",
      "spent_amount": "875000000000.00"
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Pos anggaran sektor berhasil diperbarui",
      "result": {
        "id": "d4e5f6a7-b8c9-4012-d345-6789abcdef01",
        "region_code": "32.75",
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "sector_code": "1.03",
        "sector_name": "Urusan Pemerintahan Bidang Pekerjaan Umum dan Penataan Ruang",
        "allocated_amount": "1250000000000.00",
        "spent_amount": "875000000000.00",
        "unspent_amount": "375000000000.00",
        "absorption_rate": "70.00",
        "updated_at": "2026-12-04T21:40:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Mencoba Mengubah Anggaran Wilayah Lain):**

    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Pos anggaran ini berada di bawah yurisdiksi wilayah lain"
    }
    ```

  - **Error (`404 Not Found` — Pos Anggaran Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Pos anggaran tidak ditemukan",
      "error": "BUDGET_NOT_FOUND: Pos anggaran dengan ID tersebut tidak ditemukan"
    }
    ```

---

### 4.6 `http-refresh-budget-materialized-view`

- **name:** `http-refresh-budget-materialized-view`
- **endpoint:** `/internal/v1/budgets/refresh`
- **method:** `POST`
- **bearer:** `true` (`Internal Service / Admin`)
- **description:**
  - **Apa & Tujuan:** Menyegarkan _Materialized View_ `mv_macro_budget_summary` secara _concurrent_ tanpa mengunci pembacaan publik serta memperbarui _cache_ Redis untuk ringkasan makro dan Sankey Diagram, menggantikan peran _worker_ asinkron berbasis GCP[cite: 1, 2].
  - **Sumber Data:**
    - PostgreSQL Materialized View: `mv_macro_budget_summary` (sumber dari `budgets`, `receipts`, `receipt_items`, `regions`).
    - Redis Cache: kunci `budgets:macro:*` dan `budgets:sankey:*`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi hak akses internal atau kredensial Admin yang berwenang.
    2. Jalankan perintah `REFRESH MATERIALIZED VIEW CONCURRENTLY mv_macro_budget_summary` pada PostgreSQL.
    3. Hapus/perbarui _cache_ kunci `budgets:macro:*` dan `budgets:sankey:*` di Redis agar data agregat terbaru segera tersedia.
    4. Kembalikan status penyegaran dan stempel waktu eksekusi di dalam `result`[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <internal_or_admin_token>
    Content-Type: application/json
    ```
  - **Body (Opsional):**
    ```json
    {
      "fiscal_year": 2026,
      "budget_cycle": "MURNI"
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Materialized view anggaran makro dan cache Redis berhasil diperbarui",
      "result": {
        "view_name": "mv_macro_budget_summary",
        "concurrent": true,
        "cache_invalidated": true,
        "refreshed_at": "2026-12-06T18:28:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Akses Tidak Diizinkan):**
    ```json
    {
      "code": 403,
      "message": "Akses penyegaran agregasi ditolak",
      "error": "FORBIDDEN_REFRESH_ACCESS: Endpoint ini hanya dapat diakses oleh layanan internal atau Admin berwenang"
    }
    ```

## 5. Domain 5: `receipt-service`

Layanan HTTP inti pengelolaan **Nota Kas (_Digital Public Receipt_)** serta mesin kalkulasi **Zone-Adjusted Price Reality Check** yang membandingkan kewajaran harga satuan barang/jasa pengadaan pemerintah terhadap median harga nasional barang sepadan yang telah dikalibrasi dengan Indeks Kemahalan Wilayah (`ikk_index`), dengan pencatatan log audit melalui HTTP internal ke `audit-service`[cite: 1, 2].

### 5.1 `http-list-public-receipts`

- **name:** `http-list-public-receipts`
- **endpoint:** `/api/v1/receipts`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mencari dan menampilkan daftar transaksi **Nota Kas** yang telah diverifikasi dan dipublikasikan (`status = 'PUBLISHED'`) di seluruh Indonesia dengan dukungan filter wilayah, tahun anggaran, status kewajaran harga, penyedia/vendor, dan pencarian kata kunci.
  - **Sumber Data:**
    - PostgreSQL `receipts` (`id`, `region_code`, `fiscal_year`, `budget_cycle`, `sp2d_number`, `rup_code`, `opd_name`, `title`, `vendor_name`, `transaction_date`, `total_amount`, `payment_status`, `verified_at`) memanfaatkan indeks `idx_receipts_region_year_status` dan `idx_receipts_transaction_date`.
    - PostgreSQL `regions` (`name`, `level`).
    - Subquery/Agregasi `receipt_items` (untuk menghitung jumlah item `HIGH_DEVIATION` per Nota Kas) dan `clarifications` (untuk penanda `has_official_clarification`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter kueri opsional: `region_code`, `fiscal_year`, `budget_cycle`, `flag_status` (`NORMAL` | `HIGH_DEVIATION` | `CLARIFIED`), `vendor`, `q`, `sort_by` (`transaction_date` | `total_amount`), `order` (`asc` | `desc`), `page`, dan `limit` (maksimal `100`).
    2. Kunci kondisi wajib `r.status = 'PUBLISHED'` agar draf yang masih berstatus `STAGING` atau `ARCHIVED` tidak pernah bocor ke portal warga.
    3. Jika `region_code` diberikan dengan mode hierarki (misal `32`), terapkan pencocokan prefiks (`r.region_code = '32' OR r.region_code LIKE '32.%'`) apabila `include_subregions=true`, atau pencocokan persis (`r.region_code = $1`) secara default.
    4. Jika `flag_status` diisi, filter Nota Kas yang memiliki minimal satu `receipt_items` dengan `flag_status` tersebut.
    5. Jika `q` diisi, lakukan pencarian `ILIKE` pada `r.title`, `r.opd_name`, `r.sp2d_number`, atau nama item di `receipt_items.item_name`.
    6. Eksekusi kueri berpaginasi beserta total baris (`COUNT(*)`) dan kembalikan di dalam `result.data` beserta `result.metadata`[cite: 2].

- **request:**
  - **Query Parameters:**
    - `region_code` (`string`, opsional): Kode wilayah Kemendagri (contoh: `32.75`).
    - `include_subregions` (`boolean`, opsional, default: `false`): Jika `true`, menyertakan seluruh wilayah di bawah `region_code`.
    - `fiscal_year` (`integer`, opsional): Tahun anggaran (contoh: `2026`).
    - `budget_cycle` (`string`, opsional): `MURNI` atau `PERUBAHAN`.
    - `flag_status` (`string`, opsional): Filter kewajaran harga item (`NORMAL`, `HIGH_DEVIATION`, `CLARIFIED`).
    - `vendor` (`string`, opsional): Filter nama penyedia/rekanan.
    - `q` (`string`, opsional): Kata kunci pencarian judul paket, OPD, nomor SP2D, atau nama barang.
    - `sort_by` (`string`, opsional, default: `transaction_date`): `transaction_date` atau `total_amount`.
    - `order` (`string`, opsional, default: `desc`): `asc` atau `desc`.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Daftar Nota Kas publik berhasil diambil",
      "result": {
        "data": [
          {
            "id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
            "region": {
              "region_code": "32.75",
              "name": "Pemerintah Kota Bekasi"
            },
            "fiscal_year": 2026,
            "budget_cycle": "MURNI",
            "sp2d_number": "0412/SP2D-LS/BPKAD/2026",
            "rup_code": "RUP-51289401",
            "opd_name": "Dinas Kesehatan Kota Bekasi",
            "title": "Pengadaan Perangkat Komputer & Server Puskesmas",
            "vendor_name": "PT Nusantara Teknologi Mandiri",
            "transaction_date": "2026-11-18",
            "total_amount": "485000000.00",
            "payment_status": "LUNAS",
            "high_deviation_items_count": 1,
            "has_official_clarification": true,
            "verified_at": "2026-11-20T14:30:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Parameter Filter Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Parameter pencarian Nota Kas tidak valid",
      "error": "VALIDATION_ERROR (flag_status): Nilai flag_status harus berupa NORMAL, HIGH_DEVIATION, atau CLARIFIED"
    }
    ```

---

### 5.2 `http-get-receipt-detail`

- **name:** `http-get-receipt-detail`
- **endpoint:** `/api/v1/receipts/:id`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil rincian lengkap satu **Nota Kas (_Digital Public Receipt_)** layaknya struk belanja ritel, meliputi metadata pencairan (SP2D, RUP, OPD, vendor), daftar _line-items_ beserta analisis **Zone-Adjusted Price Reality Check**, serta kotak **Klarifikasi Resmi Instansi** yang disematkan di bagian atas utas diskusi.
  - **Sumber Data:**
    - Redis Cache: `receipts:detail:{id}` (TTL 10 menit, di-invalidasi saat ada pembaruan Nota Kas atau klarifikasi baru).
    - PostgreSQL `receipts` (`status = 'PUBLISHED'`) di-_join_ dengan `regions` dan `budgets`.
    - PostgreSQL `receipt_items`: `id`, `kbki_code`, `item_name`, `specs_jsonb`, `qty`, `unit`, `unit_price`, `total_price`, `benchmark_price`, `deviation_pct`, `similarity_score`, `flag_status`.
    - PostgreSQL `clarifications` di-_join_ dengan `admins` (`full_name`, `department_name`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi format UUID pada parameter `:id`.
    2. Periksa _cache_ Redis `receipts:detail:{id}`. Jika _hit_, kembalikan respons secara instan (`< 15 ms`).
    3. Jika _cache miss_, ambil header Nota Kas dari tabel `receipts` dengan syarat `id = $1 AND status = 'PUBLISHED'`. Jika tidak ada (atau masih berstatus `STAGING`/`ARCHIVED`), kembalikan `404 Not Found`.
    4. Ambil seluruh baris `receipt_items` milik Nota Kas tersebut (tanpa kolom vektor mentah `specs_embedding`), dan hitung label indikator keterbacaan manusia untuk setiap item:
       - Jika `flag_status == 'HIGH_DEVIATION'`: sertakan pesan `"Perlu Klarifikasi: Deviasi Harga Tinggi (+{deviation_pct}% dari standar zona)"`.
    5. Ambil daftar `clarifications` yang terkait dengan `receipt_id = $1` (diurutkan `created_at DESC`) dengan menyembunyikan `attachment_url` apabila `is_pii_redacted == FALSE` (kepatuhan UU PDP agar dokumen mentah yang belum disamarkan tidak pernah terbuka ke publik).
    6. Simpan objek gabungan ke Redis dengan TTL 600 detik dan kembalikan di dalam `result`[cite: 2].

- **request:**
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik Nota Kas[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Detail Nota Kas berhasil diambil",
      "result": {
        "id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
        "region": {
          "region_code": "32.75",
          "name": "Pemerintah Kota Bekasi",
          "ikk_index": "1.0450"
        },
        "budget": {
          "id": "b1c2d3e4-f5a6-4789-b012-3456789abcde",
          "sector_code": "1.02",
          "sector_name": "Urusan Pemerintahan Bidang Kesehatan"
        },
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "sp2d_number": "0412/SP2D-LS/BPKAD/2026",
        "rup_code": "RUP-51289401",
        "opd_name": "Dinas Kesehatan Kota Bekasi",
        "title": "Pengadaan Perangkat Komputer & Server Puskesmas",
        "vendor_name": "PT Nusantara Teknologi Mandiri",
        "transaction_date": "2026-11-18",
        "total_amount": "485000000.00",
        "payment_status": "LUNAS",
        "source_type": "API_SYNC",
        "verified_at": "2026-11-20T14:30:00+07:00",
        "items": [
          {
            "id": "11111111-2222-4333-8444-555555555555",
            "kbki_code": "45221.01.002",
            "item_name": "Laptop Kerja Administrasi Puskesmas",
            "specs": {
              "processor": "Intel Core i7-13700H",
              "ram": "16GB DDR5",
              "storage": "512GB NVMe SSD",
              "warranty": "3 Tahun On-Site"
            },
            "qty": "15.0000",
            "unit": "Unit",
            "unit_price": "22000000.00",
            "total_price": "330000000.00",
            "benchmark_price": "16200000.00",
            "deviation_pct": "35.80",
            "similarity_score": "0.9420",
            "flag_status": "HIGH_DEVIATION",
            "flag_label": "Perlu Klarifikasi: Deviasi Harga Tinggi (+35.80% dari standar zona)"
          },
          {
            "id": "66666666-7777-4888-8999-000000000000",
            "kbki_code": "45240.02.001",
            "item_name": "Rack Server Lokal Puskesmas",
            "specs": {
              "form_factor": "2U Rackmount",
              "ram": "64GB ECC"
            },
            "qty": "5.0000",
            "unit": "Unit",
            "unit_price": "31000000.00",
            "total_price": "155000000.00",
            "benchmark_price": "29500000.00",
            "deviation_pct": "5.08",
            "similarity_score": "0.9150",
            "flag_status": "NORMAL",
            "flag_label": "Harga Wajar Sesuai Standar Zona"
          }
        ],
        "official_clarifications": [
          {
            "id": "99999999-aaaa-4bbb-8ccc-dddddddddddd",
            "statement": "Harga satuan mencakup paket lisensi sistem operasi Enterprise, perangkat lunak SIMPUS terintegrasi, serta garansi penggantian suku cadang di lokasi selama 36 bulan sesuai kontrak e-Katalog.",
            "attachment_url": "/evidence/32.75/klarifikasi-0412-redacted.pdf",
            "is_verified": true,
            "issued_by": {
              "full_name": "Raden Dimas Pratama, S.E.",
              "department_name": "BPKAD Kota Bekasi"
            },
            "created_at": "2026-11-22T10:05:00+07:00"
          }
        ]
      }
    }
    ```

  - **Error (`404 Not Found` — Nota Kas Tidak Ditemukan atau Belum Dipublikasikan):**
    ```json
    {
      "code": 404,
      "message": "Nota Kas tidak ditemukan",
      "error": "RECEIPT_NOT_FOUND: Nota Kas tidak ditemukan atau belum tersedia untuk publik"
    }
    ```

---

### 5.3 `http-list-price-anomalies`

- **name:** `http-list-price-anomalies`
- **endpoint:** `/api/v1/receipts/anomalies`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint — Mendukung filter cakupan wilayah untuk dashboard warga maupun antrean audit Admin)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar item belanja pemerintah yang terdeteksi memiliki deviasi harga tinggi (`flag_status = 'HIGH_DEVIATION'`) dan belum diklarifikasi, diurutkan dari persentase deviasi tertinggi (`deviation_pct DESC`) untuk radar pengawasan publik dan antrean tindak lanjut Admin daerah.
  - **Sumber Data:**
    - PostgreSQL `receipt_items` (`flag_status = 'HIGH_DEVIATION'`, memanfaatkan _partial index_ `idx_receipt_items_flag_status`) di-_join_ dengan `receipts` (`status = 'PUBLISHED'`) dan `regions`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter filter opsional: `region_code`, `fiscal_year`, `min_deviation` (default `25.00`), `page`, dan `limit`.
    2. Jalankan kueri `SELECT ri.*, r.id AS receipt_id, r.title AS receipt_title, r.opd_name, r.vendor_name, r.transaction_date, reg.region_code, reg.name AS region_name FROM receipt_items ri JOIN receipts r ON ri.receipt_id = r.id JOIN regions reg ON r.region_code = reg.region_code WHERE ri.flag_status = 'HIGH_DEVIATION' AND r.status = 'PUBLISHED'`.
    3. Terapkan filter `region_code` (mendukung pencocokan hierarki `LIKE` jika kode Provinsi/Pusat) dan `fiscal_year` jika diberikan.
    4. Urutkan berdasarkan `ri.deviation_pct DESC, ri.total_price DESC` agar penyimpangan harga dan dampak anggaran terbesar muncul di urutan teratas.
    5. Kembalikan daftar item anomali di `result.data` beserta `result.metadata`[cite: 2].

- **request:**
  - **Query Parameters:**
    - `region_code` (`string`, opsional): Kode wilayah (contoh: `32.75`).
    - `fiscal_year` (`integer`, opsional): Tahun anggaran (contoh: `2026`).
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Daftar item deviasi harga tinggi berhasil diambil",
      "result": {
        "data": [
          {
            "item_id": "11111111-2222-4333-8444-555555555555",
            "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
            "receipt_title": "Pengadaan Perangkat Komputer & Server Puskesmas",
            "region": {
              "region_code": "32.75",
              "name": "Pemerintah Kota Bekasi"
            },
            "opd_name": "Dinas Kesehatan Kota Bekasi",
            "vendor_name": "PT Nusantara Teknologi Mandiri",
            "transaction_date": "2026-11-18",
            "kbki_code": "45221.01.002",
            "item_name": "Laptop Kerja Administrasi Puskesmas",
            "qty": "15.0000",
            "unit": "Unit",
            "unit_price": "22000000.00",
            "benchmark_price": "16200000.00",
            "deviation_pct": "35.80",
            "flag_status": "HIGH_DEVIATION"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 5.4 `http-list-admin-receipts`

- **name:** `http-list-admin-receipts`
- **endpoint:** `/api/v1/admin/receipts`
- **method:** `GET`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar transaksi Nota Kas khusus pada wilayah yurisdiksi Admin yang sedang login, termasuk transaksi yang masih berstatus `STAGING` (hasil ekstraksi berkas CSV/XLSX/PDF yang menunggu review _Human-in-the-Loop_), `PUBLISHED`, maupun `ARCHIVED`.
  - **Sumber Data:** PostgreSQL `receipts` (`region_code = claims.region_code`) di-_join_ dengan `ingestion_jobs` dan `admins` (`created_by`, `verified_by`).
  - **Algoritma & Alur Eksekusi:**
    1. Ekstrak `claims.region_code` dari JWT Admin. Kueri secara mutlak dikunci dengan klausa `WHERE r.region_code = $1` sehingga Admin tidak dapat melihat draf `STAGING` milik instansi daerah lain.
    2. Terapkan filter opsional `?status=` (`STAGING` | `PUBLISHED` | `ARCHIVED`), `?ingestion_job_id=` (untuk meninjau hasil satu unggahan berkas tertentu), `?fiscal_year=`, dan pencarian `?q=`.
    3. Urutkan hasil berdasarkan `r.created_at DESC` agar draf unggahan terbaru berada di paling atas, lalu kembalikan dalam `result.data` dan `result.metadata`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    ```
  - **Query Parameters:**
    - `status` (`string`, opsional): `STAGING`, `PUBLISHED`, atau `ARCHIVED`.
    - `ingestion_job_id` (`UUID`, opsional): Filter berdasarkan ID pekerjaan unggahan berkas.
    - `fiscal_year` (`integer`, opsional): Tahun anggaran.
    - `q` (`string`, opsional): Kata kunci pencarian SP2D, judul, atau vendor.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Daftar Nota Kas internal wilayah berhasil diambil",
      "result": {
        "data": [
          {
            "id": "e1f2a3b4-5678-49ab-cdef-112233445566",
            "region_code": "32.75",
            "fiscal_year": 2026,
            "budget_cycle": "MURNI",
            "sp2d_number": "0589/SP2D-LS/BPKAD/2026",
            "opd_name": "Dinas Pendidikan Kota Bekasi",
            "title": "Pengadaan Meubelair Ruang Kelas SD Negeri",
            "vendor_name": "CV Karya Abadi Sentosa",
            "transaction_date": "2026-12-01",
            "total_amount": "240000000.00",
            "source_type": "FILE_UPLOAD",
            "status": "STAGING",
            "ingestion_job_id": "77889900-aabb-4ccd-8eef-112233445566",
            "created_at": "2026-12-04T21:45:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 5.5 `http-create-admin-receipt`

- **name:** `http-create-admin-receipt`
- **endpoint:** `/api/v1/admin/receipts`
- **method:** `POST`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menginput transaksi Nota Kas satuan secara manual beserta rincian _line-items_ (`receipt_items`), melakukan hashing SHA-256 pada NPWP vendor, menghitung kesesuaian total nominal, menjalankan mesin **Zone-Adjusted Price Reality Check** secara otomatis, serta mengirim log audit via HTTP internal ke `audit-service`.
  - **Sumber Data:**
    - PostgreSQL `regions` (`ikk_index` untuk wilayah `claims.region_code`).
    - PostgreSQL `receipts` (memanfaatkan _partial unique index_ `uq_receipts_idempotency_sp2d`).
    - PostgreSQL `receipt_items` (kueri median harga nasional terindeks `kbki_code` & `pgvector` HNSW).
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Kunci `region_code = claims.region_code` dari JWT Admin dan `source_type = 'MANUAL_ENTRY'`.
    2. Validasi kelengkapan _header_ (`fiscal_year`, `budget_cycle`, `title`, `vendor_name`, `transaction_date`, `items` minimal 1 baris) dan validasi setiap item (`qty > 0`, `unit_price >= 0`).
    3. **Validasi Presisi Finansial:** Hitung ulang jumlah seluruh item $\sum \text{ROUND}(\text{qty}_i \times \text{unit\_price}_i, 2)$. Simpan hasil kalkulasi eksak ke `receipts.total_amount`.
    4. Jika `vendor_npwp` dikirimkan pada payload, hitung `vendor_npwp_hash = SHA256(normalized_npwp + SYSTEM_PEPPER_SALT)` dan segera hapus nilai NPWP mentah dari memori (kepatuhan UU PDP).
    5. **Algoritma Zone-Adjusted Price Reality Check per Item:**
       - Ambil `ikk_index` wilayah dari tabel `regions`.
       - Bangkitkan vektor `specs_embedding` (1536 dimensi) dari gabungan `item_name` + `specs`.
       - Kueri median harga satuan nasional dari item terpublikasi dengan `kbki_code` yang sama dan kemiripan kosinus vektor `1 - (specs_embedding <=> $vec) >= 0.85`.
       - Jika pembanding ditemukan ($\ge 3$ sampel): hitung $\text{benchmark\_price} = \text{Median Nasional} \times \text{ikk\_index}$ dan $\text{deviation\_pct} = \left(\frac{\text{unit\_price} - \text{benchmark\_price}}{\text{benchmark\_price}}\right) \times 100$. Jika `deviation_pct > 25.00`, tandai `flag_status = 'HIGH_DEVIATION'`, selain itu `'NORMAL'`.
    6. Simpan ke `receipts` dan `receipt_items` dalam transaksi database (`status = 'PUBLISHED'` jika `publish_immediately == true`, atau `'STAGING'` jika `false`). Jika terjadi pelanggaran _unique index_ `sp2d_number`, kembalikan `409 Conflict`.
    7. Kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "CREATE"`, `entity_type: "RECEIPT"`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "budget_id": "b1c2d3e4-f5a6-4789-b012-3456789abcde",
      "fiscal_year": 2026,
      "budget_cycle": "MURNI",
      "sp2d_number": "0615/SP2D-LS/BPKAD/2026",
      "rup_code": "RUP-51990211",
      "opd_name": "Dinas Kesehatan Kota Bekasi",
      "title": "Pengadaan Obat Generik & Alat Kesehatan Habis Pakai",
      "vendor_name": "PT Kimia Farma Trading & Distribution",
      "vendor_npwp": "01.001.620.2-093.000",
      "transaction_date": "2026-12-03",
      "payment_status": "LUNAS",
      "publish_immediately": true,
      "items": [
        {
          "kbki_code": "35260.01.015",
          "item_name": "Amoxicillin Trihydrate 500mg Kaplet (Box 100)",
          "specs": {
            "dosage": "500mg",
            "packaging": "Box 10 strip x 10 kaplet",
            "nie_bpom": "GKL9812345604A1"
          },
          "qty": "500.0000",
          "unit": "Box",
          "unit_price": "48000.00"
        }
      ]
    }
    ```

- **response:**
  - **Success (`201 Created`):**

    ```json
    {
      "code": 201,
      "message": "Nota Kas berhasil dicatat dan dianalisis kewajaran harganya",
      "result": {
        "id": "f9e8d7c6-b5a4-4321-9876-543210fedcba",
        "region_code": "32.75",
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "sp2d_number": "0615/SP2D-LS/BPKAD/2026",
        "title": "Pengadaan Obat Generik & Alat Kesehatan Habis Pakai",
        "vendor_name": "PT Kimia Farma Trading & Distribution",
        "transaction_date": "2026-12-03",
        "total_amount": "24000000.00",
        "status": "PUBLISHED",
        "items": [
          {
            "id": "22223333-4444-4555-8666-777788889999",
            "kbki_code": "35260.01.015",
            "item_name": "Amoxicillin Trihydrate 500mg Kaplet (Box 100)",
            "qty": "500.0000",
            "unit": "Box",
            "unit_price": "48000.00",
            "total_price": "24000000.00",
            "benchmark_price": "46500.00",
            "deviation_pct": "3.23",
            "flag_status": "NORMAL"
          }
        ],
        "created_at": "2026-12-04T21:50:00+07:00"
      }
    }
    ```

  - **Error (`409 Conflict` — Nomor SP2D Duplikat):**
    ```json
    {
      "code": 409,
      "message": "Pencatatan Nota Kas gagal",
      "error": "DUPLICATE_SP2D_NUMBER (sp2d_number): Nota Kas dengan nomor SP2D tersebut sudah tercatat pada tahun anggaran yang sama"
    }
    ```

---

### 5.6 `http-update-admin-receipt`

- **name:** `http-update-admin-receipt`
- **endpoint:** `/api/v1/admin/receipts/:id`
- **method:** `PUT`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menyunting dan mengoreksi data Nota Kas (baik yang masih berada di tahap _staging_ maupun yang sudah terpublikasi) milik wilayah Admin, menghitung ulang _Price Reality Check_ jika ada perubahan spesifikasi/harga item, serta merekam jejak perubahan ke `audit-service` via HTTP internal.
  - **Sumber Data:** PostgreSQL `receipts`, `receipt_items`, Redis (`receipts:detail:{id}`), dan Internal HTTP Service (`audit-service`: `POST /internal/v1/audit-logs`).
  - **Algoritma & Alur Eksekusi:**
    1. Mulai transaksi database dan kunci baris `SELECT * FROM receipts WHERE id = $1 FOR UPDATE`. Jika tidak ada, kembalikan `404 Not Found`.
    2. **Isolasi Yurisdiksi:** Pastikan `existing.region_code == claims.region_code` dan `existing.status != 'ARCHIVED'`. Jika yurisdiksi berbeda, kembalikan `403 Forbidden`.
    3. Tangkap snapshot nilai lama (`before_state`) dari header beserta seluruh `receipt_items` lama.
    4. Perbarui header `receipts`, sinkronkan daftar `receipt_items` (hapus item yang dihapus, perbarui item lama, sisipkan item baru), dan jalankan ulang perhitungan **Zone-Adjusted Price Reality Check** serta total nominal `total_amount`.
    5. _Commit_ transaksi, hapus _cache_ Redis `receipts:detail:{id}`, lalu kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "UPDATE"`, `diff_payload: {"before": ..., "after": ...}`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID Nota Kas yang akan dikoreksi.
  - **Body:**
    ```json
    {
      "budget_id": "b1c2d3e4-f5a6-4789-b012-3456789abcde",
      "sp2d_number": "0589/SP2D-LS/BPKAD/2026",
      "rup_code": "RUP-51990444",
      "opd_name": "Dinas Pendidikan Kota Bekasi",
      "title": "Pengadaan Meubelair Ruang Kelas SD Negeri (Terkoreksi)",
      "vendor_name": "CV Karya Abadi Sentosa",
      "transaction_date": "2026-12-01",
      "payment_status": "LUNAS",
      "items": [
        {
          "id": "33334444-5555-4666-8777-888899990000",
          "kbki_code": "38140.01.001",
          "item_name": "Set Meja dan Kursi Siswa SD Kayu Jati",
          "specs": {
            "material": "Kayu Jati Grade A",
            "finishing": "Melamine Anti Gores"
          },
          "qty": "200.0000",
          "unit": "Set",
          "unit_price": "1200000.00"
        }
      ]
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Data Nota Kas berhasil diperbarui dan dicatat pada log audit",
      "result": {
        "id": "e1f2a3b4-5678-49ab-cdef-112233445566",
        "region_code": "32.75",
        "title": "Pengadaan Meubelair Ruang Kelas SD Negeri (Terkoreksi)",
        "total_amount": "240000000.00",
        "status": "STAGING",
        "updated_at": "2026-12-04T21:55:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Yurisdiksi Tidak Sesuai):**
    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Anda tidak memiliki hak akses untuk mengubah Nota Kas wilayah lain"
    }
    ```

---

### 5.7 `http-publish-admin-receipts`

- **name:** `http-publish-admin-receipts`
- **endpoint:** `/api/v1/admin/receipts/publish`
- **method:** `POST`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Gerbang verifikasi manusia (_Human-in-the-Loop Verification Gate_) bagi Admin wilayah untuk menyetujui dan mempublikasikan satu atau beberapa Nota Kas sekaligus (_batch publish_) dari status `STAGING` menjadi `PUBLISHED` agar tayang ke portal masyarakat umum, serta mengirim log audit via HTTP internal.
  - **Sumber Data:** PostgreSQL `receipts` (`id`, `region_code`, `status`, `verified_by`, `verified_at`), `ingestion_jobs` (mengubah status menjadi `COMPLETED` bila seluruh baris _staging_ pada _job_ tersebut telah dipublikasikan), dan Internal HTTP Service (`audit-service`: `POST /internal/v1/audit-logs`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi payload `receipt_ids`: array UUID tidak boleh kosong, maksimal `100` ID dalam satu permintaan _batch_.
    2. Mulai transaksi database dan ambil seluruh baris yang cocok dengan `SELECT id, region_code, status, ingestion_job_id FROM receipts WHERE id = ANY($1) FOR UPDATE`.
    3. **Validasi Kepemilikan & Status:**
       - Pastikan jumlah baris yang ditemukan sama dengan panjang `receipt_ids`; jika ada ID yang tidak ditemukan, _rollback_ dan kembalikan `404 Not Found`.
       - Pastikan **seluruh** Nota Kas dalam _batch_ memiliki `region_code == claims.region_code`. Jika ada satu saja milik wilayah lain, _rollback_ seluruh transaksi dan kembalikan `403 Forbidden`.
       - Pastikan seluruhnya berstatus `STAGING` (jika ada yang `ARCHIVED` atau sudah `PUBLISHED`, kembalikan `422 Unprocessable Entity`).
    4. Jalankan `UPDATE receipts SET status = 'PUBLISHED', verified_by = $1, verified_at = NOW(), updated_at = NOW() WHERE id = ANY($2)`.
    5. Periksa apakah ada `ingestion_job_id` terkait yang sudah tidak memiliki sisa baris `STAGING`; jika habis, perbarui `ingestion_jobs.status = 'COMPLETED'`.
    6. _Commit_ transaksi, lalu kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "PUBLISH"`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "receipt_ids": [
        "e1f2a3b4-5678-49ab-cdef-112233445566",
        "a2b3c4d5-6789-40ab-cdef-223344556677"
      ]
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "2 Nota Kas berhasil diverifikasi dan dipublikasikan ke portal publik",
      "result": {
        "published_count": 2,
        "published_ids": [
          "e1f2a3b4-5678-49ab-cdef-112233445566",
          "a2b3c4d5-6789-40ab-cdef-223344556677"
        ],
        "verified_by": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
        "verified_at": "2026-12-04T22:00:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Batch Mengandung Nota Kas Wilayah Lain):**
    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Satu atau lebih Nota Kas dalam daftar berada di luar yurisdiksi wilayah Anda"
    }
    ```

---

### 5.8 `http-archive-admin-receipt`

- **name:** `http-archive-admin-receipt`
- **endpoint:** `/api/v1/admin/receipts/:id`
- **method:** `DELETE`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Mengarsipkan (_soft-delete_) satu transaksi Nota Kas dengan mengubah statusnya menjadi `ARCHIVED` dan menyembunyikannya dari portal publik tanpa menghapus jejak transaksi secara permanen (_hard delete_ dinonaktifkan demi kepatuhan audit), serta mengirim log mutasi ke `audit-service` via HTTP internal.
  - **Sumber Data:** PostgreSQL `receipts`, Redis (`receipts:detail:{id}`), dan Internal HTTP Service (`audit-service`: `POST /internal/v1/audit-logs`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi UUID `:id` dan alasan pengarsipan (`reason` opsional pada body).
    2. Dalam transaksi database, kunci baris `SELECT * FROM receipts WHERE id = $1 FOR UPDATE`. Jika tidak ada, kembalikan `404 Not Found`.
    3. Pastikan `existing.region_code == claims.region_code` (`403 Forbidden` jika berbeda) dan `existing.status != 'ARCHIVED'`.
    4. Jalankan `UPDATE receipts SET status = 'ARCHIVED', updated_at = NOW() WHERE id = $1` (operasi `SQL DELETE` pada `receipts` dilarang oleh kebijakan aplikasi).
    5. Hapus _cache_ Redis `receipts:detail:{id}` dan kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "ARCHIVE"`, `diff_payload: {"before": {"status": existing.status}, "after": {"status": "ARCHIVED", "reason": reason}}`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID Nota Kas yang akan diarsipkan.
  - **Body (Opsional):**
    ```json
    {
      "reason": "Kesalahan input duplikat nomor SP2D sebelum sinkronisasi rekonsiliasi"
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Nota Kas berhasil diarsipkan dan rekam jejak tercatat pada log audit",
      "result": {
        "id": "e1f2a3b4-5678-49ab-cdef-112233445566",
        "previous_status": "PUBLISHED",
        "status": "ARCHIVED",
        "archived_at": "2026-12-04T22:05:00+07:00"
      }
    }
    ```

  - **Error (`404 Not Found` — Nota Kas Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Nota Kas tidak ditemukan",
      "error": "RECEIPT_NOT_FOUND: Nota Kas dengan ID tersebut tidak ditemukan"
    }
    ```

---

## 6. Domain 6: `ingestion-service`

Layanan HTTP gerbang unggah dokumen anggaran berformat **CSV**, penyimpanan berkas mentah dan hasil ekstraksi **raw JSON** ke _object storage_, manajemen peninjauan _staging_ oleh Admin wilayah (`STAGING` $\rightarrow$ `APPROVED` / `REJECTED`), serta eksekusi sinkronisasi permanen terjadwal setiap pukul **`00.00 WIB`** untuk pekerjaan yang telah berstatus `APPROVED`.

### 6.1 `http-upload-ingestion-file`

- **name:** `http-upload-ingestion-file`
- **endpoint:** `/api/v1/admin/ingestion/upload`
- **method:** `POST`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menerima unggahan berkas laporan anggaran/realisasi belanja berformat **CSV**, menyimpan berkas CSV mentah ke _storage_, membuat entri pekerjaan pada `ingestion_jobs`, mengekstrak isi CSV menjadi berkas **raw JSON** yang disimpan kembali ke _storage_, dan memperbarui status pekerjaan menjadi **`STAGING`** agar siap ditinjau oleh Admin wilayah.
  - **Sumber Data:**
    - **Object Storage (`PANARA-raw-staging`):**
      - Berkas CSV mentah: `PANARA-raw-staging/{region_code}/{fiscal_year}/{job_id}/raw_{sanitized_filename}.csv`
      - Hasil ekstraksi _raw JSON_: `PANARA-raw-staging/{region_code}/{fiscal_year}/{job_id}/extracted_staging.json`
    - **PostgreSQL `ingestion_jobs`:** `id`, `region_code`, `admin_id`, `source_type`, `original_filename`, `raw_csv_path`, `staging_json_path`, `status`, `total_rows_extracted`, `error_message`, `created_at`, `updated_at`.
    - **Internal HTTP Service (`audit-service`):** `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Parse permintaan `multipart/form-data` dengan batas ukuran maksimum **50 MB** (`52.428.800` bytes). Validasi _field_ wajib `fiscal_year` (`2000..2100`) dan _field_ opsional `budget_cycle` (default `MURNI`).
    2. **Validasi Format CSV:** Periksa ekstensi dan _MIME type_ (`text/csv` atau `application/csv`) serta validasi keberadaan kolom header wajib sesuai templat CSV PANARA. Jika bukan CSV atau struktur header tidak sesuai, tolak dengan `422 Unprocessable Entity`.
    3. Bangkitkan `job_id` (UUIDv4) dan sanitasi `original_filename` dari karakter _path traversal_ (`../`).
    4. Simpan berkas CSV mentah ke _storage_ pada _path_ `PANARA-raw-staging/{region_code}/{fiscal_year}/{job_id}/raw_{sanitized_filename}.csv` dan catat baris baru di `ingestion_jobs` dengan `region_code = claims.region_code`, `admin_id = claims.sub`, `source_type = 'FILE_UPLOAD'`, dan `status = 'PROCESSING'`.
    5. **Ekstraksi CSV ke Raw JSON:** Uraikan seluruh baris CSV, lakukan validasi tipe data numerik/tanggal, samarkan NPWP rekanan menjadi `vendor_npwp_hash` (`SHA-256` + `SYSTEM_PEPPER_SALT` sesuai UU PDP), dan susun struktur objek **raw JSON** (`budgets` dan/atau `receipts` beserta `items`).
    6. Simpan hasil **raw JSON** tersebut kembali ke _storage_ pada _path_ `PANARA-raw-staging/{region_code}/{fiscal_year}/{job_id}/extracted_staging.json`.
    7. Perbarui `ingestion_jobs` menjadi **`status = 'STAGING'`**, isi `staging_json_path`, `total_rows_extracted`, dan `updated_at = NOW()`. (Apabila proses parse/ekstraksi CSV gagal, perbarui status menjadi `FAILED`, catat `error_message`, dan kembalikan `422 Unprocessable Entity`).
    8. Kirim catatan aktivitas unggah dan ekstraksi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "CREATE"`, `entity_type: "INGESTION_JOB"`).

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: multipart/form-data; boundary=----WebKitFormBoundary7MA4YWxkTrZu0gW
    ```
  - **Form-Data Body:**
    - `file` (`binary file`, wajib): Berkas berformat `.csv` (maks. 50 MB).
    - `fiscal_year` (`integer`, wajib): Tahun anggaran berkas (contoh: `2026`).
    - `budget_cycle` (`string`, opsional, default: `MURNI`): `MURNI` atau `PERUBAHAN`.

- **response:**
  - **Success (`201 Created`):**

    ```json
    {
      "code": 201,
      "message": "Berkas CSV berhasil disimpan ke storage dan diekstrak menjadi raw JSON berstatus STAGING",
      "result": {
        "job_id": "77889900-aabb-4ccd-8eef-112233445566",
        "region_code": "32.75",
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "source_type": "FILE_UPLOAD",
        "original_filename": "Realisasi_SP2D_Kota_Bekasi_2026.csv",
        "status": "STAGING",
        "total_rows_extracted": 48,
        "created_at": "2026-12-14T14:00:00+07:00",
        "updated_at": "2026-12-14T14:00:03+07:00"
      }
    }
    ```

  - **Error (`413 Payload Too Large` — Ukuran Berkas Melebihi 50 MB):**

    ```json
    {
      "code": 413,
      "message": "Unggahan berkas ditolak",
      "error": "FILE_TOO_LARGE (file): Ukuran berkas CSV melebihi batas maksimal 50 MB (52428800 bytes)"
    }
    ```

  - **Error (`422 Unprocessable Entity` — Format Bukan CSV atau Header Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Format atau struktur berkas CSV tidak valid",
      "error": "INVALID_CSV_FORMAT (file): Hanya berkas berformat CSV dengan header kolom sesuai templat PANARA yang diperbolehkan"
    }
    ```

---

### 6.2 `http-list-ingestion-jobs`

- **name:** `http-list-ingestion-jobs`
- **endpoint:** `/api/v1/admin/ingestion/jobs`
- **method:** `GET`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menampilkan daftar antrean dan riwayat pekerjaan _ingestion_ milik wilayah Admin beserta status siklus hidupnya (`PROCESSING`, `STAGING`, `APPROVED`, `REJECTED`, `SYNCED`, `FAILED`).
  - **Sumber Data:** PostgreSQL `ingestion_jobs` (`region_code = claims.region_code`, memanfaatkan indeks `idx_ingestion_jobs_region_status`) di-_join_ dengan tabel `admins` (`uploaded_by` dan `reviewed_by`).
  - **Algoritma & Alur Eksekusi:**
    1. Ekstrak `claims.region_code` dari JWT Admin dan kunci kueri dengan `WHERE ij.region_code = $1`.
    2. Terapkan filter opsional `?status=` (`PROCESSING` | `STAGING` | `APPROVED` | `REJECTED` | `SYNCED` | `FAILED`), `?fiscal_year=`, `page` (default `1`), dan `limit` (default `20`, max `100`).
    3. Urutkan berdasarkan `ij.created_at DESC`, jalankan paginasi, dan kembalikan daftar pekerjaan di `result.data` beserta `result.metadata` (tanpa mengekspos _path_ internal _storage_).

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    ```
  - **Query Parameters:**
    - `status` (`string`, opsional): Filter status pekerjaan (`PROCESSING`, `STAGING`, `APPROVED`, `REJECTED`, `SYNCED`, `FAILED`).
    - `fiscal_year` (`integer`, opsional): Filter tahun anggaran (contoh: `2026`).
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman.

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Daftar riwayat pekerjaan ingestion berhasil diambil",
      "result": {
        "data": [
          {
            "job_id": "77889900-aabb-4ccd-8eef-112233445566",
            "region_code": "32.75",
            "fiscal_year": 2026,
            "budget_cycle": "MURNI",
            "original_filename": "Realisasi_SP2D_Kota_Bekasi_2026.csv",
            "status": "STAGING",
            "total_rows_extracted": 48,
            "error_message": null,
            "uploaded_by": {
              "id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
              "full_name": "Raden Dimas Pratama, S.E."
            },
            "reviewed_by": null,
            "created_at": "2026-12-14T14:00:00+07:00",
            "updated_at": "2026-12-14T14:00:03+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 6.3 `http-get-ingestion-job-detail`

- **name:** `http-get-ingestion-job-detail`
- **endpoint:** `/api/v1/admin/ingestion/jobs/:id`
- **method:** `GET`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Mengambil detail satu pekerjaan _ingestion_ sekaligus memuat langsung isi berkas **raw JSON** hasil ekstraksi yang tersimpan di _storage_ agar Admin wilayah dapat meninjau seluruh baris data sebelum memberikan persetujuan (`APPROVED`).
  - **Sumber Data:**
    - PostgreSQL `ingestion_jobs` (di-_join_ dengan `admins`).
    - **Object Storage (`PANARA-raw-staging`):** Membaca berkas `staging_json_path` (`extracted_staging.json`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi format UUID pada parameter path `:id`.
    2. Ambil baris `ingestion_jobs` berdasarkan `id = $1`. Jika tidak ditemukan, kembalikan `404 Not Found`.
    3. **Validasi Yurisdiksi:** Pastikan `job.region_code == claims.region_code`; jika berbeda, tolak dengan `403 Forbidden`.
    4. Jika `job.staging_json_path` tersedia, unduh dan parse berkas **raw JSON** (`extracted_staging.json`) dari _storage_.
    5. Kembalikan metadata _job_ beserta isi **raw JSON** hasil ekstraksi pada _field_ `raw_extracted_data` di dalam `result`.

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik pekerjaan _ingestion_.

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Detail pekerjaan ingestion dan raw JSON hasil ekstraksi berhasil diambil",
      "result": {
        "job_id": "77889900-aabb-4ccd-8eef-112233445566",
        "region_code": "32.75",
        "fiscal_year": 2026,
        "budget_cycle": "MURNI",
        "original_filename": "Realisasi_SP2D_Kota_Bekasi_2026.csv",
        "status": "STAGING",
        "total_rows_extracted": 1,
        "error_message": null,
        "created_at": "2026-12-14T14:00:00+07:00",
        "updated_at": "2026-12-14T14:00:03+07:00",
        "raw_extracted_data": {
          "budgets": [
            {
              "sector_code": "1.02",
              "sector_name": "Urusan Pemerintahan Bidang Kesehatan",
              "allocated_amount": "980000000000.00",
              "spent_amount": "710000000000.00"
            }
          ],
          "receipts": [
            {
              "sp2d_number": "0412/SP2D-LS/BPKAD/2026",
              "rup_code": "RUP-51289401",
              "opd_name": "Dinas Kesehatan Kota Bekasi",
              "title": "Pengadaan Perangkat Komputer & Server Puskesmas",
              "vendor_name": "PT Nusantara Teknologi Mandiri",
              "vendor_npwp_hash": "8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4",
              "transaction_date": "2026-11-18",
              "payment_status": "LUNAS",
              "items": [
                {
                  "kbki_code": "45221.01.002",
                  "item_name": "Laptop Kerja Administrasi Puskesmas",
                  "specs": {
                    "processor": "Intel Core i7-13700H",
                    "ram": "16GB DDR5",
                    "storage": "512GB NVMe SSD"
                  },
                  "qty": "15.0000",
                  "unit": "Unit",
                  "unit_price": "22000000.00"
                }
              ]
            }
          ]
        }
      }
    }
    ```

  - **Error (`403 Forbidden` — Akses Pekerjaan Wilayah Lain):**

    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Anda tidak memiliki hak akses untuk meninjau pekerjaan ingestion wilayah lain"
    }
    ```

  - **Error (`404 Not Found` — Pekerjaan Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Pekerjaan ingestion tidak ditemukan",
      "error": "INGESTION_JOB_NOT_FOUND: Pekerjaan ingestion dengan ID tersebut tidak ditemukan"
    }
    ```

---

### 6.4 `http-update-ingestion-job-status`

- **name:** `http-update-ingestion-job-status`
- **endpoint:** `/api/v1/admin/ingestion/jobs/:id/status`
- **method:** `PATCH`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menyimpan hasil tinjauan Admin wilayah terhadap berkas **raw JSON** di _storage_ (apabila ada koreksi/kurasi baris data selama proses review) dan memperbarui status _job_ dari **`STAGING`** menjadi **`APPROVED`** (siap dipermanenkan oleh jadwal `00.00 WIB`) atau **`REJECTED`**, serta mengirim log audit ke `audit-service`.
  - **Sumber Data:**
    - PostgreSQL `ingestion_jobs` (`id`, `region_code`, `status`, `staging_json_path`, `reviewed_by`, `review_note`, `updated_at`).
    - **Object Storage (`PANARA-raw-staging`):** Menyimpan ulang `extracted_staging.json` apabila Admin menyertakan `curated_raw_data`.
    - **Internal HTTP Service (`audit-service`):** `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter UUID `:id` serta payload JSON: `status` wajib bernilai `APPROVED` atau `REJECTED`; `review_note` wajib diisi minimal 5 karakter jika `status == 'REJECTED'`.
    2. Dalam transaksi database, kunci baris `SELECT * FROM ingestion_jobs WHERE id = $1 FOR UPDATE`. Jika tidak ada, kembalikan `404 Not Found`.
    3. **Validasi Yurisdiksi & Transisi Status:**
       - Pastikan `job.region_code == claims.region_code` (`403 Forbidden` jika berbeda).
       - Pastikan `job.status == 'STAGING'` (`422 Unprocessable Entity` jika status sudah bukan `STAGING`).
    4. Jika `status == 'APPROVED'` dan payload menyertakan `curated_raw_data`: validasi struktur skema JSON-nya, lalu timpa/simpan pembaruan **raw JSON** (`extracted_staging.json`) ke _storage_ agar Admin tetap dapat meninjau versi finalnya dan layanan `http-sync-ingestion-data` membaca data yang sudah dikurasi.
    5. Perbarui `ingestion_jobs` menjadi `status = $1`, `reviewed_by = claims.sub`, `review_note = $2`, dan `updated_at = NOW()`, lalu _commit_ transaksi. (Data belum dimasukkan ke tabel produksi `budgets` / `receipts` sampai `http-sync-ingestion-data` berjalan pada pukul `00.00 WIB`).
    6. Kirim catatan audit secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "UPDATE"`, `entity_type: "INGESTION_JOB"`).

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik pekerjaan _ingestion_.
  - **Body:**
    ```json
    {
      "status": "APPROVED",
      "review_note": "Seluruh rincian SP2D dan harga satuan telah diverifikasi sesuai dokumen kontrak",
      "curated_raw_data": null
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Status pekerjaan ingestion berhasil diperbarui menjadi APPROVED dan siap disinkronkan pada pukul 00.00 WIB",
      "result": {
        "job_id": "77889900-aabb-4ccd-8eef-112233445566",
        "region_code": "32.75",
        "previous_status": "STAGING",
        "status": "APPROVED",
        "reviewed_by": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
        "review_note": "Seluruh rincian SP2D dan harga satuan telah diverifikasi sesuai dokumen kontrak",
        "updated_at": "2026-12-14T15:30:00+07:00"
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Transisi Status Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Perubahan status pekerjaan ingestion ditolak",
      "error": "INVALID_STATUS_TRANSITION (status): Hanya pekerjaan berstatus STAGING yang dapat diubah menjadi APPROVED atau REJECTED"
    }
    ```

---

### 6.5 `http-sync-ingestion-data`

- **name:** `http-sync-ingestion-data`
- **endpoint:** `/internal/v1/ingestion/sync-data`
- **method:** `POST`
- **bearer:** `true` (`Internal Service / Automation Cron 00.00 WIB`)
- **description:**
  - **Apa & Tujuan:** Layanan otomasi terjadwal yang dijalankan setiap hari pada pukul **`00.00 WIB`** untuk membaca seluruh pekerjaan pada `ingestion_jobs` yang telah berstatus **`APPROVED`**, mengambil berkas **raw JSON** terverifikasi dari _storage_, dan melakukan **insert permanen** secara idempoten ke tabel produksi utama (`budgets`, `receipts` berstatus `PUBLISHED`, dan `receipt_items`), lalu memperbarui status pekerjaan menjadi **`SYNCED`**.
  - **Sumber Data:**
    - **PostgreSQL `ingestion_jobs`:** Membaca antrean dengan `status = 'APPROVED'`.
    - **Object Storage (`PANARA-raw-staging`):** Mengambil `extracted_staging.json` berdasarkan `staging_json_path`.
    - **PostgreSQL Produksi:** `regions` (`ikk_index`), `budgets`, `receipts`, dan `receipt_items`.
    - **Internal HTTP Service (`budget-service` & `audit-service`):** `POST /internal/v1/budgets/refresh` dan `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi token layanan internal (`INTERNAL_SERVICE_TOKEN` dari _cron scheduler_ pukul `00.00 WIB`). Payload JSON bersifat opsional (`job_ids`: array UUID spesifik jika ingin memicu _job_ tertentu saja; jika kosong maka memproses seluruh _job_ berstatus `APPROVED`).
    2. **Job Locking Anti-Tabrakan:** Jalankan kueri `SELECT * FROM ingestion_jobs WHERE status = 'APPROVED' ORDER BY updated_at ASC FOR UPDATE SKIP LOCKED` agar eksekusi bersamaan tidak memproses _job_ yang sama dua kali.
    3. Apabila tidak ada pekerjaan berstatus `APPROVED`, kembalikan `200 OK` dengan `synced_jobs_count: 0`.
    4. **Insert Permanen & Idempotensi per Job (Transaksi Atomik):**
       - Ambil dan parse berkas **raw JSON** (`extracted_staging.json`) dari _storage_.
       - Untuk setiap entri `budgets` dalam _raw JSON_: jalankan `INSERT INTO budgets (...) ON CONFLICT (region_code, fiscal_year, budget_cycle, sector_code) DO UPDATE SET ...` sehingga ter-upsert tanpa duplikasi.
       - Untuk setiap entri `receipts` dalam _raw JSON_: hitung ulang presisi nominal total $\sum \text{ROUND}(\text{qty}_i \times \text{unit\_price}_i, 2)$, jalankan kalkulasi **Zone-Adjusted Price Reality Check** (`ikk_index` + kemiripan vektor `specs_embedding` via `pgvector`), dan lakukan _insert/upsert_ permanen ke `receipts` dengan `status = 'PUBLISHED'`, `source_type = 'FILE_UPLOAD'`, `ingestion_job_id = job.id`, `created_by = job.admin_id`, `verified_by = job.reviewed_by`, `verified_at = NOW()` menggunakan _composite unique key_ `(region_code, fiscal_year, sp2d_number)` beserta seluruh `receipt_items`-nya.
       - Perbarui status pekerjaan pada `ingestion_jobs` dari `APPROVED` menjadi **`SYNCED`** dan isi `completed_at = NOW()`. (Jika terjadi kegagalan baca _storage_ atau galat integritas pada satu _job_, _rollback_ transaksi _job_ tersebut, tandai statusnya menjadi `FAILED` beserta `error_message`, dan lanjutkan ke _job_ berikutnya).
    5. Jika minimal satu _job_ berhasil disinkronkan (`synced_jobs_count > 0`), panggil `POST /internal/v1/budgets/refresh` untuk menyegarkan `mv_macro_budget_summary` dan _cache_ Redis, lalu kirim catatan sinkronisasi ke `POST /internal/v1/audit-logs` (`action: "RECONCILE"`, `entity_type: "INGESTION_SYNC"`).

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <internal_service_token>
    Content-Type: application/json
    ```
  - **Body (Opsional):**
    ```json
    {
      "job_ids": []
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Sinkronisasi permanen data ingestion berstatus APPROVED berhasil dijalankan",
      "result": {
        "executed_at": "2026-12-15T00:00:04+07:00",
        "synced_jobs_count": 1,
        "failed_jobs_count": 0,
        "inserted_budgets_count": 1,
        "inserted_receipts_count": 48,
        "synced_job_ids": ["77889900-aabb-4ccd-8eef-112233445566"]
      }
    }
    ```

  - **Error (`401 Unauthorized` — Token Layanan Internal Tidak Valid):**
    ```json
    {
      "code": 401,
      "message": "Akses sinkronisasi internal ditolak",
      "error": "INVALID_INTERNAL_TOKEN: Kredensial layanan internal tidak valid"
    }
    ```

## 7. Domain 7: `news-service`

Layanan HTTP manajemen konten (_CMS_) dan distribusi **Berita Anggaran (_Civic News_)** yang memungkinkan Admin Pusat dan Daerah memublikasikan kabar realisasi anggaran atau progres proyek fisik yang tertaut langsung ke rincian **Nota Kas** (`news_receipts`), dengan pencatatan log audit melalui HTTP internal ke `audit-service`.

### 7.1 `http-list-public-news`

- **name:** `http-list-public-news`
- **endpoint:** `/api/v1/news`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar artikel berita anggaran dan pembaruan realisasi proyek pemerintah yang berstatus `PUBLISHED` untuk disajikan pada kanal _Civic News_ masyarakat umum.
  - **Sumber Data:**
    - PostgreSQL `news` (`id`, `region_code`, `fiscal_year`, `author_admin_id`, `title`, `slug`, `summary`, `cover_image_url`, `status`, `published_at`) memanfaatkan _partial index_ `idx_news_region_published`.
    - PostgreSQL `regions` (`name`, `level`) dan `admins` (`full_name`, `department_name`).
    - Agregasi `news_receipts` (`COUNT(receipt_id)`) untuk menampilkan jumlah Nota Kas yang ditautkan pada setiap artikel.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter kueri opsional: `region_code`, `include_subregions` (boolean, default `false`), `fiscal_year`, `q`, `page` (default `1`), dan `limit` (default `20`, max `100`).
    2. Kunci kondisi wajib `n.status = 'PUBLISHED'` agar draf (`DRAFT`) dan berita terarsip (`ARCHIVED`) tidak pernah tampil ke publik.
    3. Jika `region_code` diberikan: gunakan pencocokan prefiks (`n.region_code = $1 OR n.region_code LIKE $1 || '.%'`) bila `include_subregions=true`, atau pencocokan eksak (`n.region_code = $1`) secara default.
    4. Jika `q` diisi, terapkan pencarian `ILIKE` pada `n.title` dan `n.summary`.
    5. Urutkan hasil berdasarkan `n.published_at DESC`, jalankan kueri paginasi beserta total item, dan kembalikan di dalam `result.data` dan `result.metadata`[cite: 2].

- **request:**
  - **Query Parameters:**
    - `region_code` (`string`, opsional): Kode wilayah penerbit berita (contoh: `32.75`).
    - `include_subregions` (`boolean`, opsional, default: `false`): Menyertakan berita dari sub-wilayah di bawah `region_code`.
    - `fiscal_year` (`integer`, opsional): Filter tahun anggaran (contoh: `2026`).
    - `q` (`string`, opsional): Kata kunci pencarian judul atau ringkasan berita.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Daftar berita anggaran publik berhasil diambil",
      "result": {
        "data": [
          {
            "id": "11223344-5566-4777-8888-999900001111",
            "region": {
              "region_code": "32.75",
              "name": "Pemerintah Kota Bekasi"
            },
            "fiscal_year": 2026,
            "title": "Modernisasi Perangkat Digital & Server di 12 Puskesmas Kota Bekasi Rampung",
            "slug": "modernisasi-perangkat-digital-server-puskesmas-bekasi-2026",
            "summary": "Dinas Kesehatan Kota Bekasi merealisasikan pengadaan infrastruktur TI puskesmas senilai Rp 485 juta guna mempercepat layanan rekam medis elektronik.",
            "cover_image_url": "/evidence/news/32.75/puskesmas-ti.jpg",
            "author": {
              "full_name": "Raden Dimas Pratama, S.E.",
              "department_name": "BPKAD Kota Bekasi"
            },
            "linked_receipts_count": 2,
            "published_at": "2026-11-21T09:00:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Parameter Filter Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Parameter pencarian berita tidak valid",
      "error": "VALIDATION_ERROR (fiscal_year): Tahun anggaran harus berupa angka antara 2000 hingga 2100"
    }
    ```

---

### 7.2 `http-get-news-detail`

- **name:** `http-get-news-detail`
- **endpoint:** `/api/v1/news/:slug`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint)
- **description:**
  - **Apa & Tujuan:** Mengambil isi lengkap satu artikel berita anggaran berdasarkan `slug` SEO-friendly beserta daftar ringkas transaksi **Nota Kas** yang tertaut langsung ke berita tersebut agar warga dapat memverifikasi bukti belanja di balik pemberitaan pemerintah.
  - **Sumber Data:**
    - Redis Cache: `news:detail:{slug}` (TTL 10 menit).
    - PostgreSQL `news` (`status = 'PUBLISHED'`) di-_join_ dengan `regions` dan `admins`.
    - PostgreSQL `news_receipts` di-_join_ dengan `receipts` (`status = 'PUBLISHED'`).
  - **Algoritma & Alur Eksekusi:**
    1. Sanitasi parameter `:slug` dan periksa Redis `news:detail:{slug}`. Jika _hit_, langsung kembalikan respons JSON.
    2. Jika _cache miss_, ambil artikel dari `news` dengan syarat `slug = $1 AND status = 'PUBLISHED'`. Jika tidak ditemukan, kembalikan `404 Not Found`.
    3. Ambil seluruh Nota Kas yang ditautkan melalui tabel penghubung `news_receipts` dengan filter tambahan `r.status = 'PUBLISHED'` (memastikan Nota Kas yang diarsipkan tidak ikut muncul).
    4. Simpan objek lengkap artikel beserta daftar `linked_receipts` ke Redis dengan TTL 600 detik dan kembalikan di dalam `result`[cite: 2].

- **request:**
  - **Path Parameters:**
    - `slug` (`string`, wajib): URL slug unik artikel berita (contoh: `modernisasi-perangkat-digital-server-puskesmas-bekasi-2026`)[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Detail berita anggaran berhasil diambil",
      "result": {
        "id": "11223344-5566-4777-8888-999900001111",
        "region": {
          "region_code": "32.75",
          "name": "Pemerintah Kota Bekasi"
        },
        "fiscal_year": 2026,
        "title": "Modernisasi Perangkat Digital & Server di 12 Puskesmas Kota Bekasi Rampung",
        "slug": "modernisasi-perangkat-digital-server-puskesmas-bekasi-2026",
        "summary": "Dinas Kesehatan Kota Bekasi merealisasikan pengadaan infrastruktur TI puskesmas senilai Rp 485 juta guna mempercepat layanan rekam medis elektronik.",
        "content": "<p>Pemerintah Kota Bekasi melalui Dinas Kesehatan telah menyelesaikan distribusi perangkat komputer kerja dan server lokal di 12 Puskesmas...</p>",
        "cover_image_url": "/evidence/news/32.75/puskesmas-ti.jpg",
        "author": {
          "full_name": "Raden Dimas Pratama, S.E.",
          "department_name": "BPKAD Kota Bekasi"
        },
        "published_at": "2026-11-21T09:00:00+07:00",
        "linked_receipts": [
          {
            "id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
            "sp2d_number": "0412/SP2D-LS/BPKAD/2026",
            "opd_name": "Dinas Kesehatan Kota Bekasi",
            "title": "Pengadaan Perangkat Komputer & Server Puskesmas",
            "vendor_name": "PT Nusantara Teknologi Mandiri",
            "transaction_date": "2026-11-18",
            "total_amount": "485000000.00",
            "payment_status": "LUNAS"
          }
        ]
      }
    }
    ```

  - **Error (`404 Not Found` — Berita Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Berita anggaran tidak ditemukan",
      "error": "NEWS_NOT_FOUND: Artikel berita anggaran tidak ditemukan atau belum dipublikasikan"
    }
    ```

---

### 7.3 `http-list-admin-news`

- **name:** `http-list-admin-news`
- **endpoint:** `/api/v1/admin/news`
- **method:** `GET`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Mengambil seluruh daftar berita anggaran yang dikelola oleh instansi wilayah Admin, mencakup status `DRAFT`, `PUBLISHED`, dan `ARCHIVED`.
  - **Sumber Data:** PostgreSQL `news` (`region_code = claims.region_code`) di-_join_ dengan `admins` dan `news_receipts`.
  - **Algoritma & Alur Eksekusi:**
    1. Ekstrak `claims.region_code` dari JWT Admin dan kunci kueri dengan `WHERE n.region_code = $1`.
    2. Terapkan filter opsional `?status=` (`DRAFT` | `PUBLISHED` | `ARCHIVED`), `?fiscal_year=`, dan pencarian `?q=`.
    3. Urutkan berdasarkan `n.updated_at DESC`, jalankan paginasi, dan kembalikan di dalam `result.data` serta `result.metadata`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    ```
  - **Query Parameters:**
    - `status` (`string`, opsional): `DRAFT`, `PUBLISHED`, atau `ARCHIVED`.
    - `fiscal_year` (`integer`, opsional): Tahun anggaran.
    - `q` (`string`, opsional): Kata kunci pencarian judul berita.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Daftar berita anggaran wilayah berhasil diambil",
      "result": {
        "data": [
          {
            "id": "11223344-5566-4777-8888-999900001111",
            "region_code": "32.75",
            "fiscal_year": 2026,
            "title": "Modernisasi Perangkat Digital & Server di 12 Puskesmas Kota Bekasi Rampung",
            "slug": "modernisasi-perangkat-digital-server-puskesmas-bekasi-2026",
            "status": "PUBLISHED",
            "linked_receipts_count": 2,
            "published_at": "2026-11-21T09:00:00+07:00",
            "updated_at": "2026-11-21T09:00:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 7.4 `http-create-admin-news`

- **name:** `http-create-admin-news`
- **endpoint:** `/api/v1/admin/news`
- **method:** `POST`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Membuat artikel berita anggaran baru (sebagai `DRAFT` atau langsung `PUBLISHED`), menautkannya ke satu atau beberapa transaksi Nota Kas (`receipt_ids`) milik wilayah Admin tersebut, serta mengirim log mutasi via HTTP internal ke `audit-service`.
  - **Sumber Data:**
    - PostgreSQL `news`, `news_receipts`, `receipts` (validasi kepemilikan wilayah).
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi payload wajib (`fiscal_year`, `title`, `summary`, `content`, `status` bernilai `DRAFT` atau `PUBLISHED`).
    2. **Sanitasi Konten HTML (Anti-XSS):** Jalankan sanitasi HTML berbasis _strict whitelist_ (`bluemonday.UGCPolicy()`) pada `content` dan _plain-text strip_ pada `title` dan `summary`.
    3. **Generasi Slug Unik:** Ubah `title` menjadi URL slug lowercase (`slugify`), lalu periksa keunikannya di tabel `news`. Jika sudah ada, tambahkan sufiks pendek acak 6 karakter (contoh: `-a8f2c1`).
    4. **Validasi Yurisdiksi Tautan Nota Kas:** Jika `receipt_ids` diberikan, kueri `SELECT id, region_code FROM receipts WHERE id = ANY($1)`. Pastikan seluruh `receipt_ids` ditemukan dan seluruhnya memiliki `region_code == claims.region_code` (Admin dilarang menautkan Nota Kas milik daerah lain sebagai klaim program daerahnya; jika melanggar, kembalikan `403 Forbidden`).
    5. Dalam transaksi database: sisipkan baris ke `news` (`published_at = NOW()` jika `status == 'PUBLISHED'`, selain itu `NULL`), lalu sisipkan pasangan `(news_id, receipt_id)` ke `news_receipts`.
    6. Kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "CREATE"`, `entity_type: "NEWS"`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "fiscal_year": 2026,
      "title": "Modernisasi Perangkat Digital & Server di 12 Puskesmas Kota Bekasi Rampung",
      "summary": "Dinas Kesehatan Kota Bekasi merealisasikan pengadaan infrastruktur TI puskesmas senilai Rp 485 juta.",
      "content": "<p>Pemerintah Kota Bekasi melalui Dinas Kesehatan telah menyelesaikan distribusi perangkat komputer kerja...</p>",
      "cover_image_url": "/evidence/news/32.75/puskesmas-ti.jpg",
      "status": "PUBLISHED",
      "receipt_ids": ["c7d8e9f0-1234-4567-89ab-cdef01234567"]
    }
    ```

- **response:**
  - **Success (`201 Created`):**

    ```json
    {
      "code": 201,
      "message": "Artikel berita anggaran berhasil dibuat",
      "result": {
        "id": "11223344-5566-4777-8888-999900001111",
        "region_code": "32.75",
        "fiscal_year": 2026,
        "title": "Modernisasi Perangkat Digital & Server di 12 Puskesmas Kota Bekasi Rampung",
        "slug": "modernisasi-perangkat-digital-server-puskesmas-bekasi-2026",
        "status": "PUBLISHED",
        "linked_receipt_ids": ["c7d8e9f0-1234-4567-89ab-cdef01234567"],
        "published_at": "2026-12-04T22:15:00+07:00",
        "created_at": "2026-12-04T22:15:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Tautan Nota Kas Wilayah Lain):**
    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION (receipt_ids): Admin hanya dapat menautkan Nota Kas milik wilayahnya sendiri"
    }
    ```

---

### 7.5 `http-update-admin-news`

- **name:** `http-update-admin-news`
- **endpoint:** `/api/v1/admin/news/:id`
- **method:** `PUT`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Memperbarui isi artikel berita anggaran, mengubah status publikasi (`DRAFT`, `PUBLISHED`, atau `ARCHIVED`), menyinkronkan ulang daftar Nota Kas yang tertaut (`news_receipts`), serta mengirim log mutasi via HTTP internal ke `audit-service`.
  - **Sumber Data:**
    - PostgreSQL `news`, `news_receipts`, `receipts`.
    - Redis Cache: `news:detail:{slug}`.
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Mulai transaksi database dan kunci baris `SELECT * FROM news WHERE id = $1 FOR UPDATE`. Jika tidak ada, kembalikan `404 Not Found`.
    2. **Validasi Yurisdiksi:** Pastikan `existing.region_code == claims.region_code`; jika berbeda, kembalikan `403 Forbidden`.
    3. Sanitasi HTML pada `content`, validasi seluruh `receipt_ids` baru agar tetap berada di dalam `claims.region_code`.
    4. Jika `existing.published_at == NULL` dan `new_status == 'PUBLISHED'`, atur `published_at = NOW()`.
    5. Perbarui baris `news`, ganti relasi di `news_receipts` (`DELETE` lama & `INSERT` baru), _commit_ transaksi, hapus _cache_ Redis `news:detail:{existing.slug}`, dan kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "UPDATE"`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik berita anggaran.
  - **Body:**
    ```json
    {
      "title": "Modernisasi Perangkat Digital & Server di 12 Puskesmas Kota Bekasi Rampung",
      "summary": "Ringkasan terbarui mengenai serah terima perangkat di seluruh Puskesmas.",
      "content": "<p>Isi artikel terbarui dengan rincian jadwal operasional...</p>",
      "cover_image_url": "/evidence/news/32.75/puskesmas-ti.jpg",
      "status": "PUBLISHED",
      "receipt_ids": ["c7d8e9f0-1234-4567-89ab-cdef01234567"]
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Artikel berita anggaran berhasil diperbarui",
      "result": {
        "id": "11223344-5566-4777-8888-999900001111",
        "region_code": "32.75",
        "slug": "modernisasi-perangkat-digital-server-puskesmas-bekasi-2026",
        "status": "PUBLISHED",
        "updated_at": "2026-12-04T22:20:00+07:00"
      }
    }
    ```

  - **Error (`404 Not Found` — Berita Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Berita anggaran tidak ditemukan",
      "error": "NEWS_NOT_FOUND: Artikel berita anggaran dengan ID tersebut tidak ditemukan"
    }
    ```

---

## 8. Domain 8: `feedback-service`

Layanan HTTP komunikasi dua arah yang menautkan masukan, pertanyaan, dan pelaporan kejanggalan warga secara langsung ke transaksi **Nota Kas** maupun **Berita Anggaran**, lengkap dengan penghitungan suara unik (`upvote`), moderasi, serta penerbitan **Klarifikasi Resmi Pemerintah** dan penyamaran data pribadi (_PII Redaction_) langsung pada proses HTTP tanpa antrean broker/worker terpisah[cite: 1, 2].

### 8.1 `http-list-receipt-feedbacks`

- **name:** `http-list-receipt-feedbacks`
- **endpoint:** `/api/v1/receipts/:id/feedbacks`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint — Opsional `Bearer` token untuk mendeteksi status `has_upvoted` pengguna yang sedang login)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar komentar, apresiasi, pertanyaan, dan laporan kejanggalan warga yang berstatus `VISIBLE` pada suatu Nota Kas tertentu, diurutkan berdasarkan dukungan suara terbanyak (`upvote_count DESC`) atau terbaru (`created_at DESC`).
  - **Sumber Data:**
    - PostgreSQL `feedbacks` (`receipt_id = :receipt_id AND status = 'VISIBLE'`, memanfaatkan indeks komposit `idx_feedbacks_receipt_upvotes`) di-_join_ dengan `users` (`id`, `full_name`, `avatar_url`, `is_verified`).
    - PostgreSQL `feedback_votes` (opsional `LEFT JOIN` jika pengguna terautentikasi untuk mengisi flag `has_upvoted`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter path `:receipt_id` (UUID) dan query parameter opsional: `category` (`APRESIASI` | `PERTANYAAN` | `LAPORKAN_KEJANGGALAN`), `sort_by` (`top` | `newest`, default `top`), `page`, dan `limit`.
    2. Jika header `Authorization: Bearer <token>` disertakan dan valid, ekstrak `current_user_id` untuk mengecek apakah warga tersebut pernah menekan _upvote_ pada setiap item _feedback_.
    3. Kueri `feedbacks` dengan filter `f.receipt_id = $1 AND f.status = 'VISIBLE'`, terapkan filter `category` jika diisi, urutkan dengan `f.upvote_count DESC, f.created_at DESC` (jika `sort_by=top`) atau `f.created_at DESC` (jika `sort_by=newest`).
    4. Kembalikan daftar _feedback_ di `result.data` beserta `result.metadata`[cite: 2].

- **request:**
  - **Headers (Opsional):**
    ```http
    Authorization: Bearer <user_access_token>
    ```
  - **Path Parameters:**
    - `receipt_id` (`UUID`, wajib): ID Nota Kas.
  - **Query Parameters:**
    - `category` (`string`, opsional): `APRESIASI`, `PERTANYAAN`, atau `LAPORKAN_KEJANGGALAN`.
    - `sort_by` (`string`, opsional, default: `top`): `top` (suara terbanyak) atau `newest` (terbaru).
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Daftar masukan warga pada Nota Kas berhasil diambil",
      "result": {
        "data": [
          {
            "id": "aa11bb22-cc33-4dd4-8ee5-ff6677889900",
            "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
            "category": "LAPORKAN_KEJANGGALAN",
            "content": "Harga satuan laptop Rp 22 juta per unit terlihat 35% lebih tinggi dari harga ritel spesifikasi serupa. Mohon rincian paket perangkat lunak yang disertakan.",
            "upvote_count": 142,
            "has_upvoted": true,
            "author": {
              "id": "a1b2c3d4-e5f6-4789-a012-3456789abcde",
              "full_name": "Budi Santoso",
              "avatar_url": "[https://lh3.googleusercontent.com/a/ACg8ocK](https://lh3.googleusercontent.com/a/ACg8ocK)...",
              "is_verified": false
            },
            "created_at": "2026-11-20T16:45:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 8.2 `http-list-news-feedbacks`

- **name:** `http-list-news-feedbacks`
- **endpoint:** `/api/v1/news/:slug/feedbacks`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint — Opsional `Bearer` token untuk flag `has_upvoted`)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar komentar/masukan warga yang berstatus `VISIBLE` pada suatu artikel Berita Anggaran (`news_id`).
  - **Sumber Data:** PostgreSQL `feedbacks` (`news_id = :news_id AND status = 'VISIBLE'`, memanfaatkan indeks `idx_feedbacks_news_upvotes`), `users`, dan `feedback_votes`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter `:news_id` (UUID) serta query parameters (`category`, `sort_by`, `page`, `limit`).
    2. Kueri tabel `feedbacks` dengan `WHERE f.news_id = $1 AND f.status = 'VISIBLE'`, gabungkan profil penulis dari `users` serta status suara dari `feedback_votes` (jika terautentikasi).
    3. Kembalikan hasil berpaginasi di `result.data` dan `result.metadata`[cite: 2].

- **request:**
  - **Path Parameters:**
    - `news_id` (`UUID`, wajib): ID artikel berita anggaran.
  - **Query Parameters:**
    - `category` (`string`, opsional): `APRESIASI`, `PERTANYAAN`, atau `LAPORKAN_KEJANGGALAN`.
    - `sort_by` (`string`, opsional, default: `top`): `top` atau `newest`.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**
    ```json
    {
      "code": 200,
      "message": "Daftar masukan warga pada berita anggaran berhasil diambil",
      "result": {
        "data": [
          {
            "id": "bb22cc33-dd44-4ee5-8ff6-001122334455",
            "news_id": "11223344-5566-4777-8888-999900001111",
            "category": "APRESIASI",
            "content": "Terima kasih atas transparansi rincian pengadaan dan penautan langsung ke nomor SP2D-nya sehingga warga mudah mengecek.",
            "upvote_count": 38,
            "has_upvoted": false,
            "author": {
              "id": "a1b2c3d4-e5f6-4789-a012-3456789abcde",
              "full_name": "Budi Santoso",
              "avatar_url": "[https://lh3.googleusercontent.com/a/ACg8ocK](https://lh3.googleusercontent.com/a/ACg8ocK)...",
              "is_verified": false
            },
            "created_at": "2026-11-21T11:20:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

---

### 8.3 `http-create-feedback`

- **name:** `http-create-feedback`
- **endpoint:** `/api/v1/feedbacks`
- **method:** `POST`
- **bearer:** `true` (`User` — `role == "USER"`, dilindungi Rate Limiter Redis & Verifikasi CAPTCHA)
- **description:**
  - **Apa & Tujuan:** Mengirimkan komentar, apresiasi, pertanyaan, atau laporan kejanggalan baru dari warga terautentikasi ke salah satu target: **Nota Kas (`receipt_id`)** atau **Berita Anggaran (`news_id`)**.
  - **Sumber Data:**
    - Eksternal: Cloudflare Turnstile / Google reCAPTCHA Siteverify API (mitigasi bot/buzzer).
    - Redis: `ratelimit:feedback:{user_id}:{ip}` (maksimal 5 kiriman per 10 menit).
    - PostgreSQL `receipts` / `news` (validasi keberadaan target berstatus `PUBLISHED`), `users` (`is_banned`), dan `feedbacks` (mematuhi constraint `chk_feedback_target`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi klaim JWT `role == "USER"`. Pastikan akun warga tidak diblokir (`users.is_banned == FALSE`).
    2. **Mitigasi Anti-Bot & Anti-Spam:**
       - Verifikasi token `captcha_token` ke penyedia CAPTCHA; jika tidak valid, kembalikan `400 Bad Request`.
       - Periksa _rate limiter_ Redis per kombinasi `user_id` dan `ip_address`; jika melebihi batas, kembalikan `429 Too Many Requests`.
    3. **Validasi Exclusive Arc (`chk_feedback_target`):** Pastikan hanya **salah satu** dari `receipt_id` atau `news_id` yang diisi (tidak boleh keduanya kosong dan tidak boleh keduanya terisi secara bersamaan).
    4. Validasi `category` (`APRESIASI` | `PERTANYAAN` | `LAPORKAN_KEJANGGALAN`), sanitasi teks `content`, dan pastikan panjangnya berada di rentang `5..2000` karakter.
    5. Pastikan entitas target (`receipts` atau `news`) ada dan berstatus `PUBLISHED`.
    6. Sisipkan baris baru ke `feedbacks` dengan `upvote_count = 0` dan `status = 'VISIBLE'`, lalu kembalikan respons `201 Created`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <user_access_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
      "news_id": null,
      "category": "PERTANYAAN",
      "content": "Apakah pengadaan perangkat komputer ini sudah termasuk instalasi jaringan lokal di seluruh 12 Puskesmas?",
      "captcha_token": "0.9x8y7z6w5v4u3t2s1r..."
    }
    ```

- **response:**
  - **Success (`201 Created`):**

    ```json
    {
      "code": 201,
      "message": "Masukan Anda berhasil dikirim dan dipublikasikan",
      "result": {
        "id": "cc33dd44-ee55-4ff6-8001-112233445566",
        "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
        "news_id": null,
        "category": "PERTANYAAN",
        "content": "Apakah pengadaan perangkat komputer ini sudah termasuk instalasi jaringan lokal di seluruh 12 Puskesmas?",
        "upvote_count": 0,
        "has_upvoted": false,
        "status": "VISIBLE",
        "created_at": "2026-12-04T22:25:00+07:00"
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Target Ganda atau Kosong):**
    ```json
    {
      "code": 422,
      "message": "Target masukan tidak valid",
      "error": "VALIDATION_ERROR (receipt_id): Harus mengisi tepat satu target: receipt_id atau news_id"
    }
    ```

---

### 8.4 `http-toggle-feedback-upvote`

- **name:** `http-toggle-feedback-upvote`
- **endpoint:** `/api/v1/feedbacks/:id/upvote`
- **method:** `POST`
- **bearer:** `true` (`User` — `role == "USER"`)
- **description:**
  - **Apa & Tujuan:** Memberikan atau membatalkan dukungan suara unik (_idempotent toggle upvote_: 1 akun warga = maksimal 1 suara per _feedback_) untuk mendorong isu penting naik ke antrean teratas pengawasan.
  - **Sumber Data:**
    - Redis: `ratelimit:upvote:{user_id}` (maksimal 30 aksi per menit).
    - PostgreSQL `feedbacks` (`id`, `status`, `upvote_count`) dan `feedback_votes` (Composite PK `(feedback_id, user_id)` + Database Trigger `trg_sync_feedback_upvote_count`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter `:id` (UUID) dan pastikan `claims.role == "USER"` serta `users.is_banned == FALSE`.
    2. Pastikan baris `feedbacks` dengan `id = :id` ada dan berstatus `VISIBLE` (jika tidak ada atau disembunyikan moderasi, kembalikan `404 Not Found`).
    3. Dalam transaksi database atomik:
       - Coba sisipkan suara baru: `INSERT INTO feedback_votes (feedback_id, user_id) VALUES ($1, $2) ON CONFLICT (feedback_id, user_id) DO NOTHING`.
       - Jika `RowsAffected == 1`: berarti suara berhasil ditambahkan (`has_upvoted = true`); _trigger_ `trg_sync_feedback_upvote_count` otomatis menambah `feedbacks.upvote_count + 1`.
       - Jika `RowsAffected == 0`: berarti pengguna sebelumnya sudah memberi suara, sehingga eksekusi pembatalan suara: `DELETE FROM feedback_votes WHERE feedback_id = $1 AND user_id = $2` (`has_upvoted = false`); _trigger_ database otomatis mengurangi `feedbacks.upvote_count - 1`.
    4. Ambil nilai terbaru `upvote_count` dari tabel `feedbacks`, _commit_ transaksi, dan kembalikan status suara terkini di dalam `result`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <user_access_token>
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik _feedback_ yang didukung.

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Dukungan suara berhasil diperbarui",
      "result": {
        "feedback_id": "aa11bb22-cc33-4dd4-8ee5-ff6677889900",
        "has_upvoted": true,
        "upvote_count": 143
      }
    }
    ```

  - **Error (`404 Not Found` — Masukan Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Masukan tidak ditemukan",
      "error": "FEEDBACK_NOT_FOUND: Masukan warga dengan ID tersebut tidak ditemukan atau tidak tersedia"
    }
    ```

---

### 8.5 `http-moderate-admin-feedback`

- **name:** `http-moderate-admin-feedback`
- **endpoint:** `/api/v1/admin/feedbacks/:id/moderation`
- **method:** `PATCH`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menyembunyikan komentar warga yang melanggar ketentuan (ujaran kebencian, spam, atau doxing data pribadi) dengan mengubah statusnya menjadi `HIDDEN_MODERATION` atau memulihkannya kembali ke `VISIBLE`, khusus untuk _feedback_ yang berada pada Nota Kas atau Berita milik wilayah Admin tersebut, serta mengirim log mutasi ke `audit-service` via HTTP internal.
  - **Sumber Data:**
    - PostgreSQL `feedbacks`, `receipts`, `news`.
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter `:id` (UUID), `status` (`VISIBLE` | `HIDDEN_MODERATION`), dan `moderation_reason` (wajib diisi minimal 10 karakter demi akuntabilitas).
    2. Ambil data `feedbacks` beserta `region_code` entitas induknya melalui `LEFT JOIN receipts r ON f.receipt_id = r.id LEFT JOIN news n ON f.news_id = n.id` (`COALESCE(r.region_code, n.region_code)`).
    3. Jika tidak ditemukan, kembalikan `404 Not Found`.
    4. **Isolasi Yurisdiksi:** Pastikan `target_region_code == claims.region_code`. Admin wilayah A dilarang menyembunyikan komentar warga pada Nota Kas wilayah B (`403 Forbidden`).
    5. Perbarui `feedbacks.status` dalam transaksi database dan kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "UPDATE"`, `entity_type: "FEEDBACK_MODERATION"`, lengkap dengan alasan moderasi)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: application/json
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID unik _feedback_.
  - **Body:**
    ```json
    {
      "status": "HIDDEN_MODERATION",
      "moderation_reason": "Komentar memuat nomor telepon dan alamat rumah pribadi warga (pelanggaran UU PDP)"
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Status moderasi masukan warga berhasil diperbarui dan dicatat pada log audit",
      "result": {
        "id": "aa11bb22-cc33-4dd4-8ee5-ff6677889900",
        "previous_status": "VISIBLE",
        "status": "HIDDEN_MODERATION",
        "updated_at": "2026-12-04T22:30:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Pelanggaran Yurisdiksi):**
    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Anda tidak memiliki kewenangan memoderasi masukan pada entitas di luar wilayah Anda"
    }
    ```

---

### 8.6 `http-create-official-clarification`

- **name:** `http-create-official-clarification`
- **endpoint:** `/api/v1/admin/receipts/:id/clarifications`
- **method:** `POST`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Menerbitkan **Klarifikasi Resmi Pemerintah Terverifikasi** yang disematkan (_pinned_) di bagian atas halaman Nota Kas (khususnya item berstatus `HIGH_DEVIATION` atau laporan warga), menjalankan penyamaran data pribadi (**PII Redaction** sesuai UU PDP) pada dokumen PDF bukti pendukung secara langsung pada proses HTTP, mengubah status item deviasi tinggi terkait menjadi `CLARIFIED`, serta mengirim log mutasi ke `audit-service` via HTTP internal.
  - **Sumber Data:**
    - PostgreSQL `receipts` (`id`, `region_code`, `status`), `receipt_items` (`flag_status`), `feedbacks` (opsional `feedback_id`), dan `clarifications` (dilindungi _database trigger_ `trg_enforce_clarification_jurisdiction`).
    - Penyimpanan Berkas Lokal/Object Storage Internal: berkas bukti tersamar `{region_code}/clarifications/{clarification_id}_redacted.pdf`.
    - Redis Cache: `receipts:detail:{receipt_id}`.
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Parse permintaan `multipart/form-data`: ambil `statement` (wajib, minimal 10 karakter), `feedback_id` (UUID opsional), `mark_items_clarified` (boolean opsional, default `true`), dan berkas opsional `attachment` (wajib bertipe `application/pdf`, maksimal 20 MB).
    2. Ambil data Nota Kas target dari tabel `receipts`. Jika tidak ditemukan, kembalikan `404 Not Found`.
    3. **Validasi Yurisdiksi Berlapis:** Pastikan `receipt.region_code == claims.region_code` (selain divalidasi di layer HTTP, database PostgreSQL juga memvalidasi ulang via _trigger_ `trg_enforce_clarification_jurisdiction`). Jika tidak cocok, kembalikan `403 Forbidden`.
    4. Jika `feedback_id` diisi, pastikan `feedback` tersebut benar-benar tertaut ke `:receipt_id` yang sama.
    5. Jika berkas PDF `attachment` disertakan: validasi _magic bytes_ `%PDF-`, jalankan proses deteksi & penyamaran PII (NIK, nomor rekening pribadi, alamat rumah, tanda tangan basah sesuai UU PDP) langsung di memori/proses HTTP, simpan hasil PDF yang telah disamarkan ke penyimpanan berkas publik internal, dan atur `is_pii_redacted = TRUE`.
    6. Dalam transaksi database:
       - Sisipkan baris baru ke `clarifications` dengan `is_verified = TRUE` dan `is_pii_redacted = TRUE` (bila ada lampiran PDF yang telah disamarkan).
       - Jika `mark_items_clarified == true`: perbarui item berstatus `HIGH_DEVIATION` pada Nota Kas tersebut menjadi `flag_status = 'CLARIFIED'`.
    7. Hapus _cache_ Redis `receipts:detail:{receipt_id}` dan kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "CLARIFY"`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: multipart/form-data; boundary=----WebKitFormBoundaryClarify2026
    ```
  - **Path Parameters:**
    - `receipt_id` (`UUID`, wajib): ID Nota Kas yang sedang diklarifikasi.
  - **Form-Data Body:**
    - `statement` (`string`, wajib): Penjelasan resmi instansi mengenai spesifikasi teknis atau kewajaran harga.
    - `feedback_id` (`UUID`, opsional): ID komentar/laporan warga spesifik yang sedang ditanggapi.
    - `mark_items_clarified` (`boolean`, opsional, default: `true`): Mengubah status `HIGH_DEVIATION` menjadi `CLARIFIED`.
    - `attachment` (`binary PDF`, opsional, max 20 MB): Dokumen bukti pendukung (spesifikasi e-Katalog, kontrak, atau berita acara negosiasi)[cite: 2].

- **response:**
  - **Success (`201 Created`):**

    ```json
    {
      "code": 201,
      "message": "Klarifikasi resmi pemerintah berhasil diterbitkan dan data pribadi pada lampiran telah disamarkan",
      "result": {
        "id": "99999999-aaaa-4bbb-8ccc-dddddddddddd",
        "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
        "feedback_id": "aa11bb22-cc33-4dd4-8ee5-ff6677889900",
        "region_code": "32.75",
        "statement": "Harga satuan mencakup paket lisensi sistem operasi Enterprise, perangkat lunak SIMPUS terintegrasi, serta garansi penggantian suku cadang di lokasi selama 36 bulan sesuai kontrak e-Katalog.",
        "has_attachment": true,
        "attachment_url": "/evidence/32.75/clarifications/99999999-aaaa-4bbb-8ccc-dddddddddddd_redacted.pdf",
        "is_pii_redacted": true,
        "is_verified": true,
        "created_at": "2026-12-04T22:35:00+07:00"
      }
    }
    ```

  - **Error (`403 Forbidden` — Mencoba Mengklarifikasi Nota Kas Wilayah Lain):**
    ```json
    {
      "code": 403,
      "message": "Pelanggaran cakupan yurisdiksi wilayah",
      "error": "JURISDICTION_VIOLATION: Admin hanya berwenang menerbitkan klarifikasi resmi untuk Nota Kas pada wilayah yurisdiksinya sendiri"
    }
    ```

---

### 8.7 `http-update-official-clarification`

- **name:** `http-update-official-clarification`
- **endpoint:** `/api/v1/admin/clarifications/:id`
- **method:** `PUT`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Memperbarui pernyataan resmi atau mengganti dokumen PDF bukti pendukung (lengkap dengan penyamaran PII langsung pada proses HTTP) pada klarifikasi resmi milik instansi wilayah Admin tersebut, disertai pencatatan jejak revisi via HTTP internal ke `audit-service`.
  - **Sumber Data:**
    - PostgreSQL `clarifications`, Penyimpanan Berkas Lokal/Object Storage Internal.
    - Redis Cache: `receipts:detail:{receipt_id}`.
    - Internal HTTP Service (`audit-service`): `POST /internal/v1/audit-logs`.
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter `:id` (UUID) dan _form-data_ (`statement` wajib minimal 10 karakter; `attachment` PDF opsional).
    2. Dalam transaksi database, kunci baris `SELECT * FROM clarifications WHERE id = $1 FOR UPDATE`. Jika tidak ada, kembalikan `404 Not Found`.
    3. **Validasi Yurisdiksi:** Pastikan `existing.region_code == claims.region_code`; jika berbeda, kembalikan `403 Forbidden`.
    4. Simpan nilai lama `before_payload`. Jika berkas PDF baru diunggah, validasi `%PDF-`, jalankan penyamaran PII langsung di proses HTTP, simpan hasil PDF tersamar ke penyimpanan berkas publik internal, dan setel `is_pii_redacted = TRUE`.
    5. Perbarui baris `clarifications`, _commit_ transaksi, hapus _cache_ Redis `receipts:detail:{existing.receipt_id}`, lalu kirim catatan mutasi secara sinkron via HTTP internal ke `POST /internal/v1/audit-logs` (`action: "UPDATE"`)[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    Content-Type: multipart/form-data; boundary=----WebKitFormBoundaryClarifyUpdate
    ```
  - **Path Parameters:**
    - `id` (`UUID`, wajib): ID klarifikasi resmi yang akan diperbarui.
  - **Form-Data Body:**
    - `statement` (`string`, wajib): Teks pernyataan klarifikasi resmi yang telah diperbarui.
    - `attachment` (`binary PDF`, opsional, max 20 MB): Dokumen bukti pendukung pengganti[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Klarifikasi resmi pemerintah berhasil diperbarui",
      "result": {
        "id": "99999999-aaaa-4bbb-8ccc-dddddddddddd",
        "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
        "region_code": "32.75",
        "statement": "Pembaruan klarifikasi: Melampirkan adendum kontrak e-Katalog LKPP beserta rincian garansi 36 bulan.",
        "has_attachment": true,
        "attachment_url": "/evidence/32.75/clarifications/99999999-aaaa-4bbb-8ccc-dddddddddddd_redacted.pdf",
        "is_pii_redacted": true,
        "is_verified": true,
        "updated_at": "2026-12-04T22:40:00+07:00"
      }
    }
    ```

  - **Error (`404 Not Found` — Klarifikasi Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Klarifikasi tidak ditemukan",
      "error": "CLARIFICATION_NOT_FOUND: Klarifikasi resmi dengan ID tersebut tidak ditemukan"
    }
    ```

## 9. Domain 9: `audit-service`

Layanan HTTP pencatat rekam jejak audit permanen (_immutable audit trail_) untuk seluruh aktivitas mutasi data yang dilakukan oleh operator/pejabat Admin pemerintah. Layanan ini menerima catatan mutasi secara sinkron melalui _endpoint_ HTTP internal (`POST /internal/v1/audit-logs`) dan menyediakan akses baca transparan bagi Admin wilayah maupun masyarakat umum[cite: 1, 2].

### 9.1 `http-record-internal-audit-log`

- **name:** `http-record-internal-audit-log`
- **endpoint:** `/internal/v1/audit-logs`
- **method:** `POST`
- **bearer:** `true` (`Internal HTTP Service`)
- **description:**
  - **Apa & Tujuan:** Menerima catatan mutasi data secara sinkron via HTTP internal dari layanan domain lain (`user-service`, `region-service`, `budget-service`, `receipt-service`, `ingestion-service`, `news-service`, `feedback-service`) dan menyimpannya secara _append-only_ ke tabel `audit_logs`[cite: 1, 2].
  - **Sumber Data:** PostgreSQL `audit_logs` (`id`, `admin_id`, `region_code`, `action`, `entity_type`, `entity_id`, `diff_payload`, `ip_address`, `user_agent`, `created_at`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi kredensial/token layanan internal pemanggil serta kelengkapan _field_ wajib (`admin_id`, `region_code`, `action`, `entity_type`, `entity_id`, `diff_payload`).
    2. Pastikan nilai `action` berada pada daftar yang diizinkan (`CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE`).
    3. Sisipkan baris baru secara _append-only_ ke tabel `audit_logs` (tidak ada operasi `UPDATE` maupun `DELETE` pada tabel ini).
    4. Kembalikan status `201 Created` beserta ID log audit yang tersimpan[cite: 1, 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <internal_service_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "admin_id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
      "region_code": "32.75",
      "action": "UPDATE",
      "entity_type": "RECEIPT",
      "entity_id": "e1f2a3b4-5678-49ab-cdef-112233445566",
      "diff_payload": {
        "before": {
          "title": "Pengadaan Meubelair Ruang Kelas SD Negeri",
          "total_amount": "250000000.00"
        },
        "after": {
          "title": "Pengadaan Meubelair Ruang Kelas SD Negeri (Terkoreksi)",
          "total_amount": "240000000.00"
        }
      },
      "ip_address": "103.147.8.42",
      "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0"
    }
    ```

- **response:**
  - **Success (`201 Created`):**

    ```json
    {
      "code": 201,
      "message": "Catatan log audit berhasil disimpan secara permanen",
      "result": {
        "id": "d1e2f3a4-b5c6-4789-8012-3456789abcde",
        "region_code": "32.75",
        "action": "UPDATE",
        "entity_type": "RECEIPT",
        "entity_id": "e1f2a3b4-5678-49ab-cdef-112233445566",
        "created_at": "2026-12-04T21:55:00+07:00"
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Payload Log Audit Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Data log audit tidak valid",
      "error": "VALIDATION_ERROR (action): Nilai action harus berupa CREATE, UPDATE, PUBLISH, ARCHIVE, CLARIFY, atau RECONCILE"
    }
    ```

---

### 9.2 `http-list-admin-audit-logs`

- **name:** `http-list-admin-audit-logs`
- **endpoint:** `/api/v1/admin/audit-logs`
- **method:** `GET`
- **bearer:** `true` (`Admin` — Yurisdiksi Terikat `claims.region_code`)
- **description:**
  - **Apa & Tujuan:** Mengambil daftar kronologis log audit perubahan data (`CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE`) yang terjadi pada instansi wilayah Admin untuk keperluan pengawasan internal (Inspektorat/BPKAD).
  - **Sumber Data:**
    - PostgreSQL `audit_logs` (`id`, `admin_id`, `region_code`, `action`, `entity_type`, `entity_id`, `diff_payload`, `ip_address`, `user_agent`, `created_at`) memanfaatkan indeks `idx_audit_logs_region_time`.
    - PostgreSQL `admins` (`full_name`, `email`, `department_name`).
  - **Algoritma & Alur Eksekusi:**
    1. Ekstrak `claims.region_code` dari JWT Admin dan kunci kueri secara mutlak dengan `WHERE al.region_code = $1` (Admin hanya dapat melihat log audit pada wilayah yurisdiksinya sendiri).
    2. Terapkan filter opsional:
       - `action`: `CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, atau `RECONCILE`.
       - `entity_type`: `RECEIPT`, `BUDGET`, `CLARIFICATION`, `NEWS`, `FEEDBACK_MODERATION`, atau `ADMIN`.
       - `admin_id`: UUID operator Admin pelaku perubahan.
       - `date_from` & `date_to`: rentang waktu stempel kejadian (`ISO-8601`).
    3. Urutkan berdasarkan `al.created_at DESC`, eksekusi paginasi (`LIMIT` & `OFFSET`), dan kembalikan di dalam `result.data` beserta `result.metadata`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <admin_access_token>
    ```
  - **Query Parameters:**
    - `action` (`string`, opsional): Jenis aksi audit (`CREATE`, `UPDATE`, `PUBLISH`, `ARCHIVE`, `CLARIFY`, `RECONCILE`).
    - `entity_type` (`string`, opsional): Jenis entitas (`RECEIPT`, `BUDGET`, `CLARIFICATION`, `NEWS`, `ADMIN`).
    - `admin_id` (`UUID`, opsional): Filter berdasarkan ID Admin pelaku aksi.
    - `date_from` (`string`, opsional): Batas awal tanggal ISO-8601 (contoh: `2026-11-01T00:00:00+07:00`).
    - `date_to` (`string`, opsional): Batas akhir tanggal ISO-8601.
    - `page` (`integer`, opsional, default: `1`): Nomor halaman.
    - `limit` (`integer`, opsional, default: `20`, max: `100`): Jumlah item per halaman[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Daftar log audit wilayah berhasil diambil",
      "result": {
        "data": [
          {
            "id": "d1e2f3a4-b5c6-4789-8012-3456789abcde",
            "region_code": "32.75",
            "action": "UPDATE",
            "entity_type": "RECEIPT",
            "entity_id": "e1f2a3b4-5678-49ab-cdef-112233445566",
            "actor": {
              "id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
              "full_name": "Raden Dimas Pratama, S.E.",
              "email": "operator.bpkad@bekasikota.go.id",
              "department_name": "BPKAD Kota Bekasi"
            },
            "diff_payload": {
              "before": {
                "title": "Pengadaan Meubelair Ruang Kelas SD Negeri",
                "total_amount": "250000000.00"
              },
              "after": {
                "title": "Pengadaan Meubelair Ruang Kelas SD Negeri (Terkoreksi)",
                "total_amount": "240000000.00"
              }
            },
            "ip_address": "103.147.8.42",
            "created_at": "2026-12-04T21:55:00+07:00"
          }
        ],
        "metadata": {
          "page": 1,
          "limit": 20,
          "total_items": 1,
          "total_pages": 1,
          "has_next": false,
          "has_prev": false
        }
      }
    }
    ```

  - **Error (`403 Forbidden` — Akses Bukan Admin):**
    ```json
    {
      "code": 403,
      "message": "Akses log audit ditolak",
      "error": "FORBIDDEN_ADMIN_ONLY: Endpoint ini hanya dapat diakses oleh akun Admin instansi"
    }
    ```

---

### 9.3 `http-get-entity-audit-trail`

- **name:** `http-get-entity-audit-trail`
- **endpoint:** `/api/v1/audit-logs/entities/:entity_id`
- **method:** `GET`
- **bearer:** `false` (Public Endpoint — Transparansi jejak perubahan entitas publik)
- **description:**
  - **Apa & Tujuan:** Menampilkan jejak kronologis publik atas riwayat penerbitan, pembaruan, rekonsiliasi data eksternal, maupun klarifikasi resmi pada satu transaksi **Nota Kas** (`entity_id`) agar masyarakat dapat memverifikasi keutuhan data secara transparan.
  - **Sumber Data:**
    - PostgreSQL `audit_logs` (`entity_id = :entity_id`, memanfaatkan indeks `idx_audit_logs_entity`) di-_join_ dengan `admins` (`full_name`, `department_name`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter UUID `:entity_id`.
    2. Kueri tabel `audit_logs` dengan `WHERE al.entity_id = $1 AND al.entity_type IN ('RECEIPT', 'CLARIFICATION')` (membatasi eksposur publik hanya pada entitas publik seperti Nota Kas dan Klarifikasi, bukan log internal manajemen akun Admin).
    3. **Sanitasi Data Sensitif Publik:** Hapus atribut internal seperti `ip_address` dan `user_agent` dari respons publik demi keamanan operasional pegawai negeri.
    4. Urutkan kronologis dari awal hingga terbaru (`al.created_at ASC`) dan kembalikan di dalam `result`[cite: 2].

- **request:**
  - **Path Parameters:**
    - `entity_id` (`UUID`, wajib): ID unik Nota Kas (`receipt_id`)[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Jejak kronologis perubahan Nota Kas berhasil diambil",
      "result": [
        {
          "id": "a0b1c2d3-e4f5-4678-9012-abcdef123456",
          "action": "CREATE",
          "entity_type": "RECEIPT",
          "actor": {
            "full_name": "Raden Dimas Pratama, S.E.",
            "department_name": "BPKAD Kota Bekasi"
          },
          "diff_payload": {
            "before": null,
            "after": {
              "status": "STAGING",
              "total_amount": "485000000.00"
            }
          },
          "created_at": "2026-11-20T14:15:00+07:00"
        },
        {
          "id": "b1c2d3e4-f5a6-4789-0123-bcdef1234567",
          "action": "PUBLISH",
          "entity_type": "RECEIPT",
          "actor": {
            "full_name": "Raden Dimas Pratama, S.E.",
            "department_name": "BPKAD Kota Bekasi"
          },
          "diff_payload": {
            "before": {
              "status": "STAGING"
            },
            "after": {
              "status": "PUBLISHED"
            }
          },
          "created_at": "2026-11-20T14:30:00+07:00"
        }
      ]
    }
    ```

  - **Error (`422 Unprocessable Entity` — Format ID Entitas Tidak Valid):**
    ```json
    {
      "code": 422,
      "message": "Parameter entitas tidak valid",
      "error": "VALIDATION_ERROR (entity_id): Parameter entity_id harus berupa format UUID yang valid"
    }
    ```

---

## 10. Domain 10: `ai-auditor-service` (Fase 2 / V2)

Layanan HTTP REST & Server-Sent Events (SSE) asisten **AI Forensic Auditor** berbasis arsitektur **Pure Tool-Calling** dan **RAG** yang beroperasi secara ketat menggunakan kredensial database terpisah **`PANARA_ai_ro`** (_Strict READ-ONLY_, tanpa hak akses ke tabel `users`, `admins`, `refresh_tokens`, dan `audit_logs`)[cite: 1, 2].

### 10.1 `sse-ai-forensic-chat`

- **name:** `sse-ai-forensic-chat`
- **endpoint:** `/api/v1/ai/chat`
- **method:** `POST`
- **bearer:** `true` (`User` — `role == "USER"`, dilindungi Kuota Harian Redis & Pertahanan Prompt Injection)
- **description:**
  - **Apa & Tujuan:** Memproses pertanyaan bahasa alami warga mengenai rincian belanja pemerintah, membandingkan realisasi anggaran antar-daerah secara akurat melalui pemanggilan fungsi terparameterisasi (_Pure Tool-Calling_, bukan _raw SQL generation_), serta menerjemahkan istilah teknis birokrasi (SILPA, DAK, SP2D, dll.) dengan jawaban yang dialirkan bertahap via **Server-Sent Events (SSE)**.
  - **Sumber Data:**
    - Redis: `quota:ai_chat:{user_id}:{YYYY-MM-DD}` (batas kuota harian: 25 permintaan per warga per hari) dan `ratelimit:ai_chat:{user_id}` (maksimal 5 permintaan per menit).
    - PostgreSQL via role **`PANARA_ai_ro`** (_Read-Only_, `statement_timeout = 5000ms`): mengakses `regions`, `budgets`, `mv_macro_budget_summary`, `receipts` (`status = 'PUBLISHED'`), `receipt_items`, `news` (`status = 'PUBLISHED'`), `clarifications`, dan `feedbacks` (tanpa kolom `user_id`).
    - Eksternal: External LLM Provider SDK (dengan definisi _tools_ terparameterisasi).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi klaim JWT `role == "USER"` dan pastikan `users.is_banned == FALSE`.
    2. **Kontrol Biaya & Kuota Harian:** Periksa Redis `quota:ai_chat:{user_id}:{today}`. Jika sudah mencapai batas harian (25 _requests_), tolak segera sebelum memanggil LLM dengan HTTP `429 Too Many Requests`.
    3. **Pertahanan Prompt Injection & Sanitasi:**
       - Validasi panjang `message` (`3..1000` karakter) dan `conversation_history` (maksimal 6 giliran terakhir).
       - Terapkan pemisahan _system prompt_ dan _user message_ dengan pembatas struktural (`<user_query>...</user_query>`), serta deteksi pola _jailbreak_ (seperti upaya meminta _system prompt_, kredensial database, atau akses tabel terlarang).
    4. **Siklus Eksekusi Pure Tool-Calling:**
       - Buka koneksi respons `Content-Type: text/event-stream; charset=utf-8` (`Cache-Control: no-cache`, `Connection: keep-alive`).
       - Kirim event status `event: tool_call` saat LLM memanggil _tool_ backend terparameterisasi (misal: `get_region_budget_summary`, `search_receipt_items`, `get_high_deviation_items`, atau `explain_bureaucracy_term`).
       - Setiap _tool_ mengeksekusi kueri SQL terparameterisasi melalui pool koneksi `PANARA_ai_ro` (timeout 5 detik) dan hanya mengambil baris dengan `status = 'PUBLISHED'`.
       - Alirkan token jawaban akhir dari LLM ke klien melalui event `event: token`, diikuti `event: citations` (daftar ID Nota Kas yang dirujuk agar frontend bisa menampilkan kartu tautan langsung), dan tutup aliran dengan `event: done`.
    5. Inkremen penghitung kuota harian pengguna di Redis[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <user_access_token>
    Content-Type: application/json
    Accept: text/event-stream
    ```
  - **Body:**
    ```json
    {
      "message": "Bandingkan belanja pengadaan laptop di Kota Bekasi tahun 2026 dengan standar harga zonanya, dan jelaskan apa maksud dari nomor SP2D-LS!",
      "context": {
        "region_code": "32.75",
        "fiscal_year": 2026
      },
      "conversation_history": [
        {
          "role": "user",
          "content": "Halo, saya ingin mengecek belanja kesehatan di Kota Bekasi."
        },
        {
          "role": "assistant",
          "content": "Halo! Pada tahun anggaran 2026 siklus Murni, Pemerintah Kota Bekasi mengalokasikan Rp 980 miliar untuk Urusan Kesehatan dengan serapan 72,45%. Item atau pengadaan spesifik mana yang ingin Anda telusuri?"
        }
      ]
    }
    ```

- **response:**
  - **Success (`200 OK` — `Content-Type: text/event-stream`):**

    ```text
    event: tool_call
    data: {"tool_name":"search_receipt_items","status":"executing","summary":"Mencari rincian pengadaan laptop di Pemerintah Kota Bekasi (32.75) tahun 2026..."}

    event: token
    data: {"delta":"Berdasarkan data Nota Kas terverifikasi pada **Dinas Kesehatan Kota Bekasi** tahun 2026, "}

    event: token
    data: {"delta":"terdapat pengadaan **15 unit Laptop Kerja Administrasi Puskesmas** dengan harga satuan **Rp 22.000.000** (deviasi **+35,80%** dari standar zona Rp 16.200.000). "}

    event: token
    data: {"delta":"Namun, instansi telah menerbitkan klarifikasi resmi bahwa harga tersebut mencakup lisensi enterprise dan garansi 36 bulan.\n\nSementara itu, **SP2D-LS** adalah singkatan dari *Surat Perintah Pencairan Dana Langsung*, yaitu dokumen pencairan anggaran yang dibayarkan langsung dari kas daerah ke rekening pihak penyedia/vendor setelah barang diterima."}

    event: citations
    data: {"receipt_ids":["c7d8e9f0-1234-4567-89ab-cdef01234567"],"remaining_daily_quota":24}

    event: done
    data: {"code":200,"message":"Respons selesai dialirkan"}
    ```

  - **Error (`429 Too Many Requests` — Kuota Harian Habis, mengembalikan Standard Error Envelope JSON):**
    ```json
    {
      "code": 429,
      "message": "Batas kuota harian AI tercapai",
      "error": "DAILY_AI_QUOTA_EXCEEDED: Kuota harian interaksi AI Forensic Auditor Anda (25 pertanyaan/hari) telah habis. Silakan coba kembali besok"
    }
    ```

---

### 10.2 `http-get-ai-anomaly-summary`

- **name:** `http-get-ai-anomaly-summary`
- **endpoint:** `/api/v1/ai/anomalies/summary`
- **method:** `GET`
- **bearer:** `true` (`User` — `role == "USER"`)
- **description:**
  - **Apa & Tujuan:** Menghasilkan ringkasan audit proaktif (_Proactive Anomaly Hunter_) pada suatu wilayah dan tahun anggaran tertentu, mencakup 3 indikator utama: (1) item belanja dengan deviasi harga tertinggi yang belum diklarifikasi, (2) indikasi pemecahan paket pengadaan (_split procurement_) pada vendor (`vendor_npwp_hash`) dan OPD yang sama dalam rentang waktu berdekatan, serta (3) sektor dengan rasio serapan anggaran terendah.
  - **Sumber Data:**
    - Redis Cache: `ai:anomaly_summary:{region_code}:{fiscal_year}` (TTL 30 menit).
    - PostgreSQL via role **`PANARA_ai_ro`**: `mv_macro_budget_summary`, `budgets`, `receipts` (`vendor_npwp_hash`, `opd_name`, `transaction_date`, `total_amount`), dan `receipt_items` (`flag_status = 'HIGH_DEVIATION'`).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi parameter wajib `region_code` dan `fiscal_year`.
    2. Periksa Redis `ai:anomaly_summary:{region_code}:{fiscal_year}`. Jika _hit_, langsung kembalikan respons ter-cache.
    3. **Analisis Deterministik SQL (via `PANARA_ai_ro`):**
       - **Deteksi Split Procurement:** Jalankan kueri _window function_ pada tabel `receipts` untuk menemukan pasangan/kelompok transaksi pada `region_code`, `fiscal_year`, `opd_name`, dan `vendor_npwp_hash` yang sama dalam rentang $\le 14$ hari dengan nilai masing-masing tepat di bawah ambang batas penunjukan langsung (Rp 200 juta), namun total gabungannya melebihi Rp 200 juta.
       - **Top Price Deviations:** Ambil 5 item teratas dengan `flag_status = 'HIGH_DEVIATION'` dan `deviation_pct DESC`.
       - **Low Absorption Sectors:** Ambil 3 sektor dengan `absorption_rate ASC` yang memiliki `allocated_amount > 0`.
    4. Susun narasi ringkasan eksekutif yang objektif berbasis temuan kuantitatif di atas, simpan ke Redis selama 30 menit, dan kembalikan di dalam `result`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <user_access_token>
    ```
  - **Query Parameters:**
    - `region_code` (`string`, wajib): Kode wilayah Kemendagri (contoh: `32.75`).
    - `fiscal_year` (`integer`, wajib): Tahun anggaran (contoh: `2026`)[cite: 2].

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Ringkasan audit proaktif wilayah berhasil dihasilkan",
      "result": {
        "region_code": "32.75",
        "region_name": "Pemerintah Kota Bekasi",
        "fiscal_year": 2026,
        "executive_summary": "Ditemukan 2 temuan prioritas pengawasan pada APBD Kota Bekasi TA 2026: 1 kelompok transaksi berindikasi pemecahan paket pengadaan senilai total Rp 540 juta dan 1 item belanja dengan deviasi harga +35,80% yang belum diklarifikasi.",
        "findings": {
          "top_price_deviations": [
            {
              "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
              "item_name": "Laptop Kerja Administrasi Puskesmas",
              "unit_price": "22000000.00",
              "benchmark_price": "16200000.00",
              "deviation_pct": "35.80"
            }
          ],
          "suspected_split_procurements": [
            {
              "opd_name": "Dinas Pekerjaan Umum Kota Bekasi",
              "vendor_name": "CV Maju Jaya Konstruksi",
              "transaction_count": 3,
              "window_days": 9,
              "combined_amount": "540000000.00",
              "receipt_ids": [
                "1111aaaa-2222-4333-8444-555566667777",
                "2222bbbb-3333-4444-8555-666677778888",
                "3333cccc-4444-4555-8666-777788889999"
              ]
            }
          ],
          "lowest_absorption_sectors": [
            {
              "sector_code": "2.15",
              "sector_name": "Urusan Pemerintahan Bidang Perhubungan",
              "allocated_amount": "320000000000.00",
              "spent_amount": "96000000000.00",
              "absorption_rate": "30.00"
            }
          ]
        },
        "generated_at": "2026-12-04T22:45:00+07:00"
      }
    }
    ```

  - **Error (`422 Unprocessable Entity` — Parameter Wajib Tidak Lengkap):**
    ```json
    {
      "code": 422,
      "message": "Parameter ringkasan anomali tidak valid",
      "error": "VALIDATION_ERROR (region_code): Parameter region_code wajib diisi"
    }
    ```

---

### 10.3 `http-generate-ai-draft-report`

- **name:** `http-generate-ai-draft-report`
- **endpoint:** `/api/v1/ai/draft-report`
- **method:** `POST`
- **bearer:** `true` (`User` — `role == "USER"`, mengonsumsi 1 kuota harian AI)
- **description:**
  - **Apa & Tujuan:** Menyusun draf surat formal **Permohonan Informasi Publik (PPID)** berdasarkan UU No. 14 Tahun 2008 tentang Keterbukaan Informasi Publik (UU KIP) atau draf laporan pengaduan masyarakat (**SP4N-LAPOR!**) secara otomatis berdasarkan fakta kuantitatif dari satu atau beberapa transaksi **Nota Kas** yang terindikasi kejanggalan.
  - **Sumber Data:**
    - Redis: `quota:ai_chat:{user_id}:{YYYY-MM-DD}`.
    - PostgreSQL via role **`PANARA_ai_ro`**: `receipts` (`status = 'PUBLISHED'`), `receipt_items`, `regions`, dan `clarifications` (memeriksa apakah instansi sudah memberikan klarifikasi atau melewati batas waktu SLA 7 hari kerja).
    - Eksternal: External LLM API (dengan struktur keluaran terformat).
  - **Algoritma & Alur Eksekusi:**
    1. Validasi payload: `receipt_id` (UUID wajib), `report_channel` (`PPID_REQUEST` | `SP4N_LAPOR`), dan `additional_concern` (string opsional maksimal 500 karakter, di-sanitasi dari _prompt injection_).
    2. Periksa kuota harian AI pengguna di Redis.
    3. Ambil fakta hukum & transaksi lengkap dari database via role `PANARA_ai_ro`: nama instansi (`regions.name`), nama OPD (`opd_name`), nomor SP2D, kode RUP, tanggal transaksi, nama rekanan, rincian item berdeviasi tinggi (`deviation_pct`), serta status keberadaan klarifikasi resmi (`clarifications`). Jika Nota Kas tidak ditemukan, kembalikan `404 Not Found`.
    4. Rakit _prompt_ terstruktur berisi fakta terverifikasi tersebut dan instruksikan LLM untuk menyusun draf surat resmi berbahasa Indonesia baku sesuai format kanal yang dipilih (`PPID_REQUEST` merujuk Pasal 4 & Pasal 22 UU No. 14/2008; `SP4N_LAPOR` berisi kronologi fakta, dasar indikasi deviasi harga, dan poin permintaan tindak lanjut inspektorat), dengan menyisakan _placeholder_ `[Nama Lengkap Pemohon]`, `[NIK]`, dan `[Alamat Lengkap]` agar warga mengisinya secara mandiri di perangkat lokalnya (kepatuhan UU PDP).
    5. Kembalikan draf dokumen terstruktur beserta daftar fakta rujukan di dalam `result`[cite: 2].

- **request:**
  - **Headers:**
    ```http
    Authorization: Bearer <user_access_token>
    Content-Type: application/json
    ```
  - **Body:**
    ```json
    {
      "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
      "report_channel": "PPID_REQUEST",
      "additional_concern": "Memohon salinan dokumen Kerangka Acuan Kerja (KAK) dan rincian spesifikasi teknis kontrak e-Katalog."
    }
    ```

- **response:**
  - **Success (`200 OK`):**

    ```json
    {
      "code": 200,
      "message": "Draf surat permohonan informasi publik berhasil disusun",
      "result": {
        "report_channel": "PPID_REQUEST",
        "target_institution": "Pejabat Pengelola Informasi dan Dokumentasi (PPID) Pemerintah Kota Bekasi",
        "subject": "Permohonan Informasi Publik Terkait Rincian Spesifikasi dan Kontrak Pengadaan Perangkat Komputer & Server Puskesmas (SP2D: 0412/SP2D-LS/BPKAD/2026)",
        "draft_content": "Kepada Yth.\nPejabat Pengelola Informasi dan Dokumentasi (PPID)\nPemerintah Kota Bekasi\ndi Tempat\n\nDengan hormat,\nBerdasarkan Undang-Undang Nomor 14 Tahun 2008 tentang Keterbukaan Informasi Publik, saya yang bertanda tangan di bawah ini:\n\nNama Lengkap : [Isi Nama Lengkap Anda]\nNIK          : [Isi NIK Anda]\nAlamat       : [Isi Alamat Domisili Anda]\n\nDengan ini mengajukan permohonan informasi publik terkait realisasi belanja pada Dinas Kesehatan Kota Bekasi dengan rincian berikut:\n1. Nama Paket Pekerjaan : Pengadaan Perangkat Komputer & Server Puskesmas\n2. Nomor SP2D / RUP      : 0412/SP2D-LS/BPKAD/2026 / RUP-51289401\n3. Tanggal Transaksi     : 18 November 2026\n4. Nilai Total Transaksi : Rp 485.000.000,00\n5. Dasar Pertanyaan      : Terdapat item Laptop Kerja Administrasi Puskesmas dengan harga satuan Rp 22.000.000,00 yang tercatat memiliki deviasi +35,80% di atas harga patokan zona (Rp 16.200.000,00).\n\nAdapun dokumen informasi yang dimohonkan adalah salinan Kerangka Acuan Kerja (KAK) dan rincian spesifikasi teknis kontrak e-Katalog...",
        "verified_facts_cited": {
          "receipt_id": "c7d8e9f0-1234-4567-89ab-cdef01234567",
          "sp2d_number": "0412/SP2D-LS/BPKAD/2026",
          "rup_code": "RUP-51289401",
          "transaction_date": "2026-11-18",
          "total_amount": "485000000.00"
        },
        "privacy_notice": "Demi perlindungan data pribadi sesuai UU PDP, mohon isi bagian dalam tanda kurung siku secara mandiri sebelum mengirimkan surat."
      }
    }
    ```

  - **Error (`404 Not Found` — Nota Kas Tidak Ditemukan):**
    ```json
    {
      "code": 404,
      "message": "Nota Kas tidak ditemukan",
      "error": "RECEIPT_NOT_FOUND: Nota Kas yang dijadikan dasar penyusunan laporan tidak ditemukan"
    }
    ```
