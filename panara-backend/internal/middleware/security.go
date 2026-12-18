package middleware

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/panara/backend/internal/response"
	"github.com/panara/backend/internal/security"
)

const ClaimsKey = "panara_claims"

func Authenticate(jwtManager *security.JWTManager, revoked *security.RevocationStore, db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			response.Error(c, http.StatusUnauthorized, "Autentikasi diperlukan", "MISSING_ACCESS_TOKEN: Bearer token wajib disertakan")
			return
		}
		claims, err := jwtManager.Parse(strings.TrimSpace(strings.TrimPrefix(header, "Bearer ")))
		if err != nil || revoked.IsRevoked(claims.ID) {
			response.Error(c, http.StatusUnauthorized, "Token tidak valid", "INVALID_ACCESS_TOKEN: Token akses tidak valid atau telah dicabut")
			return
		}
		subjectID, subjectErr := uuid.Parse(claims.Subject)
		if subjectErr != nil {
			response.Error(c, http.StatusUnauthorized, "Token tidak valid", "INVALID_SUBJECT: Klaim sub harus berupa UUID")
			return
		}
		if claims.Role == "USER" {
			var banned bool
			dbErr := db.QueryRow(c.Request.Context(), `SELECT is_banned FROM users WHERE id=$1`, subjectID).Scan(&banned)
			if dbErr != nil && dbErr != pgx.ErrNoRows {
				response.Error(c, http.StatusInternalServerError, "Status akun tidak dapat diverifikasi", "DATABASE_ERROR: Gagal memeriksa status akun warga")
				return
			}
			if dbErr == pgx.ErrNoRows || banned {
				response.Error(c, http.StatusForbidden, "Akses akun ditolak", "ACCOUNT_BANNED: Akun warga tidak aktif")
				return
			}
		} else {
			var active bool
			var currentRegion string
			dbErr := db.QueryRow(c.Request.Context(), `SELECT is_active,region_code FROM admins WHERE id=$1`, subjectID).Scan(&active, &currentRegion)
			if dbErr != nil && dbErr != pgx.ErrNoRows {
				response.Error(c, http.StatusInternalServerError, "Status Admin tidak dapat diverifikasi", "DATABASE_ERROR: Gagal memeriksa status Admin")
				return
			}
			if dbErr == pgx.ErrNoRows || !active {
				response.Error(c, http.StatusForbidden, "Akses Admin ditolak", "ADMIN_INACTIVE: Akun Admin tidak aktif")
				return
			}
			claims.RegionCode = &currentRegion
		}
		c.Set(ClaimsKey, claims)
		c.Next()
	}
}

func RequireRole(role string) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := GetClaims(c)
		if !ok || claims.Role != role {
			response.Error(c, http.StatusForbidden, "Akses ditolak", "FORBIDDEN: Role tidak memiliki izin untuk mengakses resource ini")
			return
		}
		c.Next()
	}
}

func InternalToken(expected string) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := strings.TrimSpace(strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer "))
		if expected == "" || header != expected {
			response.Error(c, http.StatusUnauthorized, "Autentikasi internal gagal", "INVALID_INTERNAL_TOKEN: Token layanan internal tidak valid")
			return
		}
		c.Next()
	}
}

func InternalOrAdmin(expected string, jwtManager *security.JWTManager, revoked *security.RevocationStore, db *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		header := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		if expected != "" && header == expected {
			c.Next()
			return
		}
		if strings.HasPrefix(authHeader, "Bearer ") {
			claims, err := jwtManager.Parse(header)
			if err == nil && claims.Role == "ADMIN" && !revoked.IsRevoked(claims.ID) {
				subjectID, err := uuid.Parse(claims.Subject)
				if err == nil {
					var active bool
					var currentRegion string
					if db.QueryRow(c.Request.Context(), `SELECT is_active,region_code FROM admins WHERE id=$1`, subjectID).Scan(&active, &currentRegion) == nil && active {
						claims.RegionCode = &currentRegion
						c.Set(ClaimsKey, claims)
						c.Next()
						return
					}
				}
			}
		}
		response.Error(c, http.StatusUnauthorized, "Autentikasi internal/Admin diperlukan", "UNAUTHORIZED: Endpoint hanya untuk layanan internal atau Admin")
	}
}

func GetClaims(c *gin.Context) (*security.Claims, bool) {
	v, ok := c.Get(ClaimsKey)
	if !ok {
		return nil, false
	}
	claims, ok := v.(*security.Claims)
	return claims, ok
}

func OptionalClaims(jwtManager *security.JWTManager, revoked *security.RevocationStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.GetHeader("Authorization")
		if strings.HasPrefix(h, "Bearer ") {
			if claims, err := jwtManager.Parse(strings.TrimPrefix(h, "Bearer ")); err == nil && !revoked.IsRevoked(claims.ID) {
				c.Set(ClaimsKey, claims)
			}
		}
		c.Next()
	}
}

// Pakai SameSite=None hanya saat Secure=true supaya browser menerima cookie lintas site.
func refreshCookieSameSite(secure bool) http.SameSite {
	if secure {
		return http.SameSiteNoneMode
	}
	return http.SameSiteLaxMode
}

func SetRefreshCookie(c *gin.Context, raw string, secure bool) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     "panara_refresh_token",
		Value:    raw,
		Path:     "/api/v1/auth",
		HttpOnly: true,
		Secure:   secure,
		SameSite: refreshCookieSameSite(secure),
		MaxAge:   7 * 24 * 60 * 60,
	})
}

func ClearRefreshCookie(c *gin.Context, secure bool) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     "panara_refresh_token",
		Value:    "",
		Path:     "/api/v1/auth",
		HttpOnly: true,
		Secure:   secure,
		SameSite: refreshCookieSameSite(secure),
		MaxAge:   -1,
		Expires:  time.Unix(1, 0),
	})
}