-- Private server-only ledger. No public API access, no customer data in migration.
CREATE SCHEMA IF NOT EXISTS stars_retail;
REVOKE ALL ON SCHEMA stars_retail FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS stars_retail.orders(
 id TEXT PRIMARY KEY, uid BIGINT NOT NULL, attempt TEXT NOT NULL, created BIGINT,
 sku TEXT, name TEXT, category TEXT, fields TEXT, nick TEXT, version TEXT,
 cost TEXT, xtr INTEGER, proceeds TEXT, state TEXT, expires BIGINT, hold BIGINT DEFAULT 0,
 charge TEXT UNIQUE, intent TEXT, stage TEXT, supplier_id TEXT UNIQUE, charged TEXT,
 supplier_return TEXT, settled TEXT, note TEXT DEFAULT '', UNIQUE(uid,attempt),
 created_seq BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE
);
CREATE TABLE IF NOT EXISTS stars_retail.events(
 source TEXT, delivery TEXT, PRIMARY KEY(source,delivery)
);
CREATE TABLE IF NOT EXISTS stars_retail.audit(
 seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at BIGINT, oid TEXT, message TEXT
);
CREATE TABLE IF NOT EXISTS stars_retail.outbox(
 seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, oid TEXT, method TEXT, args TEXT,
 status TEXT DEFAULT 'queued'
);
CREATE TABLE IF NOT EXISTS stars_retail.settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS stars_retail.payments(
 charge TEXT PRIMARY KEY, oid TEXT, uid BIGINT, xtr INTEGER, state TEXT
);
CREATE INDEX IF NOT EXISTS s27_orders_owner_seq ON stars_retail.orders(uid,created_seq DESC);
CREATE INDEX IF NOT EXISTS s27_orders_state ON stars_retail.orders(state);
CREATE INDEX IF NOT EXISTS s27_outbox_queued ON stars_retail.outbox(seq) WHERE status='queued';
CREATE INDEX IF NOT EXISTS s27_payments_oid ON stars_retail.payments(oid);
ALTER TABLE stars_retail.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE stars_retail.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE stars_retail.audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE stars_retail.outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE stars_retail.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE stars_retail.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA stars_retail FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA stars_retail FROM PUBLIC, anon, authenticated, service_role;
