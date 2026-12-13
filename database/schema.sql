-- Famous Auto Glass — production Postgres schema
-- PostgreSQL is the FINAL authoritative database (P0 audit correction
-- 2026-12-13). Cloudflare D1 is REJECTED as primary DB (no second primary).
-- Status: DESIGN ONLY, not applied to any hosted database yet.
-- Apply: database/apply-neon.sh (idempotent). API still on SQLite until
-- Postgres driver wiring lands; do not point real leads here before RLS test.
-- Local dev mirrors these tables in SQLite (apps/api/server.js).
-- Every table carries tenant_id so Row Level Security can isolate businesses
-- when this becomes multi-tenant. One authoritative database only.
-- Recording OFF by default: calls.recording_url stays NULL until policy approved.
-- AI never promises price: leads.price_promised_by_ai has CHECK (= false).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS tenants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  slug        text UNIQUE, -- local SQLite tenant_id slug maps to this row
  timezone    text NOT NULL DEFAULT 'America/Toronto',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  name        text,
  phone       text NOT NULL,
  email       text,
  city        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone),
  UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS vehicles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  customer_id uuid,
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id),
  UNIQUE (id, tenant_id),
  year        int CHECK (year BETWEEN 1980 AND 2100),
  make        text,
  model       text,
  trim        text,
  vin         text CHECK (vin IS NULL OR vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  vin_status  text NOT NULL DEFAULT 'not_given'
              CHECK (vin_status IN ('verified','unverified','not_given')),
  features    jsonb NOT NULL DEFAULT '{}'::jsonb, -- adas_camera, rain_sensor, heated, hud
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS calls (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants(id),
  provider_call_id  text NOT NULL,               -- idempotency key (e.g. Twilio CallSid)
  caller_phone      text NOT NULL,
  source            text NOT NULL DEFAULT 'voice_ai_after_hours',
  outcome           text CHECK (outcome IN
    ('INITIATED','RINGING_HUMAN','HUMAN_ANSWERED','AI_ANSWERED',
     'TRANSFERRED','COMPLETED','DISCONNECTED','FAILED')),
  language          text NOT NULL DEFAULT 'en-CA',
  recording_url     text,                        -- NULL = recording off (default)
  transcript        text,
  duration_sec      int CHECK (duration_sec IS NULL OR duration_sec >= 0),
  est_cost_cents    int CHECK (est_cost_cents IS NULL OR est_cost_cents >= 0),
  cost_flags        jsonb NOT NULL DEFAULT '[]'::jsonb,                        -- only if transcription approved
  started_at        timestamptz,
  ended_at          timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider_call_id),          -- duplicate webhook = one record
  UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS leads (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES tenants(id),
  call_id               uuid,
  customer_id           uuid,
  vehicle_id            uuid,
  FOREIGN KEY (call_id, tenant_id) REFERENCES calls(id, tenant_id),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id),
  UNIQUE (id, tenant_id),
  status                text NOT NULL DEFAULT 'NEW' CHECK (status IN
    ('NEW','CONTACTED','QUOTE_PENDING','QUOTE_SENT','APPROVED','DECLINED',
     'CLOSED','NEEDS_REVIEW','UNREACHABLE','DUPLICATE_REVIEW','CANCELLED')),
  intent                text NOT NULL DEFAULT 'quotation',
  service_needed        text,
  glass_position        text,
  damage_type           text,
  city                  text,
  nearest_intersection  text,
  mobile_service        boolean,
  paying                text CHECK (paying IN ('insurance','customer_himself','not_asked')),
  urgency_class         text NOT NULL DEFAULT 'normal' CHECK (urgency_class IN
    ('normal','high_priority','accident_related','critical_safety')),
  summary_two_lines     text,
  missing_fields        jsonb NOT NULL DEFAULT '[]'::jsonb,
  price_promised_by_ai  boolean NOT NULL DEFAULT false
                        CHECK (price_promised_by_ai = false),  -- hard guardrail
  preferred_timing      text,
  message_consent       boolean,
  assigned_to           text,
  follow_up_at          timestamptz,
  knowledge_gap         boolean NOT NULL DEFAULT false,
  callback_at           timestamptz,
  is_demo               boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_tenant_status_idx ON leads (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS quotes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  lead_id       uuid NOT NULL,
  FOREIGN KEY (lead_id, tenant_id) REFERENCES leads(id, tenant_id),
  UNIQUE (id, tenant_id),
  price_cents   int NOT NULL CHECK (price_cents > 0),  -- technician-entered only
  currency      text NOT NULL DEFAULT 'CAD',
  tax_note      text,
  sent_via      text CHECK (sent_via IN ('whatsapp','sms','email','phone')),
  approved_by   text NOT NULL,                   -- authenticated user id from auth, never request body
  delivery_status text NOT NULL DEFAULT 'RECORDED_NOT_SENT'
                CHECK (delivery_status IN ('RECORDED_NOT_SENT','QUEUED','SENT','FAILED')),
  sent_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  lead_id       uuid NOT NULL,
  FOREIGN KEY (lead_id, tenant_id) REFERENCES leads(id, tenant_id),
  UNIQUE (id, tenant_id),
  quote_id      uuid REFERENCES quotes(id),
  status        text NOT NULL DEFAULT 'PENDING_SCHEDULING' CHECK (status IN
    ('PENDING_SCHEDULING','SCHEDULED','ASSIGNED','EN_ROUTE','IN_PROGRESS',
     'WAITING_FOR_PARTS','CALIBRATION_REQUIRED','COMPLETED','CANCELLED')),
  scheduled_for timestamptz,                     -- only after availability checked
  technician    text,  -- legacy label; assigned_user_id is the real identity
  assigned_user_id uuid,  -- FK to users(id, tenant_id) added below
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  lead_id       uuid,
  FOREIGN KEY (lead_id, tenant_id) REFERENCES leads(id, tenant_id),
  channel       text NOT NULL CHECK (channel IN ('whatsapp','email','sms','dashboard')),
  status        text NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','SENT','FAILED','RETRYING')),
  attempts      int NOT NULL DEFAULT 0,
  last_error    text,
  provider_message_id text,
  dedupe_key    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz,
  UNIQUE (tenant_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  actor       text NOT NULL,                     -- 'ai' | 'technician' | 'owner' | 'system'
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb, -- PII-safe: no VIN/full phone in logs
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Staff identities + roles (approved_by / assigned_user_id reference these)
CREATE TABLE IF NOT EXISTS users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  role        text NOT NULL CHECK (role IN ('owner','manager','technician','ai')),
  display_name text,
  email       text,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, email)
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jobs_assigned_user_fk') THEN
    ALTER TABLE jobs ADD CONSTRAINT jobs_assigned_user_fk
      FOREIGN KEY (assigned_user_id, tenant_id) REFERENCES users(id, tenant_id);
  END IF;
END $$;

-- Every provider webhook event: duplicate / out-of-order protection + audit
CREATE TABLE IF NOT EXISTS webhook_events (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants(id),
  provider          text NOT NULL,
  provider_event_id text NOT NULL,
  event_type        text NOT NULL,
  payload_hash      text,
  status            text NOT NULL DEFAULT 'PROCESSED'
                    CHECK (status IN ('RECEIVED','PROCESSED','FAILED','DUPLICATE')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider, provider_event_id, event_type)
);

-- Transactional outbox: written in the SAME transaction as the lead;
-- delivery worker retries from here, so alerts cannot be lost on crash.
CREATE TABLE IF NOT EXISTS outbox (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  lead_id     uuid,
  kind        text NOT NULL,
  channel     text NOT NULL CHECK (channel IN ('whatsapp','email','sms','dashboard')),
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,  -- no VIN/full PII in alerts
  status      text NOT NULL DEFAULT 'PENDING'
              CHECK (status IN ('PENDING','SENT','FAILED','RETRYING')),
  attempts    int NOT NULL DEFAULT 0,
  last_error  text,
  next_attempt_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  sent_at     timestamptz,
  FOREIGN KEY (lead_id, tenant_id) REFERENCES leads(id, tenant_id),
  UNIQUE (tenant_id, lead_id, kind, channel)
);

-- Customer history without risky auto-merge: phone match only SUGGESTS,
-- a human/system review confirms before records merge (shared family phones).
CREATE TABLE IF NOT EXISTS customer_activity (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  customer_id uuid,
  lead_id     uuid,
  event       text NOT NULL,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, tenant_id) REFERENCES customers(id, tenant_id),
  FOREIGN KEY (lead_id, tenant_id) REFERENCES leads(id, tenant_id)
);

-- Row Level Security: REAL policies (not comments). App must set
-- app.tenant_id per request/transaction: SET LOCAL app.tenant_id = '<uuid>';
-- Missing setting = current_setting(...,true) is NULL = no rows visible.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customers','vehicles','calls','leads','quotes',
    'jobs','notifications','audit_log','users','webhook_events','outbox',
    'customer_activity']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I '
      'USING (tenant_id = current_setting(''app.tenant_id'', true)::uuid) '
      'WITH CHECK (tenant_id = current_setting(''app.tenant_id'', true)::uuid)', t);
  END LOOP;
END $$;
-- tenants table itself: app role gets no blanket access; manage via admin.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_self ON tenants;
CREATE POLICY tenant_self ON tenants
  USING (id = current_setting('app.tenant_id', true)::uuid);
