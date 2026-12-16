package controller

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/panara/backend/internal/config"
	"github.com/panara/backend/internal/middleware"
	"github.com/panara/backend/internal/security"
	"github.com/panara/backend/internal/storage"
)

type AppError struct {
	Status          int
	Message, Detail string
}

func (e *AppError) Error() string { return e.Detail }
func fail(status int, message, detail string) error {
	return &AppError{Status: status, Message: message, Detail: detail}
}

type Upload struct {
	Name, ContentType string
	Data              []byte
}
type Input struct {
	Body          map[string]any
	Query         url.Values
	Params        map[string]string
	Claims        *security.Claims
	Cookie        string
	IP, UserAgent string
	Upload        *Upload
}
type Result struct {
	Status      int
	Message     string
	Data        any
	Cookie      string
	ClearCookie bool
}

type Controllers struct {
	DB             *pgxpool.Pool
	Storage        *storage.Client
	JWT            *security.JWTManager
	Config         *config.Config
	Revoked        *security.RevocationStore
	Limiter        *middleware.Limiter
	oidcVerifier   *oidc.IDTokenVerifier
	oidcOnce       sync.Once
	oidcErr        error
	aiSummaryCache sync.Map
}

func NewControllers(db *pgxpool.Pool, store *storage.Client, jwt *security.JWTManager, cfg *config.Config) *Controllers {
	return &Controllers{DB: db, Storage: store, JWT: jwt, Config: cfg, Revoked: security.NewRevocationStore(), Limiter: middleware.NewLimiter()}
}

func (s *Controllers) Execute(ctx context.Context, op string, in Input) (Result, error) {
	switch op {
	case "auth.user_oauth":
		return s.userOAuth(ctx, in)
	case "auth.admin_login":
		return s.adminLogin(ctx, in)
	case "auth.refresh":
		return s.refresh(ctx, in)
	case "auth.logout":
		return s.logout(ctx, in)
	case "auth.sessions":
		return s.sessions(ctx, in)
	case "auth.revoke_session":
		return s.revokeSession(ctx, in)
	case "users.me":
		return s.getMe(ctx, in)
	case "users.update_me":
		return s.updateMe(ctx, in)
	case "admins.me":
		return s.getAdminMe(ctx, in)
	case "admins.list":
		return s.listAdmins(ctx, in)
	case "admins.create":
		return s.createAdmin(ctx, in)
	case "admins.status":
		return s.updateAdminStatus(ctx, in)
	case "regions.list":
		return s.listRegions(ctx, in)
	case "regions.tree":
		return s.regionTree(ctx, in)
	case "regions.detail":
		return s.regionDetail(ctx, in)
	case "regions.ikk":
		return s.updateIKK(ctx, in)
	case "budgets.macro":
		return s.macroSummary(ctx, in)
	case "budgets.sankey":
		return s.sankey(ctx, in)
	case "budgets.list":
		return s.listBudgets(ctx, in)
	case "budgets.upsert":
		return s.upsertBudget(ctx, in)
	case "budgets.update":
		return s.updateBudget(ctx, in)
	case "budgets.refresh":
		return s.refreshBudgetView(ctx, in)
	case "receipts.public_list":
		return s.listReceipts(ctx, in, false)
	case "receipts.detail":
		return s.receiptDetail(ctx, in)
	case "receipts.anomalies":
		return s.anomalies(ctx, in)
	case "receipts.admin_list":
		return s.listReceipts(ctx, in, true)
	case "receipts.create":
		return s.createReceipt(ctx, in)
	case "receipts.update":
		return s.updateReceipt(ctx, in)
	case "receipts.publish":
		return s.publishReceipts(ctx, in)
	case "receipts.archive":
		return s.archiveReceipt(ctx, in)
	case "ingestion.upload":
		return s.uploadIngestion(ctx, in)
	case "ingestion.list":
		return s.listIngestion(ctx, in)
	case "ingestion.detail":
		return s.ingestionDetail(ctx, in)
	case "ingestion.status":
		return s.updateIngestionStatus(ctx, in)
	case "ingestion.sync":
		return s.syncIngestionData(ctx, in)
	case "news.public_list":
		return s.listNews(ctx, in, false)
	case "news.detail":
		return s.newsDetail(ctx, in)
	case "news.admin_list":
		return s.listNews(ctx, in, true)
	case "news.create":
		return s.createNews(ctx, in)
	case "news.update":
		return s.updateNews(ctx, in)
	case "feedback.receipt_list":
		return s.listFeedback(ctx, in, true)
	case "feedback.news_list":
		return s.listFeedback(ctx, in, false)
	case "feedback.create":
		return s.createFeedback(ctx, in)
	case "feedback.upvote":
		return s.toggleUpvote(ctx, in)
	case "feedback.moderate":
		return s.moderateFeedback(ctx, in)
	case "clarification.create":
		return s.createClarification(ctx, in)
	case "clarification.update":
		return s.updateClarification(ctx, in)
	case "audit.create":
		return s.createAudit(ctx, in)
	case "audit.list":
		return s.listAudit(ctx, in)
	case "audit.entity":
		return s.entityAudit(ctx, in)
	case "ai.forensic_check_publish":
		return s.forensicCheckAndPublishNews(ctx, in)
	case "ai.receipt_summary":
		return s.getReceiptLaymanSummary(ctx, in)
	default:
		return Result{}, fail(http.StatusNotImplemented, "Operasi belum tersedia", "NOT_IMPLEMENTED: Operasi ini tidak termasuk implementasi Fase 1")
	}
}

func (s *Controllers) Security() *security.RevocationStore { return s.Revoked }

func (s *Controllers) audit(ctx context.Context, in Input, action, entityType string, entityID uuid.UUID, diff any) error {
	if in.Claims == nil || in.Claims.Role != "ADMIN" {
		return nil
	}
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return fail(401, "Token tidak valid", "INVALID_SUBJECT: Klaim sub harus berupa UUID")
	}
	payload, _ := json.Marshal(diff)
	var ipVal any
	if strings.TrimSpace(in.IP) != "" {
		ipVal = strings.TrimSpace(in.IP)
	}
	_, err = s.DB.Exec(ctx, `INSERT INTO audit_logs(admin_id,region_code,action,entity_type,entity_id,diff_payload,ip_address,user_agent) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
		adminID, deref(in.Claims.RegionCode), action, entityType, entityID, payload, ipVal, in.UserAgent)
	return err
}
func deref(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}
func str(m map[string]any, k string) string { v, _ := m[k].(string); return strings.TrimSpace(v) }
func boolVal(m map[string]any, k string, def bool) bool {
	v, ok := m[k].(bool)
	if !ok {
		return def
	}
	return v
}
func intVal(m map[string]any, k string, def int) int {
	switch v := m[k].(type) {
	case float64:
		return int(v)
	case json.Number:
		n, e := v.Int64()
		if e == nil {
			return int(n)
		}
	case int:
		return v
	case string:
		n, e := strconv.Atoi(v)
		if e == nil {
			return n
		}
	}
	return def
}
func money(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case json.Number:
		return x.String()
	case float64:
		return strconv.FormatFloat(x, 'f', 2, 64)
	case int:
		return strconv.Itoa(x)
	}
	return "0.00"
}
func parseUUID(v string) (uuid.UUID, error) {
	id, e := uuid.Parse(v)
	if e != nil {
		return uuid.Nil, fail(422, "Parameter tidak valid", "VALIDATION_ERROR: Parameter harus berupa UUID yang valid")
	}
	return id, nil
}
func pagination(q url.Values) (int, int, int) {
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	return page, limit, (page - 1) * limit
}
func validCycle(v string) bool { return v == "MURNI" || v == "PERUBAHAN" }
func adminScope(in Input, region string) error {
	if in.Claims == nil || in.Claims.Role != "ADMIN" || in.Claims.RegionCode == nil {
		return fail(403, "Akses ditolak", "FORBIDDEN: Admin tidak memiliki klaim yurisdiksi")
	}
	own := *in.Claims.RegionCode
	if own == "00" || own == region || strings.HasPrefix(region, own+".") {
		return nil
	}
	return fail(403, "Akses yurisdiksi ditolak", "JURISDICTION_FORBIDDEN: Target berada di luar yurisdiksi Admin")
}
func inRegionScope(own, target string) bool {
	return own == "00" || own == target || strings.HasPrefix(target, own+".")
}
func (s *Controllers) requireUser(in Input) error {
	if in.Claims == nil || in.Claims.Role != "USER" {
		return fail(403, "Akses ditolak", "FORBIDDEN: Endpoint hanya untuk warga")
	}
	return nil
}
func (s *Controllers) requireAdmin(in Input) error {
	if in.Claims == nil || in.Claims.Role != "ADMIN" {
		return fail(403, "Akses ditolak", "FORBIDDEN: Endpoint hanya untuk Admin")
	}
	return nil
}
func (s *Controllers) issueSession(ctx context.Context, ownerID uuid.UUID, role, region string, in Input) (map[string]any, string, error) {
	raw := make([]byte, 32)
	if _, e := rand.Read(raw); e != nil {
		return nil, "", e
	}
	rawToken := base64.RawURLEncoding.EncodeToString(raw)
	hash := sha256.Sum256([]byte(rawToken))
	family := uuid.New()
	var userID, adminID any
	if role == "USER" {
		userID = ownerID
	} else {
		adminID = ownerID
	}
	_, err := s.DB.Exec(ctx, `INSERT INTO refresh_tokens(family_id,user_id,admin_id,token_hash,user_agent,ip_address,expires_at) VALUES($1,$2,$3,$4,$5,$6,NOW()+($7::int * INTERVAL '1 hour'))`,
		family, userID, adminID, hex.EncodeToString(hash[:]), in.UserAgent, in.IP, int(s.Config.RefreshTokenTTL.Hours()))
	if err != nil {
		return nil, "", err
	}
	var regionPtr *string
	if role == "ADMIN" {
		regionPtr = &region
	}
	access, ttl, _, err := s.JWT.Issue(ownerID.String(), role, regionPtr)
	if err != nil {
		return nil, "", err
	}
	return map[string]any{"access_token": access, "token_type": "Bearer", "expires_in": ttl, "actor_type": role}, rawToken, nil
}

// dbQueryRower memungkinkan fungsi dijalankan baik di dalam transaksi (pgx.Tx) maupun pool (s.DB)
type dbQueryRower interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

type priceCheckResult struct {
	BenchmarkPrice   *string // nil jika sampel pembanding < 3 atau tanpa kbki_code
	DeviationPct     *string // nil jika belum ada benchmark
	FlagStatus       string  // "NORMAL" atau "HIGH_DEVIATION"
	PriceCheckStatus string  // "EVALUATED", "INSUFFICIENT_BENCHMARK_DATA", atau "SKIPPED_NO_KBKI"
	SampleCount      int
}

// evaluatePriceRealityCheck menghitung harga patokan zona (Median Nasional x IKK wilayah)
// dan persentase deviasi berdasarkan item PUBLISHED dengan kbki_code yang sama.
func (s *Controllers) evaluatePriceRealityCheck(
	ctx context.Context,
	q dbQueryRower,
	regionCode string,
	kbkiCode string,
	unitPrice any,
) (priceCheckResult, error) {
	kbki := strings.TrimSpace(kbkiCode)
	if kbki == "" {
		return priceCheckResult{
			FlagStatus:       "NORMAL",
			PriceCheckStatus: "SKIPPED_NO_KBKI",
		}, nil
	}

	var benchPtr, devPtr *string
	var flagStatus, checkStatus string
	var sampleCount int

	err := q.QueryRow(ctx, `
		WITH region_ikk AS (
			SELECT COALESCE(
				(SELECT ikk_index FROM regions WHERE region_code = $1),
				1.0000
			)::numeric AS ikk
		),
		stats AS (
			SELECT
				COUNT(*)::int AS sample_count,
				PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ri.unit_price)::numeric AS median_price
			FROM receipt_items ri
			JOIN receipts r ON ri.receipt_id = r.id
			WHERE r.status = 'PUBLISHED'
			  AND ri.kbki_code = $2
		),
		bench AS (
			SELECT
				s.sample_count,
				CASE
					WHEN s.sample_count >= 3 AND s.median_price > 0
						THEN ROUND(s.median_price * rk.ikk, 2)
					ELSE NULL
				END AS benchmark_price
			FROM stats s
			CROSS JOIN region_ikk rk
		)
		SELECT
			b.sample_count,
			b.benchmark_price::text,
			CASE
				WHEN b.benchmark_price IS NOT NULL
					THEN ROUND((($3::numeric - b.benchmark_price) / b.benchmark_price) * 100, 2)::text
				ELSE NULL
			END AS deviation_pct,
			CASE
				WHEN b.benchmark_price IS NOT NULL
				     AND ROUND((($3::numeric - b.benchmark_price) / b.benchmark_price) * 100, 2) > 25.00
					THEN 'HIGH_DEVIATION'
				ELSE 'NORMAL'
			END AS flag_status,
			CASE
				WHEN b.benchmark_price IS NOT NULL THEN 'EVALUATED'
				ELSE 'INSUFFICIENT_BENCHMARK_DATA'
			END AS price_check_status
		FROM bench b`,
		regionCode, kbki, unitPrice,
	).Scan(&sampleCount, &benchPtr, &devPtr, &flagStatus, &checkStatus)
	if err != nil {
		return priceCheckResult{}, err
	}

	return priceCheckResult{
		BenchmarkPrice:   benchPtr,
		DeviationPct:     devPtr,
		FlagStatus:       flagStatus,
		PriceCheckStatus: checkStatus,
		SampleCount:      sampleCount,
	}, nil
}