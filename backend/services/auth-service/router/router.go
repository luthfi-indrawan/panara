package router

import (
	"auth-service/handler"

	"github.com/gin-gonic/gin"
)

func New(r *gin.RouterGroup, h *handler.Handler) {
	auth := r.Group("/auth")
	auth.POST("/user/oauth", h.UserOAuthHandler)
	auth.POST("/admin/login", h.AdminLoginHandler)
	auth.POST("/refresh", h.RefreshHandler)

	protected := auth.Group("")
	protected.Use(h.AuthMiddleware())
	protected.POST("/logout", h.LogoutHandler)
	protected.GET("/sessions", h.GetSessionsHandler)
	protected.DELETE("/sessions/:session_id", h.DeleteSessionHandler)
}
