-- Final Sales Check (Poz, 18 Dec 2026). Poz's own last sign-off on a sale
-- once the application is in: call transcribed and checked, checker
-- outcome with no red flags left, Concert Hub notes and SR checked against
-- it, client documents issued and the internal sales checklist done.
-- Who ticked it and when, so the Business Tracker can report it.
-- Every tick and undo is also written to deal_history.

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS final_check_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS final_check_by  TEXT;
