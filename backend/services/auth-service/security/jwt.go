package security

import (
	"crypto/rsa"
	"fmt"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

type Claims struct {
	Role       string  `json:"role"`
	RegionCode *string `json:"region_code"`
	jwt.RegisteredClaims
}

type JWT struct {
	privateKey *rsa.PrivateKey
	publicKey  *rsa.PublicKey
	issuer     string
	ttl        time.Duration
}

func NewJWT(privatePath, publicPath, issuer string, ttl time.Duration) (*JWT, error) {
	privatePEM := strings.ReplaceAll(privatePath, `\n`, "\n")
	privateKey, err := jwt.ParseRSAPrivateKeyFromPEM([]byte(privatePEM))
	if err != nil {
		return nil, fmt.Errorf("parse JWT private key: %w", err)
	}

	publicPEM := strings.ReplaceAll(publicPath, `\n`, "\n")
	publicKey, err := jwt.ParseRSAPublicKeyFromPEM([]byte(publicPEM))
	if err != nil {
		return nil, fmt.Errorf("parse JWT public key: %w", err)
	}

	return &JWT{privateKey: privateKey, publicKey: publicKey, issuer: issuer, ttl: ttl}, nil
}

func (m *JWT) Issue(subject, role string, regionCode *string) (string, *Claims, error) {
	now := time.Now()
	claims := &Claims{
		Role:       role,
		RegionCode: regionCode,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    m.issuer,
			Subject:   subject,
			ID:        uuid.NewString(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(m.ttl)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	signed, err := token.SignedString(m.privateKey)
	if err != nil {
		return "", nil, fmt.Errorf("sign access token: %w", err)
	}
	return signed, claims, nil
}

func (m *JWT) Parse(raw string) (*Claims, error) {
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(token *jwt.Token) (any, error) {
		if token.Method != jwt.SigningMethodRS256 {
			return nil, fmt.Errorf("unexpected signing algorithm")
		}
		return m.publicKey, nil
	}, jwt.WithIssuer(m.issuer), jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}))
	if err != nil || token == nil || !token.Valid {
		return nil, fmt.Errorf("invalid access token")
	}
	if claims.Subject == "" || claims.ID == "" || (claims.Role != "USER" && claims.Role != "ADMIN") {
		return nil, fmt.Errorf("invalid access token claims")
	}
	if claims.Role == "USER" && claims.RegionCode != nil {
		return nil, fmt.Errorf("invalid user region claim")
	}
	if claims.Role == "ADMIN" && (claims.RegionCode == nil || *claims.RegionCode == "") {
		return nil, fmt.Errorf("missing admin region claim")
	}
	return claims, nil
}
