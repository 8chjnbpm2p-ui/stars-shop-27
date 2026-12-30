"""Balance top-up tables for Mini App deposits."""
from __future__ import annotations

import logging
from urllib.parse import urlsplit

from money_db import database_url, money_db

logger = logging.getLogger(__name__)


def ensure_deposit_tables(sqlite_conn):
    if not database_url():
        _create(sqlite_conn)
        return
    try:
        with money_db(None)() as conn:
            conn.execute("BEGIN IMMEDIATE")
            # The app's database role may not create tables: skip if the owner already did.
            found = conn.execute(
                "SELECT to_regclass('deposit_settings') IS NOT NULL AND to_regclass('deposits') IS NOT NULL "
                "AND to_regclass('user_balances') IS NOT NULL AND to_regclass('cart_orders') IS NOT NULL AS ok"
            ).fetchone()["ok"]
            if found not in (True, "t"):
                _create(conn)
        logger.warning("money storage: PostgreSQL ready")
    except Exception as error:
        # The rest of the bot keeps working; payment requests fail until this is fixed.
        logger.error("money storage: PostgreSQL UNAVAILABLE (%s)", type(error).__name__)
        _log_privileges()
        host = urlsplit(database_url()).hostname or ""
        logger.error("money storage: provider=%s; run money_setup.sql as the database owner",
                     ".".join(host.split(".")[-2:]))


def _log_privileges():
    """Read-only: names the database role and where it may create tables. No secrets."""
    try:
        with money_db(None)() as conn:
            row = conn.execute(
                "SELECT current_user AS role, "
                "has_database_privilege(current_database(), 'CREATE') AS new_schema, "
                "(SELECT string_agg(nspname || CASE WHEN has_schema_privilege(oid, 'CREATE') "
                "THEN ':create' ELSE ':use' END, ', ') FROM pg_namespace "
                "WHERE has_schema_privilege(oid, 'USAGE') AND nspname !~ '^(pg_|information)') AS schemas"
            ).fetchone()
        logger.error("money storage: role=%s new_schema=%s schemas=%s",
                     row["role"], row["new_schema"], row["schemas"])
    except Exception as error:
        logger.error("money storage: privilege check failed (%s)", type(error).__name__)


def _create(conn):
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS deposit_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS deposits (
            id TEXT PRIMARY KEY,
            user_id BIGINT NOT NULL,
            username TEXT NOT NULL DEFAULT '',
            amount BIGINT NOT NULL,
            details TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            decided_at TEXT,
            actor_id BIGINT
        )
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_deposits_user
        ON deposits (user_id, created_at)
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_deposits_status
        ON deposits (status, created_at)
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS user_balances (
            user_id BIGINT PRIMARY KEY,
            balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS cart_orders (
            id TEXT PRIMARY KEY,
            user_id BIGINT NOT NULL,
            username TEXT NOT NULL DEFAULT '',
            request_id TEXT NOT NULL,
            items TEXT NOT NULL,
            recipient TEXT NOT NULL,
            total BIGINT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            decided_at TEXT,
            actor_id BIGINT,
            UNIQUE(user_id, request_id)
        )
        """
    )
