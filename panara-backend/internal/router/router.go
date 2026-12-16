package router

import (
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/panara/backend/internal/controller"
	"github.com/panara/backend/internal/handler"
	"github.com/panara/backend/internal/middleware"
	"github.com/panara/backend/internal/security"
)

func New(h *handler.Handler, jwtManager *security.JWTManager, c *controller.Controllers) *gin.Engine {
	r := gin.New()
	r.Use(gin.Recovery(), gin.Logger(), cors(h.Config.CORSAllowedOrigins))
	r.GET("/health", func(ctx *gin.Context) { ctx.JSON(200, gin.H{"status": "ok", "service": "panara-api"}) })
	auth := middleware.Authenticate(jwtManager, c.Security(), c.DB)
	user := func() gin.HandlerFunc { return middleware.RequireRole("USER") }
	admin := func() gin.HandlerFunc { return middleware.RequireRole("ADMIN") }
	optional := middleware.OptionalClaims(jwtManager, c.Security())
	internal := middleware.InternalToken(h.Config.InternalServiceToken)
	internalOrAdmin := middleware.InternalOrAdmin(h.Config.InternalServiceToken, jwtManager, c.Security(), c.DB)

	v1 := r.Group("/api/v1")
	{
		a := v1.Group("/auth")
		a.POST("/user/oauth", h.Execute("auth.user_oauth"))
		a.POST("/admin/login", h.Execute("auth.admin_login"))
		a.POST("/refresh", h.Execute("auth.refresh"))
		a.POST("/logout", auth, h.Execute("auth.logout"))
		a.GET("/sessions", auth, h.Execute("auth.sessions"))
		a.DELETE("/sessions/:session_id", auth, h.Execute("auth.revoke_session"))

		v1.GET("/users/me", auth, user(), h.Execute("users.me"))
		v1.PATCH("/users/me", auth, user(), h.Execute("users.update_me"))
		v1.GET("/admins/me", auth, admin(), h.Execute("admins.me"))
		v1.GET("/admins", auth, admin(), h.Execute("admins.list"))
		v1.POST("/admins", auth, admin(), h.Execute("admins.create"))
		v1.PATCH("/admins/:id/status", auth, admin(), h.Execute("admins.status"))

		v1.GET("/regions", h.Execute("regions.list"))
		v1.GET("/regions/tree", h.Execute("regions.tree"))
		v1.GET("/regions/:region_code", h.Execute("regions.detail"))
		v1.PATCH("/regions/:region_code/ikk", auth, admin(), h.Execute("regions.ikk"))

		v1.GET("/budgets/macro-summary", h.Execute("budgets.macro"))
		v1.GET("/budgets/sankey", h.Execute("budgets.sankey"))
		v1.GET("/budgets", h.Execute("budgets.list"))
		v1.POST("/budgets", auth, admin(), h.Execute("budgets.upsert"))
		v1.PUT("/budgets/:id", auth, admin(), h.Execute("budgets.update"))

		v1.GET("/receipts", h.Execute("receipts.public_list"))
		v1.GET("/receipts/anomalies", h.Execute("receipts.anomalies"))
		v1.GET("/receipts/:id", h.Execute("receipts.detail"))
		v1.GET("/admin/receipts", auth, admin(), h.Execute("receipts.admin_list"))
		v1.POST("/admin/receipts", auth, admin(), h.Execute("receipts.create"))
		v1.PUT("/admin/receipts/:id", auth, admin(), h.Execute("receipts.update"))
		v1.POST("/admin/receipts/publish", auth, admin(), h.Execute("receipts.publish"))
		v1.DELETE("/admin/receipts/:id", auth, admin(), h.Execute("receipts.archive"))

		v1.POST("/admin/ingestion/upload", auth, admin(), h.Execute("ingestion.upload"))
		v1.GET("/admin/ingestion/jobs", auth, admin(), h.Execute("ingestion.list"))
		v1.GET("/admin/ingestion/jobs/:id", auth, admin(), h.Execute("ingestion.detail"))
		v1.PATCH("/admin/ingestion/jobs/:id/status", auth, admin(), h.Execute("ingestion.status"))

		v1.GET("/news", h.Execute("news.public_list"))
		v1.GET("/news/:slug", h.Execute("news.detail"))
		v1.GET("/admin/news", auth, admin(), h.Execute("news.admin_list"))
		v1.POST("/admin/news", auth, admin(), h.Execute("news.create"))
		v1.PUT("/admin/news/:id", auth, admin(), h.Execute("news.update"))

		v1.GET("/receipts/:id/feedbacks", optional, h.Execute("feedback.receipt_list"))
		v1.GET("/news/:slug/feedbacks", optional, h.Execute("feedback.news_list"))
		v1.POST("/feedbacks", auth, user(), h.Execute("feedback.create"))
		v1.POST("/feedbacks/:id/upvote", auth, user(), h.Execute("feedback.upvote"))
		v1.PATCH("/admin/feedbacks/:id/moderation", auth, admin(), h.Execute("feedback.moderate"))
		v1.POST("/admin/receipts/:id/clarifications", auth, admin(), h.Execute("clarification.create"))
		v1.PUT("/admin/clarifications/:id", auth, admin(), h.Execute("clarification.update"))

		v1.GET("/admin/audit-logs", auth, admin(), h.Execute("audit.list"))
		v1.GET("/audit-logs/entities/:entity_id", h.Execute("audit.entity"))

		v1.GET("/ai/receipts/:id/summary", h.Execute("ai.receipt_summary"))
	}
	internalV1 := r.Group("/internal/v1")
	internalV1.POST("/audit-logs", internal, h.Execute("audit.create"))
	internalV1.POST("/budgets/refresh", internalOrAdmin, h.Execute("budgets.refresh"))
	internalV1.POST("/ingestion/sync-data", internal, h.Execute("ingestion.sync"))
	internalV1.POST("/ai/forensic/check-and-publish-news", internal, h.Execute("ai.forensic_check_publish"))
	return r
}

func cors(allowedOrigins string) gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if origin != "" {
			for _, allowed := range strings.Split(allowedOrigins, ",") {
				if strings.TrimSpace(allowed) == origin {
					c.Header("Access-Control-Allow-Origin", origin)
					c.Header("Vary", "Origin")
					c.Header("Access-Control-Allow-Credentials", "true")
					break
				}
			}
		}
		c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Internal-Service-Token")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		if c.Request.Method == "OPTIONS" {
			c.AbortWithStatus(204)
			return
		}
		c.Next()
	}
}