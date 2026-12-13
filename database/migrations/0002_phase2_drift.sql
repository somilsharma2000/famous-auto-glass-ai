-- Phase 2 drift fix (F-17): columns added locally after baseline schema.
-- Idempotent; safe on fresh (schema.sql already has them) or old DBs.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS slug text UNIQUE;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS duration_sec int;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS est_cost_cents int;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS cost_flags jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS preferred_timing text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS message_consent boolean;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS assigned_to text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS follow_up_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS knowledge_gap boolean NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS callback_at timestamptz;
ALTER TABLE outbox ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('owner','manager','technician','ai'));
