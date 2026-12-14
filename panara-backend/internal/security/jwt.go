package security

import (
	"crypto/rsa"
	"fmt"
	"os"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/panara/backend/internal/config"
)

type Claims struct {
	Role       string  `json:"role"`
	RegionCode *string `json:"region_code"`
	jwt.RegisteredClaims
}

type JWTManager struct {
	privateKey *rsa.PrivateKey
	publicKey  *rsa.PublicKey
	issuer     string
	ttl        time.Duration
}

func NewJWTManager(cfg *config.Config) (*JWTManager, error) {
	privatePEM, err := readPEM(cfg.JWTPrivateKey, cfg.JWTPrivateKeyPath)
	if err != nil {
		return nil, fmt.Errorf("read JWT private key: %w", err)
	}
	publicPEM, err := readPEM(cfg.JWTPublicKey, cfg.JWTPublicKeyPath)
	if err != nil {
		return nil, fmt.Errorf("read JWT public key: %w", err)
	}
	priv, err := jwt.ParseRSAPrivateKeyFromPEM(privatePEM)
	if err != nil {
		return nil, fmt.Errorf("parse JWT RS256 private key: %w", err)
	}
	pub, err := jwt.ParseRSAPublicKeyFromPEM(publicPEM)
	if err != nil {
		return nil, fmt.Errorf("parse JWT RS256 public key: %w", err)
	}
	return &JWTManager{privateKey: priv, publicKey: pub, issuer: cfg.JWTIssuer, ttl: cfg.JWTAccessTTL}, nil
}
func readPEM(value, file string) ([]byte, error) {
	if value != "" {
		return []byte(value), nil
	}
	return os.ReadFile(file)
}
func (m *JWTManager) Issue(subject, role string, region *string) (string, int64, string, error) {
	now := time.Now()
	jti := uuid.NewString()
	claims := Claims{
		Role: role, RegionCode: region,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer: m.issuer, Subject: subject, ID: jti,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(m.ttl)),
		},
	}
	t := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token, err := t.SignedString(m.privateKey)
	return token, int64(m.ttl.Seconds()), jti, err
}
func (m *JWTManager) Parse(raw string) (*Claims, error) {
	parsed, err := jwt.ParseWithClaims(raw, &Claims{}, func(t *jwt.Token) (interface{}, error) {
		if t.Method.Alg() != jwt.SigningMethodRS256.Alg() {
			return nil, fmt.Errorf("unexpected signing method")
		}
		return m.publicKey, nil
	}, jwt.WithIssuer(m.issuer), jwt.WithValidMethods([]string{"RS256"}), jwt.WithExpirationRequired())
	if err != nil {
		return nil, err
	}
	claims, ok := parsed.Claims.(*Claims)
	if !ok || !parsed.Valid {
		return nil, fmt.Errorf("invalid access token")
	}
	if claims.Subject == "" || claims.ID == "" || (claims.Role != "USER" && claims.Role != "ADMIN") {
		return nil, fmt.Errorf("missing or invalid access token claims")
	}
	if _, err := uuid.Parse(claims.ID); err != nil {
		return nil, fmt.Errorf("invalid jti claim")
	}
	if claims.Role == "ADMIN" && (claims.RegionCode == nil || *claims.RegionCode == "") {
		return nil, fmt.Errorf("admin token missing region_code")
	}
	return claims, nil
}

type RevocationStore struct {
	mu    sync.RWMutex
	items map[string]time.Time
}

func NewRevocationStore() *RevocationStore {
	return &RevocationStore{items: make(map[string]time.Time)}
}
func (s *RevocationStore) Revoke(jti string, expires time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.items[jti] = expires
}
func (s *RevocationStore) IsRevoked(jti string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	for k, exp := range s.items {
		if !exp.After(now) {
			delete(s.items, k)
		}
	}
	exp, ok := s.items[jti]
	return ok && exp.After(now)
}
