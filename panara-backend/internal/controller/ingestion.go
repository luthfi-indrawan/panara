package controller

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Controllers) uploadIngestion(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	if in.Upload == nil || len(in.Upload.Data) == 0 {
		return Result{}, fail(422, "Berkas wajib diunggah", "VALIDATION_ERROR (file): File CSV, XLSX, atau PDF wajib disertakan")
	}
	originalFilename := filepath.Base(strings.ReplaceAll(in.Upload.Name, "\\", "/"))
	originalFilename = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return -1
		}
		return r
	}, originalFilename)
	if originalFilename == "." || originalFilename == "/" || originalFilename == "" {
		return Result{}, fail(422, "Nama berkas tidak valid", "VALIDATION_ERROR (file): Nama berkas tidak valid")
	}
	ext := strings.ToLower(filepath.Ext(originalFilename))
	if ext != ".csv" && ext != ".xlsx" && ext != ".pdf" {
		return Result{}, fail(422, "Format berkas tidak didukung", "VALIDATION_ERROR (file): Hanya CSV, XLSX, dan PDF yang diterima")
	}
	if len(in.Upload.Data) > 50*1024*1024 {
		return Result{}, fail(413, "Ukuran berkas terlalu besar", "FILE_TOO_LARGE: Maksimal 50 MB")
	}
	expectedContentType := ""
	switch ext {
	case ".pdf":
		expectedContentType = "application/pdf"
		if !bytes.HasPrefix(in.Upload.Data, []byte("%PDF-")) {
			return Result{}, fail(422, "Isi berkas PDF tidak valid", "INVALID_FILE_SIGNATURE: Header PDF tidak ditemukan")
		}
	case ".xlsx":
		expectedContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		if !bytes.HasPrefix(in.Upload.Data, []byte{'P', 'K', 3, 4}) {
			return Result{}, fail(422, "Isi berkas XLSX tidak valid", "INVALID_FILE_SIGNATURE: Header ZIP/XLSX tidak ditemukan")
		}
	case ".csv":
		expectedContentType = "text/csv"
		if !utf8.Valid(in.Upload.Data) {
			return Result{}, fail(422, "Encoding CSV tidak valid", "INVALID_FILE_ENCODING: CSV harus berupa UTF-8")
		}
	}
	year, e := strconv.Atoi(str(in.Body, "fiscal_year"))
	if e != nil || year < 2000 || year > 2100 {
		return Result{}, fail(422, "Tahun anggaran tidak valid", "VALIDATION_ERROR (fiscal_year)")
	}
	cycle := str(in.Body, "budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	if !validCycle(cycle) {
		return Result{}, fail(422, "Siklus anggaran tidak valid", "VALIDATION_ERROR (budget_cycle)")
	}
	url, err := s.Storage.Upload(ctx, s.Config.RawBucket, originalFilename, bytes.NewReader(in.Upload.Data), 50*1024*1024, expectedContentType)
	if err != nil {
		return Result{}, fail(503, "Penyimpanan berkas tidak tersedia", "STORAGE_UPLOAD_FAILED: "+err.Error())
	}
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT")
	}
	var jobID uuid.UUID
	err = s.DB.QueryRow(ctx, `INSERT INTO ingestion_jobs(region_code,admin_id,source_type,original_filename,gcs_raw_uri,status,total_rows_extracted) VALUES($1,$2,'FILE_UPLOAD',$3,$4,'WAITING_REVIEW',0) RETURNING id`, deref(in.Claims.RegionCode), adminID, originalFilename, url).Scan(&jobID)
	if err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "CREATE", "INGESTION_JOB", jobID, map[string]any{"after": map[string]any{"original_filename": originalFilename, "status": "WAITING_REVIEW"}}); err != nil {
		return Result{}, err
	}
	// The uploaded original is retained in private storage and marked WAITING_REVIEW.
	// CSV/XLSX column mapping and PDF/OCR extraction rules are not defined in the source documents,
	// so the service does not infer a data layout or create unverified receipt rows.

	var createdAt time.Time
	_ = s.DB.QueryRow(ctx, `SELECT created_at FROM ingestion_jobs WHERE id=$1`, jobID).Scan(&createdAt)
	return Result{Status: 201, Message: "Berkas berhasil diunggah dan menunggu verifikasi Admin", Data: map[string]any{
		"job_id": jobID, "region_code": deref(in.Claims.RegionCode), "source_type": "FILE_UPLOAD", "original_filename": originalFilename,
		"status": "WAITING_REVIEW", "total_rows_extracted": 0, "created_at": createdAt, "completed_at": nil,
		"review_note": "Format kolom CSV/XLSX dan aturan ekstraksi PDF/OCR belum didefinisikan di dokumen; file disimpan tanpa mengarang pemetaan data.",
	}}, nil
}
func (s *Controllers) listIngestion(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	where := `WHERE ij.region_code=$1`
	args := []any{deref(in.Claims.RegionCode)}
	if v := in.Query.Get("status"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND status=$%d`, len(args))
	}
	if v := in.Query.Get("source_type"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND source_type=$%d`, len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM ingestion_jobs ij LEFT JOIN admins a ON a.id=ij.admin_id `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	args = append(args, limit, offset)
	rows, err := s.DB.Query(ctx, `SELECT ij.id,ij.region_code,ij.admin_id,COALESCE(a.full_name,''),ij.source_type,ij.original_filename,ij.status,ij.total_rows_extracted,ij.error_message,ij.created_at,ij.completed_at FROM ingestion_jobs ij LEFT JOIN admins a ON a.id=ij.admin_id `+where+fmt.Sprintf(` ORDER BY ij.created_at DESC LIMIT $%d OFFSET $%d`, len(args)-1, len(args)), args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var region, uploaderName, source, status string
		var admin *uuid.UUID
		var filename, msg *string
		var count int
		var created time.Time
		var completed *time.Time
		if err := rows.Scan(&id, &region, &admin, &uploaderName, &source, &filename, &status, &count, &msg, &created, &completed); err != nil {
			return Result{}, err
		}
		items = append(items, map[string]any{"job_id": id, "region_code": region, "source_type": source, "original_filename": filename, "status": status, "total_rows_extracted": count, "error_message": msg, "uploaded_by": map[string]any{"id": admin, "full_name": uploaderName}, "created_at": created, "completed_at": completed})
	}
	return Result{Status: 200, Message: "Riwayat ingestion berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}
func (s *Controllers) ingestionDetail(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	var result map[string]any
	err = s.DB.QueryRow(ctx, `SELECT jsonb_build_object(
		'job_id',ij.id,'region_code',ij.region_code,'source_type',ij.source_type,
		'original_filename',ij.original_filename,'status',ij.status,
		'total_rows_extracted',ij.total_rows_extracted,'error_message',ij.error_message,
		'review_summary',jsonb_build_object(
			'staging_pending_count',(SELECT COUNT(*) FROM receipts r WHERE r.ingestion_job_id=ij.id AND r.status='STAGING'),
			'published_count',(SELECT COUNT(*) FROM receipts r WHERE r.ingestion_job_id=ij.id AND r.status='PUBLISHED')
		),'created_at',ij.created_at,'completed_at',ij.completed_at
	) FROM ingestion_jobs ij WHERE ij.id=$1 AND ij.region_code=$2`, id, deref(in.Claims.RegionCode)).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Pekerjaan ingestion tidak ditemukan", "INGESTION_JOB_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Detail pekerjaan ingestion berhasil diambil", Data: result}, nil
}
func (s *Controllers) syncExternal(ctx context.Context, in Input) (Result, error) {
	region := str(in.Body, "region_code")
	year := intVal(in.Body, "fiscal_year", 0)
	cycle := str(in.Body, "budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	if year < 2000 || year > 2100 || !validCycle(cycle) {
		return Result{}, fail(422, "Parameter sinkronisasi tidak valid", "VALIDATION_ERROR: fiscal_year dan budget_cycle wajib valid")
	}
	if in.Claims != nil && in.Claims.Role == "ADMIN" {
		if region == "" {
			region = deref(in.Claims.RegionCode)
		} else if err := adminScope(in, region); err != nil {
			return Result{}, err
		}
	}
	if s.Config.SIKDSyncURL == "" && s.Config.LKKPSyncURL == "" {
		return Result{}, fail(503, "Integrasi sumber eksternal belum dikonfigurasi", "EXTERNAL_SOURCE_NOT_CONFIGURED: URL dan kontrak payload SIKD/DJPK serta LKPP tidak tersedia dalam dokumen konfigurasi")
	}
	return Result{}, fail(http.StatusNotImplemented, "Adapter sumber eksternal belum tersedia", "EXTERNAL_SCHEMA_UNSPECIFIED: Dokumen tidak menentukan struktur payload API eksternal sehingga sinkronisasi tidak akan menebak pemetaan data")
}
