"""Storage for money tables. Render's free disk is wiped on restart, so use PostgreSQL there.

With S27_DATABASE_URL set there is no SQLite fallback: if the database is down,
payments fail instead of being written to a file that will disappear.
"""
from __future__ import annotations

import os

_LOCK = 270028  # serialises checkout and order decisions, like SQLite's BEGIN IMMEDIATE


class _Postgres:
    def __init__(self, dsn):
        import psycopg
        from psycopg.rows import dict_row
        self.conn = psycopg.connect(dsn, connect_timeout=5, sslmode="require",
                                    row_factory=dict_row, prepare_threshold=None)
        # Tables made by money_setup.sql. SET LOCAL also works through a connection pooler.
        self.conn.execute("SET LOCAL search_path TO s27_money, public")

    def execute(self, query, params=()):
        if query == "BEGIN IMMEDIATE":
            return self.conn.execute("SELECT pg_advisory_xact_lock(%s)", (_LOCK,))
        return self.conn.execute(query.replace("?", "%s"), params)

    def __enter__(self):
        return self

    def __exit__(self, kind, error, trace):
        try:
            if kind is None:
                self.conn.commit()
            else:
                self.conn.rollback()
        finally:
            self.conn.close()

    def close(self):
        self.conn.close()


def database_url():
    return os.getenv("S27_DATABASE_URL", "").strip()


def money_db(sqlite_factory):
    dsn = database_url()
    return (lambda: _Postgres(dsn)) if dsn else sqlite_factory
