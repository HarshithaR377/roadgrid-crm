-- ============================================================================
-- ROADGRID CRM — PostgreSQL schema
-- Mirrors the entities and enums used by the React/TypeScript frontend
-- (src/types/*.ts). Run via `npm run migrate`.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto"; -- gen_random_uuid()

-- ===================== Enums =====================

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('ADMIN', 'SUPPORT_AGENT', 'ENGINEER', 'MANAGER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE priority AS ENUM ('Low', 'Medium', 'High', 'Critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_status AS ENUM (
    'New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Escalated', 'Resolved', 'Closed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE complaint_category AS ENUM (
    'Charger Not Working', 'Charging Failure', 'App Not Working', 'RFID Issue',
    'Display Issue', 'Payment Issue', 'Connectivity Issue', 'Installation Issue',
    'Physical Damage', 'Overheating', 'Other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_source AS ENUM (
    'Phone Call', 'WhatsApp', 'Email', 'Website', 'Mobile App', 'Engineer', 'Customer Portal'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE charger_type AS ENUM ('AC', 'DC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE charger_status AS ENUM ('Online', 'Offline', 'Fault', 'Under Maintenance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE engineer_availability AS ENUM ('Available', 'Busy');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE engineer_specialization AS ENUM ('AC Chargers', 'DC Chargers');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE escalation_level AS ENUM (
    'Level 1 – Support Engineer', 'Level 2 – Senior Engineer',
    'Level 3 – Technical Team', 'Level 4 – Management'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE communication_channel AS ENUM ('SMS', 'Email', 'WhatsApp');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE troubleshoot_result AS ENUM ('Passed', 'Failed', 'Not Applicable', 'Pending');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE attachment_type AS ENUM ('photo', 'video', 'doc', 'image');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ===================== Users (auth) =====================

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          user_role NOT NULL DEFAULT 'SUPPORT_AGENT',
  engineer_id   TEXT NULL, -- links a login to an engineers row, if role = ENGINEER
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===================== Customers =====================

CREATE TABLE IF NOT EXISTS customers (
  id         TEXT PRIMARY KEY, -- e.g. RG-CUS-0001
  name       TEXT NOT NULL,
  company    TEXT NOT NULL,
  phone      TEXT NOT NULL,
  email      TEXT NOT NULL,
  location   TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_location ON customers (location);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers (lower(name));

-- ===================== Engineers =====================

CREATE TABLE IF NOT EXISTS engineers (
  id             TEXT PRIMARY KEY, -- e.g. ENG-001
  name           TEXT NOT NULL,
  emp_id         TEXT NOT NULL UNIQUE,
  location       TEXT NOT NULL,
  specialization engineer_specialization NOT NULL,
  status         engineer_availability NOT NULL DEFAULT 'Available',
  phone          TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Guarded so re-running `npm run migrate` on an existing database doesn't fail with "constraint already exists".
DO $$ BEGIN
  ALTER TABLE users
    ADD CONSTRAINT fk_users_engineer FOREIGN KEY (engineer_id) REFERENCES engineers (id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ===================== Chargers =====================

CREATE TABLE IF NOT EXISTS chargers (
  id               TEXT PRIMARY KEY, -- serial number, e.g. RG-DC-120-10001
  model            TEXT NOT NULL,
  type             charger_type NOT NULL,
  power            TEXT NOT NULL,
  install_date     DATE NOT NULL,
  warranty_start   DATE NOT NULL,
  warranty_end     DATE NOT NULL,
  firmware         TEXT NOT NULL,
  status           charger_status NOT NULL DEFAULT 'Online',
  last_maintenance DATE,
  customer_id      TEXT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  location         TEXT NOT NULL,
  address          TEXT NOT NULL DEFAULT '',
  replaced_from_serial TEXT NULL REFERENCES chargers (id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE chargers ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
ALTER TABLE chargers ADD COLUMN IF NOT EXISTS replaced_from_serial TEXT NULL REFERENCES chargers (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_chargers_customer ON chargers (customer_id);
CREATE INDEX IF NOT EXISTS idx_chargers_status ON chargers (status);
CREATE INDEX IF NOT EXISTS idx_chargers_warranty_end ON chargers (warranty_end);

-- ===================== Tickets =====================

CREATE TABLE IF NOT EXISTS tickets (
  id                   TEXT PRIMARY KEY, -- e.g. RG-TKT-2026-00125
  customer_id          TEXT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  charger_id           TEXT NULL REFERENCES chargers (id) ON DELETE SET NULL,
  category             complaint_category NOT NULL,
  sub_category         TEXT NOT NULL DEFAULT 'General',
  description          TEXT NOT NULL,
  priority             priority NOT NULL,
  source               ticket_source NOT NULL,
  status               ticket_status NOT NULL DEFAULT 'New',
  assigned_engineer_id TEXT NULL REFERENCES engineers (id) ON DELETE SET NULL,
  created_date         TIMESTAMPTZ NOT NULL DEFAULT now(),
  sla_hours            INTEGER NOT NULL,
  diagnosis            TEXT NOT NULL DEFAULT '',
  root_cause           TEXT NOT NULL DEFAULT '',
  action_taken         TEXT NOT NULL DEFAULT '',
  escalation_level     escalation_level NULL,
  escalation_reason    TEXT NULL,
  escalation_comments  TEXT NULL,
  escalation_raised_at TIMESTAMPTZ NULL,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tickets_customer ON tickets (customer_id);
CREATE INDEX IF NOT EXISTS idx_tickets_charger ON tickets (charger_id);
CREATE INDEX IF NOT EXISTS idx_tickets_engineer ON tickets (assigned_engineer_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets (status);
CREATE INDEX IF NOT EXISTS idx_tickets_priority ON tickets (priority);
CREATE INDEX IF NOT EXISTS idx_tickets_category ON tickets (category);
CREATE INDEX IF NOT EXISTS idx_tickets_created_date ON tickets (created_date);

-- Sequence backing the human-readable ticket number RG-TKT-<year>-<00001>
CREATE TABLE IF NOT EXISTS ticket_number_sequence (
  year          INTEGER PRIMARY KEY,
  last_sequence INTEGER NOT NULL DEFAULT 0
);

-- ===================== Ticket sub-entities =====================

CREATE TABLE IF NOT EXISTS ticket_activities ( -- the "timeline" shown on the ticket detail page
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  actor      TEXT NOT NULL,
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ticket_activities_ticket ON ticket_activities (ticket_id, created_at);

CREATE TABLE IF NOT EXISTS ticket_comments (
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ticket_comments_ticket ON ticket_comments (ticket_id, created_at);

CREATE TABLE IF NOT EXISTS ticket_communications (
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  channel    communication_channel NOT NULL,
  message    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ticket_communications_ticket ON ticket_communications (ticket_id, created_at);

CREATE TABLE IF NOT EXISTS ticket_troubleshooting_steps (
  id          BIGSERIAL PRIMARY KEY,
  ticket_id   TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  step_index  INTEGER NOT NULL,
  step        TEXT NOT NULL,
  result      troubleshoot_result NOT NULL DEFAULT 'Pending',
  UNIQUE (ticket_id, step_index)
);

CREATE TABLE IF NOT EXISTS attachments (
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  type       attachment_type NOT NULL DEFAULT 'image',
  url        TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_attachments_ticket ON attachments (ticket_id);

-- Real file uploads. Older rows (seed data / name-only attachments) keep stored_name NULL and have no file to download.
-- stored_name is the random server-side file name in the storage backend; the user's original name stays in `name`.
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS stored_name TEXT NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS mime_type   TEXT NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS size_bytes  INTEGER NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS uploaded_by UUID NULL REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS created_at  TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS idx_attachments_stored_name ON attachments (stored_name) WHERE stored_name IS NOT NULL;

-- Assignment history — a ticket can be re-assigned; this keeps every assignment,
-- while tickets.assigned_engineer_id always reflects the current one.
CREATE TABLE IF NOT EXISTS ticket_assignments (
  id           BIGSERIAL PRIMARY KEY,
  ticket_id    TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  engineer_id  TEXT NOT NULL REFERENCES engineers (id) ON DELETE CASCADE,
  assigned_by  UUID NULL REFERENCES users (id) ON DELETE SET NULL,
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ticket_assignments_ticket ON ticket_assignments (ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_assignments_engineer ON ticket_assignments (engineer_id);

-- ===================== Warranty (view over chargers) =====================
-- Warranty status/days-left is derived, not stored — see warrantyService.ts.
-- A dedicated table isn't needed, but we keep service_history and notifications
-- as their own tables since they capture things beyond what's on the charger row.

CREATE TABLE IF NOT EXISTS service_history (
  id            BIGSERIAL PRIMARY KEY,
  ticket_id     TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  customer_id   TEXT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  charger_id    TEXT NULL REFERENCES chargers (id) ON DELETE SET NULL,
  category      complaint_category NOT NULL,
  engineer_id   TEXT NULL REFERENCES engineers (id) ON DELETE SET NULL,
  diagnosis     TEXT NOT NULL DEFAULT '',
  action_taken  TEXT NOT NULL DEFAULT '',
  service_date  TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_service_history_customer ON service_history (customer_id);
CREATE INDEX IF NOT EXISTS idx_service_history_charger ON service_history (charger_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  channel    communication_channel NOT NULL,
  message    TEXT NOT NULL,
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===================== Outgoing notifications =====================
-- One row per message attempt (email today; WhatsApp/SMS channels can be added later).
-- status: SENT, FAILED (error holds the reason) or SKIPPED (e.g. recipient has no email on file).
CREATE TABLE IF NOT EXISTS notification_log (
  id         BIGSERIAL PRIMARY KEY,
  ticket_id  TEXT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  channel    TEXT NOT NULL DEFAULT 'email',
  recipient  TEXT NOT NULL,
  type       TEXT NOT NULL,
  status     TEXT NOT NULL,
  error      TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notification_log_ticket ON notification_log (ticket_id, created_at DESC);

-- ===================== SLA alerts =====================
-- Records that an SLA alert was raised so the 10-minute check never sends it twice.
-- due_at is part of the key: if a priority change moves the deadline, the new deadline can alert again.
CREATE TABLE IF NOT EXISTS sla_alerts (
  ticket_id TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  level     TEXT NOT NULL CHECK (level IN ('AT_RISK', 'OVERDUE')),
  due_at    TIMESTAMPTZ NOT NULL,
  sent_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_id, level, due_at)
);

-- Speeds up the SLA filter / dashboard counts, which only look at open tickets.
CREATE INDEX IF NOT EXISTS idx_tickets_open_sla ON tickets (created_date, sla_hours)
  WHERE status NOT IN ('Resolved', 'Closed');

-- ===================== updated_at triggers =====================

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'customers', 'engineers', 'chargers', 'tickets'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON %I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at();', t
    );
  END LOOP;
END $$;

-- ===================== Phase 4: list pagination / sorting indexes =====================
-- Filter + default-sort combinations used by GET /tickets, /customers and /chargers.
CREATE INDEX IF NOT EXISTS idx_tickets_status_created ON tickets (status, created_date DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_engineer_created ON tickets (assigned_engineer_id, created_date DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_customer_created ON tickets (customer_id, created_date DESC);
CREATE INDEX IF NOT EXISTS idx_customers_name_sort ON customers (name, id);
CREATE INDEX IF NOT EXISTS idx_customers_company ON customers (company);
CREATE INDEX IF NOT EXISTS idx_chargers_install_date ON chargers (install_date);
CREATE INDEX IF NOT EXISTS idx_chargers_last_maintenance ON chargers (last_maintenance);
CREATE INDEX IF NOT EXISTS idx_chargers_replaced_from ON chargers (replaced_from_serial) WHERE replaced_from_serial IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Phase 6: audit trail. One row per create/update/delete/status change, with only the changed
-- columns in `changes` ({ column: { from, to } }). Password hashes are never stored.
-- actor_name/actor_role are copied at write time so the log still reads correctly after a user
-- is renamed or deactivated.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id            BIGSERIAL PRIMARY KEY,
  entity_type   TEXT NOT NULL CHECK (entity_type IN ('customer', 'charger', 'ticket', 'user')),
  entity_id     TEXT NOT NULL,
  action        TEXT NOT NULL,
  actor_user_id UUID NULL REFERENCES users (id) ON DELETE SET NULL,
  actor_name    TEXT NOT NULL DEFAULT 'System',
  actor_role    user_role NULL,
  changes       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity  ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor   ON audit_logs (actor_user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Phase 8: password change / reset. Only a SHA-256 hash of each emailed reset token is stored;
-- tokens expire (RESET_TOKEN_TTL_MINUTES) and work once. password_changed_at lets requireAuth
-- reject JWTs issued before the last password change.
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ NULL;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens (user_id) WHERE used_at IS NULL;

-- ---------------------------------------------------------------------------
-- Phase 9: charger replacement. A replaced unit keeps its row (and ticket history) with status
-- 'Replaced'; the new unit points back at it through chargers.replaced_from_serial.
-- (ADD VALUE inside the migration's transaction needs PostgreSQL 12+.)
-- ---------------------------------------------------------------------------
ALTER TYPE charger_status ADD VALUE IF NOT EXISTS 'Replaced';

-- ---------------------------------------------------------------------------
-- Ticket statuses are New, Assigned, In Progress and Resolved. 'Waiting for Customer',
-- 'Escalated' and 'Closed' are retired: existing tickets move to the nearest remaining status
-- (with a timeline note) and a CHECK stops them coming back. The enum keeps the old labels
-- because PostgreSQL cannot drop enum values. Escalation details stay on the ticket.
-- Safe to re-run: once nothing has an old status the UPDATEs change no rows.
-- ---------------------------------------------------------------------------
WITH moved AS (
  UPDATE tickets SET status = 'Resolved' WHERE status = 'Closed' RETURNING id
)
INSERT INTO ticket_activities (ticket_id, actor, text)
SELECT id, 'System', 'Status changed from Closed to Resolved (Closed status retired).' FROM moved;

WITH moved AS (
  UPDATE tickets
  SET status = (CASE WHEN assigned_engineer_id IS NULL THEN 'New' ELSE 'In Progress' END)::ticket_status
  WHERE status IN ('Waiting for Customer', 'Escalated')
  RETURNING id, status
)
INSERT INTO ticket_activities (ticket_id, actor, text)
SELECT id, 'System', 'Status changed to ' || status || ' (Waiting for Customer / Escalated statuses retired).' FROM moved;

DO $$ BEGIN
  ALTER TABLE tickets ADD CONSTRAINT tickets_status_in_use
    CHECK (status IN ('New', 'Assigned', 'In Progress', 'Resolved'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ===================== In-app notifications (the bell) =====================
-- One row per person per event; read_at is set when they open it or mark all as read.
CREATE TABLE IF NOT EXISTS user_notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  ticket_id  TEXT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ NULL
);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON user_notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_notifications_unread ON user_notifications (user_id) WHERE read_at IS NULL;

-- ===================== Data clean-up: WhatsApp addresses saved as raw JSON =====================
-- Early AiSensy complaints stored the chatbot's address object as JSON text. Turn those into a readable
-- address (customers: city, state; ticket descriptions: the full address). Rows that are not such JSON
-- are left alone, so running this again changes nothing.
DO $$
DECLARE
  r RECORD;
  j jsonb;
  v jsonb;
  short_txt text;
  full_txt text;
  raw text;
BEGIN
  FOR r IN SELECT id, location FROM customers WHERE location LIKE '{%' LOOP
    BEGIN
      j := r.location::jsonb;
      v := COALESCE(j->'values', j);
      short_txt := NULLIF(concat_ws(', ', NULLIF(v->>'city', ''), NULLIF(v->>'state', '')), '');
      short_txt := COALESCE(short_txt, NULLIF(v->>'address', ''), 'Not provided');
      UPDATE customers SET location = left(short_txt, 120) WHERE id = r.id;
    EXCEPTION WHEN others THEN NULL; -- not JSON after all: keep it
    END;
  END LOOP;

  FOR r IN SELECT id, description FROM tickets WHERE description LIKE '%Location given on WhatsApp: {%' LOOP
    BEGIN
      raw := substring(r.description FROM 'Location given on WhatsApp: (\{[^\n]*)');
      j := raw::jsonb;
      v := COALESCE(j->'values', j);
      full_txt := concat_ws(', ', NULLIF(v->>'address', ''), NULLIF(v->>'landmark_area', ''), NULLIF(v->>'city', ''), NULLIF(v->>'state', ''));
      IF NULLIF(v->>'in_pin_code', '') IS NOT NULL THEN
        full_txt := CASE WHEN full_txt = '' THEN v->>'in_pin_code' ELSE full_txt || ' - ' || (v->>'in_pin_code') END;
      END IF;
      IF full_txt <> '' THEN
        UPDATE tickets SET description = replace(r.description, raw, full_txt) WHERE id = r.id;
      END IF;
    EXCEPTION WHEN others THEN NULL;
    END;
  END LOOP;
END $$;

-- ===================== December 2026 suggestions =====================

-- A. Register Charger: firmware is optional (empty string when unknown). The warranty is worked out from
-- the invoice date or the installation date (warranty_basis) plus warranty_years. warranty_years stays NULL
-- for older chargers and for custom dates entered by hand.
ALTER TABLE chargers ALTER COLUMN firmware SET DEFAULT '';
ALTER TABLE chargers ADD COLUMN IF NOT EXISTS invoice_date   DATE NULL;
ALTER TABLE chargers ADD COLUMN IF NOT EXISTS warranty_basis TEXT NOT NULL DEFAULT 'installation';
ALTER TABLE chargers ADD COLUMN IF NOT EXISTS warranty_years INTEGER NULL;
DO $$ BEGIN
  ALTER TABLE chargers ADD CONSTRAINT chargers_warranty_basis_check CHECK (warranty_basis IN ('invoice', 'installation'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE chargers ADD CONSTRAINT chargers_warranty_years_check CHECK (warranty_years IS NULL OR warranty_years BETWEEN 1 AND 10);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- B. Engineers: specialization is optional, and an engineer can cover both AC and DC.
ALTER TYPE engineer_specialization ADD VALUE IF NOT EXISTS 'AC & DC Chargers';
ALTER TABLE engineers ALTER COLUMN specialization DROP NOT NULL;

-- D. Customers: Individual or Corporate, plus the customer's vehicle.
-- Existing customers are classified once: a company name different from the person's name means Corporate.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_type TEXT NULL;
UPDATE customers SET customer_type = CASE WHEN company <> '' AND lower(company) <> lower(name) THEN 'Corporate' ELSE 'Individual' END
WHERE customer_type IS NULL;
ALTER TABLE customers ALTER COLUMN customer_type SET DEFAULT 'Individual';
ALTER TABLE customers ALTER COLUMN customer_type SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE customers ADD CONSTRAINT customers_customer_type_check CHECK (customer_type IN ('Individual', 'Corporate'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS vehicle_make  TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS vehicle_model TEXT NOT NULL DEFAULT '';
-- Duplicate checks look customers up by the last 10 digits of the phone number and by email.
CREATE INDEX IF NOT EXISTS idx_customers_phone_digits ON customers (right(regexp_replace(phone, '\D', '', 'g'), 10));
CREATE INDEX IF NOT EXISTS idx_customers_email_lower ON customers (lower(email)) WHERE email <> '';

-- E. Warranty purchases (e.g. an extended warranty bought online), with their payment status.
-- When a purchase is Paid, the charger's warranty end moves out by plan_years (extended_from / extended_to
-- record what changed, and stop the same purchase extending it twice).
CREATE TABLE IF NOT EXISTS warranty_transactions (
  id              BIGSERIAL PRIMARY KEY,
  txn_number      TEXT NOT NULL UNIQUE, -- e.g. WTX-2026-00001
  charger_id      TEXT NOT NULL REFERENCES chargers (id) ON DELETE CASCADE,
  customer_id     TEXT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  plan_years      INTEGER NOT NULL CHECK (plan_years BETWEEN 1 AND 10),
  amount          NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  payment_mode    TEXT NOT NULL,
  payment_status  TEXT NOT NULL CHECK (payment_status IN ('Pending', 'Paid', 'Failed', 'Refunded')),
  payment_ref     TEXT NOT NULL DEFAULT '',
  purchased_at    DATE NOT NULL,
  notes           TEXT NOT NULL DEFAULT '',
  extended_from   DATE NULL,
  extended_to     DATE NULL,
  created_by      UUID NULL REFERENCES users (id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_warranty_transactions_charger ON warranty_transactions (charger_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_warranty_transactions_status ON warranty_transactions (payment_status, created_at DESC);
DROP TRIGGER IF EXISTS trg_set_updated_at ON warranty_transactions;
CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON warranty_transactions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- F. Field service report: what the engineer must record before a ticket with an engineer can be resolved.
-- Photos are ordinary ticket attachments tagged with a purpose; the selfie also keeps where it was taken.
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS purpose        TEXT NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS latitude       DOUBLE PRECISION NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS longitude      DOUBLE PRECISION NULL;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS gps_accuracy_m DOUBLE PRECISION NULL;
DO $$ BEGIN
  ALTER TABLE attachments ADD CONSTRAINT attachments_purpose_check CHECK (purpose IS NULL OR purpose IN ('selfie', 'frs', 'working'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS ticket_service_reports (
  ticket_id         TEXT PRIMARY KEY REFERENCES tickets (id) ON DELETE CASCADE,
  ne_voltage        NUMERIC(8, 2) NULL, -- Neutral–Earth
  np_voltage        NUMERIC(8, 2) NULL, -- Neutral–Phase
  input_voltage     NUMERIC(8, 2) NULL,
  output_voltage    NUMERIC(8, 2) NULL,
  output_current    NUMERIC(8, 2) NULL,
  output_power_kw   NUMERIC(8, 2) NULL,
  earth_resistance  NUMERIC(8, 2) NULL,
  temperature_c     NUMERIC(6, 2) NULL,
  other_readings    TEXT NOT NULL DEFAULT '',
  updated_by        TEXT NOT NULL DEFAULT '',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Warranty purchases are audited too.
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_entity_type_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_entity_type_check
  CHECK (entity_type IN ('customer', 'charger', 'ticket', 'user', 'warranty_transaction'));


-- ===== Charger Management (OCPP 1.6J) =====
CREATE TABLE IF NOT EXISTS ocpp_charge_points (
  charger_id      TEXT PRIMARY KEY REFERENCES chargers(id) ON DELETE CASCADE,
  connected       BOOLEAN NOT NULL DEFAULT false,
  vendor          TEXT NOT NULL DEFAULT '',
  model           TEXT NOT NULL DEFAULT '',
  firmware        TEXT NOT NULL DEFAULT '',
  last_boot_at    TIMESTAMPTZ,
  last_seen_at    TIMESTAMPTZ,
  connected_at    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ocpp_connectors (
  charger_id   TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  connector_id INT  NOT NULL,
  status       TEXT NOT NULL DEFAULT 'Unknown',
  error_code   TEXT NOT NULL DEFAULT 'NoError',
  info         TEXT NOT NULL DEFAULT '',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (charger_id, connector_id)
);

CREATE TABLE IF NOT EXISTS ocpp_transactions (
  id            SERIAL PRIMARY KEY,
  charger_id    TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  connector_id  INT  NOT NULL,
  id_tag        TEXT NOT NULL DEFAULT '',
  meter_start   INT  NOT NULL DEFAULT 0,
  meter_stop    INT,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  stopped_at    TIMESTAMPTZ,
  stop_reason   TEXT
);

CREATE TABLE IF NOT EXISTS ocpp_commands (
  id          BIGSERIAL PRIMARY KEY,
  charger_id  TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  action      TEXT NOT NULL,
  payload     JSONB NOT NULL DEFAULT '{}',
  response    JSONB,
  error       TEXT,
  sent_by     UUID,
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ocpp_commands_charger_idx ON ocpp_commands (charger_id, sent_at DESC);