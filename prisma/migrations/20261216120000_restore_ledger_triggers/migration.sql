-- The pilot alignment migration recreated the PointLedger table, which drops
-- table triggers in SQLite. Re-assert the append-only ledger protection.

CREATE TRIGGER IF NOT EXISTS point_ledger_no_update
BEFORE UPDATE ON "PointLedger"
BEGIN
  SELECT RAISE(ABORT, 'PointLedger is append-only');
END;

CREATE TRIGGER IF NOT EXISTS point_ledger_no_delete
BEFORE DELETE ON "PointLedger"
BEGIN
  SELECT RAISE(ABORT, 'PointLedger is append-only');
END;
