-- Additive migration for standalone Xolis checkout; apply only after review.
CREATE TABLE stars_retail.w_direct_orders (
 id text PRIMARY KEY CHECK (id ~ '^D[0-9A-F]{28}$'),
 uid bigint NOT NULL REFERENCES stars_retail.w_customers,
 cart_rev text NOT NULL,
 items jsonb NOT NULL CHECK(jsonb_typeof(items)='array' AND jsonb_array_length(items) BETWEEN 1 AND 20),
 amount bigint NOT NULL CHECK(amount BETWEEN 1000 AND 100000000),
 state text NOT NULL DEFAULT 'quoted' CHECK(state IN ('quoted','pending','approved','rejected')),
 receipt text UNIQUE REFERENCES stars_retail.w_topups,
 created timestamptz NOT NULL DEFAULT now(),
 CHECK ((state='quoted')=(receipt IS NULL)),
 UNIQUE(uid,cart_rev)
);
ALTER TABLE stars_retail.w_direct_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stars_retail.w_direct_orders FROM PUBLIC,anon,authenticated,service_role,stars_retail_app;
GRANT SELECT,INSERT ON stars_retail.w_direct_orders TO stars_retail_app;
GRANT UPDATE(state,receipt) ON stars_retail.w_direct_orders TO stars_retail_app;
CREATE POLICY private_server ON stars_retail.w_direct_orders TO stars_retail_app USING (true) WITH CHECK (true);
