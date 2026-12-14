package controller

import (
	"context"
	"fmt"
	"math/big"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Controllers) macroSummary(ctx context.Context, in Input) (Result, error) {
	year, err := strconv.Atoi(in.Query.Get("fiscal_year"))
	if err != nil || year < 2000 || year > 2100 {
		return Result{}, fail(422, "Parameter kueri ringkasan makro tidak valid", "VALIDATION_ERROR (fiscal_year): Parameter fiscal_year wajib diisi dengan tahun antara 2000 hingga 2100")
	}
	cycle := in.Query.Get("budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	if !validCycle(cycle) {
		return Result{}, fail(422, "Siklus anggaran tidak valid", "VALIDATION_ERROR (budget_cycle)")
	}
	level, err := strconv.Atoi(in.Query.Get("level"))
	if in.Query.Get("level") == "" {
		level = 2
	} else if err != nil || level < 1 || level > 3 {
		return Result{}, fail(422, "Level wilayah tidak valid", "VALIDATION_ERROR (level): Nilai harus 1, 2, atau 3")
	}
	parent := in.Query.Get("parent_code")
	rows, err := s.DB.Query(ctx, `SELECT region_code,parent_code,region_name,region_level,total_allocated::text,total_spent::text,total_unspent::text,overall_absorption_rate::text,total_published_receipts,unclarified_anomalies_count
		FROM mv_macro_budget_summary WHERE fiscal_year=$1 AND budget_cycle=$2 AND region_level=$3 AND ($4='' OR parent_code=$4) ORDER BY region_code`, year, cycle, level, parent)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	regions := []map[string]any{}
	for rows.Next() {
		var code, name, allocated, spent, unspent, rate string
		var parentCode *string
		var regionLevel int
		var receipts, anomalies int64
		if err := rows.Scan(&code, &parentCode, &name, &regionLevel, &allocated, &spent, &unspent, &rate, &receipts, &anomalies); err != nil {
			return Result{}, err
		}
		regions = append(regions, map[string]any{
			"region_code": code, "parent_code": parentCode, "region_name": name, "region_level": regionLevel,
			"total_allocated": allocated, "total_spent": spent, "total_unspent": unspent,
			"overall_absorption_rate": rate, "total_published_receipts": receipts,
			"unclarified_anomalies_count": anomalies,
		})
	}
	if err := rows.Err(); err != nil {
		return Result{}, err
	}
	var allocated, spent, unspent, rate string
	var receipts, anomalies int64
	err = s.DB.QueryRow(ctx, `SELECT
		COALESCE(SUM(total_allocated),0)::text,
		COALESCE(SUM(total_spent),0)::text,
		COALESCE(SUM(total_unspent),0)::text,
		CASE WHEN COALESCE(SUM(total_allocated),0)>0 THEN ROUND(SUM(total_spent)/SUM(total_allocated)*100,2)::text ELSE '0.00' END,
		COALESCE(SUM(total_published_receipts),0),
		COALESCE(SUM(unclarified_anomalies_count),0)
		FROM mv_macro_budget_summary
		WHERE fiscal_year=$1 AND budget_cycle=$2 AND region_level=$3 AND ($4='' OR parent_code=$4)`,
		year, cycle, level, parent).Scan(&allocated, &spent, &unspent, &rate, &receipts, &anomalies)
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Ringkasan anggaran makro wilayah berhasil diambil", Data: map[string]any{
		"fiscal_year": year, "budget_cycle": cycle,
		"scope_totals": map[string]any{
			"total_allocated": allocated, "total_spent": spent, "total_unspent": unspent,
			"overall_absorption_rate": rate, "total_published_receipts": receipts,
			"unclarified_anomalies_count": anomalies,
		},
		"regions": regions,
	}}, nil
}

func (s *Controllers) sankey(ctx context.Context, in Input) (Result, error) {
	year, err := strconv.Atoi(in.Query.Get("fiscal_year"))
	if err != nil || year < 2000 || year > 2100 {
		return Result{}, fail(422, "Parameter tahun anggaran tidak valid", "VALIDATION_ERROR (fiscal_year)")
	}
	cycle := in.Query.Get("budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	if !validCycle(cycle) {
		return Result{}, fail(422, "Siklus anggaran tidak valid", "VALIDATION_ERROR (budget_cycle)")
	}
	region := in.Query.Get("region_code")
	if region == "" {
		region = "00"
	}
	var regionName string
	err = s.DB.QueryRow(ctx, `SELECT name FROM regions WHERE region_code=$1`, region).Scan(&regionName)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Wilayah tidak ditemukan", "REGION_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	rows, err := s.DB.Query(ctx, `SELECT sector_code,sector_name,allocated_amount::text,spent_amount::text,unspent_amount::text
		FROM budgets WHERE region_code=$1 AND fiscal_year=$2 AND budget_cycle=$3 AND allocated_amount>0 ORDER BY sector_code`, region, year, cycle)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	regionLabelSuffix := " (APBD)"
	if region == "00" {
		regionLabelSuffix = " (APBN)"
	}
	nodes := []map[string]any{
		{"id": "REGION:" + region, "label": regionName + regionLabelSuffix, "category": "REGION"},
		{"id": "STATUS:SPENT", "label": "Dana Dibelanjakan (Realisasi Kas)", "category": "OUTCOME"},
		{"id": "STATUS:UNSPENT", "label": "Sisa Mengendap (Belum Terserap)", "category": "OUTCOME"},
	}
	links := []map[string]any{}
	for rows.Next() {
		var sectorCode, sectorName, allocated, spent, unspent string
		if err := rows.Scan(&sectorCode, &sectorName, &allocated, &spent, &unspent); err != nil {
			return Result{}, err
		}
		sectorID := "SECTOR:" + sectorCode
		nodes = append(nodes, map[string]any{"id": sectorID, "label": sectorName, "category": "SECTOR"})
		links = append(links, map[string]any{"source": "REGION:" + region, "target": sectorID, "value": allocated})
		if decimalGreaterThanZero(spent) {
			links = append(links, map[string]any{"source": sectorID, "target": "STATUS:SPENT", "value": spent})
		}
		if decimalGreaterThanZero(unspent) {
			links = append(links, map[string]any{"source": sectorID, "target": "STATUS:UNSPENT", "value": unspent})
		}
	}
	if err := rows.Err(); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Data aliran dana Sankey Diagram berhasil diambil", Data: map[string]any{
		"region_code": region, "region_name": regionName, "fiscal_year": year,
		"budget_cycle": cycle, "nodes": nodes, "links": links,
	}}, nil
}

func decimalGreaterThanZero(value string) bool {
	r, ok := new(big.Rat).SetString(value)
	return ok && r.Sign() > 0
}

func (s *Controllers) listBudgets(ctx context.Context, in Input) (Result, error) {
	region := in.Query.Get("region_code")
	if region == "" {
		return Result{}, fail(422, "Parameter wilayah wajib diisi", "VALIDATION_ERROR (region_code)")
	}
	year, e := strconv.Atoi(in.Query.Get("fiscal_year"))
	if e != nil {
		return Result{}, fail(422, "Parameter tahun anggaran wajib diisi", "VALIDATION_ERROR (fiscal_year)")
	}
	cycle := in.Query.Get("budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	where := `WHERE region_code=$1 AND fiscal_year=$2 AND budget_cycle=$3`
	args := []any{region, year, cycle}
	if q := in.Query.Get("q"); q != "" {
		args = append(args, "%"+q+"%")
		where += fmt.Sprintf(` AND (sector_name ILIKE $%d OR sector_code ILIKE $%d)`, len(args), len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM budgets `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	sort := in.Query.Get("sort_by")
	if sort == "" {
		sort = "sector_code"
	}
	if sort != "sector_code" && sort != "allocated_amount" && sort != "absorption_rate" {
		return Result{}, fail(422, "Urutan tidak valid", "VALIDATION_ERROR (sort_by)")
	}
	order := strings.ToUpper(in.Query.Get("order"))
	if order == "" {
		order = "ASC"
	}
	if order != "ASC" && order != "DESC" {
		return Result{}, fail(422, "Urutan tidak valid", "VALIDATION_ERROR (order)")
	}
	args = append(args, limit, offset)
	rows, err := s.DB.Query(ctx, `SELECT id,region_code,fiscal_year,budget_cycle,sector_code,sector_name,allocated_amount::text,spent_amount::text,unspent_amount::text,absorption_rate::text,created_at,updated_at FROM budgets `+where+fmt.Sprintf(` ORDER BY %s %s LIMIT $%d OFFSET $%d`, sort, order, len(args)-1, len(args)), args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var code, cycle, sector, name, alloc, spent, unspent, rate string
		var fy int
		var created, updated any
		if err := rows.Scan(&id, &code, &fy, &cycle, &sector, &name, &alloc, &spent, &unspent, &rate, &created, &updated); err != nil {
			return Result{}, err
		}
		items = append(items, map[string]any{"id": id, "region_code": code, "fiscal_year": fy, "budget_cycle": cycle, "sector_code": sector, "sector_name": name, "allocated_amount": alloc, "spent_amount": spent, "unspent_amount": unspent, "absorption_rate": rate, "created_at": created, "updated_at": updated})
	}
	return Result{Status: 200, Message: "Daftar anggaran sektor berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}
func validBudgetAmounts(allocated, spent string) bool {
	a, okA := new(big.Rat).SetString(allocated)
	b, okB := new(big.Rat).SetString(spent)
	return okA && okB && a.Sign() >= 0 && b.Sign() >= 0 && b.Cmp(a) <= 0
}

func (s *Controllers) upsertBudget(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	region := deref(in.Claims.RegionCode)
	fy := intVal(in.Body, "fiscal_year", 0)
	cycle := str(in.Body, "budget_cycle")
	if cycle == "" {
		cycle = "MURNI"
	}
	sector := str(in.Body, "sector_code")
	name := str(in.Body, "sector_name")
	alloc := money(in.Body["allocated_amount"])
	spent := money(in.Body["spent_amount"])
	if fy < 2000 || fy > 2100 || !validCycle(cycle) || sector == "" || name == "" {
		return Result{}, fail(422, "Payload anggaran tidak valid", "VALIDATION_ERROR: fiscal_year, budget_cycle, sector_code, dan sector_name wajib valid")
	}
	if !validBudgetAmounts(alloc, spent) {
		return Result{}, fail(422, "Nominal anggaran tidak valid", "VALIDATION_ERROR: allocated_amount dan spent_amount harus >= 0 serta spent_amount tidak boleh melebihi allocated_amount")
	}
	var before map[string]any
	lookupErr := s.DB.QueryRow(ctx, `SELECT jsonb_build_object('allocated_amount',allocated_amount,'spent_amount',spent_amount,'sector_name',sector_name) FROM budgets WHERE region_code=$1 AND fiscal_year=$2 AND budget_cycle=$3 AND sector_code=$4`, region, fy, cycle, sector).Scan(&before)
	if lookupErr != nil && lookupErr != pgx.ErrNoRows {
		return Result{}, lookupErr
	}
	isNew := lookupErr == pgx.ErrNoRows
	var id uuid.UUID
	var unspent, absorption string
	var updatedAt time.Time
	err := s.DB.QueryRow(ctx, `INSERT INTO budgets(region_code,fiscal_year,budget_cycle,sector_code,sector_name,allocated_amount,spent_amount)
		VALUES($1,$2,$3,$4,$5,$6,$7)
		ON CONFLICT(region_code,fiscal_year,budget_cycle,sector_code)
		DO UPDATE SET sector_name=EXCLUDED.sector_name,allocated_amount=EXCLUDED.allocated_amount,spent_amount=EXCLUDED.spent_amount,updated_at=NOW()
		RETURNING id,unspent_amount::text,absorption_rate::text,updated_at`,
		region, fy, cycle, sector, name, alloc, spent).Scan(&id, &unspent, &absorption, &updatedAt)
	if err != nil {
		return Result{}, err
	}
	action, status, message := "UPDATE", 200, "Data anggaran sektor berhasil diperbarui"
	if isNew {
		action, status, message = "CREATE", 201, "Data anggaran sektor berhasil disimpan"
	}
	if err := s.audit(ctx, in, action, "BUDGET", id, map[string]any{
		"before": before,
		"after":  map[string]any{"allocated_amount": alloc, "spent_amount": spent, "unspent_amount": unspent, "absorption_rate": absorption, "sector_name": name},
	}); err != nil {
		return Result{}, err
	}
	return Result{Status: status, Message: message, Data: map[string]any{
		"id": id, "region_code": region, "fiscal_year": fy, "budget_cycle": cycle,
		"sector_code": sector, "sector_name": name, "allocated_amount": alloc,
		"spent_amount": spent, "unspent_amount": unspent, "absorption_rate": absorption,
		"updated_at": updatedAt,
	}}, nil
}

func (s *Controllers) updateBudget(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	var region string
	var before map[string]any
	err = s.DB.QueryRow(ctx, `SELECT region_code,jsonb_build_object('sector_name',sector_name,'allocated_amount',allocated_amount,'spent_amount',spent_amount) FROM budgets WHERE id=$1`, id).Scan(&region, &before)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Pos anggaran tidak ditemukan", "BUDGET_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if region != deref(in.Claims.RegionCode) {
		return Result{}, fail(403, "Akses anggaran ditolak", "JURISDICTION_VIOLATION: Pos anggaran berada di luar region_code Admin")
	}
	name := str(in.Body, "sector_name")
	alloc := money(in.Body["allocated_amount"])
	spent := money(in.Body["spent_amount"])
	if name == "" || !validBudgetAmounts(alloc, spent) {
		return Result{}, fail(422, "Nominal anggaran tidak valid", "VALIDATION_ERROR: sector_name wajib diisi, allocated_amount dan spent_amount harus >= 0, serta spent_amount tidak boleh melebihi allocated_amount")
	}
	var result map[string]any
	err = s.DB.QueryRow(ctx, `UPDATE budgets SET sector_name=COALESCE(NULLIF($1,''),sector_name),allocated_amount=$2,spent_amount=$3,updated_at=NOW() WHERE id=$4 RETURNING jsonb_build_object('id',id,'region_code',region_code,'fiscal_year',fiscal_year,'budget_cycle',budget_cycle,'sector_code',sector_code,'sector_name',sector_name,'allocated_amount',allocated_amount::text,'spent_amount',spent_amount::text,'unspent_amount',unspent_amount::text,'absorption_rate',absorption_rate::text,'updated_at',updated_at)`, name, alloc, spent, id).Scan(&result)
	if err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "UPDATE", "BUDGET", id, map[string]any{"before": before, "after": result}); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Pos anggaran berhasil diperbarui", Data: result}, nil
}
func (s *Controllers) refreshBudgetView(ctx context.Context, in Input) (Result, error) {
	_, err := s.DB.Exec(ctx, `REFRESH MATERIALIZED VIEW CONCURRENTLY mv_macro_budget_summary`)
	if err != nil {
		return Result{}, fmt.Errorf("refresh materialized view: %w", err)
	}
	var refreshedAt time.Time
	_ = s.DB.QueryRow(ctx, `SELECT NOW()`).Scan(&refreshedAt)
	return Result{Status: 200, Message: "Materialized view anggaran makro berhasil diperbarui", Data: map[string]any{
		"view_name": "mv_macro_budget_summary", "concurrent": true, "cache_invalidated": false, "refreshed_at": refreshedAt,
	}}, nil
}
