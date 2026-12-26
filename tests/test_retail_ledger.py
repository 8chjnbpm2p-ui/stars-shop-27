import unittest
from retail.ledger import Row, PostgresLedger, postgres_sql

class TestLedger(unittest.TestCase):
    def test_sql_exact(self):
        self.assertEqual(postgres_sql("INSERT OR IGNORE INTO events VALUES(?,?)"), "INSERT INTO events VALUES(%s,%s) ON CONFLICT(source,delivery) DO NOTHING")
        self.assertEqual(postgres_sql("INSERT OR REPLACE INTO settings VALUES ('low',?)"), "INSERT INTO settings VALUES ('low',%s) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value")
        self.assertEqual(postgres_sql("SELECT * FROM orders WHERE uid=? ORDER BY rowid DESC"),"SELECT * FROM orders WHERE uid=%s ORDER BY created_seq DESC")
    def test_row(self):
        r=Row(x=2,y="6")
        self.assertEqual(r[0],2)
        self.assertEqual(r["y"],"6")
        self.assertEqual(dict(r),{"x":2,"y":"6"})
    def test_secret_not_logged(self):
        ledger=PostgresLedger("postgresql://demo:sensitive@localhost/db")
        self.assertNotIn("sensitive",repr(ledger))
        with self.assertRaises(ValueError): PostgresLedger("/tmp/ledger.db")
