package controller

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const maxIngestionFileBytes = 50 * 1024 * 1024 // 50 MB

var (
	reDateISO     = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	reDecimal2    = regexp.MustCompile(`^\d+(\.\d{1,2})?$`)
	reDecimal4    = regexp.MustCompile(`^\d+(\.\d{1,4})?$`)
	reNonDigits   = regexp.MustCompile(`\D+`)
	reSafeFileChr = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)
)

// requiredCSVHeaders mendefinisikan 19 kolom header v1 sesuai 05_CSV_INGESTION_SPEC.md
var requiredCSVHeaders = []string{
	"budget_cycle",
	"sector_code",
	"sector_name",
	"sector_allocated_amount",
	"sector_spent_amount",
	"sp2d_number",
	"rup_code",
	"opd_name",
	"receipt_title",
	"vendor_name",
	"vendor_npwp",
	"transaction_date",
	"payment_status",
	"kbki_code",
	"item_name",
	"item_specs_json",
	"qty",
	"unit",
	"unit_price",
}

type stagingBudgetEntry struct {
	BudgetCycle     string `json:"budget_cycle"`
	SectorCode      string `json:"sector_code"`
	SectorName      string `json:"sector_name"`
	AllocatedAmount string `json:"allocated_amount"`
	SpentAmount     string `json:"spent_amount"`
}

type stagingReceiptItemEntry struct {
	KBKICode  *string        `json:"kbki_code"`
	ItemName  string         `json:"item_name"`
	Specs     map[string]any `json:"specs"`
	Qty       string         `json:"qty"`
	Unit      string         `json:"unit"`
	UnitPrice string         `json:"unit_price"`
}

type stagingReceiptEntry struct {
	BudgetCycle     string                    `json:"budget_cycle"`
	SectorCode      string                    `json:"sector_code"`
	SP2DNumber      string                    `json:"sp2d_number"`
	RUPCode         *string                   `json:"rup_code"`
	OPDName         string                    `json:"opd_name"`
	Title           string                    `json:"title"`
	VendorName      string                    `json:"vendor_name"`
	VendorNPWPHash  *string                   `json:"vendor_npwp_hash"`
	TransactionDate string                    `json:"transaction_date"`
	PaymentStatus   string                    `json:"payment_status"`
	TotalAmount     string                    `json:"total_amount"`
	Items           []stagingReceiptItemEntry `json:"items"`
}

type stagingExtractedPayload struct {
	Budgets  []stagingBudgetEntry  `json:"budgets"`
	Receipts []stagingReceiptEntry `json:"receipts"`
}

// 6.1 http-upload-ingestion-file: POST /api/v1/admin/ingestion/upload
func (s *Controllers) uploadIngestion(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	regionCode := deref(in.Claims.RegionCode)
	if regionCode == "" {
		return Result{}, fail(403, "Akses ditolak", "FORBIDDEN: Admin tidak memiliki klaim yurisdiksi")
	}
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT: Klaim sub harus berupa UUID")
	}

	if in.Upload == nil || len(in.Upload.Data) == 0 {
		return Result{}, fail(422, "Format atau struktur berkas CSV tidak valid", "INVALID_CSV_FORMAT (file): Berkas CSV wajib disertakan")
	}
	if len(in.Upload.Data) > maxIngestionFileBytes {
		return Result{}, fail(413, "Unggahan berkas ditolak", "FILE_TOO_LARGE (file): Ukuran berkas CSV melebihi batas maksimal 50 MB (52428800 bytes)")
	}

	originalFilename := sanitizeUploadFilename(in.Upload.Name)
	if originalFilename == "" {
		return Result{}, fail(422, "Format atau struktur berkas CSV tidak valid", "INVALID_CSV_FORMAT (file): Nama berkas tidak valid")
	}
	if strings.ToLower(filepath.Ext(originalFilename)) != ".csv" {
		return Result{}, fail(422, "Format atau struktur berkas CSV tidak valid", "INVALID_CSV_FORMAT (file): Hanya berkas berformat CSV dengan header kolom sesuai templat PANARA yang diperbolehkan")
	}

	mime := strings.ToLower(strings.TrimSpace(strings.Split(in.Upload.ContentType, ";")[0]))
	if mime != "" && mime != "text/csv" && mime != "application/csv" && mime != "application/vnd.ms-excel" && mime != "text/plain" && mime != "application/octet-stream" {
		return Result{}, fail(422, "Format atau struktur berkas CSV tidak valid", "INVALID_CSV_FORMAT (file): MIME type berkas harus berupa text/csv atau application/csv")
	}
	if !utf8.Valid(in.Upload.Data) {
		return Result{}, fail(422, "Format atau struktur berkas CSV tidak valid", "INVALID_CSV_FORMAT (file): Berkas CSV wajib menggunakan encoding UTF-8 yang valid")
	}

	year, err := strconv.Atoi(str(in.Body, "fiscal_year"))
	if err != nil || year < 2000 || year > 2100 {
		return Result{}, fail(422, "Parameter tahun anggaran tidak valid", "VALIDATION_ERROR (fiscal_year): Parameter fiscal_year wajib diisi dengan tahun antara 2000 hingga 2100")
	}
	cycle := str(in.Body, "budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	if !validCycle(cycle) {
		return Result{}, fail(422, "Parameter siklus anggaran tidak valid", "VALIDATION_ERROR (budget_cycle): Nilai budget_cycle harus berupa MURNI atau PERUBAHAN")
	}

	rawCSVURI, err := s.Storage.Upload(ctx, s.Config.RawBucket, originalFilename, bytes.NewReader(in.Upload.Data), maxIngestionFileBytes, "text/csv")
	if err != nil {
		return Result{}, fail(503, "Penyimpanan berkas tidak tersedia", "STORAGE_UPLOAD_FAILED: "+err.Error())
	}

	jobID := uuid.New()
	var createdAt, updatedAt time.Time
	err = s.DB.QueryRow(ctx, `
		INSERT INTO ingestion_jobs (
			id, region_code, admin_id, fiscal_year, budget_cycle,
			source_type, original_filename, raw_csv_path, status, total_rows_extracted
		)
		VALUES ($1, $2, $3, $4, $5, 'FILE_UPLOAD', $6, $7, 'PROCESSING', 0)
		RETURNING created_at, updated_at`,
		jobID, regionCode, adminID, year, cycle, originalFilename, rawCSVURI,
	).Scan(&createdAt, &updatedAt)
	if err != nil {
		return Result{}, err
	}

	extracted, totalRows, parseErr := parseCSVToStagingPayload(in.Upload.Data, cycle)
	if parseErr != nil {
		_, _ = s.DB.Exec(ctx, `
			UPDATE ingestion_jobs
			SET status = 'FAILED', error_message = $1, updated_at = NOW()
			WHERE id = $2`,
			parseErr.Error(), jobID,
		)
		return Result{}, fail(422, "Format atau struktur berkas CSV tidak valid", "INVALID_CSV_FORMAT (file): "+parseErr.Error())
	}

	stagingBytes, err := json.MarshalIndent(extracted, "", "  ")
	if err != nil {
		_, _ = s.DB.Exec(ctx, `
			UPDATE ingestion_jobs
			SET status = 'FAILED', error_message = $1, updated_at = NOW()
			WHERE id = $2`,
			"Gagal serialisasi staging JSON: "+err.Error(), jobID,
		)
		return Result{}, err
	}

	stagingJSONURI, err := s.Storage.Upload(ctx, s.Config.RawBucket, "extracted_staging.json", bytes.NewReader(stagingBytes), maxIngestionFileBytes, "application/json")
	if err != nil {
		_, _ = s.DB.Exec(ctx, `
			UPDATE ingestion_jobs
			SET status = 'FAILED', error_message = $1, updated_at = NOW()
			WHERE id = $2`,
			"Gagal menyimpan staging JSON ke storage: "+err.Error(), jobID,
		)
		return Result{}, fail(503, "Penyimpanan berkas tidak tersedia", "STORAGE_UPLOAD_FAILED: "+err.Error())
	}

	err = s.DB.QueryRow(ctx, `
		UPDATE ingestion_jobs
		SET status = 'STAGING',
		    staging_json_path = $1,
		    total_rows_extracted = $2,
		    updated_at = NOW()
		WHERE id = $3
		RETURNING updated_at`,
		stagingJSONURI, totalRows, jobID,
	).Scan(&updatedAt)
	if err != nil {
		return Result{}, err
	}

	if err := s.audit(ctx, in, "CREATE", "INGESTION_JOB", jobID, map[string]any{
		"after": map[string]any{
			"original_filename":    originalFilename,
			"fiscal_year":          year,
			"budget_cycle":         cycle,
			"status":               "STAGING",
			"total_rows_extracted": totalRows,
		},
	}); err != nil {
		return Result{}, err
	}

	return Result{
		Status:  201,
		Message: "Berkas CSV berhasil disimpan ke storage dan diekstrak menjadi raw JSON berstatus STAGING",
		Data: map[string]any{
			"job_id":               jobID,
			"region_code":          regionCode,
			"fiscal_year":          year,
			"budget_cycle":         cycle,
			"source_type":          "FILE_UPLOAD",
			"original_filename":    originalFilename,
			"status":               "STAGING",
			"total_rows_extracted": totalRows,
			"created_at":           createdAt,
			"updated_at":           updatedAt,
		},
	}, nil
}

// 6.2 http-list-ingestion-jobs: GET /api/v1/admin/ingestion/jobs
func (s *Controllers) listIngestion(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	regionCode := deref(in.Claims.RegionCode)

	where := `WHERE ij.region_code = $1`
	args := []any{regionCode}

	if statusFilter := strings.TrimSpace(in.Query.Get("status")); statusFilter != "" {
		switch statusFilter {
		case "PROCESSING", "STAGING", "APPROVED", "REJECTED", "SYNCED", "FAILED":
			args = append(args, statusFilter)
			where += fmt.Sprintf(` AND ij.status = $%d`, len(args))
		default:
			return Result{}, fail(422, "Parameter filter tidak valid", "VALIDATION_ERROR (status): Nilai status harus berupa PROCESSING, STAGING, APPROVED, REJECTED, SYNCED, atau FAILED")
		}
	}

	if fyStr := strings.TrimSpace(in.Query.Get("fiscal_year")); fyStr != "" {
		fy, err := strconv.Atoi(fyStr)
		if err != nil || fy < 2000 || fy > 2100 {
			return Result{}, fail(422, "Parameter filter tidak valid", "VALIDATION_ERROR (fiscal_year): Nilai fiscal_year harus berada pada rentang 2000 hingga 2100")
		}
		args = append(args, fy)
		where += fmt.Sprintf(` AND ij.fiscal_year = $%d`, len(args))
	}

	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT COUNT(*) FROM ingestion_jobs ij `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}

	args = append(args, limit, offset)
	query := fmt.Sprintf(`
		SELECT
			ij.id,
			ij.region_code,
			ij.fiscal_year,
			ij.budget_cycle,
			ij.original_filename,
			ij.status,
			ij.total_rows_extracted,
			ij.error_message,
			ij.admin_id,
			u.full_name,
			ij.reviewed_by,
			rv.full_name,
			ij.created_at,
			ij.updated_at
		FROM ingestion_jobs ij
		LEFT JOIN admins u ON u.id = ij.admin_id
		LEFT JOIN admins rv ON rv.id = ij.reviewed_by
		%s
		ORDER BY ij.created_at DESC
		LIMIT $%d OFFSET $%d`, where, len(args)-1, len(args))

	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()

	items := []map[string]any{}
	for rows.Next() {
		var (
			id           uuid.UUID
			region       string
			fiscalYear   int
			budgetCycle  string
			filename     *string
			status       string
			rowsCount    int
			errMsg       *string
			uploaderID   *uuid.UUID
			uploaderName *string
			reviewerID   *uuid.UUID
			reviewerName *string
			createdAt    time.Time
			updatedAt    time.Time
		)
		if err := rows.Scan(
			&id, &region, &fiscalYear, &budgetCycle, &filename, &status,
			&rowsCount, &errMsg, &uploaderID, &uploaderName, &reviewerID, &reviewerName,
			&createdAt, &updatedAt,
		); err != nil {
			return Result{}, err
		}

		var uploadedBy any
		if uploaderID != nil {
			uploadedBy = map[string]any{
				"id":        *uploaderID,
				"full_name": deref(uploaderName),
			}
		}
		var reviewedBy any
		if reviewerID != nil {
			reviewedBy = map[string]any{
				"id":        *reviewerID,
				"full_name": deref(reviewerName),
			}
		}

		items = append(items, map[string]any{
			"job_id":               id,
			"region_code":          region,
			"fiscal_year":          fiscalYear,
			"budget_cycle":         budgetCycle,
			"original_filename":    filename,
			"status":               status,
			"total_rows_extracted": rowsCount,
			"error_message":        errMsg,
			"uploaded_by":          uploadedBy,
			"reviewed_by":          reviewedBy,
			"created_at":           createdAt,
			"updated_at":           updatedAt,
		})
	}
	if err := rows.Err(); err != nil {
		return Result{}, err
	}

	return Result{
		Status:  200,
		Message: "Daftar riwayat pekerjaan ingestion berhasil diambil",
		Data:    pageData(items, page, limit, total),
	}, nil
}

// 6.3 http-get-ingestion-job-detail: GET /api/v1/admin/ingestion/jobs/:id
func (s *Controllers) ingestionDetail(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}

	var (
		jobID           uuid.UUID
		regionCode      string
		fiscalYear      int
		budgetCycle     string
		filename        *string
		stagingJSONPath *string
		status          string
		rowsCount       int
		errMsg          *string
		reviewNote      *string
		createdAt       time.Time
		updatedAt       time.Time
	)

	err = s.DB.QueryRow(ctx, `
		SELECT
			id, region_code, fiscal_year, budget_cycle, original_filename,
			staging_json_path, status, total_rows_extracted, error_message,
			review_note, created_at, updated_at
		FROM ingestion_jobs
		WHERE id = $1`, id,
	).Scan(
		&jobID, &regionCode, &fiscalYear, &budgetCycle, &filename,
		&stagingJSONPath, &status, &rowsCount, &errMsg,
		&reviewNote, &createdAt, &updatedAt,
	)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Pekerjaan ingestion tidak ditemukan", "INGESTION_JOB_NOT_FOUND: Pekerjaan ingestion dengan ID tersebut tidak ditemukan")
	}
	if err != nil {
		return Result{}, err
	}

	if regionCode != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Anda tidak memiliki hak akses untuk meninjau pekerjaan ingestion wilayah lain")
	}

	var rawExtractedData any
	if stagingJSONPath != nil && strings.TrimSpace(*stagingJSONPath) != "" {
		rawBytes, dlErr := s.Storage.Download(ctx, s.Config.RawBucket, *stagingJSONPath)
		if dlErr != nil {
			return Result{}, fail(503, "Gagal memuat berkas staging dari storage", "STORAGE_READ_FAILED: "+dlErr.Error())
		}
		if err := json.Unmarshal(rawBytes, &rawExtractedData); err != nil {
			return Result{}, fail(500, "Format raw JSON staging rusak", "INVALID_STAGING_JSON: "+err.Error())
		}
	}

	return Result{
		Status:  200,
		Message: "Detail pekerjaan ingestion dan raw JSON hasil ekstraksi berhasil diambil",
		Data: map[string]any{
			"job_id":               jobID,
			"region_code":          regionCode,
			"fiscal_year":          fiscalYear,
			"budget_cycle":         budgetCycle,
			"original_filename":    filename,
			"status":               status,
			"total_rows_extracted": rowsCount,
			"error_message":        errMsg,
			"review_note":          reviewNote,
			"created_at":           createdAt,
			"updated_at":           updatedAt,
			"raw_extracted_data":   rawExtractedData,
		},
	}, nil
}

// 6.4 http-update-ingestion-job-status: PATCH /api/v1/admin/ingestion/jobs/:id/status
func (s *Controllers) updateIngestionStatus(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT: Klaim sub harus berupa UUID")
	}

	targetStatus := strings.ToUpper(str(in.Body, "status"))
	if targetStatus != "APPROVED" && targetStatus != "REJECTED" {
		return Result{}, fail(422, "Perubahan status pekerjaan ingestion ditolak", "VALIDATION_ERROR (status): Nilai status harus berupa APPROVED atau REJECTED")
	}

	reviewNote := str(in.Body, "review_note")
	if targetStatus == "REJECTED" && len(reviewNote) < 5 {
		return Result{}, fail(422, "Catatan penolakan wajib diisi", "VALIDATION_ERROR (review_note): Alasan penolakan (review_note) wajib diisi minimal 5 karakter saat status REJECTED")
	}

	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)

	var (
		regionCode      string
		currentStatus   string
		stagingJSONPath *string
	)
	err = tx.QueryRow(ctx, `
		SELECT region_code, status, staging_json_path
		FROM ingestion_jobs
		WHERE id = $1
		FOR UPDATE`, id,
	).Scan(&regionCode, &currentStatus, &stagingJSONPath)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Pekerjaan ingestion tidak ditemukan", "INGESTION_JOB_NOT_FOUND: Pekerjaan ingestion dengan ID tersebut tidak ditemukan")
	}
	if err != nil {
		return Result{}, err
	}

	if regionCode != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Anda tidak memiliki hak akses untuk meninjau pekerjaan ingestion wilayah lain")
	}
	if currentStatus != "STAGING" {
		return Result{}, fail(422, "Perubahan status pekerjaan ingestion ditolak", "INVALID_STATUS_TRANSITION (status): Hanya pekerjaan berstatus STAGING yang dapat diubah menjadi APPROVED atau REJECTED")
	}

	var nextStagingURI *string
	if targetStatus == "APPROVED" {
		if rawCurated, exists := in.Body["curated_raw_data"]; exists && rawCurated != nil {
			curatedBytes, err := validateAndMarshalCuratedStaging(rawCurated)
			if err != nil {
				return Result{}, fail(422, "Struktur curated_raw_data tidak valid", "VALIDATION_ERROR (curated_raw_data): "+err.Error())
			}
			uploadedURI, err := s.Storage.Upload(ctx, s.Config.RawBucket, "curated_staging.json", bytes.NewReader(curatedBytes), maxIngestionFileBytes, "application/json")
			if err != nil {
				return Result{}, fail(503, "Gagal menyimpan berkas staging terkurasi ke storage", "STORAGE_UPLOAD_FAILED: "+err.Error())
			}
			nextStagingURI = &uploadedURI
		}
	}

	var reviewNotePtr *string
	if reviewNote != "" {
		reviewNotePtr = &reviewNote
	}

	var updatedAt time.Time
	err = tx.QueryRow(ctx, `
		UPDATE ingestion_jobs
		SET status = $1,
		    reviewed_by = $2,
		    review_note = $3,
		    staging_json_path = COALESCE($4, staging_json_path),
		    updated_at = NOW()
		WHERE id = $5
		RETURNING updated_at`,
		targetStatus, adminID, reviewNotePtr, nextStagingURI, id,
	).Scan(&updatedAt)
	if err != nil {
		return Result{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return Result{}, err
	}

	if err := s.audit(ctx, in, "UPDATE", "INGESTION_JOB", id, map[string]any{
		"before": map[string]any{"status": currentStatus},
		"after": map[string]any{
			"status":      targetStatus,
			"reviewed_by": adminID,
			"review_note": reviewNotePtr,
		},
	}); err != nil {
		return Result{}, err
	}

	msg := "Status pekerjaan ingestion berhasil diperbarui menjadi REJECTED"
	if targetStatus == "APPROVED" {
		msg = "Status pekerjaan ingestion berhasil diperbarui menjadi APPROVED dan siap disinkronkan pada pukul 00.00 WIB"
	}

	return Result{
		Status:  200,
		Message: msg,
		Data: map[string]any{
			"job_id":          id,
			"region_code":     regionCode,
			"previous_status": currentStatus,
			"status":          targetStatus,
			"reviewed_by":     adminID,
			"review_note":     reviewNotePtr,
			"updated_at":      updatedAt,
		},
	}, nil
}

// 6.5 http-sync-ingestion-data: POST /internal/v1/ingestion/sync-data
func (s *Controllers) syncIngestionData(ctx context.Context, in Input) (Result, error) {
	var filterIDs []uuid.UUID
	if rawIDs, ok := in.Body["job_ids"].([]any); ok && len(rawIDs) > 0 {
		for _, v := range rawIDs {
			idStr, ok := v.(string)
			if !ok {
				return Result{}, fail(422, "Parameter job_ids tidak valid", "VALIDATION_ERROR (job_ids): Elemen job_ids harus berupa UUID string")
			}
			parsed, err := parseUUID(strings.TrimSpace(idStr))
			if err != nil {
				return Result{}, err
			}
			filterIDs = append(filterIDs, parsed)
		}
	}

	var rows pgx.Rows
	var err error
	if len(filterIDs) > 0 {
		rows, err = s.DB.Query(ctx, `
			SELECT id
			FROM ingestion_jobs
			WHERE status = 'APPROVED'
			  AND id = ANY($1)
			ORDER BY updated_at ASC`, filterIDs)
	} else {
		rows, err = s.DB.Query(ctx, `
			SELECT id
			FROM ingestion_jobs
			WHERE status = 'APPROVED'
			ORDER BY updated_at ASC`)
	}
	if err != nil {
		return Result{}, err
	}
	var candidateIDs []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return Result{}, err
		}
		candidateIDs = append(candidateIDs, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return Result{}, err
	}

	syncedJobIDs := []uuid.UUID{}
	failedJobsCount := 0
	totalBudgetsUpserted := 0
	totalReceiptsUpserted := 0

	for _, jobID := range candidateIDs {
		bCount, rCount, synced, syncErr := s.syncSingleApprovedJob(ctx, in, jobID)
		if syncErr != nil {
			failedJobsCount++
			_, _ = s.DB.Exec(ctx, `
				UPDATE ingestion_jobs
				SET status = 'FAILED',
				    error_message = $1,
				    updated_at = NOW()
				WHERE id = $2 AND status = 'APPROVED'`,
				syncErr.Error(), jobID,
			)
			continue
		}
		if synced {
			syncedJobIDs = append(syncedJobIDs, jobID)
			totalBudgetsUpserted += bCount
			totalReceiptsUpserted += rCount
		}
	}

	if len(syncedJobIDs) > 0 {
		_, _ = s.DB.Exec(ctx, `REFRESH MATERIALIZED VIEW CONCURRENTLY mv_macro_budget_summary`)
	}

	return Result{
		Status:  200,
		Message: "Sinkronisasi permanen data ingestion berstatus APPROVED berhasil dijalankan",
		Data: map[string]any{
			"executed_at":             time.Now().Format(time.RFC3339),
			"synced_jobs_count":       len(syncedJobIDs),
			"failed_jobs_count":       failedJobsCount,
			"inserted_budgets_count":  totalBudgetsUpserted,
			"inserted_receipts_count": totalReceiptsUpserted,
			"synced_job_ids":          syncedJobIDs,
		},
	}, nil
}

func (s *Controllers) syncSingleApprovedJob(ctx context.Context, in Input, jobID uuid.UUID) (int, int, bool, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return 0, 0, false, err
	}
	defer tx.Rollback(ctx)

	var (
		regionCode      string
		adminID         *uuid.UUID
		reviewedBy      *uuid.UUID
		fiscalYear      int
		defaultCycle    string
		stagingJSONPath *string
	)
	err = tx.QueryRow(ctx, `
		SELECT region_code, admin_id, reviewed_by, fiscal_year, budget_cycle, staging_json_path
		FROM ingestion_jobs
		WHERE id = $1 AND status = 'APPROVED'
		FOR UPDATE SKIP LOCKED`, jobID,
	).Scan(&regionCode, &adminID, &reviewedBy, &fiscalYear, &defaultCycle, &stagingJSONPath)
	if err == pgx.ErrNoRows {
		return 0, 0, false, nil
	}
	if err != nil {
		return 0, 0, false, err
	}

	if stagingJSONPath == nil || strings.TrimSpace(*stagingJSONPath) == "" {
		return 0, 0, false, fmt.Errorf("staging_json_path kosong untuk job %s", jobID)
	}

	rawBytes, err := s.Storage.Download(ctx, s.Config.RawBucket, *stagingJSONPath)
	if err != nil {
		return 0, 0, false, fmt.Errorf("gagal membaca staging JSON: %w", err)
	}

	var payload stagingExtractedPayload
	if err := json.Unmarshal(rawBytes, &payload); err != nil {
		return 0, 0, false, fmt.Errorf("format staging JSON tidak valid: %w", err)
	}

	budgetIDMap := map[string]uuid.UUID{}
	budgetsCount := 0

	for _, b := range payload.Budgets {
		cycle := b.BudgetCycle
		if cycle == "" {
			cycle = defaultCycle
		}
		if !validCycle(cycle) {
			return 0, 0, false, fmt.Errorf("budget_cycle tidak valid pada sektor %s: %s", b.SectorCode, cycle)
		}
		var budgetID uuid.UUID
		err := tx.QueryRow(ctx, `
			INSERT INTO budgets (
				region_code, fiscal_year, budget_cycle, sector_code, sector_name, allocated_amount, spent_amount
			)
			VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric)
			ON CONFLICT (region_code, fiscal_year, budget_cycle, sector_code)
			DO UPDATE SET
				sector_name = EXCLUDED.sector_name,
				allocated_amount = EXCLUDED.allocated_amount,
				spent_amount = EXCLUDED.spent_amount,
				updated_at = NOW()
			RETURNING id`,
			regionCode, fiscalYear, cycle, b.SectorCode, b.SectorName, b.AllocatedAmount, b.SpentAmount,
		).Scan(&budgetID)
		if err != nil {
			return 0, 0, false, fmt.Errorf("gagal upsert budget sektor %s: %w", b.SectorCode, err)
		}
		budgetIDMap[cycle+"|"+b.SectorCode] = budgetID
		budgetsCount++
	}

	receiptsCount := 0
	for _, r := range payload.Receipts {
		if len(r.Items) == 0 {
			return 0, 0, false, fmt.Errorf("nota kas SP2D %s tidak memiliki item", r.SP2DNumber)
		}
		cycle := r.BudgetCycle
		if cycle == "" {
			cycle = defaultCycle
		}
		if !validCycle(cycle) {
			return 0, 0, false, fmt.Errorf("budget_cycle tidak valid pada SP2D %s: %s", r.SP2DNumber, cycle)
		}
		payStatus := r.PaymentStatus
		if payStatus == "" {
			payStatus = "LUNAS"
		}

		receiptTotal := new(big.Rat)
		for _, item := range r.Items {
			qtyRat, ok := parseExactDecimal(item.Qty, 4, false)
			if !ok {
				return 0, 0, false, fmt.Errorf("qty tidak valid pada SP2D %s item %s", r.SP2DNumber, item.ItemName)
			}
			priceRat, ok := parseExactDecimal(item.UnitPrice, 2, true)
			if !ok {
				return 0, 0, false, fmt.Errorf("unit_price tidak valid pada SP2D %s item %s", r.SP2DNumber, item.ItemName)
			}
			lineTotal := roundHalfUpRat(new(big.Rat).Mul(qtyRat, priceRat), 2)
			receiptTotal.Add(receiptTotal, lineTotal)
		}
		totalAmountStr := formatRatFixed(receiptTotal, 2)

		var budgetIDPtr *uuid.UUID
		if r.SectorCode != "" {
			if bid, ok := budgetIDMap[cycle+"|"+r.SectorCode]; ok {
				budgetIDPtr = &bid
			} else {
				var existingBid uuid.UUID
				if qErr := tx.QueryRow(ctx, `
					SELECT id FROM budgets
					WHERE region_code = $1 AND fiscal_year = $2 AND budget_cycle = $3 AND sector_code = $4`,
					regionCode, fiscalYear, cycle, r.SectorCode,
				).Scan(&existingBid); qErr == nil {
					budgetIDPtr = &existingBid
				}
			}
		}

		var receiptID uuid.UUID
		err := tx.QueryRow(ctx, `
			INSERT INTO receipts (
				region_code, budget_id, ingestion_job_id, fiscal_year, budget_cycle,
				sp2d_number, rup_code, opd_name, title, vendor_name, vendor_npwp_hash,
				transaction_date, total_amount, payment_status, source_type, status,
				created_by, verified_by, verified_at
			)
			VALUES (
				$1, $2, $3, $4, $5,
				$6, $7, $8, $9, $10, $11,
				$12::date, $13::numeric, $14, 'FILE_UPLOAD', 'PUBLISHED',
				$15, $16, NOW()
			)
			ON CONFLICT (region_code, fiscal_year, sp2d_number)
			WHERE sp2d_number IS NOT NULL AND status != 'ARCHIVED'
			DO UPDATE SET
				budget_id = COALESCE(EXCLUDED.budget_id, receipts.budget_id),
				ingestion_job_id = EXCLUDED.ingestion_job_id,
				budget_cycle = EXCLUDED.budget_cycle,
				rup_code = COALESCE(EXCLUDED.rup_code, receipts.rup_code),
				opd_name = EXCLUDED.opd_name,
				title = EXCLUDED.title,
				vendor_name = EXCLUDED.vendor_name,
				vendor_npwp_hash = COALESCE(EXCLUDED.vendor_npwp_hash, receipts.vendor_npwp_hash),
				transaction_date = EXCLUDED.transaction_date,
				total_amount = EXCLUDED.total_amount,
				payment_status = EXCLUDED.payment_status,
				verified_by = EXCLUDED.verified_by,
				verified_at = NOW(),
				updated_at = NOW()
			RETURNING id`,
			regionCode, budgetIDPtr, jobID, fiscalYear, cycle,
			r.SP2DNumber, r.RUPCode, r.OPDName, r.Title, r.VendorName, r.VendorNPWPHash,
			r.TransactionDate, totalAmountStr, payStatus,
			adminID, reviewedBy,
		).Scan(&receiptID)
		if err != nil {
			return 0, 0, false, fmt.Errorf("gagal upsert receipt SP2D %s: %w", r.SP2DNumber, err)
		}

		if _, err := tx.Exec(ctx, `DELETE FROM receipt_items WHERE receipt_id = $1`, receiptID); err != nil {
			return 0, 0, false, fmt.Errorf("gagal reset items receipt %s: %w", receiptID, err)
		}

		for _, item := range r.Items {
			kbki := deref(item.KBKICode)
			priceCheck, pcErr := s.evaluatePriceRealityCheck(ctx, tx, regionCode, kbki, item.UnitPrice)
			if pcErr != nil {
				return 0, 0, false, fmt.Errorf("gagal kalkulasi price reality check item %s: %w", item.ItemName, pcErr)
			}

			specsJSON := "{}"
			if len(item.Specs) > 0 {
				if b, mErr := json.Marshal(item.Specs); mErr == nil {
					specsJSON = string(b)
				}
			}

			_, err := tx.Exec(ctx, `
				INSERT INTO receipt_items (
					receipt_id, kbki_code, item_name, specs_jsonb,
					qty, unit, unit_price, benchmark_price, deviation_pct, flag_status
				)
				VALUES (
					$1, $2, $3, $4::jsonb,
					$5::numeric, $6, $7::numeric, $8::numeric, $9::numeric, $10
				)`,
				receiptID, item.KBKICode, item.ItemName, specsJSON,
				item.Qty, item.Unit, item.UnitPrice,
				priceCheck.BenchmarkPrice, priceCheck.DeviationPct, priceCheck.FlagStatus,
			)
			if err != nil {
				return 0, 0, false, fmt.Errorf("gagal insert receipt_item %s: %w", item.ItemName, err)
			}
		}

		receiptsCount++
	}

	if _, err := tx.Exec(ctx, `
		UPDATE ingestion_jobs
		SET status = 'SYNCED',
		    completed_at = NOW(),
		    updated_at = NOW()
		WHERE id = $1`, jobID,
	); err != nil {
		return 0, 0, false, err
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, false, err
	}

	actorID := reviewedBy
	if actorID == nil {
		actorID = adminID
	}
	if actorID != nil {
		diffBytes, _ := json.Marshal(map[string]any{
			"before": map[string]any{"status": "APPROVED"},
			"after": map[string]any{
				"status":                  "SYNCED",
				"inserted_budgets_count":  budgetsCount,
				"inserted_receipts_count": receiptsCount,
			},
		})
		var ipVal any
		if strings.TrimSpace(in.IP) != "" {
			ipVal = strings.TrimSpace(in.IP)
		}
		_, _ = s.DB.Exec(ctx, `
			INSERT INTO audit_logs (admin_id, region_code, action, entity_type, entity_id, diff_payload, ip_address, user_agent)
			VALUES ($1, $2, 'RECONCILE', 'INGESTION_SYNC', $3, $4, $5, $6)`,
			*actorID, regionCode, jobID, diffBytes, ipVal, in.UserAgent,
		)
	}

	return budgetsCount, receiptsCount, true, nil
}

// --- Helper CSV Parser & Financial Precision ---

func sanitizeUploadFilename(raw string) string {
	base := filepath.Base(strings.ReplaceAll(raw, "\\", "/"))
	base = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return -1
		}
		return r
	}, base)
	base = reSafeFileChr.ReplaceAllString(base, "_")
	if base == "." || base == ".." || base == "/" || base == "" {
		return ""
	}
	return base
}

func hashVendorNPWP(raw string) *string {
	digits := reNonDigits.ReplaceAllString(strings.TrimSpace(raw), "")
	if digits == "" {
		return nil
	}
	pepper := os.Getenv("SYSTEM_PEPPER_SALT")
	sum := sha256.Sum256([]byte(digits + pepper))
	hashed := hex.EncodeToString(sum[:])
	return &hashed
}

func parseCSVToStagingPayload(data []byte, defaultCycle string) (stagingExtractedPayload, int, error) {
	clean := bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})

	reader := csv.NewReader(bytes.NewReader(clean))
	reader.FieldsPerRecord = 0
	reader.TrimLeadingSpace = false

	headerRow, err := reader.Read()
	if err != nil {
		return stagingExtractedPayload{}, 0, fmt.Errorf("gagal membaca baris header CSV: %w", err)
	}

	colIndex := make(map[string]int, len(headerRow))
	for i, h := range headerRow {
		col := strings.TrimSpace(h)
		if col == "" {
			return stagingExtractedPayload{}, 0, fmt.Errorf("nama kolom header pada posisi %d tidak boleh kosong", i+1)
		}
		if col == "region_code" || col == "fiscal_year" {
			return stagingExtractedPayload{}, 0, fmt.Errorf("kolom sistem '%s' tidak diperbolehkan di dalam berkas CSV", col)
		}
		if _, dup := colIndex[col]; dup {
			return stagingExtractedPayload{}, 0, fmt.Errorf("kolom header duplikat '%s'", col)
		}
		colIndex[col] = i
	}

	for _, reqCol := range requiredCSVHeaders {
		if _, exists := colIndex[reqCol]; !exists {
			return stagingExtractedPayload{}, 0, fmt.Errorf("kolom header wajib '%s' tidak ditemukan pada baris pertama CSV", reqCol)
		}
	}

	type budgetAccumulator struct {
		entry          stagingBudgetEntry
		explicitSpent  bool
		computedSpent  *big.Rat
		allocatedValue *big.Rat
	}
	type receiptAccumulator struct {
		entry         stagingReceiptEntry
		computedTotal *big.Rat
	}

	budgetOrder := []string{}
	budgetsMap := map[string]*budgetAccumulator{}
	receiptOrder := []string{}
	receiptsMap := map[string]*receiptAccumulator{}

	rowNum := 1
	extractedRows := 0

	for {
		record, err := reader.Read()
		if err == io.EOF {
			break
		}
		rowNum++
		if err != nil {
			return stagingExtractedPayload{}, 0, fmt.Errorf("kesalahan format RFC-4180 pada baris %d: %w", rowNum, err)
		}

		allEmpty := true
		for _, cell := range record {
			if strings.TrimSpace(cell) != "" {
				allEmpty = false
				break
			}
		}
		if allEmpty {
			continue
		}

		get := func(col string) string {
			idx := colIndex[col]
			if idx >= len(record) {
				return ""
			}
			return strings.TrimSpace(record[idx])
		}

		cycle := strings.ToUpper(get("budget_cycle"))
		if cycle == "" {
			cycle = defaultCycle
		}
		if !validCycle(cycle) {
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: budget_cycle harus MURNI atau PERUBAHAN", rowNum)
		}

		sectorCode := get("sector_code")
		sectorName := get("sector_name")
		allocStr := get("sector_allocated_amount")
		spentStr := get("sector_spent_amount")
		sp2dNumber := get("sp2d_number")
		rupCodeStr := get("rup_code")
		opdName := get("opd_name")
		receiptTitle := get("receipt_title")
		vendorName := get("vendor_name")
		vendorNPWP := get("vendor_npwp")
		txDate := get("transaction_date")
		payStatus := strings.ToUpper(get("payment_status"))
		kbkiStr := get("kbki_code")
		itemName := get("item_name")
		specsRaw := get("item_specs_json")
		qtyStr := get("qty")
		unitStr := get("unit")
		unitPriceStr := get("unit_price")

		switch {
		case sectorCode == "" || len(sectorCode) > 30:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: sector_code wajib diisi (maks 30 karakter)", rowNum)
		case sectorName == "" || len(sectorName) > 150:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: sector_name wajib diisi (maks 150 karakter)", rowNum)
		case sp2dNumber == "" || len(sp2dNumber) > 100:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: sp2d_number wajib diisi (maks 100 karakter)", rowNum)
		case opdName == "" || len(opdName) > 200:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: opd_name wajib diisi (maks 200 karakter)", rowNum)
		case receiptTitle == "" || len(receiptTitle) > 255:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: receipt_title wajib diisi (maks 255 karakter)", rowNum)
		case vendorName == "" || len(vendorName) > 200:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: vendor_name wajib diisi (maks 200 karakter)", rowNum)
		case !reDateISO.MatchString(txDate):
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: transaction_date wajib berformat YYYY-MM-DD", rowNum)
		case itemName == "" || len(itemName) > 255:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: item_name wajib diisi (maks 255 karakter)", rowNum)
		case unitStr == "" || len(unitStr) > 50:
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: unit wajib diisi (maks 50 karakter)", rowNum)
		}

		if _, dateErr := time.Parse("2006-01-02", txDate); dateErr != nil {
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: transaction_date bukan tanggal kalender yang valid", rowNum)
		}

		if payStatus == "" {
			payStatus = "LUNAS"
		}
		if payStatus != "BELUM_DIBAYAR" && payStatus != "TERMIN" && payStatus != "LUNAS" {
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: payment_status harus BELUM_DIBAYAR, TERMIN, atau LUNAS", rowNum)
		}

		allocRat, ok := parseExactDecimal(allocStr, 2, true)
		if !ok {
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: sector_allocated_amount tidak valid (%s)", rowNum, allocStr)
		}

		var explicitSpentRat *big.Rat
		if spentStr != "" {
			r, ok := parseExactDecimal(spentStr, 2, true)
			if !ok {
				return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: sector_spent_amount tidak valid (%s)", rowNum, spentStr)
			}
			explicitSpentRat = r
		}

		qtyRat, ok := parseExactDecimal(qtyStr, 4, false)
		if !ok {
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: qty harus lebih besar dari 0 dengan maksimal 4 desimal (%s)", rowNum, qtyStr)
		}

		unitPriceRat, ok := parseExactDecimal(unitPriceStr, 2, true)
		if !ok {
			return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: unit_price tidak valid (%s)", rowNum, unitPriceStr)
		}

		specsObj := map[string]any{}
		if specsRaw != "" {
			if err := json.Unmarshal([]byte(specsRaw), &specsObj); err != nil || specsObj == nil {
				return stagingExtractedPayload{}, 0, fmt.Errorf("baris %d: item_specs_json harus berupa JSON object valid", rowNum)
			}
		}

		lineTotalRat := roundHalfUpRat(new(big.Rat).Mul(qtyRat, unitPriceRat), 2)

		budgetKey := cycle + "|" + sectorCode
		bAcc, exists := budgetsMap[budgetKey]
		if !exists {
			bAcc = &budgetAccumulator{
				entry: stagingBudgetEntry{
					BudgetCycle:     cycle,
					SectorCode:      sectorCode,
					SectorName:      sectorName,
					AllocatedAmount: formatRatFixed(allocRat, 2),
				},
				allocatedValue: allocRat,
				computedSpent:  new(big.Rat),
			}
			if explicitSpentRat != nil {
				bAcc.explicitSpent = true
				bAcc.entry.SpentAmount = formatRatFixed(explicitSpentRat, 2)
			}
			budgetsMap[budgetKey] = bAcc
			budgetOrder = append(budgetOrder, budgetKey)
		}
		bAcc.computedSpent.Add(bAcc.computedSpent, lineTotalRat)

		rAcc, rExists := receiptsMap[sp2dNumber]
		if !rExists {
			var rupPtr *string
			if rupCodeStr != "" {
				rupPtr = &rupCodeStr
			}
			rAcc = &receiptAccumulator{
				entry: stagingReceiptEntry{
					BudgetCycle:     cycle,
					SectorCode:      sectorCode,
					SP2DNumber:      sp2dNumber,
					RUPCode:         rupPtr,
					OPDName:         opdName,
					Title:           receiptTitle,
					VendorName:      vendorName,
					VendorNPWPHash:  hashVendorNPWP(vendorNPWP),
					TransactionDate: txDate,
					PaymentStatus:   payStatus,
					Items:           []stagingReceiptItemEntry{},
				},
				computedTotal: new(big.Rat),
			}
			receiptsMap[sp2dNumber] = rAcc
			receiptOrder = append(receiptOrder, sp2dNumber)
		}

		var kbkiPtr *string
		if kbkiStr != "" {
			kbkiPtr = &kbkiStr
		}
		rAcc.entry.Items = append(rAcc.entry.Items, stagingReceiptItemEntry{
			KBKICode:  kbkiPtr,
			ItemName:  itemName,
			Specs:     specsObj,
			Qty:       formatRatFixed(qtyRat, 4),
			Unit:      unitStr,
			UnitPrice: formatRatFixed(unitPriceRat, 2),
		})
		rAcc.computedTotal.Add(rAcc.computedTotal, lineTotalRat)
		extractedRows++
	}

	if extractedRows == 0 {
		return stagingExtractedPayload{}, 0, fmt.Errorf("berkas CSV tidak memiliki baris data transaksi")
	}

	out := stagingExtractedPayload{
		Budgets:  make([]stagingBudgetEntry, 0, len(budgetOrder)),
		Receipts: make([]stagingReceiptEntry, 0, len(receiptOrder)),
	}

	for _, key := range budgetOrder {
		bAcc := budgetsMap[key]
		if !bAcc.explicitSpent {
			bAcc.entry.SpentAmount = formatRatFixed(bAcc.computedSpent, 2)
		}
		spentCheck, _ := parseExactDecimal(bAcc.entry.SpentAmount, 2, true)
		if spentCheck.Cmp(bAcc.allocatedValue) > 0 {
			return stagingExtractedPayload{}, 0, fmt.Errorf("sektor %s: spent_amount (%s) melebihi allocated_amount (%s)", bAcc.entry.SectorCode, bAcc.entry.SpentAmount, bAcc.entry.AllocatedAmount)
		}
		out.Budgets = append(out.Budgets, bAcc.entry)
	}

	for _, sp2d := range receiptOrder {
		rAcc := receiptsMap[sp2d]
		rAcc.entry.TotalAmount = formatRatFixed(rAcc.computedTotal, 2)
		out.Receipts = append(out.Receipts, rAcc.entry)
	}

	return out, extractedRows, nil
}

func validateAndMarshalCuratedStaging(raw any) ([]byte, error) {
	b, err := json.Marshal(raw)
	if err != nil {
		return nil, err
	}
	var payload stagingExtractedPayload
	if err := json.Unmarshal(b, &payload); err != nil {
		return nil, err
	}
	if len(payload.Budgets) == 0 && len(payload.Receipts) == 0 {
		return nil, fmt.Errorf("curated_raw_data wajib memuat minimal satu entri budgets atau receipts")
	}
	for _, bg := range payload.Budgets {
		if strings.TrimSpace(bg.SectorCode) == "" || strings.TrimSpace(bg.SectorName) == "" {
			return nil, fmt.Errorf("entri budget wajib memiliki sector_code dan sector_name")
		}
		alloc, ok1 := parseExactDecimal(bg.AllocatedAmount, 2, true)
		spent, ok2 := parseExactDecimal(bg.SpentAmount, 2, true)
		if !ok1 || !ok2 {
			return nil, fmt.Errorf("nominal allocated_amount atau spent_amount tidak valid pada sektor %s", bg.SectorCode)
		}
		if spent.Cmp(alloc) > 0 {
			return nil, fmt.Errorf("spent_amount melebihi allocated_amount pada sektor %s", bg.SectorCode)
		}
	}
	for _, rc := range payload.Receipts {
		if strings.TrimSpace(rc.SP2DNumber) == "" || strings.TrimSpace(rc.Title) == "" || strings.TrimSpace(rc.VendorName) == "" {
			return nil, fmt.Errorf("entri receipt wajib memiliki sp2d_number, title, dan vendor_name")
		}
		if !reDateISO.MatchString(rc.TransactionDate) {
			return nil, fmt.Errorf("transaction_date tidak valid pada SP2D %s", rc.SP2DNumber)
		}
		if len(rc.Items) == 0 {
			return nil, fmt.Errorf("receipt SP2D %s wajib memiliki minimal 1 item", rc.SP2DNumber)
		}
		for _, it := range rc.Items {
			if strings.TrimSpace(it.ItemName) == "" || strings.TrimSpace(it.Unit) == "" {
				return nil, fmt.Errorf("item pada SP2D %s wajib memiliki item_name dan unit", rc.SP2DNumber)
			}
			if _, ok := parseExactDecimal(it.Qty, 4, false); !ok {
				return nil, fmt.Errorf("qty item tidak valid pada SP2D %s", rc.SP2DNumber)
			}
			if _, ok := parseExactDecimal(it.UnitPrice, 2, true); !ok {
				return nil, fmt.Errorf("unit_price item tidak valid pada SP2D %s", rc.SP2DNumber)
			}
		}
	}
	return json.MarshalIndent(payload, "", "  ")
}

func parseExactDecimal(s string, maxScale int, allowZero bool) (*big.Rat, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, false
	}
	if maxScale == 2 && !reDecimal2.MatchString(s) {
		return nil, false
	}
	if maxScale == 4 && !reDecimal4.MatchString(s) {
		return nil, false
	}
	r, ok := new(big.Rat).SetString(s)
	if !ok {
		return nil, false
	}
	if allowZero {
		if r.Sign() < 0 {
			return nil, false
		}
	} else {
		if r.Sign() <= 0 {
			return nil, false
		}
	}
	return r, true
}

func roundHalfUpRat(r *big.Rat, scale int) *big.Rat {
	factor := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(scale)), nil)
	scaled := new(big.Rat).Mul(r, new(big.Rat).SetInt(factor))
	num := new(big.Int).Set(scaled.Num())
	den := new(big.Int).Set(scaled.Denom())

	quot, rem := new(big.Int).QuoRem(num, den, new(big.Int))
	twiceRem := new(big.Int).Mul(rem, big.NewInt(2))
	if twiceRem.Cmp(den) >= 0 {
		quot.Add(quot, big.NewInt(1))
	}
	return new(big.Rat).SetFrac(quot, factor)
}

func formatRatFixed(r *big.Rat, scale int) string {
	rounded := roundHalfUpRat(r, scale)
	return rounded.FloatString(scale)
}