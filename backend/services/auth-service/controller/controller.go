package controller

import (
	"auth-service/security"
	"auth-service/types"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"google.golang.org/api/idtoken"
)

type Controller struct {
	DB             *sql.DB
	JWT            *security.JWT
	GoogleClientID string
}

func New(db *sql.DB, jwtManager *security.JWT, googleClientID string) IController {
	return &Controller{DB: db, JWT: jwtManager, GoogleClientID: googleClientID}
}

const (
	refreshReasonRotated = "ROTATED"
	refreshReasonLogout  = "LOGOUT"
	refreshReasonReuse   = "REUSE_DETECTED"
)

func (c *Controller) UserOAuth(ctx context.Context, req *types.RequestUserOAuth, userAgent, ipAddress string) (*types.ResponseUserOAuth, error) {
	if c.GoogleClientID == "" {
		return nil, fmt.Errorf("GOOGLE_CLIENT_ID is not configured")
	}
	payload, err := idtoken.Validate(ctx, req.IDToken, c.GoogleClientID)
	if err != nil {
		return nil, ErrInvalidOAuth
	}

	sub, _ := payload.Claims["sub"].(string)
	email, _ := payload.Claims["email"].(string)
	name, _ := payload.Claims["name"].(string)
	picture, _ := payload.Claims["picture"].(string)
	if sub == "" || email == "" || name == "" {
		return nil, ErrInvalidOAuth
	}
	email = strings.ToLower(strings.TrimSpace(email))

	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var user types.UserType
	var banned bool
	err = tx.QueryRowContext(ctx, `
        SELECT id, email, full_name, COALESCE(avatar_url, ''), is_verified, is_banned
        FROM users WHERE email = $1 FOR UPDATE`, email).
		Scan(&user.ID, &user.Email, &user.FullName, &user.AvatarURL, &user.IsVerified, &banned)

	if errors.Is(err, sql.ErrNoRows) {
		err = tx.QueryRowContext(ctx, `
            INSERT INTO users (email, full_name, avatar_url, auth_provider, provider_subject_id, is_verified, is_banned)
            VALUES ($1, $2, NULLIF($3, ''), 'GOOGLE', $4, FALSE, FALSE)
            RETURNING id, email, full_name, COALESCE(avatar_url, ''), is_verified`,
			email, name, picture, sub).
			Scan(&user.ID, &user.Email, &user.FullName, &user.AvatarURL, &user.IsVerified)
		if err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	} else {
		if banned {
			return nil, ErrBanned
		}
		_, err = tx.ExecContext(ctx, `
            UPDATE users SET provider_subject_id = $2,
                avatar_url = COALESCE(NULLIF($3, ''), avatar_url),
                updated_at = NOW()
            WHERE id = $1`, user.ID, sub, picture)
		if err != nil {
			return nil, err
		}
	}

	rawRefresh, err := security.NewRefreshToken()
	if err != nil {
		return nil, err
	}
	familyID := uuid.New()
	_, err = tx.ExecContext(ctx, `
        INSERT INTO refresh_tokens (family_id, user_id, token_hash, user_agent, ip_address, expires_at)
        VALUES ($1, $2, $3, $4, NULLIF($5, '')::inet, NOW() + INTERVAL '7 days')`,
		familyID, user.ID, security.HashRefreshToken(rawRefresh), userAgent, ipAddress)
	if err != nil {
		return nil, err
	}

	access, claims, err := c.JWT.Issue(user.ID.String(), string(types.RoleUser), nil)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return &types.ResponseUserOAuth{
		AccessToken: access, TokenType: types.DefaultTokenType, ExpiresIn: int64(claims.ExpiresAt.Sub(claims.IssuedAt.Time).Seconds()),
		ActorType: types.RoleUser, User: user, RefreshToken: rawRefresh,
	}, nil
}

func (c *Controller) AdminLogin(ctx context.Context, req *types.RequestAdminLogin, userAgent, ipAddress string) (*types.ResponseAdminLogin, error) {
	email := strings.ToLower(strings.TrimSpace(req.Email))
	var admin types.AdminType
	var passwordHash string
	var active bool
	err := c.DB.QueryRowContext(ctx, `
        SELECT a.id, a.email, a.full_name, a.nip, a.department_name,
               a.password_hash, a.is_active, a.region_code, r.name, r.level
        FROM admins a JOIN regions r ON r.region_code = a.region_code
        WHERE LOWER(a.email) = $1`, email).
		Scan(&admin.ID, &admin.Email, &admin.FullName, &admin.NIP, &admin.DepartmentName,
			&passwordHash, &active, &admin.Region.RegionCode, &admin.Region.Name, &admin.Region.Level)
	if err != nil {
		// Perform a bounded dummy Argon2 verification to reduce user-enumeration timing differences.
		_ = security.VerifyArgon2id(req.Password, "$argon2id$v=19$m=65536,t=3,p=2$MDEyMzQ1Njc4OWFiY2RlZg$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrInvalidCredentials
		}
		return nil, err
	}

	if !security.VerifyArgon2id(req.Password, passwordHash) {
		return nil, ErrInvalidCredentials
	}
	if !active {
		return nil, ErrAdminInactive
	}

	rawRefresh, err := security.NewRefreshToken()
	if err != nil {
		return nil, err
	}
	familyID := uuid.New()
	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	_, err = tx.ExecContext(ctx, `UPDATE admins SET last_login_at=NOW(), updated_at=NOW() WHERE id=$1`, admin.ID)
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `
        INSERT INTO refresh_tokens (family_id, admin_id, token_hash, user_agent, ip_address, expires_at)
        VALUES ($1, $2, $3, $4, NULLIF($5, '')::inet, NOW() + INTERVAL '7 days')`,
		familyID, admin.ID, security.HashRefreshToken(rawRefresh), userAgent, ipAddress)
	if err != nil {
		return nil, err
	}

	region := admin.Region.RegionCode
	access, claims, err := c.JWT.Issue(admin.ID.String(), string(types.RoleAdmin), &region)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return &types.ResponseAdminLogin{
		AccessToken: access, TokenType: types.DefaultTokenType, ExpiresIn: int64(claims.ExpiresAt.Sub(claims.IssuedAt.Time).Seconds()),
		ActorType: types.RoleAdmin, Admin: admin, RefreshToken: rawRefresh,
	}, nil
}

func (c *Controller) Refresh(ctx context.Context, req *types.RequestRefresh, userAgent, ipAddress string) (*types.ResponseRefresh, error) {
	if req.RefreshToken == "" {
		return nil, ErrMissingRefresh
	}
	incomingHash := security.HashRefreshToken(req.RefreshToken)

	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var id, familyID uuid.UUID
	var userID, adminID sql.NullString
	var revoked bool
	var expiresAt time.Time
	err = tx.QueryRowContext(ctx, `
        SELECT id, family_id, user_id::text, admin_id::text, is_revoked, expires_at
        FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE`, incomingHash).
		Scan(&id, &familyID, &userID, &adminID, &revoked, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrInvalidRefresh
	}
	if err != nil {
		return nil, err
	}

	if revoked {
		if _, err := tx.ExecContext(ctx, `
            UPDATE refresh_tokens SET is_revoked=TRUE, revoked_reason=$2
            WHERE family_id=$1 AND is_revoked=FALSE`, familyID, refreshReasonReuse); err != nil {
			return nil, err
		}
		if err := tx.Commit(); err != nil {
			return nil, err
		}
		return nil, ErrReuse
	}
	if !expiresAt.After(time.Now()) {
		return nil, ErrRefreshExpired
	}

	actorID := ""
	role := ""
	var region *string
	if userID.Valid {
		actorID = userID.String
		role = string(types.RoleUser)
		var banned bool
		err = tx.QueryRowContext(ctx, `SELECT is_banned FROM users WHERE id=$1`, actorID).Scan(&banned)
		if errors.Is(err, sql.ErrNoRows) || banned {
			_, _ = tx.ExecContext(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE, revoked_reason='ADMIN_DEACTIVATED' WHERE family_id=$1 AND is_revoked=FALSE`, familyID)
			_ = tx.Commit()
			return nil, ErrUserBanned
		}
		if err != nil {
			return nil, err
		}
	} else if adminID.Valid {
		actorID = adminID.String
		role = string(types.RoleAdmin)
		var code string
		var active bool
		err = tx.QueryRowContext(ctx, `SELECT region_code, is_active FROM admins WHERE id=$1`, actorID).Scan(&code, &active)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && !active) {
			_, _ = tx.ExecContext(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE, revoked_reason='ADMIN_DEACTIVATED' WHERE family_id=$1 AND is_revoked=FALSE`, familyID)
			_ = tx.Commit()
			return nil, ErrAdminInactive
		}
		if err != nil {
			return nil, err
		}
		region = &code
	} else {
		return nil, fmt.Errorf("refresh token has no owner")
	}

	newRaw, err := security.NewRefreshToken()
	if err != nil {
		return nil, err
	}
	newID := uuid.New()
	_, err = tx.ExecContext(ctx, `
        INSERT INTO refresh_tokens (id, family_id, user_id, admin_id, token_hash, user_agent, ip_address, expires_at)
        VALUES ($1, $2, NULLIF($3,'')::uuid, NULLIF($4,'')::uuid, $5, $6, NULLIF($7,'')::inet, NOW()+INTERVAL '7 days')`,
		newID, familyID, nullableString(userID), nullableString(adminID), security.HashRefreshToken(newRaw),
		userAgent, ipAddress)
	if err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `
        UPDATE refresh_tokens SET is_revoked=TRUE, revoked_reason=$2, replaced_by_id=$3 WHERE id=$1`,
		id, refreshReasonRotated, newID)
	if err != nil {
		return nil, err
	}

	access, claims, err := c.JWT.Issue(actorID, role, region)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	return &types.ResponseRefresh{AccessToken: access, TokenType: types.DefaultTokenType,
		ExpiresIn: int64(claims.ExpiresAt.Sub(claims.IssuedAt.Time).Seconds()), RefreshToken: newRaw}, nil
}

func (c *Controller) Logout(ctx context.Context, req *types.RequestLogout, rawRefresh string) (*types.ResponseLogout, error) {
	if rawRefresh != "" {
		_, err := c.DB.ExecContext(ctx, `
            UPDATE refresh_tokens SET is_revoked=TRUE, revoked_reason=$2
            WHERE token_hash=$1 AND is_revoked=FALSE`, security.HashRefreshToken(rawRefresh), refreshReasonLogout)
		if err != nil {
			return nil, err
		}
	}
	// No Redis denylist: this access JWT remains valid until exp (maximum 15 minutes).
	return &types.ResponseLogout{}, nil
}

func (c *Controller) GetSessions(ctx context.Context, req *types.RequestGetSessions) (*types.ResponseGetSessions, error) {
	query := `SELECT id, user_agent, ip_address::text, token_hash, created_at, expires_at
        FROM refresh_tokens WHERE is_revoked=FALSE AND expires_at>NOW() AND user_id=$1 ORDER BY created_at DESC`
	if req.Actor.Role == types.RoleAdmin {
		query = `SELECT id, user_agent, ip_address::text, token_hash, created_at, expires_at
            FROM refresh_tokens WHERE is_revoked=FALSE AND expires_at>NOW() AND admin_id=$1 ORDER BY created_at DESC`
	}
	rows, err := c.DB.QueryContext(ctx, query, req.Actor.Subject)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sessions := make([]types.SessionType, 0)
	for rows.Next() {
		var s types.SessionType
		var tokenHash string
		if err := rows.Scan(&s.SessionID, &s.UserAgent, &s.IPAddress, &tokenHash, &s.CreatedAt, &s.ExpiresAt); err != nil {
			return nil, err
		}
		s.IsCurrentSession = req.CurrentTokenHash != "" && tokenHash == req.CurrentTokenHash
		sessions = append(sessions, s)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return &types.ResponseGetSessions{Sessions: sessions}, nil
}

func (c *Controller) DeleteSession(ctx context.Context, req *types.RequestDeleteSession) (*types.ResponseDeleteSession, error) {
	tx, err := c.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var ownerUser, ownerAdmin sql.NullString
	err = tx.QueryRowContext(ctx, `
        SELECT user_id::text, admin_id::text FROM refresh_tokens WHERE id=$1 FOR UPDATE`,
		req.SessionID).Scan(&ownerUser, &ownerAdmin)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrSessionNotFound
	}
	if err != nil {
		return nil, err
	}

	owns := (req.Actor.Role == types.RoleUser && ownerUser.Valid && ownerUser.String == req.Actor.Subject) ||
		(req.Actor.Role == types.RoleAdmin && ownerAdmin.Valid && ownerAdmin.String == req.Actor.Subject)
	if !owns {
		return nil, ErrForbiddenSession
	}

	_, err = tx.ExecContext(ctx, `
        UPDATE refresh_tokens SET is_revoked=TRUE, revoked_reason=$2
        WHERE id=$1 AND is_revoked=FALSE`, req.SessionID, refreshReasonLogout)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &types.ResponseDeleteSession{RevokedSessionID: req.SessionID}, nil
}

func nullableString(v sql.NullString) string {
	if !v.Valid {
		return ""
	}
	return v.String
}
