"""Server-only PostgreSQL adapter; SQLite remains an isolated development fixture."""
from contextlib import contextmanager
from .simulator import transaction as sqlite_transaction

_TABLES = ("orders", "events", "audit", "outbox", "settings", "payments")
_LOCK = 270027  # one shared supplier deposit, one transaction coordinator

def postgres_sql(query):
    # Exact SQLite idioms from retail/engine.py only; never accept HTTP input as SQL.
    query = query.replace("INSERT OR IGNORE INTO events VALUES(?,?)",
                          "INSERT INTO events VALUES(?,?) ON CONFLICT(source,delivery) DO NOTHING")
    query = query.replace("INSERT OR REPLACE INTO settings VALUES ('low',?)",
                          "INSERT INTO settings VALUES ('low',?) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value")
    query = query.replace("ORDER BY rowid DESC", "ORDER BY created_seq DESC")
    return query.replace("?", "%s")

class Row(dict):
    def __getitem__(self, key):
        if type(key) is int:
            return tuple(self.values())[key]
        return super().__getitem__(key)
class Cursor:
    def __init__(self, cursor): self.cursor = cursor
    @property
    def rowcount(self): return self.cursor.rowcount
    def fetchone(self):
        r = self.cursor.fetchone()
        return Row(r) if r is not None else None
    def fetchall(self): return [Row(r) for r in self.cursor.fetchall()]
    def __iter__(self): return (Row(r) for r in self.cursor)

class Database:
    def __init__(self, conn): self.conn = conn
    def execute(self, query, params=()):
        return Cursor(self.conn.execute(postgres_sql(query), params))
    def wallet_quantities(self):
        if not self.conn.execute("SELECT to_regclass('stars_retail.w_lines') AS oid").fetchone()['oid']:
            return {}
        return {row["sku"]:row["qty"] for row in self.conn.execute(
            """SELECT item->>'sku' AS sku, count(*) AS qty FROM stars_retail.w_lines
               WHERE state IN ('queued','sent','review','pending') AND charged IS NULL
               GROUP BY item->>'sku'""")}

    def wallet_holds(self):
        if not self.conn.execute("SELECT to_regclass('stars_retail.w_lines') AS oid").fetchone()['oid']:
            return 0
        return self.conn.execute("""SELECT coalesce(sum(cost),0) AS total FROM stars_retail.w_lines
              WHERE state IN ('queued','sent','review','pending') AND charged IS NULL""").fetchone()['total']

    def executescript(self, _schema):
        # DDL is applied separately under a database owner in a private schema.
        # Refuse to start if any of the required tables does not exist.
        for table in _TABLES:
            self.conn.execute("SELECT 1 FROM stars_retail." + table + " LIMIT 0")

class PostgresLedger:
    def __init__(self, dsn):
        if not isinstance(dsn, str) or not dsn.startswith(("postgres://", "postgresql://")):
            raise ValueError("Protected PostgreSQL connection string required.")
        self._dsn = dsn
    def __repr__(self): return "PostgresLedger(<secret>)"
    @contextmanager
    def transaction(self):
        import psycopg
        from psycopg.rows import dict_row
        # SSL required; no fallback to a local file if the database is unavailable.
        with psycopg.connect(self._dsn, connect_timeout=5, sslmode="require",
                             row_factory=dict_row, prepare_threshold=None) as conn:
            conn.execute("SET LOCAL search_path TO stars_retail, pg_catalog")
            conn.execute("SET LOCAL lock_timeout TO '2500ms'")
            conn.execute("SET LOCAL statement_timeout TO '5000ms'")
            conn.execute("SELECT pg_advisory_xact_lock(%s)", (_LOCK,))
            yield Database(conn)

@contextmanager
def transaction(path):
    if isinstance(path, PostgresLedger):
        with path.transaction() as db:
            yield db
    else:
        with sqlite_transaction(path) as db:
            yield db
