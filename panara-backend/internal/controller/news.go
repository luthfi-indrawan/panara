package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func slugify(v string) string {
	v = strings.ToLower(strings.TrimSpace(v))
	v = regexp.MustCompile(`[^a-z0-9]+`).ReplaceAllString(v, "-")
	return strings.Trim(v, "-")
}
func (s *Controllers) listNews(ctx context.Context, in Input, admin bool) (Result, error) {
	where := `WHERE n.status='PUBLISHED'`
	args := []any{}
	if admin {
		if err := s.requireAdmin(in); err != nil {
			return Result{}, err
		}
		args = append(args, deref(in.Claims.RegionCode))
		where = `WHERE n.region_code=$1`
		if v := in.Query.Get("status"); v != "" {
			args = append(args, v)
			where += fmt.Sprintf(` AND n.status=$%d`, len(args))
		}
	}
	if v := in.Query.Get("region_code"); v != "" && !admin {
		args = append(args, v)
		if in.Query.Get("include_subregions") == "true" {
			where += fmt.Sprintf(` AND ($%d='00' OR n.region_code=$%d OR n.region_code LIKE $%d||'.%%')`, len(args), len(args), len(args))
		} else {
			where += fmt.Sprintf(` AND n.region_code=$%d`, len(args))
		}
	}
	if v := in.Query.Get("fiscal_year"); v != "" {
		year, parseErr := strconv.Atoi(v)
		if parseErr != nil {
			return Result{}, fail(422, "Tahun anggaran tidak valid", "VALIDATION_ERROR (fiscal_year)")
		}
		args = append(args, year)
		where += fmt.Sprintf(` AND n.fiscal_year=$%d`, len(args))
	}
	if q := in.Query.Get("q"); q != "" {
		args = append(args, "%"+q+"%")
		where += fmt.Sprintf(` AND (n.title ILIKE $%d OR n.summary ILIKE $%d)`, len(args), len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM news n `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	args = append(args, limit, offset)
	order := "n.published_at DESC"
	if admin {
		order = "n.updated_at DESC"
	}
	query := `SELECT n.id,n.region_code,n.fiscal_year,n.title,n.slug,n.summary,n.cover_image_url,n.status,
		n.published_at,n.created_at,n.updated_at,r.name,a.full_name,COALESCE(a.department_name,''),
		(SELECT COUNT(*) FROM news_receipts nr JOIN receipts rc ON rc.id=nr.receipt_id WHERE nr.news_id=n.id AND rc.status='PUBLISHED')
		FROM news n JOIN regions r ON r.region_code=n.region_code
		JOIN admins a ON a.id=n.author_admin_id ` + where +
		fmt.Sprintf(` ORDER BY %s LIMIT $%d OFFSET $%d`, order, len(args)-1, len(args))
	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var region, title, slug, summary, status, regionName, authorName, department string
		var year int
		var cover *string
		var published *time.Time
		var created, updated time.Time
		var linkedCount int64
		if err := rows.Scan(&id, &region, &year, &title, &slug, &summary, &cover, &status, &published, &created, &updated, &regionName, &authorName, &department, &linkedCount); err != nil {
			return Result{}, err
		}
		if admin {
			items = append(items, map[string]any{
				"id": id, "region_code": region, "fiscal_year": year, "title": title,
				"slug": slug, "status": status, "linked_receipts_count": linkedCount,
				"published_at": published, "updated_at": updated,
			})
		} else {
			items = append(items, map[string]any{
				"id": id, "region": map[string]any{"region_code": region, "name": regionName},
				"fiscal_year": year, "title": title, "slug": slug, "summary": summary,
				"cover_image_url": cover, "author": map[string]any{"full_name": authorName, "department_name": department},
				"linked_receipts_count": linkedCount, "published_at": published,
			})
		}
	}
	return Result{Status: 200, Message: "Daftar berita anggaran berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}

func (s *Controllers) newsDetail(ctx context.Context, in Input) (Result, error) {
	var result map[string]any
	err := s.DB.QueryRow(ctx, `SELECT jsonb_build_object(
		'id',n.id,'region',jsonb_build_object('region_code',r.region_code,'name',r.name),
		'fiscal_year',n.fiscal_year,'title',n.title,'slug',n.slug,'summary',n.summary,
		'content',n.content,'cover_image_url',n.cover_image_url,
		'author',jsonb_build_object('full_name',a.full_name,'department_name',a.department_name),
		'published_at',n.published_at,
		'linked_receipts',COALESCE((
			SELECT jsonb_agg(jsonb_build_object(
				'id',rc.id,'sp2d_number',rc.sp2d_number,'opd_name',rc.opd_name,'title',rc.title,
				'vendor_name',rc.vendor_name,'transaction_date',rc.transaction_date,
				'total_amount',rc.total_amount::text,'payment_status',rc.payment_status
			) ORDER BY rc.transaction_date DESC)
			FROM news_receipts nr JOIN receipts rc ON rc.id=nr.receipt_id
			WHERE nr.news_id=n.id AND rc.status='PUBLISHED'
		),'[]'::jsonb)
	) FROM news n
	JOIN regions r ON r.region_code=n.region_code
	JOIN admins a ON a.id=n.author_admin_id
	WHERE n.slug=$1 AND n.status='PUBLISHED'`, in.Params["slug"]).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Berita anggaran tidak ditemukan", "NEWS_NOT_FOUND: Artikel berita anggaran tidak ditemukan atau belum dipublikasikan")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Detail berita anggaran berhasil diambil", Data: result}, nil
}

func (s *Controllers) createNews(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	title := sanitizePlainText(str(in.Body, "title"))
	summary := sanitizePlainText(str(in.Body, "summary"))
	content := sanitizeRichText(str(in.Body, "content"))
	year := intVal(in.Body, "fiscal_year", 0)
	status := str(in.Body, "status")
	if status == "" {
		status = "DRAFT"
	}
	if title == "" || summary == "" || content == "" || year < 2000 || year > 2100 {
		return Result{}, fail(422, "Payload berita tidak valid", "VALIDATION_ERROR: fiscal_year, title, summary, content wajib valid")
	}
	if status != "DRAFT" && status != "PUBLISHED" {
		return Result{}, fail(422, "Status berita tidak valid", "VALIDATION_ERROR (status)")
	}
	slug := slugify(title) + "-" + uuid.NewString()[:8]
	id := uuid.New()
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT")
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		log.Print("begin")
		return Result{}, err
	}
	defer tx.Rollback(ctx)
	var publishedAt *time.Time
	if status == "PUBLISHED" {
		now := time.Now()
		publishedAt = &now
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO news(
			id, region_code, fiscal_year, author_admin_id, title, slug, summary, content, cover_image_url, status, published_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10, $11
		)`,
		id, deref(in.Claims.RegionCode), year, adminID, title, slug, summary, content, str(in.Body, "cover_image_url"), status, publishedAt,
	)
	if err != nil {
		log.Printf("error: %v", err)
		return Result{}, err
	}
	if raw, ok := in.Body["receipt_ids"]; ok {
		ids, e := stringSlice(raw)
		if e != nil {
			return Result{}, e
		}
		for _, rid := range ids {
			uid, e := uuid.Parse(rid)
			if e != nil {
				return Result{}, fail(422, "ID Nota Kas tidak valid", "VALIDATION_ERROR (receipt_ids)")
			}
			var region string
			var receiptStatus string
			if e = tx.QueryRow(ctx, `SELECT region_code,status FROM receipts WHERE id=$1`, uid).Scan(&region, &receiptStatus); e != nil {
				return Result{}, fail(404, "Nota Kas tertaut tidak ditemukan", "RECEIPT_NOT_FOUND")
			}
			if !inRegionScope(deref(in.Claims.RegionCode), region) {
				return Result{}, fail(403, "Akses yurisdiksi ditolak", "JURISDICTION_FORBIDDEN")
			}
			_, e = tx.Exec(ctx, `INSERT INTO news_receipts(news_id,receipt_id) VALUES($1,$2)`, id, uid)
			if e != nil {
				return Result{}, e
			}
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "CREATE", "NEWS", id, map[string]any{"before": nil, "after": map[string]any{"title": title, "status": status}}); err != nil {
		return Result{}, err
	}
	return Result{Status: 201, Message: "Berita anggaran berhasil dibuat", Data: map[string]any{"id": id, "region_code": deref(in.Claims.RegionCode), "fiscal_year": year, "title": title, "slug": slug, "status": status}}, nil
}
func (s *Controllers) updateNews(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	var region, status string
	var before map[string]any
	err = s.DB.QueryRow(ctx, `SELECT region_code,status,jsonb_build_object('title',title,'summary',summary,'content',content,'cover_image_url',cover_image_url) FROM news WHERE id=$1`, id).Scan(&region, &status, &before)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Berita tidak ditemukan", "NEWS_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if err = adminScope(in, region); err != nil {
		return Result{}, err
	}
	newStatus := str(in.Body, "status")
	if newStatus != "" && newStatus != "DRAFT" && newStatus != "PUBLISHED" && newStatus != "ARCHIVED" {
		return Result{}, fail(422, "Status berita tidak valid", "VALIDATION_ERROR (status)")
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `UPDATE news SET title=COALESCE(NULLIF($1,''),title),summary=COALESCE(NULLIF($2,''),summary),content=COALESCE(NULLIF($3,''),content),cover_image_url=CASE WHEN $4::text IS NULL THEN cover_image_url ELSE NULLIF($4,'') END,status=COALESCE(NULLIF($5,'')::news_status_enum,status),published_at=CASE WHEN COALESCE(NULLIF($5,'')::news_status_enum,status)='PUBLISHED' THEN COALESCE(published_at,NOW()) ELSE published_at END,updated_at=NOW() WHERE id=$6`, sanitizePlainText(str(in.Body, "title")), sanitizePlainText(str(in.Body, "summary")), sanitizeRichText(str(in.Body, "content")), nullableBodyString(in.Body, "cover_image_url"), newStatus, id)
	if err != nil {
		return Result{}, err
	}
	if raw, ok := in.Body["receipt_ids"]; ok {
		ids, e := stringSlice(raw)
		if e != nil {
			return Result{}, e
		}
		_, err = tx.Exec(ctx, `DELETE FROM news_receipts WHERE news_id=$1`, id)
		if err != nil {
			return Result{}, err
		}
		for _, rid := range ids {
			uid, e := uuid.Parse(rid)
			if e != nil {
				return Result{}, fail(422, "ID Nota Kas tidak valid", "VALIDATION_ERROR")
			}
			var receiptRegion string
			e = tx.QueryRow(ctx, `SELECT region_code FROM receipts WHERE id=$1`, uid).Scan(&receiptRegion)
			if e != nil {
				return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND")
			}
			if !inRegionScope(deref(in.Claims.RegionCode), receiptRegion) {
				return Result{}, fail(403, "Akses yurisdiksi ditolak", "JURISDICTION_FORBIDDEN")
			}
			_, e = tx.Exec(ctx, `INSERT INTO news_receipts(news_id,receipt_id) VALUES($1,$2)`, id, uid)
			if e != nil {
				return Result{}, e
			}
		}
	}
	var after map[string]any
	err = tx.QueryRow(ctx, `SELECT jsonb_build_object('title',title,'summary',summary,'content',content,'cover_image_url',cover_image_url,'status',status,'published_at',published_at) FROM news WHERE id=$1`, id).Scan(&after)
	if err != nil {
		return Result{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "UPDATE", "NEWS", id, map[string]any{"before": before, "after": after}); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Berita anggaran berhasil diperbarui", Data: map[string]any{"id": id, "status": newStatus}}, nil
}
func nullableBodyString(m map[string]any, k string) any {
	v, ok := m[k]
	if !ok {
		return nil
	}
	s, _ := v.(string)
	return s
}
func stringSlice(raw any) ([]string, error) {
	b, e := json.Marshal(raw)
	if e != nil {
		return nil, e
	}
	var a []string
	e = json.Unmarshal(b, &a)
	return a, e
}
