-- PANARA database schema, derived from DSS.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

DO $$ BEGIN CREATE TYPE budget_cycle_enum AS ENUM ('MURNI','PERUBAHAN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_status_enum AS ENUM ('BELUM_DIBAYAR','TERMIN','LUNAS'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE source_type_enum AS ENUM ('API_SYNC','MANUAL_ENTRY','FILE_UPLOAD'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE receipt_status_enum AS ENUM ('STAGING','PUBLISHED','ARCHIVED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE item_flag_status_enum AS ENUM ('NORMAL','HIGH_DEVIATION','CLARIFIED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ingestion_status_enum AS ENUM ('QUEUED','PROCESSING','WAITING_REVIEW','COMPLETED','FAILED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE news_status_enum AS ENUM ('DRAFT','PUBLISHED','ARCHIVED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE feedback_category_enum AS ENUM ('APRESIASI','PERTANYAAN','LAPORKAN_KEJANGGALAN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE feedback_status_enum AS ENUM ('VISIBLE','HIDDEN_MODERATION'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE audit_action_enum AS ENUM ('CREATE','UPDATE','PUBLISH','ARCHIVE','CLARIFY','RECONCILE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS regions (
  region_code VARCHAR(10) PRIMARY KEY,
  parent_code VARCHAR(10) REFERENCES regions(region_code) ON DELETE RESTRICT,
  name VARCHAR(150) NOT NULL,
  level SMALLINT NOT NULL CHECK (level IN (1,2,3)),
  ikk_index NUMERIC(6,4) NOT NULL DEFAULT 1.0000 CHECK (ikk_index > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_region_hierarchy CHECK ((level=1 AND parent_code IS NULL) OR (level>1 AND parent_code IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_regions_parent_code ON regions(parent_code);
CREATE INDEX IF NOT EXISTS idx_regions_level ON regions(level);

CREATE TABLE IF NOT EXISTS users (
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

CREATE TABLE IF NOT EXISTS admins (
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
CREATE INDEX IF NOT EXISTS idx_admins_region_code ON admins(region_code);

CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
  admin_id UUID REFERENCES admins(id) ON DELETE SET NULL,
  source_type source_type_enum NOT NULL,
  original_filename VARCHAR(255),
  gcs_raw_uri TEXT,
  status ingestion_status_enum NOT NULL DEFAULT 'QUEUED',
  total_rows_extracted INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_region_status ON ingestion_jobs(region_code,status);

CREATE TABLE IF NOT EXISTS budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
  fiscal_year SMALLINT NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
  budget_cycle budget_cycle_enum NOT NULL DEFAULT 'MURNI',
  sector_code VARCHAR(30) NOT NULL,
  sector_name VARCHAR(150) NOT NULL,
  allocated_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (allocated_amount >= 0),
  spent_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  unspent_amount NUMERIC(18,2) GENERATED ALWAYS AS (allocated_amount-spent_amount) STORED,
  absorption_rate NUMERIC(6,2) GENERATED ALWAYS AS (
    CASE WHEN allocated_amount > 0 THEN ROUND((spent_amount/allocated_amount)*100,2) ELSE 0 END
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_budgets_scope UNIQUE(region_code,fiscal_year,budget_cycle,sector_code),
  CONSTRAINT chk_budget_spent_le_alloc CHECK (spent_amount <= allocated_amount)
);
CREATE INDEX IF NOT EXISTS idx_budgets_region_year ON budgets(region_code,fiscal_year,budget_cycle);

CREATE TABLE IF NOT EXISTS receipts (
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
CREATE UNIQUE INDEX IF NOT EXISTS uq_receipts_idempotency_sp2d ON receipts(region_code,fiscal_year,sp2d_number)
  WHERE sp2d_number IS NOT NULL AND status <> 'ARCHIVED';
CREATE INDEX IF NOT EXISTS idx_receipts_region_year_status ON receipts(region_code,fiscal_year,status);
CREATE INDEX IF NOT EXISTS idx_receipts_transaction_date ON receipts(transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_receipts_vendor_hash ON receipts(vendor_npwp_hash);

CREATE TABLE IF NOT EXISTS receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  kbki_code VARCHAR(30),
  item_name VARCHAR(255) NOT NULL,
  specs_jsonb JSONB NOT NULL DEFAULT '{}'::jsonb,
  specs_embedding VECTOR(1536),
  qty NUMERIC(14,4) NOT NULL CHECK (qty > 0),
  unit VARCHAR(50) NOT NULL,
  unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
  total_price NUMERIC(18,2) GENERATED ALWAYS AS (ROUND(qty*unit_price,2)) STORED,
  benchmark_price NUMERIC(18,2),
  deviation_pct NUMERIC(8,2),
  similarity_score NUMERIC(5,4),
  flag_status item_flag_status_enum NOT NULL DEFAULT 'NORMAL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_receipt_items_receipt_id ON receipt_items(receipt_id);
CREATE INDEX IF NOT EXISTS idx_receipt_items_kbki_code ON receipt_items(kbki_code);
CREATE INDEX IF NOT EXISTS idx_receipt_items_flag_status ON receipt_items(flag_status) WHERE flag_status='HIGH_DEVIATION';
CREATE INDEX IF NOT EXISTS idx_receipt_items_specs_gin ON receipt_items USING GIN(specs_jsonb jsonb_path_ops);
CREATE INDEX IF NOT EXISTS idx_receipt_items_embedding_hnsw ON receipt_items USING HNSW(specs_embedding vector_cosine_ops) WHERE specs_embedding IS NOT NULL;

CREATE TABLE IF NOT EXISTS news (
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
CREATE INDEX IF NOT EXISTS idx_news_region_published ON news(region_code,published_at DESC) WHERE status='PUBLISHED';

CREATE TABLE IF NOT EXISTS news_receipts (
  news_id UUID NOT NULL REFERENCES news(id) ON DELETE CASCADE,
  receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  PRIMARY KEY(news_id,receipt_id)
);

CREATE TABLE IF NOT EXISTS feedbacks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID REFERENCES receipts(id) ON DELETE CASCADE,
  news_id UUID REFERENCES news(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  category feedback_category_enum NOT NULL,
  content TEXT NOT NULL CHECK (length(content) BETWEEN 5 AND 2000),
  upvote_count INTEGER NOT NULL DEFAULT 0 CHECK (upvote_count >= 0),
  status feedback_status_enum NOT NULL DEFAULT 'VISIBLE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_feedback_target CHECK ((receipt_id IS NOT NULL AND news_id IS NULL) OR (receipt_id IS NULL AND news_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_feedbacks_receipt_upvotes ON feedbacks(receipt_id,upvote_count DESC,created_at DESC) WHERE receipt_id IS NOT NULL AND status='VISIBLE';
CREATE INDEX IF NOT EXISTS idx_feedbacks_news_upvotes ON feedbacks(news_id,upvote_count DESC,created_at DESC) WHERE news_id IS NOT NULL AND status='VISIBLE';

CREATE TABLE IF NOT EXISTS feedback_votes (
  feedback_id UUID NOT NULL REFERENCES feedbacks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(feedback_id,user_id)
);

CREATE TABLE IF NOT EXISTS clarifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  feedback_id UUID REFERENCES feedbacks(id) ON DELETE SET NULL,
  admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
  region_code VARCHAR(10) NOT NULL REFERENCES regions(region_code) ON DELETE RESTRICT,
  statement TEXT NOT NULL CHECK (length(statement)>=10),
  attachment_url TEXT,
  is_pii_redacted BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_clarifications_receipt_id ON clarifications(receipt_id,created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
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
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type,entity_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_region_time ON audit_logs(region_code,created_at DESC);

CREATE TABLE IF NOT EXISTS refresh_tokens (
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
  CONSTRAINT chk_refresh_token_owner CHECK ((user_id IS NOT NULL AND admin_id IS NULL) OR (user_id IS NULL AND admin_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active ON refresh_tokens(user_id,expires_at) WHERE user_id IS NOT NULL AND is_revoked=FALSE;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_admin_active ON refresh_tokens(admin_id,expires_at) WHERE admin_id IS NOT NULL AND is_revoked=FALSE;

CREATE OR REPLACE FUNCTION fn_sync_feedback_upvote_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN UPDATE feedbacks SET upvote_count=upvote_count+1,updated_at=NOW() WHERE id=NEW.feedback_id; RETURN NEW; END IF;
  IF TG_OP='DELETE' THEN UPDATE feedbacks SET upvote_count=GREATEST(upvote_count-1,0),updated_at=NOW() WHERE id=OLD.feedback_id; RETURN OLD; END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_sync_feedback_upvote_count ON feedback_votes;
CREATE TRIGGER trg_sync_feedback_upvote_count AFTER INSERT OR DELETE ON feedback_votes FOR EACH ROW EXECUTE FUNCTION fn_sync_feedback_upvote_count();

CREATE OR REPLACE FUNCTION fn_enforce_clarification_jurisdiction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE admin_region VARCHAR(10); receipt_region VARCHAR(10);
BEGIN
  SELECT region_code INTO admin_region FROM admins WHERE id=NEW.admin_id;
  SELECT region_code INTO receipt_region FROM receipts WHERE id=NEW.receipt_id;
  IF admin_region IS NULL OR receipt_region IS NULL OR NEW.region_code<>admin_region OR NEW.region_code<>receipt_region THEN
    RAISE EXCEPTION 'clarification jurisdiction mismatch' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_enforce_clarification_jurisdiction ON clarifications;
CREATE TRIGGER trg_enforce_clarification_jurisdiction BEFORE INSERT OR UPDATE ON clarifications FOR EACH ROW EXECUTE FUNCTION fn_enforce_clarification_jurisdiction();

CREATE OR REPLACE FUNCTION fn_immutable_audit_logs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only' USING ERRCODE='42501'; END $$;
DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON audit_logs;
CREATE TRIGGER trg_immutable_audit_logs BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION fn_immutable_audit_logs();

DROP MATERIALIZED VIEW IF EXISTS mv_macro_budget_summary;
CREATE MATERIALIZED VIEW mv_macro_budget_summary AS
WITH b AS (
  SELECT region_code,fiscal_year,budget_cycle,
         SUM(allocated_amount)::NUMERIC(18,2) total_allocated,
         SUM(spent_amount)::NUMERIC(18,2) total_spent,
         SUM(unspent_amount)::NUMERIC(18,2) total_unspent
  FROM budgets GROUP BY region_code,fiscal_year,budget_cycle
),
r AS (
  SELECT region_code,fiscal_year,budget_cycle,COUNT(*) FILTER (WHERE status='PUBLISHED') total_published_receipts
  FROM receipts GROUP BY region_code,fiscal_year,budget_cycle
),
a AS (
  SELECT rc.region_code,rc.fiscal_year,rc.budget_cycle,
         COUNT(DISTINCT ri.id) FILTER (WHERE ri.flag_status='HIGH_DEVIATION' AND NOT EXISTS (
           SELECT 1 FROM clarifications c WHERE c.receipt_id=rc.id
         )) unclarified_anomalies_count
  FROM receipts rc JOIN receipt_items ri ON ri.receipt_id=rc.id
  GROUP BY rc.region_code,rc.fiscal_year,rc.budget_cycle
)
SELECT reg.region_code,reg.parent_code,reg.name region_name,reg.level region_level,
       b.fiscal_year,b.budget_cycle,b.total_allocated,b.total_spent,b.total_unspent,
       CASE WHEN b.total_allocated>0 THEN ROUND(b.total_spent/b.total_allocated*100,2) ELSE 0 END::NUMERIC(6,2) overall_absorption_rate,
       COALESCE(r.total_published_receipts,0)::BIGINT total_published_receipts,
       COALESCE(a.unclarified_anomalies_count,0)::BIGINT unclarified_anomalies_count
FROM b JOIN regions reg ON reg.region_code=b.region_code
LEFT JOIN r ON r.region_code=b.region_code AND r.fiscal_year=b.fiscal_year AND r.budget_cycle=b.budget_cycle
LEFT JOIN a ON a.region_code=b.region_code AND a.fiscal_year=b.fiscal_year AND a.budget_cycle=b.budget_cycle;
CREATE UNIQUE INDEX uq_mv_macro_budget_summary ON mv_macro_budget_summary(region_code,fiscal_year,budget_cycle);

-- The application role should receive INSERT but not UPDATE/DELETE on audit_logs.
-- Create a dedicated database role and grant matrix in deployment-specific SQL,
-- because credentials/role names are managed by the PostgreSQL administrator.
