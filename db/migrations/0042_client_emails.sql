-- TopQuote's client emails (Guy and James Evans, 23 Dec 2026): one row for every email
-- sent to a client from /client-emails. Who sent it, when, to which
-- address, what it said and which documents went with it. The emails after
-- the sale pick up the client, their reason and, when an insurer decides on
-- a referred application, the policies from the earlier one.
-- Tests are never recorded.
--
-- offer_ends (5B) and postponed_for (5D) are for the reminders, along with
-- reminded_on, the last day one went, and reminders_off_at, when someone
-- stopped them. See src/lib/client-emails/reminders.ts.
--
-- The row is written before the email goes, and send_key is made by the
-- page once per send, so a double click or a retry can't send twice.

CREATE TABLE IF NOT EXISTS client_emails (
  id               SERIAL PRIMARY KEY,
  send_key         UUID        NOT NULL UNIQUE,
  kind             TEXT        NOT NULL CHECK (kind IN (
                     'one_call', 'two_calls', 'no_call', 'sale_accepted', 'sale_referred', 'metlife',
                     'decision_accepted', 'decision_new_price', 'decision_declined', 'decision_postponed')),
  adviser_id       INTEGER     NOT NULL REFERENCES advisers(id),
  first_name       TEXT        NOT NULL,
  client_email     TEXT        NOT NULL,
  products         TEXT[]      NOT NULL DEFAULT '{}' CHECK (products <@ ARRAY['term', 'fib', 'ci', 'ip', 'wol', 'metlife']),
  joint            BOOLEAN     NOT NULL DEFAULT false,
  childrens_ci     BOOLEAN     NOT NULL DEFAULT false,
  reasons          TEXT[]      NOT NULL DEFAULT '{}',
  policies         JSONB       NOT NULL DEFAULT '[]',
  subject          TEXT        NOT NULL,
  body_text        TEXT        NOT NULL,
  documents        TEXT[]      NOT NULL DEFAULT '{}',
  offer_ends       DATE,
  postponed_for    TEXT,
  reminded_on      DATE,
  reminders_off_at TIMESTAMPTZ,
  advice_check_id  INTEGER     REFERENCES advice_checks(id) ON DELETE SET NULL,
  status           TEXT        NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  error            TEXT,
  sent_by          TEXT        NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS client_emails_address_idx ON client_emails (lower(client_email), kind);
CREATE INDEX IF NOT EXISTS client_emails_adviser_idx ON client_emails (adviser_id, created_at DESC);
