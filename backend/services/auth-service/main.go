package main

import (
	"auth-service/config"
	"auth-service/controller"
	"auth-service/database"
	"auth-service/handler"
	"auth-service/router"
	"auth-service/security"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

func main() {
	hash, _ := security.HashArgon2id("admin123")
	fmt.Printf("password: %s", hash)

	if err := godotenv.Load(); err != nil {
		log.Printf("godotenv.Load() failed: %v; using system environment", err)
	}
	cfg, err := config.Load()
	if err != nil {
		log.Fatal("Configuration error: ", err)
	}

	jwtManager, err := security.NewJWT(cfg.JWTPrivateKeyPath, cfg.JWTPublicKeyPath, cfg.JWTIssuer, cfg.JWTAccessTTL)
	if err != nil {
		log.Fatal("JWT initialization failed: ", err)
	}

	db, err := database.NewPostgres(cfg)
	if err != nil {
		log.Fatal("Database initialization failed: ", err)
	}
	defer db.Close()

	if cfg.AppEnv == "prod" {
		gin.SetMode(gin.ReleaseMode)
	} else {
		gin.SetMode(gin.DebugMode)
	}
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())

	ctrl := controller.New(db, jwtManager, cfg.GoogleClientID)
	h := handler.New(ctrl, jwtManager, cfg)
	router.New(r.Group("/api/v1"), h)

	server := &http.Server{
		Addr: ":" + cfg.AppPort, Handler: r, ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
	}
	go func() {
		log.Printf("HTTP server listening on :%s", cfg.AppPort)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("HTTP server failed: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)
	<-quit
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		log.Printf("Graceful shutdown failed: %v", err)
		if closeErr := server.Close(); closeErr != nil {
			log.Printf("Force close failed: %v", closeErr)
		}
	}
	log.Println("Server stopped")
}
