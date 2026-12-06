package types

import (
	"time"

	"github.com/google/uuid"
)

type UserType struct {
	ID         uuid.UUID `json:"id"`
	Email      string    `json:"email"`
	FullName   string    `json:"full_name"`
	AvatarURL  string    `json:"avatar_url"`
	IsVerified bool      `json:"is_verified"`
}
type RegionType struct {
	RegionCode string `json:"region_code"`
	Name       string `json:"name"`
	Level      int    `json:"level"`
}
type AdminType struct {
	ID             uuid.UUID  `json:"id"`
	Email          string     `json:"email"`
	FullName       string     `json:"full_name"`
	NIP            *string    `json:"nip"`
	DepartmentName *string    `json:"department_name"`
	Region         RegionType `json:"region"`
}
type SessionType struct {
	SessionID        uuid.UUID `json:"session_id"`
	UserAgent        *string   `json:"user_agent"`
	IPAddress        *string   `json:"ip_address"`
	IsCurrentSession bool      `json:"is_current_session"`
	CreatedAt        time.Time `json:"created_at"`
	ExpiresAt        time.Time `json:"expires_at"`
}
