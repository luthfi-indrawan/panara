BEGIN;

-- 1. EXTENSIONS

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 2. CUSTOM ENUM TYPES

CREATE TYPE budget_cycle_enum AS ENUM ('MURNI', 'PERUBAHAN');
CREATE TYPE payment_status_enum AS ENUM ('BELUM_DIBAYAR', 'TERMIN', 'LUNAS');
CREATE TYPE source_type_enum AS ENUM ('API_SYNC', 'MANUAL_ENTRY', 'FILE_UPLOAD');
CREATE TYPE receipt_status_enum AS ENUM ('STAGING', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE item_flag_status_enum AS ENUM ('NORMAL', 'HIGH_DEVIATION', 'CLARIFIED');
CREATE TYPE ingestion_status_enum AS ENUM ('QUEUED', 'PROCESSING', 'WAITING_REVIEW', 'COMPLETED', 'FAILED');
CREATE TYPE news_status_enum AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE feedback_category_enum AS ENUM ('APRESIASI', 'PERTANYAAN', 'LAPORKAN_KEJANGGALAN');
CREATE TYPE feedback_status_enum AS ENUM ('VISIBLE', 'HIDDEN_MODERATION');
CREATE TYPE audit_action_enum AS ENUM ('CREATE', 'UPDATE', 'PUBLISH', 'ARCHIVE', 'CLARIFY', 'RECONCILE');

-- 3. DOMAIN A: MASTER WILAYAH, AUTENTIKASI, & MANAJEMEN SESI

-- 4.1 Tabel regions (Hierarki Wilayah Standar Kemendagri & Kalibrator IKK BPS)
CREATE TABLE regions (
    region_code VARCHAR(10) PRIMARY KEY,
    parent_code VARCHAR(10) REFERENCES regions(region_code) ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    level SMALLINT NOT NULL CHECK (level IN (1, 2, 3)), -- 1: Pusat, 2: Provinsi, 3: Kab/Kota
    ikk_index NUMERIC(6,4) NOT NULL DEFAULT 1.0000 CHECK (ikk_index > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_region_hierarchy CHECK (
        (level = 1 AND parent_code IS NULL) OR
        (level > 1 AND parent_code IS NOT NULL)
    )
);

CREATE INDEX idx_regions_parent_code ON regions(parent_code);
CREATE INDEX idx_regions_level ON regions(level);

-- 4.2 Tabel users (Masyarakat Umum / Public Citizen)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    avatar_url TEXT,
    auth_provider VARCHAR(50) NOT NULL DEFAULT 'GOOGLE',
    provider_subject_id VARCHAR(255),
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_banned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4.3 Tabel admins (Perwakilan Pemerintah / Jurisdiction-Scoped)
CREATE TABLE admins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    nip VARCHAR(30),
    department_name VARCHAR(150),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_admins_region_code ON admins(region_code);

-- 4.15 Tabel refresh_tokens (Manajemen Sesi, Token Rotation, & Reuse Detection)
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id UUID NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    admin_id UUID REFERENCES admins(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    replaced_by_id UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_reason VARCHAR(100),
    user_agent TEXT,
    ip_address INET,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_refresh_token_owner CHECK (
        (user_id IS NOT NULL AND admin_id IS NULL) OR
        (user_id IS NULL AND admin_id IS NOT NULL)
    )
);

CREATE INDEX idx_refresh_tokens_family_id ON refresh_tokens(family_id);
CREATE INDEX idx_refresh_tokens_user_active ON refresh_tokens(user_id, expires_at)
    WHERE user_id IS NOT NULL AND is_revoked = FALSE;
CREATE INDEX idx_refresh_tokens_admin_active ON refresh_tokens(admin_id, expires_at)
    WHERE admin_id IS NOT NULL AND is_revoked = FALSE;

-- 4. DOMAIN B: ANGGARAN MAKRO, INGESTION PIPELINE, & NOTA KAS

-- 4.4 Tabel ingestion_jobs (Tracking Ekstraksi Dokumen Asinkron & API Sync)
CREATE TABLE ingestion_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    admin_id UUID REFERENCES admins(id) ON DELETE SET NULL,
    source_type source_type_enum NOT NULL,
    original_filename VARCHAR(255),
    gcs_raw_uri TEXT,
    status ingestion_status_enum NOT NULL DEFAULT 'QUEUED',
    total_rows_extracted INTEGER DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_ingestion_jobs_region_status ON ingestion_jobs(region_code, status);

-- 4.5 Tabel budgets (Pagu & Realisasi Makro per Sektor/Urusan)
CREATE TABLE budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    fiscal_year SMALLINT NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
    budget_cycle budget_cycle_enum NOT NULL DEFAULT 'MURNI',
    sector_code VARCHAR(30) NOT NULL,
    sector_name VARCHAR(150) NOT NULL,
    allocated_amount NUMERIC(18,2) NOT NULL DEFAULT 0.00 CHECK (allocated_amount >= 0),
    spent_amount NUMERIC(18,2) NOT NULL DEFAULT 0.00 CHECK (spent_amount >= 0),
    unspent_amount NUMERIC(18,2) GENERATED ALWAYS AS (allocated_amount - spent_amount) STORED,
    absorption_rate NUMERIC(6,2) GENERATED ALWAYS AS (
        CASE
            WHEN allocated_amount > 0 THEN ROUND((spent_amount / allocated_amount) * 100, 2)
            ELSE 0.00
        END
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_budgets_scope UNIQUE (region_code, fiscal_year, budget_cycle, sector_code)
);

CREATE INDEX idx_budgets_region_year ON budgets(region_code, fiscal_year, budget_cycle);

-- 4.6 Tabel receipts (Header Nota Kas / Digital Public Receipt)
CREATE TABLE receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    budget_id UUID REFERENCES budgets(id) ON DELETE SET NULL,
    ingestion_job_id UUID REFERENCES ingestion_jobs(id) ON DELETE SET NULL,
    fiscal_year SMALLINT NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
    budget_cycle budget_cycle_enum NOT NULL DEFAULT 'MURNI',
    sp2d_number VARCHAR(100),
    rup_code VARCHAR(50),
    opd_name VARCHAR(200),
    title VARCHAR(255) NOT NULL,
    vendor_name VARCHAR(200) NOT NULL,
    vendor_npwp_hash VARCHAR(64),
    transaction_date DATE NOT NULL,
    total_amount NUMERIC(18,2) NOT NULL CHECK (total_amount >= 0),
    payment_status payment_status_enum NOT NULL DEFAULT 'LUNAS',
    source_type source_type_enum NOT NULL,
    status receipt_status_enum NOT NULL DEFAULT 'STAGING',
    created_by UUID REFERENCES admins(id) ON DELETE SET NULL,
    verified_by UUID REFERENCES admins(id) ON DELETE SET NULL,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_receipts_idempotency_sp2d
    ON receipts (region_code, fiscal_year, sp2d_number)
    WHERE sp2d_number IS NOT NULL AND status != 'ARCHIVED';

CREATE INDEX idx_receipts_region_year_status ON receipts(region_code, fiscal_year, status);
CREATE INDEX idx_receipts_transaction_date ON receipts(transaction_date DESC);
CREATE INDEX idx_receipts_vendor_hash ON receipts(vendor_npwp_hash);

-- 4.7 Tabel receipt_items (Rincian Line-Item Nota Kas & Price Reality Check)
CREATE TABLE receipt_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    kbki_code VARCHAR(30),
    item_name VARCHAR(255) NOT NULL,
    specs_jsonb JSONB NOT NULL DEFAULT '{}'::jsonb,
    specs_embedding VECTOR(1536),
    qty NUMERIC(14,4) NOT NULL CHECK (qty > 0),
    unit VARCHAR(50) NOT NULL,
    unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(18,2) GENERATED ALWAYS AS (ROUND(qty * unit_price, 2)) STORED,
    benchmark_price NUMERIC(18,2),
    deviation_pct NUMERIC(8,2),
    similarity_score NUMERIC(5,4),
    flag_status item_flag_status_enum NOT NULL DEFAULT 'NORMAL',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_receipt_items_receipt_id ON receipt_items(receipt_id);
CREATE INDEX idx_receipt_items_kbki_code ON receipt_items(kbki_code);
CREATE INDEX idx_receipt_items_flag_status ON receipt_items(flag_status) WHERE flag_status = 'HIGH_DEVIATION';
CREATE INDEX idx_receipt_items_specs_gin ON receipt_items USING gin (specs_jsonb jsonb_path_ops);
CREATE INDEX idx_receipt_items_embedding_hnsw ON receipt_items USING hnsw (specs_embedding vector_cosine_ops);

-- 5. DOMAIN C: CIVIC NEWS, PARTISIPASI WARGA, & KLARIFIKASI RESMI

-- 4.8 Tabel news (Berita & Pembaruan Program Anggaran)
CREATE TABLE news (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    fiscal_year SMALLINT NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
    author_admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(280) NOT NULL UNIQUE,
    summary TEXT NOT NULL,
    content TEXT NOT NULL,
    cover_image_url TEXT,
    status news_status_enum NOT NULL DEFAULT 'DRAFT',
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_news_region_published ON news(region_code, published_at DESC) WHERE status = 'PUBLISHED';

-- 4.9 Tabel news_receipts (Relasi Many-to-Many Berita & Nota Kas)
CREATE TABLE news_receipts (
    news_id UUID NOT NULL REFERENCES news(id) ON DELETE CASCADE,
    receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    PRIMARY KEY (news_id, receipt_id)
);

-- 4.10 Tabel feedbacks (Masukan, Pertanyaan, & Laporan Kejanggalan Warga)
CREATE TABLE feedbacks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID REFERENCES receipts(id) ON DELETE CASCADE,
    news_id UUID REFERENCES news(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    category feedback_category_enum NOT NULL,
    content TEXT NOT NULL CHECK (char_length(content) BETWEEN 5 AND 2000),
    upvote_count INTEGER NOT NULL DEFAULT 0 CHECK (upvote_count >= 0),
    status feedback_status_enum NOT NULL DEFAULT 'VISIBLE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_feedback_target CHECK (
        (receipt_id IS NOT NULL AND news_id IS NULL) OR
        (receipt_id IS NULL AND news_id IS NOT NULL)
    )
);

CREATE INDEX idx_feedbacks_receipt_upvotes ON feedbacks(receipt_id, upvote_count DESC, created_at DESC)
    WHERE receipt_id IS NOT NULL AND status = 'VISIBLE';
CREATE INDEX idx_feedbacks_news_upvotes ON feedbacks(news_id, upvote_count DESC, created_at DESC)
    WHERE news_id IS NOT NULL AND status = 'VISIBLE';

-- 4.11 Tabel feedback_votes (Pencatat Upvote Unik Warga)
CREATE TABLE feedback_votes (
    feedback_id UUID NOT NULL REFERENCES feedbacks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (feedback_id, user_id)
);

-- 4.12 Tabel clarifications (Klarifikasi Resmi Instansi Pemerintah)
CREATE TABLE clarifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    feedback_id UUID REFERENCES feedbacks(id) ON DELETE SET NULL,
    admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    statement TEXT NOT NULL CHECK (char_length(statement) >= 10),
    attachment_url TEXT,
    is_pii_redacted BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_clarifications_receipt_id ON clarifications(receipt_id, created_at DESC);

-- 6. DOMAIN D: AUDIT KEAMANAN & ANALITIK MAKRO

-- 4.13 Tabel audit_logs (Immutable / Append-Only Audit Trail)
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
    region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
    action audit_action_enum NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    diff_payload JSONB NOT NULL,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_region_time ON audit_logs(region_code, created_at DESC);

-- 4.14 Materialized View mv_macro_budget_summary (Peta Choropleth & Sankey)
CREATE MATERIALIZED VIEW mv_macro_budget_summary AS
SELECT
    r.region_code,
    r.parent_code,
    r.name AS region_name,
    r.level AS region_level,
    b.fiscal_year,
    b.budget_cycle,
    COALESCE(SUM(b.allocated_amount), 0.00) AS total_allocated,
    COALESCE(SUM(b.spent_amount), 0.00) AS total_spent,
    COALESCE(SUM(b.unspent_amount), 0.00) AS total_unspent,
    CASE
        WHEN COALESCE(SUM(b.allocated_amount), 0) > 0
        THEN ROUND((SUM(b.spent_amount) / SUM(b.allocated_amount)) * 100, 2)
        ELSE 0.00
    END AS overall_absorption_rate,
    COUNT(DISTINCT rec.id) AS total_published_receipts,
    COUNT(DISTINCT ri.id) FILTER (WHERE ri.flag_status = 'HIGH_DEVIATION') AS unclarified_anomalies_count
FROM regions r
LEFT JOIN budgets b ON b.region_code = r.region_code
LEFT JOIN receipts rec ON rec.region_code = r.region_code
    AND rec.fiscal_year = b.fiscal_year
    AND rec.budget_cycle = b.budget_cycle
    AND rec.status = 'PUBLISHED'
LEFT JOIN receipt_items ri ON ri.receipt_id = rec.id
WHERE b.fiscal_year IS NOT NULL
GROUP BY r.region_code, r.parent_code, r.name, r.level, b.fiscal_year, b.budget_cycle;

CREATE UNIQUE INDEX uq_mv_macro_budget_summary
    ON mv_macro_budget_summary (region_code, fiscal_year, budget_cycle);

-- 7. DATABASE TRIGGERS (AUTOMATION & HARD CONSTRAINTS)

-- Trigger 1: Sinkronisasi otomatis upvote_count pada tabel feedbacks
CREATE OR REPLACE FUNCTION fn_sync_feedback_upvote_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE feedbacks SET upvote_count = upvote_count + 1 WHERE id = NEW.feedback_id;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE feedbacks SET upvote_count = GREATEST(upvote_count - 1, 0) WHERE id = OLD.feedback_id;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sync_feedback_upvote_count
AFTER INSERT OR DELETE ON feedback_votes
FOR EACH ROW EXECUTE FUNCTION fn_sync_feedback_upvote_count();

-- Trigger 2: Penegakan isolasi yurisdiksi keras untuk Klarifikasi Resmi Pemerintah
CREATE OR REPLACE FUNCTION fn_enforce_clarification_jurisdiction()
RETURNS TRIGGER AS $$
DECLARE
    v_receipt_region VARCHAR(10);
    v_admin_region VARCHAR(10);
BEGIN
    SELECT region_code INTO v_receipt_region FROM receipts WHERE id = NEW.receipt_id;
    SELECT region_code INTO v_admin_region FROM admins WHERE id = NEW.admin_id;

    IF v_receipt_region IS NULL THEN
        RAISE EXCEPTION 'Nota Kas tidak ditemukan.';
    END IF;

    IF NEW.region_code != v_receipt_region OR v_admin_region != v_receipt_region THEN
        RAISE EXCEPTION 'PELANGGARAN YURISDIKSI: Admin wilayah (%) tidak berhak mengklarifikasi Nota Kas milik wilayah (%).',
            v_admin_region, v_receipt_region;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_enforce_clarification_jurisdiction
BEFORE INSERT OR UPDATE ON clarifications
FOR EACH ROW EXECUTE FUNCTION fn_enforce_clarification_jurisdiction();

-- Trigger 3: Proteksi Immutability pada tabel audit_logs (Mencegah UPDATE & DELETE)
CREATE OR REPLACE FUNCTION fn_prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'SECURITY VIOLATION: Tabel audit_logs bersifat append-only dan tidak dapat diubah atau dihapus.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_immutable_audit_logs
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION fn_prevent_audit_log_modification();

-- 8. DATABASE ROLES & ACCESS CONTROL (PRINCIPLE OF LEAST PRIVILEGE)

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'sakunegara_app_rw') THEN
        CREATE ROLE sakunegara_app_rw LOGIN PASSWORD 'CHANGE_ME_IN_SECRET_MANAGER';
    END IF;

    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'sakunegara_ai_ro') THEN
        CREATE ROLE sakunegara_ai_ro LOGIN PASSWORD 'CHANGE_ME_IN_SECRET_MANAGER';
    END IF;

    EXECUTE format('GRANT CONNECT ON DATABASE %I TO sakunegara_app_rw', current_database());
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO sakunegara_ai_ro', current_database());
END
$$;

-- A. Hak Akses Core Backend Golang (sakunegara_app_rw)
GRANT USAGE ON SCHEMA public TO sakunegara_app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sakunegara_app_rw;
GRANT SELECT ON mv_macro_budget_summary TO sakunegara_app_rw;
REVOKE UPDATE, DELETE ON audit_logs FROM sakunegara_app_rw;

-- B. Hak Akses AI Forensic Auditor Agent (sakunegara_ai_ro - Strict Read-Only)
GRANT USAGE ON SCHEMA public TO sakunegara_ai_ro;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sakunegara_ai_ro;
GRANT SELECT ON
    regions,
    budgets,
    receipts,
    receipt_items,
    news,
    news_receipts,
    clarifications,
    mv_macro_budget_summary
TO sakunegara_ai_ro;

-- Akses terbatas pada feedbacks (tanpa mengekspos user_id)
GRANT SELECT (id, receipt_id, news_id, category, content, upvote_count, status, created_at)
    ON feedbacks TO sakunegara_ai_ro;

-- Pengamanan batas waktu kueri maksimal 5 detik untuk AI Agent
ALTER ROLE sakunegara_ai_ro SET statement_timeout = '5000';

COMMIT;