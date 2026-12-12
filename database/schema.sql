-- Famous Auto Glass — production Postgres schema (Phase 3 design)
-- Status: DESIGN ONLY, not applied to any hosted database yet (2026-12-13).
-- Local dev mirrors these tables in SQLite (apps/api/server.js).
-- Every table carries tenant_id so Row Level Security can isolate businesses
-- when this becomes multi-tenant. One authoritative database only.
-- Recording OFF by default: calls.recording_url stays NULL until policy approved.
-- AI never promises price: leads.price_promised_by_ai has CHECK (= false).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE tenants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  timezone    text NOT NULL DEFAULT 'America/Toronto',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  name        text,
  phone       text NOT NULL,
  email       text,
  city        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone)
);

CREATE TABLE vehicles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  customer_id uuid REFERENCES customers(id),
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

CREATE TABLE calls (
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
  transcript        text,                        -- only if transcription approved
  started_at        timestamptz,
  ended_at          timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider_call_id)           -- duplicate webhook = one record
);

CREATE TABLE leads (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES tenants(id),
  call_id               uuid REFERENCES calls(id),
  customer_id           uuid REFERENCES customers(id),
  vehicle_id            uuid REFERENCES vehicles(id),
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
  is_demo               boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX leads_tenant_status_idx ON leads (tenant_id, status, created_at DESC);

CREATE TABLE quotes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  lead_id       uuid NOT NULL REFERENCES leads(id),
  price_cents   int NOT NULL CHECK (price_cents > 0),  -- technician-entered only
  currency      text NOT NULL DEFAULT 'CAD',
  tax_note      text,
  sent_via      text CHECK (sent_via IN ('whatsapp','sms','email','phone')),
  approved_by   text NOT NULL,                   -- technician who approved sending
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  lead_id       uuid NOT NULL REFERENCES leads(id),
  quote_id      uuid REFERENCES quotes(id),
  status        text NOT NULL DEFAULT 'PENDING_SCHEDULING' CHECK (status IN
    ('PENDING_SCHEDULING','SCHEDULED','ASSIGNED','EN_ROUTE','IN_PROGRESS',
     'WAITING_FOR_PARTS','CALIBRATION_REQUIRED','COMPLETED','CANCELLED')),
  scheduled_for timestamptz,                     -- only after availability checked
  technician    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  lead_id       uuid REFERENCES leads(id),
  channel       text NOT NULL CHECK (channel IN ('whatsapp','email','sms','dashboard')),
  status        text NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','SENT','FAILED','RETRYING')),
  attempts      int NOT NULL DEFAULT 0,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz
);

CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  actor       text NOT NULL,                     -- 'ai' | 'technician' | 'owner' | 'system'
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb, -- PII-safe: no VIN/full phone in logs
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Row Level Security (enable when hosted; app sets app.tenant_id per request):
-- ALTER TABLE customers ENABLE ROW LEVEL SECURITY;  -- repeat per table
-- CREATE POLICY tenant_isolation ON customers
--   USING (tenant_id = current_setting('app.tenant_id')::uuid);
