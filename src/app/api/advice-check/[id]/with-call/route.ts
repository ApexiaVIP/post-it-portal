/**
 * POST /api/advice-check/[id]/with-call
 * Runs a finished check again, on the same sheet, with the sale's
 * transcribed calls (Poz, 2 Dec 2026). The check has to be linked to the
 * sale first. Returns the new check's id at once; its page polls until done.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { waitUntil } from "@vercel/functions";
import { requireAdviceCheck, getCheck, canSee } from "@/lib/advice/db";
import { runAdviceCheck, readyCalls } from "@/lib/advice/run";
import { ukStatus, ukModel } from "@/lib/qa/uk";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";
export const maxDuration = 800;

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  const c = await getCheck(Number(params.id));
  if (!c || !canSee(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (c.status !== "done" || !c.sheet_text) return NextResponse.json({ error: "Run the check on the sheet first." }, { status: 409 });
  if (!c.qa_case_id) return NextResponse.json({ error: "Link this check to the sale on its Call QA case first." }, { status: 409 });
  const calls = await readyCalls(c.qa_case_id, false);
  if (calls.length === 0) return NextResponse.json({ error: "The sale's call isn't transcribed yet." }, { status: 409 });

  const uk = ukStatus();
  if (!uk.ready) return NextResponse.json({ error: uk.reason }, { status: 503 });

  // One at a time on a sale, so a double click doesn't run it twice.
  const busy = await sql`SELECT 1 FROM advice_checks WHERE qa_case_id = ${c.qa_case_id} AND status = 'running' AND deleted_at IS NULL`;
  if (busy.rows.length > 0) return NextResponse.json({ error: "A check on this sale is already running." }, { status: 409 });

  // The same sheet as read before (nothing is read again), plus the calls.
  const r = await sql<{ id: number }>`
    INSERT INTO advice_checks (adviser_id, created_by, client_label, case_type, fact_find_date, recommendation,
                               presented, notes_anyway, sheet_typed, sheet_text, fact_find_id, previous_id,
                               qa_case_id, linked_by, linked_at, status, model, started_at)
    VALUES (${c.adviser_id}, ${u.username}, ${c.client_label}, ${c.case_type}, ${c.fact_find_date}, ${c.recommendation},
            ${c.presented}, ${c.notes_anyway}, ${c.sheet_typed}, ${c.sheet_text}, ${c.fact_find_id}, ${c.id},
            ${c.qa_case_id}, ${c.linked_by}, ${c.linked_at}, 'running', ${ukModel()}, now())
    RETURNING id`;
  const id = r.rows[0].id;
  waitUntil(runAdviceCheck(id));
  return NextResponse.json({ ok: true, id }, { status: 202 });
}
