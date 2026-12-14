package controller

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/panara/backend/internal/security"
)

func (s *Controllers) userOAuth(ctx context.Context, in Input) (Result, error) {
	idToken := str(in.Body, "id_token")
	if idToken == "" || s.Config.GoogleClientID == "" {
		return Result{}, fail(422, "Token OAuth tidak valid", "VALIDATION_ERROR: id_token wajib diisi dan GOOGLE_CLIENT_ID harus dikonfigurasi")
	}
	s.oidcOnce.Do(func() {
		provider, err := oidc.NewProvider(ctx, "https://accounts.google.com")
		if err != nil {
			s.oidcErr = err
			return
		}
		s.oidcVerifier = provider.Verifier(&oidc.Config{ClientID: s.Config.GoogleClientID})
	})
	if s.oidcErr != nil || s.oidcVerifier == nil {
		return Result{}, fail(503, "Verifikasi OAuth tidak tersedia", "OAUTH_PROVIDER_UNAVAILABLE: Tidak dapat mengakses Google OpenID configuration")
	}
	token, err := s.oidcVerifier.Verify(ctx, idToken)
	if err != nil {
		return Result{}, fail(401, "Gagal melakukan autentikasi OAuth", "INVALID_OAUTH_TOKEN: Token Google OAuth tidak valid atau telah kedaluwarsa")
	}
	var g struct {
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Name          string `json:"name"`
		Picture       string `json:"picture"`
	}
	if err := token.Claims(&g); err != nil || g.Sub == "" || g.Email == "" || !g.EmailVerified {
		return Result{}, fail(401, "Gagal melakukan autentikasi OAuth", "INVALID_OAUTH_TOKEN: Klaim identitas Google tidak lengkap atau email belum terverifikasi")
	}
	var userID uuid.UUID
	var banned bool
	err = s.DB.QueryRow(ctx, `SELECT id,is_banned FROM users WHERE lower(email)=lower($1)`, g.Email).Scan(&userID, &banned)
	if err == pgx.ErrNoRows {
		err = s.DB.QueryRow(ctx, `INSERT INTO users(email,full_name,avatar_url,auth_provider,provider_subject_id,is_verified,is_banned) VALUES($1,$2,NULLIF($3,''),'GOOGLE',$4,FALSE,FALSE) RETURNING id`, g.Email, g.Name, g.Picture, g.Sub).Scan(&userID)
		if err != nil {
			return Result{}, err
		}
	} else if err != nil {
		return Result{}, err
	} else {
		if banned {
			return Result{}, fail(403, "Akses akun ditolak", "ACCOUNT_BANNED: Akun Anda dinonaktifkan karena melanggar kebijakan komunitas")
		}
		_, err = s.DB.Exec(ctx, `UPDATE users SET provider_subject_id=$1,avatar_url=NULLIF($2,''),updated_at=NOW() WHERE id=$3`, g.Sub, g.Picture, userID)
		if err != nil {
			return Result{}, err
		}
	}
	session, raw, err := s.issueSession(ctx, userID, "USER", "", in)
	if err != nil {
		return Result{}, err
	}
	var user map[string]any
	err = s.DB.QueryRow(ctx, `SELECT jsonb_build_object('id',id,'email',email,'full_name',full_name,'avatar_url',avatar_url,'is_verified',is_verified) FROM users WHERE id=$1`, userID).Scan(&user)
	if err != nil {
		return Result{}, err
	}
	session["user"] = user
	return Result{Status: 200, Message: "Autentikasi warga berhasil", Data: session, Cookie: raw}, nil
}

func (s *Controllers) adminLogin(ctx context.Context, in Input) (Result, error) {
	email := strings.ToLower(strings.TrimSpace(str(in.Body, "email")))
	password := str(in.Body, "password")
	if email == "" || password == "" {
		return Result{}, fail(422, "Payload login tidak valid", "VALIDATION_ERROR: email dan password wajib diisi")
	}
	// Login throttling is process-local because Redis is intentionally not used.
	loginKey := "admin_login:" + in.IP
	loginWindow := time.Duration(s.Config.AdminLoginWindow) * time.Second
	if !s.Limiter.Check(loginKey, s.Config.AdminLoginLimit, loginWindow) {
		return Result{}, fail(429, "Terlalu banyak percobaan login", "RATE_LIMIT_EXCEEDED: Maksimal 5 percobaan gagal dalam 15 menit")
	}
	var id uuid.UUID
	var hash, region, name, nip, department, regionName string
	var level int
	var active bool
	err := s.DB.QueryRow(ctx, `SELECT a.id,a.password_hash,a.region_code,a.full_name,COALESCE(a.nip,''),COALESCE(a.department_name,''),a.is_active,r.name,r.level FROM admins a JOIN regions r ON r.region_code=a.region_code WHERE lower(a.email)=lower($1)`, email).
		Scan(&id, &hash, &region, &name, &nip, &department, &active, &regionName, &level)
	if err == pgx.ErrNoRows {
		// Constant-cost dummy verification to reduce account enumeration timing.
		_ = security.VerifyPassword("$argon2id$v=19$m=65536,t=3,p=2$MDEyMzQ1Njc4OWFiY2RlZg$MDEyMzQ1Njc4OWFiY2RlZg", password)
		s.Limiter.Increment(loginKey, loginWindow)
		return Result{}, fail(401, "Autentikasi Admin gagal", "INVALID_CREDENTIALS: Email dinas atau kata sandi tidak sesuai")
	}
	if err != nil {
		return Result{}, err
	}
	if !security.VerifyPassword(hash, password) {
		s.Limiter.Increment(loginKey, loginWindow)
		return Result{}, fail(401, "Autentikasi Admin gagal", "INVALID_CREDENTIALS: Email dinas atau kata sandi tidak sesuai")
	}
	if !active {
		return Result{}, fail(403, "Akses Admin ditolak", "ADMIN_INACTIVE: Akun Admin ini telah dinonaktifkan oleh administrator tingkat atas")
	}
	s.Limiter.Reset(loginKey)
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `UPDATE admins SET last_login_at=NOW(),updated_at=NOW() WHERE id=$1`, id); err != nil {
		return Result{}, err
	}
	// Store session in the same transaction as last_login_at.
	raw, err := newRefreshToken()
	if err != nil {
		return Result{}, err
	}
	family := uuid.New()
	digest := sha256.Sum256([]byte(raw))
	_, err = tx.Exec(ctx, `INSERT INTO refresh_tokens(family_id,admin_id,token_hash,user_agent,ip_address,expires_at) VALUES($1,$2,$3,$4,$5,NOW()+($6::int * INTERVAL '1 hour'))`,
		family, id, hex.EncodeToString(digest[:]), in.UserAgent, in.IP, int(s.Config.RefreshTokenTTL.Hours()))
	if err != nil {
		return Result{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	access, ttl, _, err := s.JWT.Issue(id.String(), "ADMIN", &region)
	if err != nil {
		return Result{}, err
	}
	data := map[string]any{"access_token": access, "token_type": "Bearer", "expires_in": ttl, "actor_type": "ADMIN", "admin": map[string]any{
		"id": id, "email": email, "full_name": name, "nip": nilIfEmpty(nip), "department_name": nilIfEmpty(department),
		"region": map[string]any{"region_code": region, "name": regionName, "level": level},
	}}
	return Result{Status: 200, Message: "Autentikasi Admin instansi berhasil", Data: data, Cookie: raw}, nil
}
func nilIfEmpty(v string) any {
	if v == "" {
		return nil
	}
	return v
}
func newRefreshToken() (string, error) {
	b := make([]byte, 32)
	if _, e := rand.Read(b); e != nil {
		return "", e
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
func (s *Controllers) refresh(ctx context.Context, in Input) (Result, error) {
	if in.Cookie == "" {
		return Result{ClearCookie: true}, fail(401, "Sesi tidak ditemukan", "MISSING_REFRESH_TOKEN: Cookie panara_refresh_token wajib disertakan")
	}
	hash := sha256.Sum256([]byte(in.Cookie))
	incoming := hex.EncodeToString(hash[:])
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)
	var id, family uuid.UUID
	var userID, adminID *uuid.UUID
	var revoked bool
	var expires time.Time
	err = tx.QueryRow(ctx, `SELECT id,family_id,user_id,admin_id,is_revoked,expires_at FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE`, incoming).Scan(&id, &family, &userID, &adminID, &revoked, &expires)
	if err == pgx.ErrNoRows {
		return Result{ClearCookie: true}, fail(401, "Refresh token tidak valid", "INVALID_REFRESH_TOKEN: Sesi tidak ditemukan atau telah kedaluwarsa")
	}
	if err != nil {
		return Result{}, err
	}
	if revoked {
		_, err = tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='REUSE_DETECTED' WHERE family_id=$1 AND is_revoked=FALSE`, family)
		if err != nil {
			return Result{}, err
		}
		if err = tx.Commit(ctx); err != nil {
			return Result{}, err
		}
		return Result{ClearCookie: true}, fail(401, "Sesi dicabut", "REUSE_DETECTED: Refresh token lama digunakan kembali; seluruh rantai sesi telah dicabut")
	}
	if !expires.After(time.Now()) {
		return Result{ClearCookie: true}, fail(401, "Refresh token kedaluwarsa", "REFRESH_TOKEN_EXPIRED: Silakan login kembali")
	}
	role := "USER"
	owner := uuid.Nil
	region := ""
	if userID != nil {
		owner = *userID
		var banned bool
		if err = tx.QueryRow(ctx, `SELECT is_banned FROM users WHERE id=$1`, owner).Scan(&banned); err != nil {
			if err != pgx.ErrNoRows {
				return Result{}, err
			}
			if _, updateErr := tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='ACCOUNT_UNAVAILABLE' WHERE id=$1`, id); updateErr != nil {
				return Result{}, updateErr
			}
			if commitErr := tx.Commit(ctx); commitErr != nil {
				return Result{}, commitErr
			}
			return Result{ClearCookie: true}, fail(403, "Akses akun ditolak", "ACCOUNT_UNAVAILABLE: Akun warga tidak aktif")
		}
		if banned {
			_, _ = tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='ACCOUNT_BANNED' WHERE id=$1`, id)
			_ = tx.Commit(ctx)
			return Result{ClearCookie: true}, fail(403, "Akses akun ditolak", "ACCOUNT_BANNED: Akun warga dinonaktifkan")
		}
	} else if adminID != nil {
		role = "ADMIN"
		owner = *adminID
		var active bool
		if err = tx.QueryRow(ctx, `SELECT is_active,region_code FROM admins WHERE id=$1`, owner).Scan(&active, &region); err != nil {
			if err != pgx.ErrNoRows {
				return Result{}, err
			}
			if _, updateErr := tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='ADMIN_DEACTIVATED' WHERE id=$1`, id); updateErr != nil {
				return Result{}, updateErr
			}
			if commitErr := tx.Commit(ctx); commitErr != nil {
				return Result{}, commitErr
			}
			return Result{ClearCookie: true}, fail(403, "Akses Admin ditolak", "ADMIN_INACTIVE: Akun Admin tidak aktif")
		}
		if !active {
			if _, updateErr := tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='ADMIN_DEACTIVATED' WHERE id=$1`, id); updateErr != nil {
				return Result{}, updateErr
			}
			if commitErr := tx.Commit(ctx); commitErr != nil {
				return Result{}, commitErr
			}
			return Result{ClearCookie: true}, fail(403, "Akses Admin ditolak", "ADMIN_INACTIVE: Akun Admin tidak aktif")
		}
	} else {
		return Result{}, fmt.Errorf("refresh token has no owner")
	}
	raw, err := newRefreshToken()
	if err != nil {
		return Result{}, err
	}
	digest := sha256.Sum256([]byte(raw))
	newID := uuid.New()
	_, err = tx.Exec(ctx, `INSERT INTO refresh_tokens(id,family_id,user_id,admin_id,token_hash,user_agent,ip_address,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW()+($8::int * INTERVAL '1 hour'))`,
		newID, family, userID, adminID, hex.EncodeToString(digest[:]), in.UserAgent, in.IP, int(s.Config.RefreshTokenTTL.Hours()))
	if err != nil {
		return Result{}, err
	}
	_, err = tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='ROTATED',replaced_by_id=$1 WHERE id=$2`, newID, id)
	if err != nil {
		return Result{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	access, ttl, _, err := s.JWT.Issue(owner.String(), role, regionPtr(role, region))
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Access token berhasil diperbarui", Data: map[string]any{"access_token": access, "token_type": "Bearer", "expires_in": ttl, "actor_type": role}, Cookie: raw}, nil
}
func regionPtr(role, region string) *string {
	if role != "ADMIN" {
		return nil
	}
	return &region
}
func (s *Controllers) logout(ctx context.Context, in Input) (Result, error) {
	if in.Claims != nil && in.Claims.ID != "" && in.Claims.ExpiresAt != nil {
		s.Revoked.Revoke(in.Claims.ID, in.Claims.ExpiresAt.Time)
	}
	if in.Cookie != "" {
		h := sha256.Sum256([]byte(in.Cookie))
		_, err := s.DB.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='LOGOUT' WHERE token_hash=$1 AND is_revoked=FALSE`, hex.EncodeToString(h[:]))
		if err != nil {
			return Result{}, err
		}
	}
	return Result{Status: 200, Message: "Logout berhasil", Data: map[string]any{"logged_out": true}, ClearCookie: true}, nil
}
func (s *Controllers) sessions(ctx context.Context, in Input) (Result, error) {
	if in.Claims == nil {
		return Result{}, fail(401, "Autentikasi diperlukan", "UNAUTHORIZED")
	}
	owner, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, err
	}
	query := `SELECT id,COALESCE(user_agent,''),ip_address::text,created_at,expires_at FROM refresh_tokens WHERE is_revoked=FALSE AND expires_at>NOW() AND user_id=$1 ORDER BY created_at DESC`
	if in.Claims.Role == "ADMIN" {
		query = `SELECT id,COALESCE(user_agent,''),ip_address::text,created_at,expires_at FROM refresh_tokens WHERE is_revoked=FALSE AND expires_at>NOW() AND admin_id=$1 ORDER BY created_at DESC`
	}
	rows, err := s.DB.Query(ctx, query, owner)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	current := ""
	if in.Cookie != "" {
		h := sha256.Sum256([]byte(in.Cookie))
		current = hex.EncodeToString(h[:])
	}
	items := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var ua string
		var ip *string
		var created, expires time.Time
		if err := rows.Scan(&id, &ua, &ip, &created, &expires); err != nil {
			return Result{}, err
		}
		var tokenHash string
		_ = s.DB.QueryRow(ctx, `SELECT token_hash FROM refresh_tokens WHERE id=$1`, id).Scan(&tokenHash)
		items = append(items, map[string]any{"session_id": id, "user_agent": ua, "ip_address": ip, "created_at": created, "expires_at": expires, "is_current_session": current != "" && current == tokenHash})
	}
	return Result{Status: 200, Message: "Daftar sesi aktif berhasil diambil", Data: items}, rows.Err()
}
func (s *Controllers) revokeSession(ctx context.Context, in Input) (Result, error) {
	id, err := parseUUID(in.Params["session_id"])
	if err != nil {
		return Result{}, err
	}
	var userID, adminID *uuid.UUID
	var revoked bool
	err = s.DB.QueryRow(ctx, `SELECT user_id,admin_id,is_revoked FROM refresh_tokens WHERE id=$1`, id).Scan(&userID, &adminID, &revoked)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Sesi tidak ditemukan", "SESSION_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	owner, _ := uuid.Parse(in.Claims.Subject)
	owned := (in.Claims.Role == "USER" && userID != nil && *userID == owner) || (in.Claims.Role == "ADMIN" && adminID != nil && *adminID == owner)
	if !owned {
		return Result{}, fail(403, "Akses sesi ditolak", "SESSION_FORBIDDEN: Sesi bukan milik akun yang sedang login")
	}
	if !revoked {
		_, err = s.DB.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='LOGOUT' WHERE id=$1`, id)
		if err != nil {
			return Result{}, err
		}
	}
	return Result{Status: 200, Message: "Sesi berhasil dicabut", Data: map[string]any{"revoked_session_id": id}}, nil
}
