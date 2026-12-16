package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/panara/backend/internal/config"
	"github.com/panara/backend/internal/controller"
	"github.com/panara/backend/internal/middleware"
	"github.com/panara/backend/internal/response"
)

type Handler struct {
	C      *controller.Controllers
	Config *config.Config
}

func New(c *controller.Controllers, cfg *config.Config) *Handler { return &Handler{C: c, Config: cfg} }

func (h *Handler) Execute(op string) gin.HandlerFunc {
	return func(c *gin.Context) {
		in := controller.Input{Body: map[string]any{}, Query: c.Request.URL.Query(), Params: map[string]string{}, IP: middleware.ClientIP(c), UserAgent: c.GetHeader("User-Agent")}
		if claims, ok := middleware.GetClaims(c); ok {
			in.Claims = claims
		}
		for _, p := range c.Params {
			in.Params[p.Key] = p.Value
		}
		if cookie, err := c.Cookie("panara_refresh_token"); err == nil {
			in.Cookie = cookie
		}
		media := c.GetHeader("Content-Type")
		if strings.HasPrefix(media, "multipart/form-data") {
			max := int64(50 << 20)
			if strings.Contains(op, "clarification") {
				max = 20 << 20
			}
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, max)
			if err := c.Request.ParseMultipartForm(max); err != nil {
				response.Error(c, 413, "Unggahan berkas ditolak", "FILE_TOO_LARGE: Ukuran berkas melebihi batas maksimal")
				return
			}
			if c.Request.MultipartForm != nil {
				defer c.Request.MultipartForm.RemoveAll()
			}
			for k, vs := range c.Request.PostForm {
				if len(vs) > 0 {
					in.Body[k] = vs[0]
				}
			}
			if op == "ingestion.upload" || op == "clarification.create" || op == "clarification.update" {
				file, header, err := c.Request.FormFile("file")
				if op != "ingestion.upload" {
					file, header, err = c.Request.FormFile("attachment")
				}
				if err == nil {
					defer file.Close()
					data, e := io.ReadAll(file)
					if e != nil {
						response.Error(c, 400, "Gagal membaca berkas", "INVALID_FILE")
						return
					}
					in.Upload = &controller.Upload{Name: header.Filename, ContentType: header.Header.Get("Content-Type"), Data: data}
				}
			}
		} else if c.Request.Method != "GET" && c.Request.ContentLength != 0 {
			decoder := json.NewDecoder(c.Request.Body)
			decoder.UseNumber()
			if err := decoder.Decode(&in.Body); err != nil && !errors.Is(err, io.EOF) {
				response.Error(c, 400, "Format JSON tidak valid", "INVALID_JSON: Request body harus berupa JSON yang valid")
				return
			}
		}
		if message, detail := validateRequest(op, in); message != "" {
			response.Error(c, http.StatusUnprocessableEntity, message, detail)
			return
		}
		result, err := h.C.Execute(c.Request.Context(), op, in)
		if err != nil {
			var appErr *controller.AppError
			if errors.As(err, &appErr) {
				if result.ClearCookie {
					middleware.ClearRefreshCookie(c, h.Config.CookieSecure)
				}
				response.Error(c, appErr.Status, appErr.Message, appErr.Detail)
				return
			}
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "23505":
					response.Error(c, http.StatusConflict, "Data sudah terdaftar", "CONFLICT: Data melanggar constraint unik")
				case "23503":
					response.Error(c, http.StatusUnprocessableEntity, "Relasi data tidak valid", "VALIDATION_ERROR: Referensi data tidak ditemukan atau tidak dapat dihapus")
				case "23514", "22P02":
					response.Error(c, http.StatusUnprocessableEntity, "Data tidak memenuhi constraint", "VALIDATION_ERROR: Nilai tidak sesuai skema database")
				case "42501":
					response.Error(c, http.StatusForbidden, "Akses ditolak", "FORBIDDEN: Operasi melanggar aturan keamanan database")
				default:
					response.Error(c, http.StatusInternalServerError, "Terjadi kesalahan pada database", "DATABASE_ERROR: Operasi tidak dapat diselesaikan")
				}
				return
			}
			response.Error(c, http.StatusInternalServerError, "Terjadi kesalahan pada server", "INTERNAL_SERVER_ERROR: Operasi tidak dapat diselesaikan")
			return
		}
		if result.Cookie != "" {
			middleware.SetRefreshCookie(c, result.Cookie, h.Config.CookieSecure)
		}
		if result.ClearCookie {
			middleware.ClearRefreshCookie(c, h.Config.CookieSecure)
		}
		status := result.Status
		if status == 0 {
			status = http.StatusOK
		}
		response.Success(c, status, result.Message, result.Data)
	}
}

func BindIntQuery(c *gin.Context, key string, required bool, min, max int) bool {
	v := c.Query(key)
	if v == "" {
		return !required
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < min || n > max {
		response.Error(c, 422, "Parameter tidak valid", "VALIDATION_ERROR ("+key+"): Nilai harus berupa integer yang valid")
		return false
	}
	return true
}

func validateRequest(op string, in controller.Input) (string, string) {
	required := map[string][]string{
		"auth.user_oauth":      {"id_token"},
		"auth.admin_login":     {"email", "password"},
		"admins.create":        {"region_code", "email", "password", "full_name"},
		"regions.ikk":          {"ikk_index"},
		"budgets.upsert":       {"fiscal_year", "sector_code", "sector_name", "allocated_amount", "spent_amount"},
		"budgets.update":       {"sector_name", "allocated_amount", "spent_amount"},
		"receipts.create":      {"fiscal_year", "title", "vendor_name", "transaction_date", "items"},
		"ingestion.status":     {"status"},
		"news.create":          {"fiscal_year", "title", "summary", "content"},
		"feedback.create":      {"category", "content", "captcha_token"},
		"feedback.moderate":    {"status"},
		"clarification.create": {"statement"},
		"clarification.update": {"statement"},
		"audit.create":         {"admin_id", "region_code", "action", "entity_type", "entity_id", "diff_payload"},
		"ai.forensic_check_publish": {"receipt_id"},
	}
	for _, key := range required[op] {
		value, exists := in.Body[key]
		if !exists || value == nil || value == "" {
			return "Request tidak lengkap", "VALIDATION_ERROR (" + key + "): Field wajib harus diisi"
		}
	}
	switch op {
	case "users.update_me":
		if _, a := in.Body["full_name"]; !a {
			if _, b := in.Body["avatar_url"]; !b {
				return "Payload profil tidak valid", "VALIDATION_ERROR: full_name atau avatar_url wajib disertakan"
			}
		}
	case "feedback.create":
		receiptValue := in.Body["receipt_id"]
		newsValue := in.Body["news_id"]
		hasReceipt := receiptValue != nil && receiptValue != ""
		hasNews := newsValue != nil && newsValue != ""
		if hasReceipt == hasNews {
			return "Target feedback tidak valid", "VALIDATION_ERROR: Tepat satu dari receipt_id atau news_id wajib diisi"
		}
	case "receipts.create":
		items, ok := in.Body["items"].([]any)
		if !ok || len(items) == 0 {
			return "Rincian Nota Kas wajib diisi", "VALIDATION_ERROR (items): Minimal satu item wajib disertakan"
		}
	case "budgets.macro", "budgets.sankey":
		if in.Query.Get("fiscal_year") == "" {
			return "Parameter tahun anggaran wajib diisi", "VALIDATION_ERROR (fiscal_year)"
		}
	case "budgets.list":
		if in.Query.Get("region_code") == "" || in.Query.Get("fiscal_year") == "" {
			return "Parameter anggaran tidak lengkap", "VALIDATION_ERROR: region_code dan fiscal_year wajib diisi"
		}
	case "receipts.public_list":
		// All filters are optional by contract.
	case "news.detail":
		if in.Params["slug"] == "" {
			return "Slug berita wajib diisi", "VALIDATION_ERROR (slug)"
		}
	}
	return "", ""
}