-- Run once in your database console as the database OWNER (not stars_retail_app).
BEGIN;
CREATE SCHEMA IF NOT EXISTS s27_money;

CREATE TABLE IF NOT EXISTS s27_money.deposit_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS s27_money.deposits (
  id TEXT PRIMARY KEY, user_id BIGINT NOT NULL, username TEXT NOT NULL DEFAULT '',
  amount BIGINT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, decided_at TEXT, actor_id BIGINT);
CREATE INDEX IF NOT EXISTS idx_deposits_user ON s27_money.deposits (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON s27_money.deposits (status, created_at);
CREATE TABLE IF NOT EXISTS s27_money.user_balances (
  user_id BIGINT PRIMARY KEY, balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0));
CREATE TABLE IF NOT EXISTS s27_money.cart_orders (
  id TEXT PRIMARY KEY, user_id BIGINT NOT NULL, username TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL, items TEXT NOT NULL, recipient TEXT NOT NULL,
  total BIGINT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
  decided_at TEXT, actor_id BIGINT, UNIQUE (user_id, request_id));

REVOKE ALL ON SCHEMA s27_money FROM PUBLIC;
GRANT USAGE ON SCHEMA s27_money TO stars_retail_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA s27_money TO stars_retail_app;
COMMIT;

SELECT 'OK' AS result;
