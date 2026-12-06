package config

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

type Config struct {
	AppEnv                  string
	AppPort                 string
	DatabaseURL             string
	DatabaseMaxOpenConns    int
	DatabaseMaxIdleConns    int
	DatabaseConnMaxLifetime time.Duration
	DatabaseConnMaxIdleTime time.Duration

	JWTIssuer         string
	JWTAccessTTL      time.Duration
	JWTPrivateKeyPath string
	JWTPublicKeyPath  string
	GoogleClientID    string
	CookieSecure      bool
}

func Load() (*Config, error) {
	cfg := &Config{
		AppEnv:                  getEnv("APPLICATION_ENV", "dev"),
		AppPort:                 getEnv("APPLICATION_PORT", "8080"),
		DatabaseURL:             os.Getenv("DATABASE_URL"),
		DatabaseMaxOpenConns:    25,
		DatabaseMaxIdleConns:    10,
		DatabaseConnMaxLifetime: 5 * time.Minute,
		DatabaseConnMaxIdleTime: 5 * time.Minute,
		JWTIssuer:               getEnv("JWT_ISSUER", "panara-auth-service"),
		JWTAccessTTL:            15 * time.Minute,
		JWTPrivateKeyPath:       getEnv("JWT_PRIVATE_KEY_PATH", "keys/private.pem"),
		JWTPublicKeyPath:        getEnv("JWT_PUBLIC_KEY_PATH", "keys/public.pem"),
		GoogleClientID:          os.Getenv("GOOGLE_CLIENT_ID"),
		CookieSecure:            getEnv("COOKIE_SECURE", "false") == "true",
	}
	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.AppPort == "" {
		return nil, fmt.Errorf("APPLICATION_PORT is required")
	}

	var err error
	if cfg.DatabaseMaxOpenConns, err = getInt("DB_MAX_OPEN_CONNS", cfg.DatabaseMaxOpenConns); err != nil {
		return nil, err
	}
	if cfg.DatabaseMaxIdleConns, err = getInt("DB_MAX_IDLE_CONNS", cfg.DatabaseMaxIdleConns); err != nil {
		return nil, err
	}
	if cfg.DatabaseConnMaxLifetime, err = getDuration("DB_CONN_MAX_LIFETIME", cfg.DatabaseConnMaxLifetime); err != nil {
		return nil, err
	}
	if cfg.DatabaseConnMaxIdleTime, err = getDuration("DB_CONN_MAX_IDLE_TIME", cfg.DatabaseConnMaxIdleTime); err != nil {
		return nil, err
	}
	if cfg.JWTAccessTTL, err = getDuration("JWT_ACCESS_TTL", cfg.JWTAccessTTL); err != nil {
		return nil, err
	}

	if cfg.DatabaseMaxOpenConns <= 0 || cfg.DatabaseMaxIdleConns < 0 ||
		cfg.DatabaseMaxIdleConns > cfg.DatabaseMaxOpenConns ||
		cfg.DatabaseConnMaxLifetime <= 0 || cfg.DatabaseConnMaxIdleTime <= 0 ||
		cfg.JWTAccessTTL <= 0 {
		return nil, fmt.Errorf("invalid configuration values")
	}
	if cfg.JWTIssuer == "" || cfg.JWTPrivateKeyPath == "" || cfg.JWTPublicKeyPath == "" {
		return nil, fmt.Errorf("JWT issuer and key paths are required")
	}
	if cfg.AppEnv == "prod" {
		cfg.CookieSecure = true
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
func getInt(key string, fallback int) (int, error) {
	v := os.Getenv(key)
	if v == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return 0, fmt.Errorf("invalid %s: %w", key, err)
	}
	return n, nil
}
func getDuration(key string, fallback time.Duration) (time.Duration, error) {
	v := os.Getenv(key)
	if v == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return 0, fmt.Errorf("invalid %s: %w", key, err)
	}
	return d, nil
}
