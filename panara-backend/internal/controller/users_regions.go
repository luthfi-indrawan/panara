package controller

import (
	"context"
	"fmt"
	"net/mail"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/panara/backend/internal/security"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Controllers) getMe(ctx context.Context, in Input) (Result, error) {
	if err := s.requireUser(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Claims.Subject)
	if err != nil {
		return Result{}, err
	}
	var result map[string]any
	err = s.DB.QueryRow(ctx, `SELECT jsonb_build_object('id',id,'email',email,'full_name',full_name,'avatar_url',avatar_url,'auth_provider',auth_provider,'is_verified',is_verified,'created_at',created_at,'updated_at',updated_at) FROM users WHERE id=$1 AND is_banned=FALSE`, id).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Profil warga tidak ditemukan", "USER_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Profil warga berhasil diambil", Data: result}, nil
}
func (s *Controllers) updateMe(ctx context.Context, in Input) (Result, error) {
	if err := s.requireUser(in); err != nil {
		return Result{}, err
	}
	name, hasName := in.Body["full_name"]
	avatar, hasAvatar := in.Body["avatar_url"]
	if !hasName && !hasAvatar {
		return Result{}, fail(422, "Payload profil tidak valid", "VALIDATION_ERROR: full_name atau avatar_url wajib disertakan")
	}
	var n, a any
	if hasName {
		v, ok := name.(string)
		if !ok || len([]rune(strings.TrimSpace(v))) < 2 || len([]rune(v)) > 150 {
			return Result{}, fail(422, "Nama tidak valid", "VALIDATION_ERROR (full_name): Panjang nama harus 2..150 karakter")
		}
		sanitized := sanitizePlainText(v)
		if len([]rune(sanitized)) < 2 || len([]rune(sanitized)) > 150 {
			return Result{}, fail(422, "Nama tidak valid", "VALIDATION_ERROR (full_name): Nama setelah sanitasi harus 2..150 karakter")
		}
		n = sanitized
	}
	if hasAvatar {
		v, ok := avatar.(string)
		if !ok {
			return Result{}, fail(422, "URL avatar tidak valid", "VALIDATION_ERROR (avatar_url): URL HTTPS wajib valid")
		}
		if v != "" && !validHTTPSURL(v) {
			return Result{}, fail(422, "URL avatar tidak valid", "VALIDATION_ERROR (avatar_url): URL HTTPS harus valid")
		}
		a = v
	}
	id, err := parseUUID(in.Claims.Subject)
	if err != nil {
		return Result{}, err
	}
	var result map[string]any
	err = s.DB.QueryRow(ctx, `UPDATE users SET full_name=COALESCE($1,full_name),avatar_url=CASE WHEN $2::text IS NULL THEN avatar_url ELSE NULLIF($2,'') END,updated_at=NOW() WHERE id=$3 AND is_banned=FALSE RETURNING jsonb_build_object('id',id,'email',email,'full_name',full_name,'avatar_url',avatar_url,'auth_provider',auth_provider,'is_verified',is_verified,'updated_at',updated_at)`, n, a, id).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(403, "Akses akun ditolak", "ACCOUNT_BANNED: Akun warga tidak aktif")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Profil warga berhasil diperbarui", Data: result}, nil
}
func (s *Controllers) getAdminMe(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Claims.Subject)
	if err != nil {
		return Result{}, err
	}
	var result map[string]any
	err = s.DB.QueryRow(ctx, `SELECT jsonb_build_object('id',a.id,'email',a.email,'full_name',a.full_name,'nip',a.nip,'department_name',a.department_name,'is_active',a.is_active,'last_login_at',a.last_login_at,'region',jsonb_build_object('region_code',r.region_code,'name',r.name,'level',r.level,'parent_code',r.parent_code,'ikk_index',r.ikk_index)) FROM admins a JOIN regions r ON r.region_code=a.region_code WHERE a.id=$1`, id).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Profil Admin tidak ditemukan", "ADMIN_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	var active bool
	_ = s.DB.QueryRow(ctx, `SELECT is_active FROM admins WHERE id=$1`, id).Scan(&active)
	if !active {
		return Result{}, fail(403, "Akses Admin ditolak", "ADMIN_INACTIVE")
	}
	return Result{Status: 200, Message: "Profil Admin berhasil diambil", Data: result}, nil
}
func (s *Controllers) listAdmins(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	own := deref(in.Claims.RegionCode)
	var level int
	_ = s.DB.QueryRow(ctx, `SELECT level FROM regions WHERE region_code=$1`, own).Scan(&level)
	if level == 3 {
		return Result{}, fail(403, "Akses ditolak", "JURISDICTION_FORBIDDEN: Admin Kabupaten/Kota tidak memiliki sub-yurisdiksi")
	}
	target := strings.TrimSpace(in.Query.Get("region_code"))
	if target != "" && !inRegionScope(own, target) {
		return Result{}, fail(403, "Akses yurisdiksi ditolak", "JURISDICTION_FORBIDDEN")
	}
	where := `WHERE ($1='00' OR a.region_code=$1 OR a.region_code LIKE $1||'.%')`
	args := []any{own}
	if target != "" {
		where += ` AND a.region_code=$2`
		args = append(args, target)
	}
	if v := in.Query.Get("is_active"); v != "" {
		active, parseErr := strconv.ParseBool(v)
		if parseErr != nil {
			return Result{}, fail(422, "Filter status tidak valid", "VALIDATION_ERROR (is_active): Nilai harus true atau false")
		}
		args = append(args, active)
		where += fmt.Sprintf(` AND a.is_active=$%d`, len(args))
	}
	if q := in.Query.Get("q"); q != "" {
		args = append(args, "%"+q+"%")
		where += fmt.Sprintf(` AND (a.full_name ILIKE $%d OR a.email ILIKE $%d OR COALESCE(a.nip,'') ILIKE $%d OR COALESCE(a.department_name,'') ILIKE $%d)`, len(args), len(args), len(args), len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM admins a `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	args = append(args, limit, offset)
	rows, err := s.DB.Query(ctx, `SELECT jsonb_build_object(
		'id',a.id,'email',a.email,'full_name',a.full_name,'nip',a.nip,
		'department_name',a.department_name,'is_active',a.is_active,
		'last_login_at',a.last_login_at,'created_at',a.created_at,
		'region',jsonb_build_object('region_code',r.region_code,'name',r.name,'level',r.level)
	) FROM admins a JOIN regions r ON r.region_code=a.region_code `+where+fmt.Sprintf(` ORDER BY a.created_at DESC LIMIT $%d OFFSET $%d`, len(args)-1, len(args)), args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var v map[string]any
		if err := rows.Scan(&v); err != nil {
			return Result{}, err
		}
		items = append(items, v)
	}
	return Result{Status: 200, Message: "Daftar Admin berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}
func pageData(data any, page, limit int, total int64) map[string]any {
	pages := 0
	if limit > 0 {
		pages = int((total + int64(limit) - 1) / int64(limit))
	}
	return map[string]any{"data": data, "metadata": map[string]any{"page": page, "limit": limit, "total_items": total, "total_pages": pages, "has_next": page < pages, "has_prev": page > 1}}
}
func (s *Controllers) createAdmin(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	region, email, password, name := str(in.Body, "region_code"), strings.ToLower(str(in.Body, "email")), str(in.Body, "password"), str(in.Body, "full_name")
	if region == "" || email == "" || password == "" || name == "" {
		return Result{}, fail(422, "Payload Admin tidak lengkap", "VALIDATION_ERROR: region_code, email, password, dan full_name wajib diisi")
	}
	if parsed, parseErr := mail.ParseAddress(email); parseErr != nil || parsed.Address != email {
		return Result{}, fail(422, "Email Admin tidak valid", "VALIDATION_ERROR (email): Format email dinas tidak valid")
	}
	if len(password) < 12 || !regexp.MustCompile(`[A-Z]`).MatchString(password) || !regexp.MustCompile(`[a-z]`).MatchString(password) || !regexp.MustCompile(`[0-9]`).MatchString(password) || !regexp.MustCompile(`[^A-Za-z0-9]`).MatchString(password) {
		return Result{}, fail(422, "Kata sandi tidak memenuhi kebijakan", "VALIDATION_ERROR (password): Minimal 12 karakter dengan huruf besar, huruf kecil, angka, dan simbol")
	}
	own := deref(in.Claims.RegionCode)
	var ownLevel int
	if err := s.DB.QueryRow(ctx, `SELECT level FROM regions WHERE region_code=$1`, own).Scan(&ownLevel); err != nil {
		return Result{}, err
	}
	if ownLevel == 3 {
		return Result{}, fail(403, "Akses ditolak", "JURISDICTION_FORBIDDEN: Admin Kabupaten/Kota tidak dapat membuat Admin")
	}
	var exists bool
	err := s.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM regions WHERE region_code=$1)`, region).Scan(&exists)
	if err != nil {
		return Result{}, err
	}
	if !exists {
		return Result{}, fail(404, "Wilayah tidak ditemukan", "REGION_NOT_FOUND")
	}
	if !inRegionScope(own, region) {
		return Result{}, fail(403, "Akses yurisdiksi ditolak", "JURISDICTION_FORBIDDEN")
	}
	var duplicate bool
	_ = s.DB.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM admins WHERE lower(email)=lower($1))`, email).Scan(&duplicate)
	if duplicate {
		return Result{}, fail(409, "Email Admin sudah digunakan", "ADMIN_EMAIL_EXISTS")
	}
	hash, err := security.HashPassword(password)
	if err != nil {
		return Result{}, err
	}
	var id uuid.UUID
	var createdAt time.Time
	err = s.DB.QueryRow(ctx, `INSERT INTO admins(region_code,email,password_hash,full_name,nip,department_name) VALUES($1,$2,$3,$4,NULLIF($5,''),NULLIF($6,'')) RETURNING id,created_at`, region, email, hash, name, str(in.Body, "nip"), str(in.Body, "department_name")).Scan(&id, &createdAt)
	if err != nil {
		return Result{}, err
	}
	var regionName string
	var regionLevel int
	if err := s.DB.QueryRow(ctx, `SELECT name,level FROM regions WHERE region_code=$1`, region).Scan(&regionName, &regionLevel); err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "CREATE", "ADMIN", id, map[string]any{"before": nil, "after": map[string]any{"region_code": region, "email": email, "full_name": name}}); err != nil {
		return Result{}, err
	}
	return Result{Status: 201, Message: "Akun Admin instansi baru berhasil didaftarkan", Data: map[string]any{
		"id": id, "email": email, "full_name": name, "nip": nilIfEmpty(str(in.Body, "nip")),
		"department_name": nilIfEmpty(str(in.Body, "department_name")), "is_active": true,
		"created_at": createdAt, "region": map[string]any{"region_code": region, "name": regionName, "level": regionLevel},
	}}, nil
}
func (s *Controllers) updateAdminStatus(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	id, err := parseUUID(in.Params["id"])
	if err != nil {
		return Result{}, err
	}
	if id.String() == in.Claims.Subject {
		return Result{}, fail(400, "Perubahan status akun tidak diizinkan", "SELF_STATUS_CHANGE_FORBIDDEN: Anda tidak dapat mengubah status akun Admin milik Anda sendiri")
	}
	var ownLevel int
	if err := s.DB.QueryRow(ctx, `SELECT level FROM regions WHERE region_code=$1`, deref(in.Claims.RegionCode)).Scan(&ownLevel); err != nil {
		return Result{}, err
	}
	if ownLevel == 3 {
		return Result{}, fail(403, "Akses ditolak", "JURISDICTION_FORBIDDEN: Admin Kabupaten/Kota tidak dapat mengelola akun Admin lain")
	}
	active, ok := in.Body["is_active"].(bool)
	if !ok {
		return Result{}, fail(422, "Status tidak valid", "VALIDATION_ERROR (is_active): Boolean wajib diisi")
	}
	var region, email, fullName string
	var previous bool
	err = s.DB.QueryRow(ctx, `SELECT region_code,email,full_name,is_active FROM admins WHERE id=$1`, id).Scan(&region, &email, &fullName, &previous)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Admin tidak ditemukan", "ADMIN_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	if err = adminScope(in, region); err != nil {
		return Result{}, err
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `UPDATE admins SET is_active=$1,updated_at=NOW() WHERE id=$2`, active, id)
	if err != nil {
		return Result{}, err
	}
	revokedCount := int64(0)
	if !active {
		tag, updateErr := tx.Exec(ctx, `UPDATE refresh_tokens SET is_revoked=TRUE,revoked_reason='ADMIN_DEACTIVATED' WHERE admin_id=$1 AND is_revoked=FALSE`, id)
		if updateErr != nil {
			return Result{}, updateErr
		}
		revokedCount = tag.RowsAffected()
	}
	var updatedAt time.Time
	err = tx.QueryRow(ctx, `SELECT updated_at FROM admins WHERE id=$1`, id).Scan(&updatedAt)
	if err != nil {
		return Result{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Result{}, err
	}
	if err := s.audit(ctx, in, "UPDATE", "ADMIN", id, map[string]any{
		"before": map[string]any{"is_active": previous},
		"after":  map[string]any{"is_active": active, "reason": str(in.Body, "reason")},
	}); err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Status akun Admin berhasil diperbarui dan sesi aktif telah dicabut", Data: map[string]any{
		"id": id, "email": email, "full_name": fullName, "region_code": region,
		"is_active": active, "revoked_sessions_count": revokedCount, "updated_at": updatedAt,
	}}, nil
}

type Region struct {
	Code     string   `json:"region_code"`
	Parent   *string  `json:"parent_code"`
	Name     string   `json:"name"`
	Level    int      `json:"level"`
	IKK      string   `json:"ikk_index"`
	Children []Region `json:"children,omitempty"`
}

func (s *Controllers) listRegions(ctx context.Context, in Input) (Result, error) {
	where := `WHERE TRUE`
	args := []any{}
	if v := in.Query.Get("level"); v != "" {
		n, e := strconv.Atoi(v)
		if e != nil || n < 1 || n > 3 {
			return Result{}, fail(422, "Filter level tidak valid", "VALIDATION_ERROR (level)")
		}
		args = append(args, n)
		where += fmt.Sprintf(` AND level=$%d`, len(args))
	}
	if v := in.Query.Get("parent_code"); v != "" {
		args = append(args, v)
		where += fmt.Sprintf(` AND parent_code=$%d`, len(args))
	}
	if v := in.Query.Get("q"); v != "" {
		args = append(args, "%"+v+"%")
		where += fmt.Sprintf(` AND (name ILIKE $%d OR region_code ILIKE $%d)`, len(args), len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM regions `+where, args...).Scan(&total); err != nil {
		return Result{}, err
	}
	args = append(args, limit, offset)
	rows, err := s.DB.Query(ctx, `SELECT region_code,parent_code,name,level,ikk_index::text FROM regions `+where+fmt.Sprintf(` ORDER BY region_code LIMIT $%d OFFSET $%d`, len(args)-1, len(args)), args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []Region{}
	for rows.Next() {
		var v Region
		if err := rows.Scan(&v.Code, &v.Parent, &v.Name, &v.Level, &v.IKK); err != nil {
			return Result{}, err
		}
		items = append(items, v)
	}
	return Result{Status: 200, Message: "Daftar wilayah berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}
func (s *Controllers) regionTree(ctx context.Context, in Input) (Result, error) {
	rows, err := s.DB.Query(ctx, `SELECT region_code,parent_code,name,level,ikk_index::text FROM regions ORDER BY region_code`)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()

	all := map[string]*Region{}
	for rows.Next() {
		v := &Region{}
		if err := rows.Scan(&v.Code, &v.Parent, &v.Name, &v.Level, &v.IKK); err != nil {
			return Result{}, err
		}
		v.Children = []Region{}
		all[v.Code] = v
	}
	if err := rows.Err(); err != nil {
		return Result{}, err
	}

	codes := make([]string, 0, len(all))
	for code := range all {
		codes = append(codes, code)
	}
	sort.Strings(codes)

	// Proses dari level terdalam (kota/kabupaten) ke atas (provinsi -> nasional)
	// supaya saat provinsi di-copy ke parent, Children-nya sudah terisi.
	for i := len(codes) - 1; i >= 0; i-- {
		v := all[codes[i]]
		if v.Parent != nil {
			if parent := all[*v.Parent]; parent != nil {
				parent.Children = append(parent.Children, *v)
			}
		}
	}

	// Balik urutan Children agar tetap ascending (mis. 11.01, 11.02, dst.)
	for _, v := range all {
		for l, r := 0, len(v.Children)-1; l < r; l, r = l+1, r-1 {
			v.Children[l], v.Children[r] = v.Children[r], v.Children[l]
		}
	}

	roots := []Region{}
	for _, code := range codes {
		v := all[code]
		if v.Parent == nil {
			roots = append(roots, *v)
		}
	}

	return Result{Status: 200, Message: "Pohon hierarki wilayah berhasil diambil", Data: roots}, nil
}
func (s *Controllers) regionDetail(ctx context.Context, in Input) (Result, error) {
	code := in.Params["region_code"]
	var result map[string]any
	err := s.DB.QueryRow(ctx, `SELECT jsonb_build_object('region_code',region_code,'parent_code',parent_code,'name',name,'level',level,'ikk_index',ikk_index,'created_at',created_at,'updated_at',updated_at) FROM regions WHERE region_code=$1`, code).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Wilayah tidak ditemukan", "REGION_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Detail wilayah berhasil diambil", Data: result}, nil
}
func (s *Controllers) updateIKK(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	if deref(in.Claims.RegionCode) != "00" {
		return Result{}, fail(403, "Akses ditolak", "FORBIDDEN: Hanya Admin Pusat yang dapat memperbarui IKK")
	}
	code := in.Params["region_code"]
	ikk := str(in.Body, "ikk_index")
	if ikk == "" {
		return Result{}, fail(422, "Nilai IKK tidak valid", "VALIDATION_ERROR (ikk_index): Wajib diisi")
	}
	var result map[string]any
	err := s.DB.QueryRow(ctx, `UPDATE regions SET ikk_index=$1,updated_at=NOW() WHERE region_code=$2 AND $1::numeric>0 RETURNING jsonb_build_object('region_code',region_code,'name',name,'ikk_index',ikk_index)`, ikk, code).Scan(&result)
	if err == pgx.ErrNoRows {
		return Result{}, fail(404, "Wilayah tidak ditemukan", "REGION_NOT_FOUND")
	}
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 200, Message: "Indeks kemahalan wilayah berhasil diperbarui", Data: result}, nil
}
