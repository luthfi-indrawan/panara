package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"
)

func (s *Controllers) createAudit(ctx context.Context, in Input) (Result, error) {
	// This operation is reachable only through the internal-token middleware.
	adminID, err := parseUUID(str(in.Body, "admin_id"))
	if err != nil {
		return Result{}, err
	}
	region := str(in.Body, "region_code")
	entityID, err := parseUUID(str(in.Body, "entity_id"))
	if err != nil {
		return Result{}, err
	}
	action := str(in.Body, "action")
	entity := str(in.Body, "entity_type")
	allowed := map[string]bool{"CREATE": true, "UPDATE": true, "PUBLISH": true, "ARCHIVE": true, "CLARIFY": true, "RECONCILE": true}
	if !allowed[action] || region == "" || entity == "" {
		return Result{}, fail(422, "Payload audit tidak valid", "VALIDATION_ERROR: action, region_code, entity_type wajib valid")
	}
	diff, err := json.Marshal(in.Body["diff_payload"])
	if err != nil {
		return Result{}, err
	}
	var id uuid.UUID
	err = s.DB.QueryRow(ctx, `INSERT INTO audit_logs(admin_id,region_code,action,entity_type,entity_id,diff_payload,ip_address,user_agent) VALUES($1,$2,$3,$4,$5,$6,NULLIF($7,'')::inet,NULLIF($8,'')) RETURNING id`, adminID, region, action, entity, entityID, diff, str(in.Body, "ip_address"), str(in.Body, "user_agent")).Scan(&id)
	if err != nil {
		return Result{}, err
	}
	return Result{Status: 201, Message: "Log audit berhasil dicatat", Data: map[string]any{"id": id}}, nil
}
func (s *Controllers) listAudit(ctx context.Context, in Input) (Result, error) {
	if err := s.requireAdmin(in); err != nil {
		return Result{}, err
	}
	where := `WHERE ($1='00' OR region_code=$1 OR region_code LIKE $1||'.%')`
	args := []any{deref(in.Claims.RegionCode)}
	for key, col := range map[string]string{"action": "action", "entity_type": "entity_type"} {
		if v := in.Query.Get(key); v != "" {
			args = append(args, v)
			where += fmt.Sprintf(` AND %s=$%d`, col, len(args))
		}
	}
	if v := in.Query.Get("admin_id"); v != "" {
		adminID, parseErr := parseUUID(v)
		if parseErr != nil {
			return Result{}, parseErr
		}
		args = append(args, adminID)
		where += fmt.Sprintf(` AND admin_id=$%d`, len(args))
	}
	if v := in.Query.Get("date_from"); v != "" {
		date, parseErr := time.Parse(time.RFC3339, v)
		if parseErr != nil {
			return Result{}, fail(422, "Tanggal tidak valid", "VALIDATION_ERROR (date_from): Format ISO-8601 wajib digunakan")
		}
		args = append(args, date)
		where += fmt.Sprintf(` AND created_at >= $%d`, len(args))
	}
	if v := in.Query.Get("date_to"); v != "" {
		date, parseErr := time.Parse(time.RFC3339, v)
		if parseErr != nil {
			return Result{}, fail(422, "Tanggal tidak valid", "VALIDATION_ERROR (date_to): Format ISO-8601 wajib digunakan")
		}
		args = append(args, date)
		where += fmt.Sprintf(` AND created_at <= $%d`, len(args))
	}
	page, limit, offset := pagination(in.Query)
	var total int64
	if err := s.DB.QueryRow(ctx, `SELECT count(*) FROM audit_logs `+where, args...).Scan(&total); err != nil {
		log.Printf("error query 1: %v", err)
		return Result{}, err
	}
	args = append(args, limit, offset)
	rows, err := s.DB.Query(ctx, `SELECT id,admin_id,region_code,action,entity_type,entity_id,diff_payload,ip_address::text,created_at FROM audit_logs `+where+fmt.Sprintf(` ORDER BY created_at DESC LIMIT $%d OFFSET $%d`, len(args)-1, len(args)), args...)
	if err != nil {
		log.Printf("error query 2: %v", err)
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id, adminID, entityID uuid.UUID
		var region, action, entity string
		var diff map[string]any
		var ip *string
		var created time.Time
		if err := rows.Scan(&id, &adminID, &region, &action, &entity, &entityID, &diff, &ip, &created); err != nil {
			log.Printf("error query 3: %v", err)
			return Result{}, err
		}
		items = append(items, map[string]any{"id": id, "admin_id": adminID, "region_code": region, "action": action, "entity_type": entity, "entity_id": entityID, "diff_payload": diff, "ip_address": ip, "created_at": created})
	}
	return Result{Status: 200, Message: "Daftar log audit berhasil diambil", Data: pageData(items, page, limit, total)}, rows.Err()
}
func (s *Controllers) entityAudit(ctx context.Context, in Input) (Result, error) {
	id, err := parseUUID(in.Params["entity_id"])
	if err != nil {
		return Result{}, err
	}
	rows, err := s.DB.Query(ctx, `SELECT al.id,al.action,al.entity_type,al.diff_payload,a.full_name,COALESCE(a.department_name,''),al.created_at FROM audit_logs al JOIN admins a ON a.id=al.admin_id WHERE al.entity_id=$1 AND al.entity_type IN ('RECEIPT','CLARIFICATION') ORDER BY al.created_at ASC`, id)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var action, entity, name, dept string
		var diff map[string]any
		var created time.Time
		if err := rows.Scan(&id, &action, &entity, &diff, &name, &dept, &created); err != nil {
			return Result{}, err
		}
		items = append(items, map[string]any{"id": id, "action": action, "entity_type": entity, "actor": map[string]any{"full_name": name, "department_name": dept}, "diff_payload": diff, "created_at": created})
	}
	return Result{Status: 200, Message: "Jejak kronologis perubahan Nota Kas berhasil diambil", Data: items}, rows.Err()
}
