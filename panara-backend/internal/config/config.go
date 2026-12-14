package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

type Config struct {
	AppEnv, AppPort, AppBaseURL, CORSAllowedOrigins        string
	DatabaseURL                                            string
	DatabaseMaxConns, DatabaseMinConns                     int32
	JWTPrivateKeyPath, JWTPrivateKey                       string
	JWTPublicKeyPath, JWTPublicKey                         string
	JWTIssuer                                              string
	JWTAccessTTL                                           time.Duration
	RefreshTokenTTL                                        time.Duration
	CookieSecure                                           bool
	SupabaseURL, SupabaseServiceRoleKey                    string
	RawBucket, EvidenceBucket                              string
	GoogleClientID, InternalServiceToken, SystemPepperSalt string
	CaptchaVerifyURL, CaptchaSecret                        string
	SIKDSyncURL, SIKDToken, LKKPSyncURL                    string
	LKPPToken                                              string
	AdminLoginLimit, AdminLoginWindow                      int
	FeedbackLimit, FeedbackWindow                          int
	UpvoteLimit, UpvoteWindow                              int
}

func Load() (*Config, error) {
	_ = godotenv.Load()
	cfg := &Config{
		AppEnv:                 get("APP_ENV", "development"),
		AppPort:                get("APP_PORT", "8080"),
		AppBaseURL:             get("APP_BASE_URL", "http://localhost:8080"),
		CORSAllowedOrigins:     os.Getenv("CORS_ALLOWED_ORIGINS"),
		DatabaseURL:            os.Getenv("DATABASE_URL"),
		DatabaseMaxConns:       int32(getInt("DATABASE_MAX_CONNS", 20)),
		DatabaseMinConns:       int32(getInt("DATABASE_MIN_CONNS", 2)),
		JWTPrivateKeyPath:      os.Getenv("JWT_PRIVATE_KEY_PATH"),
		JWTPrivateKey:          os.Getenv("JWT_PRIVATE_KEY"),
		JWTPublicKeyPath:       os.Getenv("JWT_PUBLIC_KEY_PATH"),
		JWTPublicKey:           os.Getenv("JWT_PUBLIC_KEY"),
		JWTIssuer:              get("JWT_ISSUER", "panara-auth-service"),
		JWTAccessTTL:           time.Duration(getInt("JWT_ACCESS_TTL_SECONDS", 900)) * time.Second,
		RefreshTokenTTL:        time.Duration(getInt("REFRESH_TOKEN_TTL_HOURS", 168)) * time.Hour,
		CookieSecure:           getBool("COOKIE_SECURE", false),
		SupabaseURL:            strings.TrimRight(os.Getenv("SUPABASE_URL"), "/"),
		SupabaseServiceRoleKey: os.Getenv("SUPABASE_SERVICE_ROLE_KEY"),
		RawBucket:              get("SUPABASE_RAW_BUCKET", "PANARA-raw-staging"),
		EvidenceBucket:         get("SUPABASE_EVIDENCE_BUCKET", "PANARA-public-evidence"),
		GoogleClientID:         os.Getenv("GOOGLE_CLIENT_ID"),
		InternalServiceToken:   os.Getenv("INTERNAL_SERVICE_TOKEN"),
		SystemPepperSalt:       os.Getenv("SYSTEM_PEPPER_SALT"),
		CaptchaVerifyURL:       os.Getenv("CAPTCHA_VERIFY_URL"),
		CaptchaSecret:          os.Getenv("CAPTCHA_SECRET"),
		SIKDSyncURL:            os.Getenv("SIKD_SYNC_URL"),
		SIKDToken:              os.Getenv("SIKD_API_TOKEN"),
		LKKPSyncURL:            os.Getenv("LKPP_SYNC_URL"),
		LKPPToken:              os.Getenv("LKPP_API_TOKEN"),
		AdminLoginLimit:        getInt("RATE_LIMIT_ADMIN_LOGIN_MAX", 5),
		AdminLoginWindow:       getInt("RATE_LIMIT_ADMIN_LOGIN_WINDOW_SECONDS", 900),
		FeedbackLimit:          getInt("RATE_LIMIT_FEEDBACK_MAX", 5),
		FeedbackWindow:         getInt("RATE_LIMIT_FEEDBACK_WINDOW_SECONDS", 600),
		UpvoteLimit:            getInt("RATE_LIMIT_UPVOTE_MAX", 30),
		UpvoteWindow:           getInt("RATE_LIMIT_UPVOTE_WINDOW_SECONDS", 60),
	}
	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.JWTPrivateKey == "" && cfg.JWTPrivateKeyPath == "" {
		return nil, fmt.Errorf("JWT_PRIVATE_KEY or JWT_PRIVATE_KEY_PATH is required")
	}
	if cfg.JWTPublicKey == "" && cfg.JWTPublicKeyPath == "" {
		return nil, fmt.Errorf("JWT_PUBLIC_KEY or JWT_PUBLIC_KEY_PATH is required")
	}
	return cfg, nil
}

func get(k, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return fallback
}
func getInt(k string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(k))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}
func getBool(k string, fallback bool) bool {
	v := strings.TrimSpace(os.Getenv(k))
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return fallback
	}
	return b
}
