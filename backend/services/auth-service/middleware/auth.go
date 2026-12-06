package middleware

import (
	"auth-service/security"
	utilities "auth-service/utility"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

const ClaimsContextKey = "auth_claims"

func RequireAuth(jwtManager *security.JWT) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := strings.TrimSpace(c.GetHeader("Authorization"))
		parts := strings.SplitN(header, " ", 2)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
			utilities.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Token akses tidak valid atau sesi telah berakhir")
			c.Abort()
			return
		}
		claims, err := jwtManager.Parse(strings.TrimSpace(parts[1]))
		if err != nil {
			utilities.Fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Token akses tidak valid atau sesi telah berakhir")
			c.Abort()
			return
		}
		c.Set(ClaimsContextKey, claims)
		c.Next()
	}
}
