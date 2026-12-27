"""Local tests only. Ephemeral loopback database with a fresh random test password."""
import os
import secrets
import socket
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
from retail.ledger import Database, _LOCK, PostgresLedger

ROOT=Path(__file__).resolve().parents[1]


class TestLedger(PostgresLedger):
    def __init__(self, dsn):
        self.dsn=dsn

    @contextmanager
    def transaction(self):
        with psycopg.connect(self.dsn,row_factory=dict_row) as conn:
            conn.execute("SET LOCAL ROLE stars_retail_app")
            conn.execute("SET LOCAL search_path TO stars_retail,pg_catalog")
            conn.execute("SET LOCAL lock_timeout TO '2500ms'")
            conn.execute("SELECT pg_advisory_xact_lock(%s)",(_LOCK,))
            yield Database(conn)


@contextmanager
def cluster():
    import pgserver
    bins=Path(pgserver.__file__).resolve().parent/"pginstall"/"bin"
    with tempfile.TemporaryDirectory() as d:
        tmp=Path(d)
        pgdata=tmp/"data"
        passwd=secrets.token_hex(20)
        (tmp/"pw").write_text(passwd)
        with socket.socket() as s:
            s.bind(("127.0.0.1",0))
            port=s.getsockname()[1]
        def run(name,*args):
            subprocess.run([str(bins/name),"-D",str(pgdata),*args],check=True,stdout=subprocess.DEVNULL)
        run("initdb","--auth=scram-sha-256","--pwfile="+str(tmp/"pw"),"-U","postgres","--no-locale","-E","UTF8")
        run("pg_ctl","-l",str(tmp/"db.log"),"-o",f"-h 127.0.0.1 -p {port} -c unix_socket_directories=''","-w","start")
        try:
            dsn=f"postgresql://postgres:{passwd}@127.0.0.1:{port}/postgres"
            with psycopg.connect(dsn) as c:
                c.execute("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE stars_retail_app;")
                c.execute((ROOT/"retail/postgres_schema.sql").read_text())
                c.execute("GRANT USAGE ON SCHEMA stars_retail TO stars_retail_app; GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA stars_retail TO stars_retail_app;")
                c.execute("""GRANT UPDATE (note,supplier_id,hold,charge,supplier_return,state,stage,settled,charged,intent)
                             ON stars_retail.orders TO stars_retail_app;
                             GRANT UPDATE(status) ON stars_retail.outbox TO stars_retail_app;
                             GRANT UPDATE(state) ON stars_retail.payments TO stars_retail_app;
                             GRANT UPDATE(value) ON stars_retail.settings TO stars_retail_app;""")
                for t in ("events","orders","settings","audit","payments","outbox"):
                    c.execute(f"CREATE POLICY tests ON stars_retail.{t} TO stars_retail_app USING (true) WITH CHECK(true)")
                c.execute((ROOT/"retail/wallet.sql").read_text())
            yield TestLedger(dsn)
        finally:
            run("pg_ctl","-m","fast","stop")


if __name__=="__main__":
    with cluster() as ledger:
        with ledger.transaction() as db:
            print(db.execute('SELECT current_user, version()').fetchone())
            print(db.execute('SELECT count(*) FROM w_entries').fetchone())
