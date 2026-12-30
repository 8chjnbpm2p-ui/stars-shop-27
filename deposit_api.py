"""Balance top-up API and admin Telegram callbacks for Mini App."""
from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta, timezone

from aiohttp import web
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import CallbackQueryHandler, ContextTypes

logger = logging.getLogger(__name__)

DEPOSIT_TTL_SEC = 600
DEPOSIT_MIN = 1000
DEPOSIT_MAX = 1_000_000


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
