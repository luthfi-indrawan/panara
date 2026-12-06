package handler

import (
	"auth-service/config"
	"auth-service/controller"
	"auth-service/middleware"
	"auth-service/security"
	"auth-service/types"
	utility "auth-service/utility"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type Handler struct {
	controller controller.IController
	jwt        *security.JWT
	cfg        *config.Config
}

func New(ctrl controller.IController, jwtManager *security.JWT, cfg *config.Config) *Handler {
	return &Handler{controller: ctrl, jwt: jwtManager, cfg: cfg}
}
func (h *Handler) AuthMiddleware() gin.HandlerFunc { return middleware.RequireAuth(h.jwt) }

func (h *Handler) UserOAuthHandler(c *gin.Context) {
	var req types.RequestUserOAuth
	if err := c.ShouldBindJSON(&req); err != nil {
		utility.ValidationFail(c, "Request body tidak valid", []utility.FieldError{{Field: "id_token", Reason: "id_token wajib diisi"}})
		return
	}
	res, err := h.controller.UserOAuth(c.Request.Context(), &req, c.GetHeader("User-Agent"), clientIP(c))
	if err != nil {
		h.writeError(c, err)
		return
	}
	h.setRefreshCookie(c, res.RefreshToken)
	res.RefreshToken = ""
	utility.Success(c, http.StatusOK, "AUTH_LOGIN_SUCCESS", "Autentikasi warga berhasil", res)
}

func (h *Handler) AdminLoginHandler(c *gin.Context) {
	var req types.RequestAdminLogin
	if err := c.ShouldBindJSON(&req); err != nil {
		utility.ValidationFail(c, "Email dan password wajib diisi", []utility.FieldError{{Field: "email", Reason: "email wajib berupa alamat email valid"}, {Field: "password", Reason: "password wajib diisi"}})
		return
	}
	res, err := h.controller.AdminLogin(c.Request.Context(), &req, c.GetHeader("User-Agent"), clientIP(c))
	if err != nil {
		h.writeError(c, err)
		return
	}
	h.setRefreshCookie(c, res.RefreshToken)
	res.RefreshToken = ""
	utility.Success(c, http.StatusOK, "ADMIN_LOGIN_SUCCESS", "Autentikasi Admin instansi berhasil", res)
}

func (h *Handler) RefreshHandler(c *gin.Context) {
	raw, err := c.Cookie(types.RefreshCookieName)
	if err != nil || raw == "" {
		h.clearRefreshCookie(c)
		utility.Fail(c, http.StatusUnauthorized, "MISSING_REFRESH_TOKEN", "Refresh token tidak ditemukan")
		return
	}
	req := &types.RequestRefresh{RefreshToken: raw}
	res, err := h.controller.Refresh(c.Request.Context(), req, c.GetHeader("User-Agent"), clientIP(c))
	if err != nil {
		if app, ok := asAppError(err); ok && app.Code == "TOKEN_REUSE_DETECTED" {
			h.clearRefreshCookie(c)
		}
		h.writeError(c, err)
		return
	}
	h.setRefreshCookie(c, res.RefreshToken)
	res.RefreshToken = ""
	utility.Success(c, http.StatusOK, "TOKEN_REFRESHED", "Sesi berhasil diperbarui", res)
}

func (h *Handler) LogoutHandler(c *gin.Context) {
	raw, _ := c.Cookie(types.RefreshCookieName)
	claims := h.claims(c)
	req := &types.RequestLogout{Actor: actorFromClaims(claims)}
	_, err := h.controller.Logout(c.Request.Context(), req, raw)
	h.clearRefreshCookie(c)
	if err != nil {
		h.writeError(c, err)
		return
	}
	utility.Success[any](c, http.StatusOK, "LOGOUT_SUCCESS", "Berhasil keluar dan mencabut sesi aktif", nil)
}

func (h *Handler) GetSessionsHandler(c *gin.Context) {
	claims := h.claims(c)
	currentHash := ""
	if raw, err := c.Cookie(types.RefreshCookieName); err == nil && raw != "" {
		currentHash = security.HashRefreshToken(raw)
	}
	req := &types.RequestGetSessions{Actor: actorFromClaims(claims), CurrentTokenHash: currentHash}
	res, err := h.controller.GetSessions(c.Request.Context(), req)
	if err != nil {
		h.writeError(c, err)
		return
	}
	utility.Success(c, http.StatusOK, "SESSIONS_RETRIEVED", "Daftar sesi aktif berhasil diambil", res.Sessions)
}

func (h *Handler) DeleteSessionHandler(c *gin.Context) {
	id, err := uuid.Parse(c.Param("session_id"))
	if err != nil {
		utility.Fail(c, http.StatusBadRequest, "INVALID_SESSION_ID", "Format session_id harus UUID yang valid")
		return
	}
	req := &types.RequestDeleteSession{Actor: actorFromClaims(h.claims(c)), SessionID: id}
	res, err := h.controller.DeleteSession(c.Request.Context(), req)
	if err != nil {
		h.writeError(c, err)
		return
	}
	utility.Success(c, http.StatusOK, "SESSION_REVOKED", "Sesi perangkat target berhasil dicabut", res)
}

func (h *Handler) setRefreshCookie(c *gin.Context, token string) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: types.RefreshCookieName, Value: token, Path: types.RefreshCookiePath,
		HttpOnly: true, Secure: h.cfg.CookieSecure, SameSite: http.SameSiteStrictMode,
		MaxAge: int(types.RefreshTokenTTL.Seconds()), Expires: time.Now().Add(types.RefreshTokenTTL),
	})
}
func (h *Handler) clearRefreshCookie(c *gin.Context) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: types.RefreshCookieName, Value: "", Path: types.RefreshCookiePath,
		HttpOnly: true, Secure: h.cfg.CookieSecure, SameSite: http.SameSiteStrictMode,
		MaxAge: -1, Expires: time.Unix(1, 0),
	})
}
func (h *Handler) writeError(c *gin.Context, err error) {
	if app, ok := asAppError(err); ok {
		utility.Fail(c, app.Status, app.Code, app.Message)
		return
	}
	// Keep internal database/provider errors out of public responses.
	utility.Fail(c, http.StatusInternalServerError, "INTERNAL_SERVER_ERROR", "Terjadi kesalahan internal")
}
func asAppError(err error) (*controller.AppError, bool) {
	var app *controller.AppError
	ok := errors.As(err, &app)
	return app, ok
}
func (h *Handler) claims(c *gin.Context) *security.Claims {
	value, _ := c.Get(middleware.ClaimsContextKey)
	claims, _ := value.(*security.Claims)
	return claims
}
func actorFromClaims(claims *security.Claims) types.Actor {
	if claims == nil {
		return types.Actor{}
	}
	return types.Actor{Subject: claims.Subject, Role: types.RoleType(claims.Role), RegionCode: claims.RegionCode}
}
func clientIP(c *gin.Context) string {
	ip := strings.TrimSpace(c.ClientIP())
	return ip
}
