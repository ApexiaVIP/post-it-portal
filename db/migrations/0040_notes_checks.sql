-- Concert Hub notes check (Jimmy and Poz, 11 Dec 2026). The adviser types the
-- notes they are about to enter on Openwork's Concert Hub; the check scores
-- them, lists what could get the case failed, and shows what the notes should
-- look like. Each "check again" is a new row pointing at the one before, so
-- the scores show how the notes improved.
CREATE TABLE IF NOT EXISTS notes_checks (
  id               SERIAL PRIMARY KEY,
  created_by       TEXT        NOT NULL,
  adviser_id       INT         REFERENCES advisers(id),
  client_label     TEXT        NOT NULL,
  -- The seller's advice check for this client, if they picked one: its sheet
  -- is what the notes are held to.
  advice_check_id  INT         REFERENCES advice_checks(id) ON DELETE SET NULL,
  previous_id      INT         REFERENCES notes_checks(id) ON DELETE SET NULL,
  notes            JSONB       NOT NULL,
  status           TEXT        NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  score            INT,
  result           JSONB,
  model            TEXT,
  usage            JSONB,
  error            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at      TIMESTAMPTZ,
  deleted_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS notes_checks_created_by_idx ON notes_checks (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS notes_checks_adviser_idx ON notes_checks (adviser_id, created_at DESC);
