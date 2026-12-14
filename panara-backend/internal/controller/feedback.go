package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Controllers) listFeedback(ctx context.Context, in Input, receipt bool) (Result, error) {
	target := in.Params["slug"]
	targetColumn := "news_id"
	if receipt {
		target = in.Params["id"]
		targetColumn = "receipt_id"
	}
	
	targetID, err := parseUUID(target)
	if err != nil {
		return Result{}, err
	}
	where := `WHERE f.` + targetColumn + `=$1 AND f.status='VISIBLE'`
	args := []any{targetID}
	if v := in.Query.Get("category"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND f.category=$%d`, len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM feedbacks f `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	sort := in.Query.Get("sort_by")
	if sort == "" {
		sort = "top"
	}
	order := "f.upvote_count DESC,f.created_at DESC"
	if sort == "newest" {
		order = "f.created_at DESC"
	} else if sort != "top" {
		return Result{}, fail(422, "Sort feedback tidak valid", "VALIDATION_ERROR (sort_by)")
	}
	args = append(args, limit, offset)
	rows, err := s.DB.Query(ctx, `SELECT f.id,f.category,f.content,f.upvote_count,f.created_at,u.id,u.full_name,u.avatar_url FROM feedbacks f JOIN users u ON u.id=f.user_id `+where+fmt.Sprintf(` ORDER BY %s LIMIT $%d OFFSET $%d`, order, len(args)-1, len(args)), args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	var viewer *uuid.UUID
	if in.Claims != nil && in.Claims.Role == "USER" {
		id, e := uuid.Parse(in.Claims.Subject)
		if e == nil {
			viewer = &id
		}
	}
	items := []map[string]any{}
	for rows.Next() {
		var id, userID uuid.UUID
		var category, content, name string
		var votes int
		var created time.Time
		var avatar *string
		if err := rows.Scan(&id, &category, &content, &votes, &created, &userID, &name, &avatar); err != nil {
			return Result{}, err
		}
		upvoted := false
		if viewer != nil {
			_ = s.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feedback_votes WHERE feedback_id=$1 AND user_id=$2)`, id, *viewer).Scan(&upvoted)
		}
		items = append(items, map[string]any{"id": id, "category": category, "content": content, "upvote_count": votes, "created_at": created, "user": map[string]any{"id": userID, "full_name": name, "avatar_url": avatar}, "has_upvoted": upvoted})
	}
	return Result{Status: 200, Message: "Daftar feedback berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}
func (s *Controllers) verifyCaptcha(ctx context.Context, token, ip string) error {
	if token == "" {
		return fail(422, "CAPTCHA wajib diselesaikan", "CAPTCHA_REQUIRED: captcha_token wajib diisi")
	}
	if s.Config.CaptchaVerifyURL == "" || s.Config.CaptchaSecret == "" {
		return fail(503, "Verifikasi CAPTCHA belum dikonfigurasi", "CAPTCHA_NOT_CONFIGURED: CAPTCHA_VERIFY_URL dan CAPTCHA_SECRET wajib dikonfigurasi")
	}
	form := url.Values{
		"secret":   {s.Config.CaptchaSecret},
		"response": {token},
		"remoteip": {ip},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.Config.CaptchaVerifyURL, strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := &http.Client{Timeout: 5 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		return fail(503, "Verifikasi CAPTCHA tidak tersedia", "CAPTCHA_PROVIDER_UNAVAILABLE")
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fail(503, "Verifikasi CAPTCHA tidak tersedia", "CAPTCHA_PROVIDER_UNAVAILABLE: Penyedia CAPTCHA mengembalikan status non-2xx")
	}
	var payload struct {
		Success bool `json:"success"`
	}
	if err := json.NewDecoder(res.Body).Decode(&payload); err != nil || !payload.Success {
		return fail(400, "CAPTCHA tidak valid", "INVALID_CAPTCHA: Token CAPTCHA ditolak penyedia verifikasi")
	}
	return nil
}

func (s *Controllers) createFeedback(ctx context.Context, in Input) (Result, error) {
	if err := s.requireUser(in); err != nil {
		return Result{}, err
	}
	if s.Config.FeedbackLimit <= 0 || s.Config.FeedbackWindow <= 0 {
		return Result{}, fail(503, "Kebijakan rate limit feedback belum dikonfigurasi", "RATE_LIMIT_NOT_CONFIGURED: Nilai batas dan jendela waktu feedback belum ditentukan dalam dokumen")
	}
	if !s.Limiter.Allow("feedback:"+in.Claims.Subject+":"+in.IP, s.Config.FeedbackLimit, time.Duration(s.Config.FeedbackWindow)*time.Second) {
		return Result{}, fail(429, "Terlalu banyak feedback", "RATE_LIMIT_EXCEEDED")
	}
	if err := s.verifyCaptcha(ctx, str(in.Body, "captcha_token"), in.IP); err != nil {
		return Result{}, err
	}
	receiptID, newsID := str(in.Body, "receipt_id"), str(in.Body, "news_id")
	if (receiptID == "") == (newsID == "") {
		return Result{}, fail(422, "Target feedback tidak valid", "VALIDATION_ERROR: Tepat satu dari receipt_id atau news_id wajib diisi")
	}
	category := str(in.Body, "category")
	if category != "APRESIASI" && category != "PERTANYAAN" && category != "LAPORKAN_KEJANGGALAN" {
		return Result{}, fail(422, "Kategori feedback tidak valid", "VALIDATION_ERROR (category)")
	}
	content := sanitizePlainText(str(in.Body, "content"))
	userID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT")
	}
	if len([]rune(content)) < 5 || len([]rune(content)) > 2000 {
		return Result{}, fail(422, "Isi feedback tidak valid", "VALIDATION_ERROR (content): Panjang harus 5..2000 karakter")
	}
	var id uuid.UUID
	var createdAt time.Time
	var receiptValue, newsValue any
	if receiptID != "" {
		rid, e := parseUUID(receiptID)
		if e != nil {
			return Result{}, e
		}
		var status string
		e = s.DB.QueryRow(ctx, `SELECT status FROM receipts WHERE id=$1`, rid).Scan(&status)
		if e == pgx.ErrNoRows || status != "PUBLISHED" {
			return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND")
		}
		receiptValue = rid
		e = s.DB.QueryRow(ctx, `INSERT INTO feedbacks(receipt_id,user_id,category,content) VALUES($1,$2,$3,$4) RETURNING id,created_at`, rid, userID, category, content).Scan(&id, &createdAt)
		if e != nil {
			return Result{}, e
		}
	} else {
		nid, e := parseUUID(newsID)
		if e != nil {
			return Result{}, e
		}
		var status string
		e = s.DB.QueryRow(ctx, `SELECT status FROM news WHERE id=$1`, nid).Scan(&status)
		if e == pgx.ErrNoRows || status != "PUBLISHED" {
			return Result{}, fail(404, "Berita tidak ditemukan", "NEWS_NOT_FOUND")
		}
		newsValue = nid
		e = s.DB.QueryRow(ctx, `INSERT INTO feedbacks(news_id,user_id,category,content) VALUES($1,$2,$3,$4) RETURNING id,created_at`, nid, userID, category, content).Scan(&id, &createdAt)
		if e != nil {
			return Result{}, e
		}
	}
	return Result{Status: 201, Message: "Masukan Anda berhasil dikirim dan dipublikasikan", Data: map[string]any{
		"id": id, "receipt_id": receiptValue, "news_id": newsValue, "category": category,
		"content": content, "upvote_count": 0, "has_upvoted": false, "status": "VISIBLE", "created_at": createdAt,
	}}, nil
}
func (s *Controllers) toggleUpvote(ctx context.Context, in Input) (Result, error) {
	if err := s.requireUser(in); err != nil {
		return Result{}, err
	}
	if !s.Limiter.Allow("upvote:"+in.Claims.Subject, s.Config.UpvoteLimit, time.Duration(s.Config.UpvoteWindow)*time.Second) {
		return Result{}, fail(429, "Terlalu banyak permintaan upvote", "RATE_LIMIT_EXCEEDED")
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	user, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, err
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)
	var status string
	err = tx.QueryRow(ctx, `SELECT status FROM feedbacks WHERE id=$1 FOR UPDATE`, id).Scan(&status)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Feedback tidak ditemukan", "FEEDBACK_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if status != "VISIBLE" {
		return Result{}, fail(404, "Feedback tidak ditemukan", "FEEDBACK_NOT_FOUND")
	}
	var exists bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feedback_votes WHERE feedback_id=$1 AND user_id=$2)`, id, user).Scan(&exists)
	if err != nil {
		return Result{}, err
	}
	if exists {
		_, err = tx.Exec(ctx, `DELETE FROM feedback_votes WHERE feedback_id=$1 AND user_id=$2`, id, user)
	} else {
		_, err = tx.Exec(ctx, `INSERT INTO feedback_votes(feedback_id,user_id) VALUES($1,$2)`, id, user)
	}
	if err != nil {
		return Result{}, err
	}
	var count int
	err = tx.QueryRow(ctx, `SELECT upvote_count FROM feedbacks WHERE id=$1`, id).Scan(&count)
	if err != nil {
		return Result{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Dukungan feedback berhasil diperbarui", Data: map[string]any{"feedback_id": id, "has_upvoted": !exists, "upvote_count": count}}, nil
}
func (s *Controllers) moderateFeedback(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	status := str(in.Body, "status")
	if status != "HIDDEN_MODERATION" {
		return Result{}, fail(422, "Status moderasi tidak valid", "VALIDATION_ERROR (status)")
	}
	var region string
	err = s.DB.QueryRow(ctx, `SELECT COALESCE(r.region_code,n.region_code) FROM feedbacks f LEFT JOIN receipts r ON r.id=f.receipt_id LEFT JOIN news n ON n.id=f.news_id WHERE f.id=$1`, id).Scan(&region)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Feedback tidak ditemukan", "FEEDBACK_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if region != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Data berada di luar region_code Admin")
	}
	_, err = s.DB.Exec(ctx, `UPDATE feedbacks SET status='HIDDEN_MODERATION',updated_at=NOW() WHERE id=$1`, id)
	if err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "UPDATE", "FEEDBACK", id, map[string]any{"after": map[string]any{"status": "HIDDEN_MODERATION", "moderation_reason": str(in.Body, "moderation_reason")}}); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Feedback berhasil dimoderasi", Data: map[string]any{"id": id, "status": "HIDDEN_MODERATION"}}, nil
}
func (s *Controllers) createClarification(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	rid, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	statement := sanitizePlainText(str(in.Body, "statement"))
	if len([]rune(statement)) < 10 {
		return Result{}, fail(422, "Pernyataan klarifikasi tidak valid", "VALIDATION_ERROR (statement): Minimal 10 karakter")
	}
	if in.Upload != nil {
		return Result{}, fail(503, "Pemindaian PII belum dikonfigurasi", "PII_REDACTION_NOT_CONFIGURED: Lampiran tidak dapat dipublikasikan sebelum tersedia pemindai PII yang sesuai; dokumen tidak akan ditandai telah disamarkan")
	}
	var region string
	err = s.DB.QueryRow(ctx, `SELECT region_code FROM receipts WHERE id=$1`, rid).Scan(&region)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if region != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Data berada di luar region_code Admin")
	}
	var feedbackID any
	if v := str(in.Body, "feedback_id"); v != "" {
		u, e := parseUUID(v)
		if e != nil {
			return Result{}, e
		}
		feedbackID = u
		var belongs bool
		if err := s.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM feedbacks WHERE id=$1 AND receipt_id=$2)`, u, rid).Scan(&belongs); err != nil {
			return Result{}, err
		}
		if !belongs {
			return Result{}, fail(422, "Feedback tidak terkait dengan Nota Kas", "VALIDATION_ERROR (feedback_id): Feedback harus berasal dari Nota Kas yang sedang diklarifikasi")
		}
	}
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT")
	}
	var id uuid.UUID
	err = s.DB.QueryRow(ctx, `INSERT INTO clarifications(receipt_id,feedback_id,admin_id,region_code,statement,is_pii_redacted,is_verified) VALUES($1,$2,$3,$4,$5,FALSE,TRUE) RETURNING id`, rid, feedbackID, adminID, region, statement).Scan(&id)
	if err != nil {
		return Result{}, err
	}
	if boolVal(in.Body, "mark_items_clarified", true) {
		_, err = s.DB.Exec(ctx, `UPDATE receipt_items SET flag_status='CLARIFIED',updated_at=NOW() WHERE receipt_id=$1 AND flag_status='HIGH_DEVIATION'`, rid)
		if err != nil {
			return Result{}, err
		}
	}
	if err := s.audit(ctx, in, "CLARIFY", "CLARIFICATION", id, map[string]any{"before": nil, "after": map[string]any{"receipt_id": rid, "statement": statement, "is_verified": true}}); err != nil {
		return Result{}, err
	}
	return Result{Status: 201, Message: "Klarifikasi resmi berhasil diterbitkan", Data: map[string]any{"id": id, "receipt_id": rid, "statement": statement, "attachment_url": nil, "is_pii_redacted": false, "is_verified": true}}, nil
}
func (s *Controllers) updateClarification(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	statement := sanitizePlainText(str(in.Body, "statement"))
	if len([]rune(statement)) < 10 {
		return Result{}, fail(422, "Pernyataan klarifikasi tidak valid", "VALIDATION_ERROR (statement)")
	}
	if in.Upload != nil {
		return Result{}, fail(503, "Pemindaian PII belum dikonfigurasi", "PII_REDACTION_NOT_CONFIGURED")
	}
	var region string
	err = s.DB.QueryRow(ctx, `SELECT region_code FROM clarifications WHERE id=$1`, id).Scan(&region)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Klarifikasi tidak ditemukan", "CLARIFICATION_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if region != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Data berada di luar region_code Admin")
	}
	_, err = s.DB.Exec(ctx, `UPDATE clarifications SET statement=$1,updated_at=NOW() WHERE id=$2`, statement, id)
	if err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "UPDATE", "CLARIFICATION", id, map[string]any{"after": map[string]any{"statement": statement}}); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Klarifikasi resmi berhasil diperbarui", Data: map[string]any{"id": id, "statement": statement}}, nil
}
