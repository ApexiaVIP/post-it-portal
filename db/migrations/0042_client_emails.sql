-- Guy's client emails (James Evans, 23 Dec 2026): one row for every email
-- sent to a client from /client-emails. Who sent it, when, to which
-- address, what it said and which documents went with it. The post-sale
-- email picks up the client and their reason from the earlier one.
-- Tests are never recorded.
--
-- The row is written before the email goes, and send_key is made by the
-- page once per send, so a double click or a retry can't send twice.

CREATE TABLE IF NOT EXISTS client_emails (
  id               SERIAL PRIMARY KEY,
  send_key         UUID        NOT NULL UNIQUE,
  kind             TEXT        NOT NULL CHECK (kind IN ('one_call', 'two_calls', 'no_call', 'post_sale')),
  adviser_id       INTEGER     NOT NULL REFERENCES advisers(id),
  first_name       TEXT        NOT NULL,
  client_email     TEXT        NOT NULL,
  reasons          TEXT[]      NOT NULL DEFAULT '{}',
  subject          TEXT        NOT NULL,
  body_text        TEXT        NOT NULL,
  documents        TEXT[]      NOT NULL DEFAULT '{}',
  advice_check_id  INTEGER     REFERENCES advice_checks(id) ON DELETE SET NULL,
  status           TEXT        NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  error            TEXT,
  sent_by          TEXT        NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS client_emails_address_idx ON client_emails (lower(client_email), kind);
CREATE INDEX IF NOT EXISTS client_emails_adviser_idx ON client_emails (adviser_id, created_at DESC);
