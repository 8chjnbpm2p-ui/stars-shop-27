-- Additive migration. Private schema and restricted login already belong to Stars Shop.
-- No existing order, customer, price, key or deposit is changed.
CREATE TABLE stars_retail.w_customers (
 uid bigint PRIMARY KEY CHECK (uid BETWEEN 1 AND 9007199254740991),
 lang text NOT NULL CHECK (lang IN ('ru','uz')),
 created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stars_retail.w_sessions (
 digest text PRIMARY KEY, uid bigint REFERENCES stars_retail.w_customers,
 expires timestamptz NOT NULL, purpose text NOT NULL CHECK (purpose IN ('nonce','session')),
 CHECK ((purpose='nonce')=(uid IS NULL))
);
CREATE INDEX w_sessions_expiry ON stars_retail.w_sessions(expires);
CREATE TABLE stars_retail.w_topups (
 id text PRIMARY KEY, uid bigint NOT NULL REFERENCES stars_retail.w_customers,
 attempt text NOT NULL, amount bigint NOT NULL CHECK (amount BETWEEN 1000 AND 100000000),
 bank_ref text NOT NULL CHECK (bank_ref ~ '^[A-Z0-9]{6,64}$'),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','credited','rejected')),
 created timestamptz NOT NULL DEFAULT now(), decided timestamptz, actor bigint,
 UNIQUE(uid,attempt),
 CHECK ((state='pending' AND actor IS NULL AND decided IS NULL)
     OR (state<>'pending' AND actor IS NOT NULL AND decided IS NOT NULL))
);
CREATE UNIQUE INDEX w_bank_once ON stars_retail.w_topups(bank_ref) WHERE state='credited';
CREATE INDEX w_topups_inbox ON stars_retail.w_topups(state,created DESC);
CREATE TABLE stars_retail.w_carts (
 uid bigint PRIMARY KEY REFERENCES stars_retail.w_customers, rev text UNIQUE NOT NULL,
 items jsonb NOT NULL CHECK (jsonb_typeof(items)='array' AND jsonb_array_length(items)<=20),
 updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stars_retail.w_sales (
 id text PRIMARY KEY, uid bigint NOT NULL REFERENCES stars_retail.w_customers,
 amount bigint NOT NULL CHECK(amount>0), created timestamptz NOT NULL DEFAULT now(),
 UNIQUE (id,uid)
);
CREATE INDEX w_sales_uid ON stars_retail.w_sales(uid,created DESC);
CREATE TABLE stars_retail.w_lines (
 id text PRIMARY KEY, sale text NOT NULL, uid bigint NOT NULL,
 item jsonb NOT NULL, price bigint NOT NULL CHECK(price>0),
 cost numeric(16,2) NOT NULL CHECK(cost>0), rate numeric(22,10) NOT NULL CHECK(rate>0),
 fee bigint NOT NULL CHECK(fee>=0 AND price>fee),
 state text NOT NULL DEFAULT 'queued'
   CHECK (state IN ('queued','sent','pending','review','delivered','refunded')),
 supplier_id text UNIQUE, charged numeric(16,2), returned numeric(16,2),
 note text NOT NULL DEFAULT '', next_check timestamptz NOT NULL DEFAULT now(),
 checks integer NOT NULL DEFAULT 0, updated timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (sale,uid) REFERENCES stars_retail.w_sales(id,uid),
 CHECK (price>=ceil(cost*rate)+fee),
 CHECK (charged IS NULL OR (charged>0 AND charged<=cost)),
 CHECK (returned IS NULL OR (charged IS NOT NULL AND returned>=0 AND returned<=charged)),
 CHECK (state <> 'delivered' OR (supplier_id IS NOT NULL AND charged IS NOT NULL AND returned IS NOT NULL AND returned=0)),
 CHECK (state <> 'refunded' OR
    (supplier_id IS NULL AND charged IS NULL AND note IN ('precheck','declined')) OR
    (supplier_id IS NOT NULL AND charged IS NOT NULL AND returned IS NOT NULL AND returned=charged))
);
CREATE INDEX w_lines_queue ON stars_retail.w_lines(next_check) WHERE state NOT IN ('delivered','refunded');
CREATE INDEX w_lines_sales ON stars_retail.w_lines(sale);
CREATE TABLE stars_retail.w_entries (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 uid bigint NOT NULL REFERENCES stars_retail.w_customers,
 kind text NOT NULL CHECK(kind IN ('topup','purchase','refund')),
 ref text NOT NULL, amount bigint NOT NULL CHECK(amount<>0),
 created timestamptz NOT NULL DEFAULT now(), UNIQUE(kind,ref)
);
CREATE INDEX w_entries_uid ON stars_retail.w_entries(uid,seq DESC);
CREATE TABLE stars_retail.w_notices (
 id text PRIMARY KEY, uid bigint NOT NULL, body text NOT NULL, topup text REFERENCES stars_retail.w_topups,
 attempts integer NOT NULL DEFAULT 0, due timestamptz NOT NULL DEFAULT now(), sent timestamptz
);
CREATE INDEX w_pending_notices ON stars_retail.w_notices(due) WHERE sent IS NULL;
CREATE TABLE stars_retail.w_audit (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor bigint, action text NOT NULL,
 ref text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);

-- The journal is the balance. Neither a client nor the app role can update a balance column.
CREATE FUNCTION stars_retail.w_validate_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 PERFORM 1 FROM stars_retail.w_customers WHERE uid=NEW.uid FOR UPDATE;
 IF NEW.kind='purchase' THEN
   IF NOT EXISTS(SELECT FROM stars_retail.w_sales s WHERE s.uid=NEW.uid AND s.id=NEW.ref
       AND s.amount = -NEW.amount AND s.amount = (SELECT sum(price) FROM stars_retail.w_lines WHERE sale=s.id))
      OR (SELECT coalesce(sum(amount),0) FROM stars_retail.w_entries WHERE uid=NEW.uid) + NEW.amount < 0
   THEN RAISE EXCEPTION 'unfunded sale'; END IF;
 ELSIF NEW.kind='topup' THEN
   IF NOT EXISTS(SELECT FROM stars_retail.w_topups WHERE id=NEW.ref AND uid=NEW.uid
          AND state='credited' AND amount=NEW.amount)
   THEN RAISE EXCEPTION 'unverified topup'; END IF;
 ELSIF NEW.kind='refund' THEN
   IF NOT EXISTS(SELECT FROM stars_retail.w_lines l JOIN stars_retail.w_entries e
       ON e.ref=l.sale AND e.kind='purchase' AND e.uid=l.uid WHERE l.id=NEW.ref AND l.uid=NEW.uid
       AND l.state='refunded' AND l.price=NEW.amount)
   THEN RAISE EXCEPTION 'unverified refund'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION stars_retail.w_validate_entry() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER w_validate BEFORE INSERT ON stars_retail.w_entries
 FOR EACH ROW EXECUTE FUNCTION stars_retail.w_validate_entry();

CREATE FUNCTION stars_retail.w_terminal_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF OLD.state IN ('delivered','refunded','credited','rejected')
    OR (OLD.state <> 'queued' AND NEW.state = 'queued')

 THEN RAISE EXCEPTION 'invalid transition'; END IF;
 IF TG_TABLE_NAME='w_lines' AND NEW.state='refunded' THEN
   IF (NEW.note='precheck' AND OLD.state<>'queued')
       OR (NEW.note='declined' AND OLD.state<>'sent')
   THEN RAISE EXCEPTION 'refund requires reconciliation'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION stars_retail.w_terminal_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER w_topup_final BEFORE UPDATE ON stars_retail.w_topups
 FOR EACH ROW EXECUTE FUNCTION stars_retail.w_terminal_guard();
CREATE TRIGGER w_line_final BEFORE UPDATE ON stars_retail.w_lines
 FOR EACH ROW EXECUTE FUNCTION stars_retail.w_terminal_guard();

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['w_customers','w_sessions','w_topups','w_carts','w_sales','w_lines','w_entries','w_notices','w_audit']
 LOOP
   EXECUTE format('ALTER TABLE stars_retail.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON stars_retail.%I FROM PUBLIC,anon,authenticated,service_role,stars_retail_app',t);
   EXECUTE format('GRANT SELECT,INSERT ON stars_retail.%I TO stars_retail_app',t);
   EXECUTE format('CREATE POLICY private_server ON stars_retail.%I TO stars_retail_app USING (true) WITH CHECK (true)',t);
 END LOOP;
END $$;
GRANT UPDATE(lang) ON stars_retail.w_customers TO stars_retail_app;
GRANT UPDATE(state,actor,decided) ON stars_retail.w_topups TO stars_retail_app;
GRANT UPDATE(rev,items,updated) ON stars_retail.w_carts TO stars_retail_app;
GRANT UPDATE(state,supplier_id,charged,returned,note,next_check,checks,updated) ON stars_retail.w_lines TO stars_retail_app;
GRANT UPDATE(attempts,due,sent) ON stars_retail.w_notices TO stars_retail_app;
GRANT DELETE ON stars_retail.w_sessions TO stars_retail_app;
REVOKE ALL ON SEQUENCE stars_retail.w_entries_seq_seq,stars_retail.w_audit_seq_seq FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SEQUENCE stars_retail.w_entries_seq_seq,stars_retail.w_audit_seq_seq TO stars_retail_app;
