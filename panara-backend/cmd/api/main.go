package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/panara/backend/internal/config"
	"github.com/panara/backend/internal/controller"
	"github.com/panara/backend/internal/database"
	"github.com/panara/backend/internal/handler"
	"github.com/panara/backend/internal/router"
	"github.com/panara/backend/internal/security"
	"github.com/panara/backend/internal/storage"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	if cfg.AppEnv == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	ctx := context.Background()
	db, err := database.NewPool(ctx, cfg)
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer db.Close()

	jwtManager, err := security.NewJWTManager(cfg)
	if err != nil {
		log.Fatalf("initialize JWT manager: %v", err)
	}

	store := storage.NewSupabaseStorage(cfg)
	controllers := controller.NewControllers(db, store, jwtManager, cfg)
	h := handler.New(controllers, cfg)
	engine := router.New(h, jwtManager, controllers)

	port := os.Getenv("PORT")
	if port == "" {
		port = cfg.AppPort
	}

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           engine,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		log.Printf("PANARA API listening on :%s", port)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("HTTP server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown failed: %v", err)
	}
}