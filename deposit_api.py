"""Balance top-up tables for Mini App deposits."""
from __future__ import annotations


def ensure_deposit_tables(conn):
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
            user_id INTEGER NOT NULL,
            username TEXT NOT NULL DEFAULT '',
            amount INTEGER NOT NULL,
            details TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            decided_at TEXT,
            actor_id INTEGER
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
            user_id INTEGER PRIMARY KEY,
            balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS cart_orders (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            username TEXT NOT NULL DEFAULT '',
            request_id TEXT NOT NULL,
            items TEXT NOT NULL,
            recipient TEXT NOT NULL,
            total INTEGER NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            decided_at TEXT,
            actor_id INTEGER,
            UNIQUE(user_id, request_id)
        )
        """
    )
