package controller

import "net/http"

type AppError struct {
	Status  int
	Code    string
	Message string
}

func (e *AppError) Error() string { return e.Message }
func appError(status int, code, message string) error {
	return &AppError{Status: status, Code: code, Message: message}
}

var (
	ErrInvalidOAuth       = appError(http.StatusUnauthorized, "INVALID_OAUTH_TOKEN", "Token Google OAuth tidak valid atau telah kedaluwarsa")
	ErrBanned             = appError(http.StatusForbidden, "ACCOUNT_BANNED", "Akun Anda dinonaktifkan karena melanggar kebijakan komunitas")
	ErrInvalidCredentials = appError(http.StatusUnauthorized, "INVALID_CREDENTIALS", "Email dinas atau kata sandi tidak sesuai")
	ErrAdminInactive      = appError(http.StatusForbidden, "ADMIN_INACTIVE", "Akun Admin ini telah dinonaktifkan oleh administrator tingkat atas")
	ErrMissingRefresh     = appError(http.StatusUnauthorized, "MISSING_REFRESH_TOKEN", "Refresh token tidak ditemukan")
	ErrInvalidRefresh     = appError(http.StatusUnauthorized, "INVALID_REFRESH_TOKEN", "Refresh token tidak valid")
	ErrReuse              = appError(http.StatusUnauthorized, "TOKEN_REUSE_DETECTED", "Anomali keamanan terdeteksi: token sesi telah digunakan sebelumnya. Seluruh sesi terkait telah dicabut")
	ErrRefreshExpired     = appError(http.StatusUnauthorized, "REFRESH_TOKEN_EXPIRED", "Refresh token telah kedaluwarsa")
	ErrUnauthorized       = appError(http.StatusUnauthorized, "UNAUTHORIZED", "Token akses tidak valid atau sesi telah berakhir")
	ErrSessionNotFound    = appError(http.StatusNotFound, "SESSION_NOT_FOUND", "Sesi dengan ID tersebut tidak ditemukan")
	ErrForbiddenSession   = appError(http.StatusForbidden, "FORBIDDEN_SESSION_ACCESS", "Anda tidak memiliki hak akses untuk mencabut sesi ini")
	ErrUserBanned         = appError(http.StatusForbidden, "ACCOUNT_BANNED", "Akun warga telah dinonaktifkan")
)
