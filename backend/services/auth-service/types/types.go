package types

import (
	"time"

	"github.com/google/uuid"
)

const (
	DefaultTokenType  = "Bearer"
	RefreshCookieName = "panara_refresh_token"
	RefreshCookiePath = "/api/v1/auth"
	RefreshTokenTTL   = 7 * 24 * time.Hour
)

type RoleType string

const (
	RoleUser  RoleType = "USER"
	RoleAdmin RoleType = "ADMIN"
)

type RequestUserOAuth struct {
	IDToken string `json:"id_token" binding:"required"`
}
type ResponseUserOAuth struct {
	AccessToken  string   `json:"access_token"`
	TokenType    string   `json:"token_type"`
	ExpiresIn    int64    `json:"expires_in"`
	ActorType    RoleType `json:"actor_type"`
	User         UserType `json:"user"`
	RefreshToken string   `json:"-"`
}
type RequestAdminLogin struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}
type ResponseAdminLogin struct {
	AccessToken  string    `json:"access_token"`
	TokenType    string    `json:"token_type"`
	ExpiresIn    int64     `json:"expires_in"`
	ActorType    RoleType  `json:"actor_type"`
	Admin        AdminType `json:"admin"`
	RefreshToken string    `json:"-"`
}
type RequestRefresh struct {
	RefreshToken string `json:"-"`
}
type ResponseRefresh struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int64  `json:"expires_in"`
	RefreshToken string `json:"-"`
}
type Actor struct {
	Subject    string
	Role       RoleType
	RegionCode *string
}
type RequestLogout struct{ Actor Actor }
type ResponseLogout struct{}
type RequestGetSessions struct {
	Actor            Actor
	CurrentTokenHash string
}
type ResponseGetSessions struct{ Sessions []SessionType }
type RequestDeleteSession struct {
	Actor     Actor
	SessionID uuid.UUID
}
type ResponseDeleteSession struct {
	RevokedSessionID uuid.UUID `json:"revoked_session_id"`
}
