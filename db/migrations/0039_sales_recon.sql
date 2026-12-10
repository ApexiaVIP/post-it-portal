-- Sales Booked Reconciliation (Poz, 10 Dec 2026). One line per seller per day:
-- what was reported to Guy as booked against what came through for
-- confirmation and what counts as deals. The booked figure comes from the
-- POST IT Closes unless Tan or Hayder type one in. Every change is kept in
-- sales_recon_history.
CREATE TABLE IF NOT EXISTS sales_recon_lines (
  day DATE NOT NULL,
  adviser_id INTEGER NOT NULL REFERENCES advisers(id),
  booked INTEGER,
  not_coming INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (day, adviser_id)
);

-- The day as a whole: who marked it complete, and a note for the day.
CREATE TABLE IF NOT EXISTS sales_recon_days (
  day DATE PRIMARY KEY,
  done_by TEXT,
  done_at TIMESTAMPTZ,
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sales_recon_history (
  id SERIAL PRIMARY KEY,
  day DATE NOT NULL,
  adviser_id INTEGER,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sales_recon_history_day ON sales_recon_history (day);
