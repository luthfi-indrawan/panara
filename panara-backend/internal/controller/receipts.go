package controller

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Controllers) listReceipts(ctx context.Context, in Input, admin bool) (Result, error) {
	where := `WHERE r.status='PUBLISHED'`
	args := []any{}
	if admin {
		if err := s.requireAdmin(in); err != nil {
			return Result{}, err
		}
		args = append(args, deref(in.Claims.RegionCode))
		where = `WHERE r.region_code=$1`
		if v := in.Query.Get("status"); v != "" {
			args = append(args, v)
			where += fmt.Sprintf(` AND r.status=$%d`, len(args))
		}
	} else if region := in.Query.Get("region_code"); region != "" {
		args = append(args, region)
		if in.Query.Get("include_subregions") == "true" {
			where += ` AND ($1='00' OR r.region_code=$1 OR r.region_code LIKE $1||'.%')`
		} else {
			where += ` AND r.region_code=$1`
		}
	}
	if v := in.Query.Get("fiscal_year"); v != "" {
		year, parseErr := strconv.Atoi(v)
		if parseErr != nil {
			return Result{}, fail(422, "Tahun anggaran tidak valid", "VALIDATION_ERROR (fiscal_year)")
		}
		args = append(args, year)
		where += fmt.Sprintf(` AND r.fiscal_year=$%d`, len(args))
	}
	if v := in.Query.Get("budget_cycle"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND r.budget_cycle=$%d`, len(args))
	}
	if v := in.Query.Get("ingestion_job_id"); v != "" {
		jobID, parseErr := parseUUID(v)
		if parseErr != nil {
			return Result{}, parseErr
		}
		args = append(args, jobID)
		where += fmt.Sprintf(` AND r.ingestion_job_id=$%d`, len(args))
	}
	if v := in.Query.Get("vendor"); v != "" {
		args = append(args, "%"+v+"%")
		where += fmt.Sprintf(` AND r.vendor_name ILIKE $%d`, len(args))
	}
	if q := in.Query.Get("q"); q != "" {
		args = append(args, "%"+q+"%")
		n := len(args)
		where += fmt.Sprintf(` AND (r.title ILIKE $%d OR COALESCE(r.opd_name,'') ILIKE $%d OR COALESCE(r.sp2d_number,'') ILIKE $%d OR r.vendor_name ILIKE $%d OR EXISTS(SELECT 1 FROM receipt_items ri WHERE ri.receipt_id=r.id AND ri.item_name ILIKE $%d))`, n, n, n, n, n)
	}
	if v := in.Query.Get("flag_status"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND EXISTS(SELECT 1 FROM receipt_items ri WHERE ri.receipt_id=r.id AND ri.flag_status=$%d)`, len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM receipts r `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	sort := in.Query.Get("sort_by")
	if admin {
		if sort == "" {
			sort = "created_at"
		}
		if sort != "created_at" {
			return Result{}, fail(422, "Sort tidak valid", "VALIDATION_ERROR (sort_by): Daftar Admin diurutkan berdasarkan created_at")
		}
	} else {
		if sort == "" {
			sort = "transaction_date"
		}
		if sort != "transaction_date" && sort != "total_amount" {
			return Result{}, fail(422, "Sort tidak valid", "VALIDATION_ERROR (sort_by)")
		}
	}
	order := strings.ToUpper(in.Query.Get("order"))
	if order == "" {
		order = "DESC"
	}
	if order != "ASC" && order != "DESC" {
		return Result{}, fail(422, "Order tidak valid", "VALIDATION_ERROR (order)")
	}
	args = append(args, limit, offset)
	query := `SELECT
		r.id,r.region_code,r.fiscal_year,r.budget_cycle,r.sp2d_number,r.rup_code,
		r.opd_name,r.title,r.vendor_name,r.transaction_date,r.total_amount::text,
		r.payment_status,r.source_type,r.status,r.created_at,reg.name,r.ingestion_job_id,r.verified_at,
		(SELECT COUNT(*) FROM receipt_items ri WHERE ri.receipt_id=r.id AND ri.flag_status='HIGH_DEVIATION'),
		EXISTS(SELECT 1 FROM clarifications c WHERE c.receipt_id=r.id AND c.is_verified=TRUE)
		FROM receipts r JOIN regions reg ON reg.region_code=r.region_code ` + where +
		fmt.Sprintf(` ORDER BY r.%s %s LIMIT $%d OFFSET $%d`, sort, order, len(args)-1, len(args))
	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var region, cycle, title, vendor, payment, source, status, regionName string
		var year int
		var sp2d, rup, opd *string
		var txDate time.Time
		var amount string
		var created time.Time
		var jobID *uuid.UUID
		var verifiedAt *time.Time
		var highDeviationCount int64
		var hasClarification bool
		if err := rows.Scan(&id, &region, &year, &cycle, &sp2d, &rup, &opd, &title, &vendor, &txDate, &amount, &payment, &source, &status, &created, &regionName, &jobID, &verifiedAt, &highDeviationCount, &hasClarification); err != nil {
			return Result{}, err
		}
		if admin {
			items = append(items, map[string]any{
				"id": id, "region_code": region, "fiscal_year": year, "budget_cycle": cycle,
				"sp2d_number": sp2d, "rup_code": rup, "opd_name": opd, "title": title,
				"vendor_name": vendor, "transaction_date": txDate, "total_amount": amount,
				"payment_status": payment, "source_type": source, "status": status,
				"ingestion_job_id": jobID, "created_at": created,
			})
		} else {
			items = append(items, map[string]any{
				"id": id, "region": map[string]any{"region_code": region, "name": regionName},
				"fiscal_year": year, "budget_cycle": cycle, "sp2d_number": sp2d, "rup_code": rup,
				"opd_name": opd, "title": title, "vendor_name": vendor, "transaction_date": txDate,
				"total_amount": amount, "payment_status": payment,
				"high_deviation_items_count": highDeviationCount,
				"has_official_clarification": hasClarification, "verified_at": verifiedAt,
			})
		}
	}
	return Result{Status: 200, Message: "Daftar Nota Kas berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}

func (s *Controllers) receiptDetail(ctx context.Context, in Input) (Result, error) {
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	var result map[string]any
	err = s.DB.QueryRow(ctx, `SELECT jsonb_build_object(
		'id',r.id,
		'region',jsonb_build_object('region_code',reg.region_code,'name',reg.name,'ikk_index',reg.ikk_index::text),
		'budget',CASE WHEN b.id IS NULL THEN NULL ELSE jsonb_build_object('id',b.id,'sector_code',b.sector_code,'sector_name',b.sector_name) END,
		'fiscal_year',r.fiscal_year,'budget_cycle',r.budget_cycle,'sp2d_number',r.sp2d_number,
		'rup_code',r.rup_code,'opd_name',r.opd_name,'title',r.title,'vendor_name',r.vendor_name,
		'transaction_date',r.transaction_date,'total_amount',r.total_amount::text,
		'payment_status',r.payment_status,'source_type',r.source_type,'verified_at',r.verified_at,
		'items',COALESCE((
			SELECT jsonb_agg(jsonb_build_object(
				'id',i.id,'kbki_code',i.kbki_code,'item_name',i.item_name,'specs',i.specs_jsonb,
				'qty',i.qty::text,'unit',i.unit,'unit_price',i.unit_price::text,'total_price',i.total_price::text,
				'benchmark_price',i.benchmark_price::text,'deviation_pct',i.deviation_pct::text,
				'similarity_score',i.similarity_score::text,'flag_status',i.flag_status,
				'flag_label',CASE
					WHEN i.benchmark_price IS NULL THEN 'Belum tersedia pembanding harga zona'
					WHEN i.flag_status='HIGH_DEVIATION' THEN 'Perlu Klarifikasi: Deviasi Harga Tinggi (+'||i.deviation_pct::text||'% dari standar zona)'
					WHEN i.flag_status='CLARIFIED' THEN 'Item telah mendapatkan klarifikasi resmi'
					ELSE 'Harga Wajar Sesuai Standar Zona'
				END
			) ORDER BY i.created_at)
			FROM receipt_items i WHERE i.receipt_id=r.id
		),'[]'::jsonb),
		'official_clarifications',COALESCE((
			SELECT jsonb_agg(jsonb_build_object(
				'id',c.id,'statement',c.statement,
				'attachment_url',CASE WHEN c.is_pii_redacted THEN c.attachment_url ELSE NULL END,
				'is_verified',c.is_verified,
				'issued_by',jsonb_build_object('full_name',a.full_name,'department_name',a.department_name),
				'created_at',c.created_at
			) ORDER BY c.created_at DESC)
			FROM clarifications c JOIN admins a ON a.id=c.admin_id WHERE c.receipt_id=r.id
		),'[]'::jsonb)
	) FROM receipts r
	JOIN regions reg ON reg.region_code=r.region_code
	LEFT JOIN budgets b ON b.id=r.budget_id
	WHERE r.id=$1 AND r.status='PUBLISHED'`, id).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND: Nota Kas tidak ditemukan atau belum tersedia untuk publik")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Detail Nota Kas berhasil diambil", Data: result}, nil
}

func (s *Controllers) anomalies(ctx context.Context, in Input) (Result, error) {
	where := `WHERE ri.flag_status='HIGH_DEVIATION' AND r.status='PUBLISHED'
		AND NOT EXISTS(SELECT 1 FROM clarifications c WHERE c.receipt_id=r.id)`
	args := []any{}
	if v := in.Query.Get("region_code"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND ($%d='00' OR r.region_code=$%d OR r.region_code LIKE $%d||'.%%')`, len(args), len(args), len(args))
	}
	if v := in.Query.Get("fiscal_year"); v != "" {
		year, parseErr := strconv.Atoi(v)
		if parseErr != nil {
			return Result{}, fail(422, "Tahun anggaran tidak valid", "VALIDATION_ERROR (fiscal_year)")
		}
		args = append(args, year)
		where += fmt.Sprintf(` AND r.fiscal_year=$%d`, len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM receipt_items ri JOIN receipts r ON r.id=ri.receipt_id `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	args = append(args, limit, offset)
	query := `SELECT ri.id,ri.receipt_id,r.title,reg.region_code,reg.name,r.opd_name,r.vendor_name,
		r.transaction_date,ri.kbki_code,ri.item_name,ri.qty::text,ri.unit,ri.unit_price::text,
		ri.benchmark_price::text,ri.deviation_pct::text,ri.flag_status,ri.total_price::text
		FROM receipt_items ri JOIN receipts r ON r.id=ri.receipt_id
		JOIN regions reg ON reg.region_code=r.region_code ` + where +
		fmt.Sprintf(` ORDER BY ri.deviation_pct DESC NULLS LAST,ri.total_price DESC LIMIT $%d OFFSET $%d`, len(args)-1, len(args))
	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var itemID, receiptID uuid.UUID
		var title, regionCode, regionName, vendor, itemName, unit, flag, totalPrice string
		var opd, kbki *string
		var transactionDate time.Time
		var qty, unitPrice string
		var benchmark, deviation *string
		if err := rows.Scan(&itemID, &receiptID, &title, &regionCode, &regionName, &opd, &vendor, &transactionDate, &kbki, &itemName, &qty, &unit, &unitPrice, &benchmark, &deviation, &flag, &totalPrice); err != nil {
			return Result{}, err
		}
		items = append(items, map[string]any{
			"item_id": itemID, "receipt_id": receiptID, "receipt_title": title,
			"region":   map[string]any{"region_code": regionCode, "name": regionName},
			"opd_name": opd, "vendor_name": vendor, "transaction_date": transactionDate,
			"kbki_code": kbki, "item_name": itemName, "qty": qty, "unit": unit,
			"unit_price": unitPrice, "benchmark_price": benchmark, "deviation_pct": deviation,
			"flag_status": flag,
		})
	}
	return Result{Status: 200, Message: "Daftar item deviasi harga tinggi berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}

type receiptItemInput struct {
	ID        string         `json:"id"`
	KBKI      string         `json:"kbki_code"`
	Name      string         `json:"item_name"`
	Specs     map[string]any `json:"specs"`
	Qty       string         `json:"qty"`
	Unit      string         `json:"unit"`
	UnitPrice string         `json:"unit_price"`
}

func decodeItems(raw any) ([]receiptItemInput, error) {
	b, e := json.Marshal(raw)
	if e != nil {
		return nil, e
	}
	var items []receiptItemInput
	if e = json.Unmarshal(b, &items); e != nil {
		return nil, e
	}
	if len(items) == 0 {
		return nil, fail(422, "Rincian Nota Kas wajib diisi", "VALIDATION_ERROR (items): Minimal satu item wajib disertakan")
	}
	for _, it := range items {
		if it.Name == "" || it.Qty == "" || it.Unit == "" || it.UnitPrice == "" {
			return nil, fail(422, "Rincian item tidak valid", "VALIDATION_ERROR: item_name, qty, unit, unit_price wajib diisi")
		}
	}
	return items, nil
}
func (s *Controllers) createReceipt(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	region := deref(in.Claims.RegionCode)
	fy := intVal(in.Body, "fiscal_year", 0)
	cycle := str(in.Body, "budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	if fy < 2000 || fy > 2100 || !validCycle(cycle) || str(in.Body, "title") == "" || str(in.Body, "vendor_name") == "" || str(in.Body, "transaction_date") == "" {
		return Result{}, fail(422, "Payload Nota Kas tidak valid", "VALIDATION_ERROR: field wajib Nota Kas tidak lengkap")
	}
	items, err := decodeItems(in.Body["items"])
	if err != nil {
		return Result{}, err
	}

	vendorNPWPhash, err := hashVendor(str(in.Body, "vendor_npwp"), s.Config.SystemPepperSalt)
	if err != nil {
		return Result{}, err
	}
	transactionDate, dateErr := time.Parse("2006-01-02", str(in.Body, "transaction_date"))
	if dateErr != nil {
		return Result{}, fail(422, "Tanggal transaksi tidak valid", "VALIDATION_ERROR (transaction_date): Format harus YYYY-MM-DD")
	}

	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)

	id := uuid.New()
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT")
	}

	var budgetID any
	if rawBudget := str(in.Body, "budget_id"); rawBudget != "" {
		parsedBudget, parseErr := parseUUID(rawBudget)
		if parseErr != nil {
			return Result{}, parseErr
		}
		budgetID = parsedBudget
	}

	publishImmediately := boolVal(in.Body, "publish_immediately", false)
	status := "STAGING"
	var verifiedBy any
	var verifiedAt any
	if publishImmediately {
		status = "PUBLISHED"
		verifiedBy = adminID
		verifiedAt = time.Now()
	}

	total := "0"
	var createdAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO receipts(
			id, region_code, budget_id, fiscal_year, budget_cycle,
			sp2d_number, rup_code, opd_name, title, vendor_name, vendor_npwp_hash,
			transaction_date, total_amount, payment_status, source_type, status,
			created_by, verified_by, verified_at
		) VALUES(
			$1, $2, $3, $4, $5,
			NULLIF($6,''), NULLIF($7,''), NULLIF($8,''), $9, $10, NULLIF($11,''),
			$12, 0, $13, 'MANUAL_ENTRY', $14,
			$15, $16, $17
		) RETURNING id, created_at`,
		id, region, budgetID, fy, cycle,
		str(in.Body, "sp2d_number"), str(in.Body, "rup_code"), str(in.Body, "opd_name"),
		str(in.Body, "title"), str(in.Body, "vendor_name"), vendorNPWPhash,
		transactionDate, defaultPayment(str(in.Body, "payment_status")), status,
		adminID, verifiedBy, verifiedAt,
	).Scan(&id, &createdAt)
	if err != nil {
		if strings.Contains(err.Error(), "23505") || strings.Contains(err.Error(), "uq_receipts_idempotency_sp2d") {
			return Result{}, fail(409, "Pencatatan Nota Kas gagal", "DUPLICATE_SP2D_NUMBER (sp2d_number): Nota Kas dengan nomor SP2D tersebut sudah tercatat pada tahun anggaran yang sama")
		}
		return Result{}, err
	}

	itemResults := make([]map[string]any, 0, len(items))
	for _, it := range items {
		specs, _ := json.Marshal(it.Specs)
		if it.Specs == nil {
			specs = []byte(`{}`)
		}

		// Panggil fungsi Price Reality Check
		priceCheck, checkErr := s.evaluatePriceRealityCheck(ctx, tx, region, it.KBKI, it.UnitPrice)
		if checkErr != nil {
			return Result{}, checkErr
		}

		var itemID uuid.UUID
		var itemTotal string
		err = tx.QueryRow(ctx, `
			INSERT INTO receipt_items(
				receipt_id, kbki_code, item_name, specs_jsonb,
				qty, unit, unit_price, benchmark_price, deviation_pct, flag_status
			) VALUES(
				$1, NULLIF($2,''), $3, $4,
				$5, $6, $7, $8::numeric, $9::numeric, $10
			) RETURNING id, total_price::text`,
			id, it.KBKI, it.Name, specs,
			it.Qty, it.Unit, it.UnitPrice, priceCheck.BenchmarkPrice, priceCheck.DeviationPct, priceCheck.FlagStatus,
		).Scan(&itemID, &itemTotal)
		if err != nil {
			return Result{}, err
		}

		itemResults = append(itemResults, map[string]any{
			"id":                 itemID,
			"kbki_code":          nilIfEmpty(it.KBKI),
			"item_name":          it.Name,
			"qty":                it.Qty,
			"unit":               it.Unit,
			"unit_price":         it.UnitPrice,
			"total_price":        itemTotal,
			"benchmark_price":    priceCheck.BenchmarkPrice,
			"deviation_pct":      priceCheck.DeviationPct,
			"flag_status":        priceCheck.FlagStatus,
			"price_check_status": priceCheck.PriceCheckStatus,
		})
	}

	err = tx.QueryRow(ctx, `
		UPDATE receipts
		SET total_amount = (SELECT COALESCE(SUM(total_price), 0) FROM receipt_items WHERE receipt_id = $1),
		    updated_at = NOW()
		WHERE id = $1
		RETURNING total_amount::text`,
		id,
	).Scan(&total)
	if err != nil {
		return Result{}, err
	}

	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}

	if err := s.audit(ctx, in, "CREATE", "RECEIPT", id, map[string]any{
		"before": nil,
		"after": map[string]any{
			"title":        str(in.Body, "title"),
			"total_amount": total,
			"status":       status,
		},
	}); err != nil {
		return Result{}, err
	}

	message := "Nota Kas berhasil dicatat dan menunggu verifikasi Admin"
	if publishImmediately {
		message = "Nota Kas berhasil dicatat dan dianalisis kewajaran harganya"
	}

	return Result{
		Status:  201,
		Message: message,
		Data: map[string]any{
			"id":               id,
			"region_code":      region,
			"fiscal_year":      fy,
			"budget_cycle":     cycle,
			"sp2d_number":      nilIfEmpty(str(in.Body, "sp2d_number")),
			"title":            str(in.Body, "title"),
			"vendor_name":      str(in.Body, "vendor_name"),
			"transaction_date": transactionDate.Format("2006-01-02"),
			"total_amount":     total,
			"status":           status,
			"items":            itemResults,
			"created_at":       createdAt,
		},
	}, nil
}
func nullIfEmpty(v string) any {
	if v == "" {
		return nil
	}
	return v
}
func defaultPayment(v string) string {
	if v == "" {
		return "LUNAS"
	}
	return v
}
func hashVendor(v, pepper string) (string, error) {
	if strings.TrimSpace(v) == "" {
		return "", nil
	}
	if pepper == "" {
		return "", fail(503, "Hashing NPWP belum dikonfigurasi", "SYSTEM_PEPPER_NOT_CONFIGURED: SYSTEM_PEPPER_SALT wajib diatur sebelum menerima vendor_npwp")
	}
	normalized := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, v)
	if len(normalized) != 15 {
		return "", fail(422, "NPWP vendor tidak valid", "VALIDATION_ERROR (vendor_npwp): NPWP harus memiliki 15 digit setelah normalisasi")
	}
	sum := sha256.Sum256([]byte(normalized + pepper))
	return fmt.Sprintf("%x", sum[:]), nil
}

func (s *Controllers) updateReceipt(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}

	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)

	var region, status string
	var fiscalYear int
	var before map[string]any
	err = tx.QueryRow(ctx, `
		SELECT region_code, fiscal_year, status, jsonb_build_object(
			'title', title,
			'vendor_name', vendor_name,
			'total_amount', total_amount::text,
			'items', COALESCE((
				SELECT jsonb_agg(jsonb_build_object(
					'id', i.id,
					'kbki_code', i.kbki_code,
					'item_name', i.item_name,
					'specs', i.specs_jsonb,
					'qty', i.qty::text,
					'unit', i.unit,
					'unit_price', i.unit_price::text,
					'benchmark_price', i.benchmark_price::text,
					'deviation_pct', i.deviation_pct::text,
					'flag_status', i.flag_status
				) ORDER BY i.created_at)
				FROM receipt_items i
				WHERE i.receipt_id = receipts.id
			), '[]'::jsonb)
		)
		FROM receipts
		WHERE id = $1
		FOR UPDATE`,
		id,
	).Scan(&region, &fiscalYear, &status, &before)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}

	if region != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Nota Kas berada di luar region_code Admin")
	}
	if status == "ARCHIVED" {
		return Result{}, fail(409, "Nota Kas yang diarsipkan tidak dapat diubah", "RECEIPT_ARCHIVED: Nota Kas berstatus ARCHIVED bersifat read-only")
	}

	var budgetID any
	if rawBudget := str(in.Body, "budget_id"); rawBudget != "" {
		parsedBudget, parseErr := parseUUID(rawBudget)
		if parseErr != nil {
			return Result{}, parseErr
		}
		var budgetExists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM budgets
				WHERE id = $1 AND region_code = $2 AND fiscal_year = $3
			)`,
			parsedBudget, region, fiscalYear,
		).Scan(&budgetExists); err != nil {
			return Result{}, err
		}
		if !budgetExists {
			return Result{}, fail(422, "Pos anggaran tidak ditemukan", "VALIDATION_ERROR (budget_id): budget_id tidak ditemukan pada wilayah dan tahun anggaran ini")
		}
		budgetID = parsedBudget
	}

	_, err = tx.Exec(ctx, `
		UPDATE receipts SET
			budget_id        = COALESCE($1, budget_id),
			sp2d_number      = COALESCE(NULLIF($2, ''), sp2d_number),
			rup_code         = COALESCE(NULLIF($3, ''), rup_code),
			opd_name         = COALESCE(NULLIF($4, ''), opd_name),
			title            = COALESCE(NULLIF($5, ''), title),
			vendor_name      = COALESCE(NULLIF($6, ''), vendor_name),
			transaction_date = COALESCE(NULLIF($7, '')::date, transaction_date),
			payment_status   = COALESCE(NULLIF($8, '')::payment_status_enum, payment_status),
			updated_at       = NOW()
		WHERE id = $9`,
		budgetID,
		str(in.Body, "sp2d_number"),
		str(in.Body, "rup_code"),
		str(in.Body, "opd_name"),
		str(in.Body, "title"),
		str(in.Body, "vendor_name"),
		str(in.Body, "transaction_date"),
		str(in.Body, "payment_status"),
		id,
	)
	if err != nil {
		if strings.Contains(err.Error(), "23505") || strings.Contains(err.Error(), "uq_receipts_idempotency_sp2d") {
			return Result{}, fail(409, "Pembaruan Nota Kas gagal", "DUPLICATE_SP2D_NUMBER (sp2d_number): Nota Kas dengan nomor SP2D tersebut sudah tercatat pada tahun anggaran yang sama")
		}
		return Result{}, err
	}

	if raw, ok := in.Body["items"]; ok {
		items, decodeErr := decodeItems(raw)
		if decodeErr != nil {
			return Result{}, decodeErr
		}
		keepIDs := make([]uuid.UUID, 0, len(items))
		for _, item := range items {
			specs, _ := json.Marshal(item.Specs)
			if item.Specs == nil {
				specs = []byte(`{}`)
			}

			// Hitung ulang Zone-Adjusted Price Reality Check untuk setiap item
			priceCheck, checkErr := s.evaluatePriceRealityCheck(ctx, tx, region, item.KBKI, item.UnitPrice)
			if checkErr != nil {
				return Result{}, checkErr
			}

			if item.ID != "" {
				itemID, parseErr := parseUUID(item.ID)
				if parseErr != nil {
					return Result{}, parseErr
				}
				tag, updateErr := tx.Exec(ctx, `
					UPDATE receipt_items SET
						kbki_code        = NULLIF($1, ''),
						item_name        = $2,
						specs_jsonb      = $3,
						qty              = $4,
						unit             = $5,
						unit_price       = $6,
						benchmark_price  = $7::numeric,
						deviation_pct    = $8::numeric,
						similarity_score = NULL,
						flag_status      = $9,
						updated_at       = NOW()
					WHERE id = $10 AND receipt_id = $11`,
					item.KBKI, item.Name, specs, item.Qty, item.Unit, item.UnitPrice,
					priceCheck.BenchmarkPrice, priceCheck.DeviationPct, priceCheck.FlagStatus,
					itemID, id,
				)
				if updateErr != nil {
					return Result{}, updateErr
				}
				if tag.RowsAffected() == 0 {
					return Result{}, fail(404, "Item Nota Kas tidak ditemukan", "RECEIPT_ITEM_NOT_FOUND: Item tidak dimiliki Nota Kas ini")
				}
				keepIDs = append(keepIDs, itemID)
			} else {
				var itemID uuid.UUID
				err = tx.QueryRow(ctx, `
					INSERT INTO receipt_items(
						receipt_id, kbki_code, item_name, specs_jsonb,
						qty, unit, unit_price, benchmark_price, deviation_pct, flag_status
					) VALUES(
						$1, NULLIF($2, ''), $3, $4,
						$5, $6, $7, $8::numeric, $9::numeric, $10
					) RETURNING id`,
					id, item.KBKI, item.Name, specs,
					item.Qty, item.Unit, item.UnitPrice,
					priceCheck.BenchmarkPrice, priceCheck.DeviationPct, priceCheck.FlagStatus,
				).Scan(&itemID)
				if err != nil {
					return Result{}, err
				}
				keepIDs = append(keepIDs, itemID)
			}
		}

		_, err = tx.Exec(ctx, `DELETE FROM receipt_items WHERE receipt_id = $1 AND NOT (id = ANY($2::uuid[]))`, id, keepIDs)
		if err != nil {
			return Result{}, err
		}
	}

	var after map[string]any
	err = tx.QueryRow(ctx, `
		UPDATE receipts SET
			total_amount = (SELECT COALESCE(SUM(total_price), 0) FROM receipt_items WHERE receipt_id = $1),
			updated_at   = NOW()
		WHERE id = $1
		RETURNING jsonb_build_object(
			'id', id,
			'region_code', region_code,
			'title', title,
			'total_amount', total_amount::text,
			'status', status,
			'updated_at', updated_at,
			'items', COALESCE((
				SELECT jsonb_agg(jsonb_build_object(
					'id', i.id,
					'kbki_code', i.kbki_code,
					'item_name', i.item_name,
					'qty', i.qty::text,
					'unit', i.unit,
					'unit_price', i.unit_price::text,
					'total_price', i.total_price::text,
					'benchmark_price', i.benchmark_price::text,
					'deviation_pct', i.deviation_pct::text,
					'flag_status', i.flag_status
				) ORDER BY i.created_at)
				FROM receipt_items i
				WHERE i.receipt_id = receipts.id
			), '[]'::jsonb)
		)`,
		id,
	).Scan(&after)
	if err != nil {
		return Result{}, err
	}

	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}

	// Audit tetap menyimpan snapshot lengkap termasuk items
	if err := s.audit(ctx, in, "UPDATE", "RECEIPT", id, map[string]any{"before": before, "after": after}); err != nil {
		return Result{}, err
	}

	// Respons HTTP dibuat persis sesuai contoh 5.6 http-update-admin-receipt
	respData := map[string]any{
		"id":           after["id"],
		"region_code":  after["region_code"],
		"title":        after["title"],
		"total_amount": after["total_amount"],
		"status":       after["status"],
		"updated_at":   after["updated_at"],
	}

	return Result{
		Status:  200,
		Message: "Data Nota Kas berhasil diperbarui dan dicatat pada log audit",
		Data:    respData,
	}, nil
}

func (s *Controllers) publishReceipts(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	raw, ok := in.Body["receipt_ids"]
	if !ok {
		return Result{}, fail(422, "Daftar Nota Kas wajib diisi", "VALIDATION_ERROR (receipt_ids)")
	}
	b, _ := json.Marshal(raw)
	var rawIDs []string
	if err := json.Unmarshal(b, &rawIDs); err != nil || len(rawIDs) == 0 || len(rawIDs) > 100 {
		return Result{}, fail(422, "Daftar Nota Kas tidak valid", "VALIDATION_ERROR (receipt_ids): Array wajib berisi 1..100 UUID")
	}
	ids := make([]uuid.UUID, 0, len(rawIDs))
	seen := make(map[uuid.UUID]bool, len(rawIDs))
	for _, value := range rawIDs {
		id, err := parseUUID(value)
		if err != nil {
			return Result{}, err
		}
		if seen[id] {
			return Result{}, fail(422, "ID Nota Kas duplikat", "VALIDATION_ERROR (receipt_ids): Setiap UUID hanya boleh muncul satu kali")
		}
		seen[id] = true
		ids = append(ids, id)
	}
	adminID, err := uuid.Parse(in.Claims.Subject)
	if err != nil {
		return Result{}, fail(401, "Token tidak valid", "INVALID_SUBJECT")
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)

	rows, err := tx.Query(ctx, `SELECT id,region_code,status,ingestion_job_id FROM receipts WHERE id=ANY($1::uuid[]) FOR UPDATE`, ids)
	if err != nil {
		return Result{}, err
	}
	type receiptForPublish struct {
		ID     uuid.UUID
		Region string
		Status string
		JobID  *uuid.UUID
	}
	found := make([]receiptForPublish, 0, len(ids))
	jobIDs := map[uuid.UUID]bool{}
	for rows.Next() {
		var item receiptForPublish
		if err := rows.Scan(&item.ID, &item.Region, &item.Status, &item.JobID); err != nil {
			rows.Close()
			return Result{}, err
		}
		found = append(found, item)
		if item.JobID != nil {
			jobIDs[*item.JobID] = true
		}
	}
	rowsErr := rows.Err()
	rows.Close()
	if rowsErr != nil {
		return Result{}, rowsErr
	}
	if len(found) != len(ids) {
		return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND: Satu atau lebih ID Nota Kas tidak ditemukan")
	}
	ownRegion := deref(in.Claims.RegionCode)
	for _, item := range found {
		if item.Region != ownRegion {
			return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Satu atau lebih Nota Kas dalam daftar berada di luar yurisdiksi wilayah Anda")
		}
		if item.Status != "STAGING" {
			return Result{}, fail(422, "Status Nota Kas tidak dapat dipublikasikan", "INVALID_RECEIPT_STATUS: Seluruh Nota Kas harus berstatus STAGING")
		}
	}
	_, err = tx.Exec(ctx, `UPDATE receipts SET status='PUBLISHED',verified_by=$1,verified_at=NOW(),updated_at=NOW() WHERE id=ANY($2::uuid[])`, adminID, ids)
	if err != nil {
		return Result{}, err
	}
	for jobID := range jobIDs {
		_, err = tx.Exec(ctx, `UPDATE ingestion_jobs ij SET status='COMPLETED',completed_at=NOW()
			WHERE ij.id=$1 AND NOT EXISTS(SELECT 1 FROM receipts r WHERE r.ingestion_job_id=ij.id AND r.status='STAGING')`, jobID)
		if err != nil {
			return Result{}, err
		}
	}
	var verifiedAt time.Time
	if err = tx.QueryRow(ctx, `SELECT NOW()`).Scan(&verifiedAt); err != nil {
		return Result{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	for _, item := range found {
		if err := s.audit(ctx, in, "PUBLISH", "RECEIPT", item.ID, map[string]any{
			"before": map[string]any{"status": "STAGING"},
			"after":  map[string]any{"status": "PUBLISHED", "verified_by": adminID, "verified_at": verifiedAt},
		}); err != nil {
			return Result{}, err
		}
	}
	publishedIDs := make([]string, 0, len(ids))
	for _, id := range ids {
		publishedIDs = append(publishedIDs, id.String())
	}
	return Result{Status: 200, Message: fmt.Sprintf("%d Nota Kas berhasil diverifikasi dan dipublikasikan ke portal publik", len(ids)), Data: map[string]any{
		"published_count": len(ids), "published_ids": publishedIDs, "verified_by": adminID, "verified_at": verifiedAt,
	}}, nil
}

func (s *Controllers) archiveReceipt(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	var region, status string
	err = s.DB.QueryRow(ctx, `SELECT region_code,status FROM receipts WHERE id=$1`, id).Scan(&region, &status)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Nota Kas tidak ditemukan", "RECEIPT_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if region != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Pelanggaran cakupan yurisdiksi wilayah", "JURISDICTION_VIOLATION: Nota Kas berada di luar region_code Admin")
	}
	_, err = s.DB.Exec(ctx, `UPDATE receipts SET status='ARCHIVED',updated_at=NOW() WHERE id=$1`, id)
	if err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "ARCHIVE", "RECEIPT", id, map[string]any{"before": map[string]any{"status": status}, "after": map[string]any{"status": "ARCHIVED", "reason": str(in.Body, "reason")}}); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Nota Kas berhasil diarsipkan", Data: map[string]any{"id": id, "status": "ARCHIVED"}}, nil
}
