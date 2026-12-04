/**
 * POST /api/advice-check/[id]/with-sale  { deal_id }  (Poz, 4 Dec 2026)
 * The sheet and the call in one go. The check's pages are uploaded and its
 * recordings are on the sale: this sends the sale's recordings to be
 * transcribed in London, links the check to the sale and leaves it waiting.
 * The transcription cron runs it once the calls are in and emails the
 * seller. If there is no call still to wait for, it runs now.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { waitUntil } from "@vercel/functions";
import { requireAdviceCheck, getCheck, canSee } from "@/lib/advice/db";
import { boardAccess, transcribeSale } from "@/lib/reci/recordings";
import { pendingCalls, runWaitingCheck } from "@/lib/advice/with-sale";
import { markQaBusy } from "@/lib/qa/busy";
import { ukStatus } from "@/lib/qa/uk";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";
export const maxDuration = 800;

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  const c = await getCheck(Number(params.id));
  if (!c || !canSee(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (c.status !== "draft") return NextResponse.json({ error: "This check has already been run." }, { status: 409 });
  const pages = await sql<{ n: number }>`SELECT COUNT(*)::int AS n FROM advice_check_pages WHERE check_id = ${c.id}`;
  if (!c.sheet_text && !c.sheet_typed && (pages.rows[0]?.n ?? 0) === 0) {
    return NextResponse.json({ error: "Upload the pages of the sheet, or type it in." }, { status: 400 });
  }
  const uk = ukStatus();
  if (!uk.ready) return NextResponse.json({ error: uk.reason }, { status: 503 });

  const b = await req.json().catch(() => ({})) as { deal_id?: unknown };
  const deal = (await sql<{ id: number; adviser_id: number; slug: string }>`
    SELECT d.id, d.adviser_id, a.slug FROM deals d JOIN advisers a ON a.id = d.adviser_id
     WHERE d.id = ${Number(b.deal_id) || 0}`).rows[0];
  if (!deal || deal.adviser_id !== c.adviser_id) return NextResponse.json({ error: "Sale not found for this seller." }, { status: 404 });
  const access = await boardAccess(deal.slug);
  if (access instanceof NextResponse) return NextResponse.json({ error: "You can't send this sale's recordings." }, { status: 403 });
  if (c.qa_case_id) {
    const mine = await sql`SELECT 1 FROM qa_cases WHERE id = ${c.qa_case_id} AND deal_id = ${deal.id}`;
    if (mine.rows.length === 0) return NextResponse.json({ error: "This check is linked to another sale." }, { status: 409 });
  }

  const sent = await transcribeSale(deal.id, u.username, { listened: false });
  const caseId = sent.case_id ?? (await sql<{ id: number }>`
    SELECT id FROM qa_cases WHERE deal_id = ${deal.id} AND deleted_at IS NULL ORDER BY id LIMIT 1`).rows[0]?.id ?? null;
  if (caseId === null) {
    return NextResponse.json({ error: sent.failed.join(" | ") || "That sale has no recordings yet." }, { status: 409 });
  }

  // This check is now the sale's advice check (as linking it on the case does).
  await sql`
    UPDATE advice_checks SET qa_case_id = NULL, linked_by = NULL, linked_at = NULL
     WHERE qa_case_id = ${caseId} AND id <> ${c.id}`;
  const linked = await sql`
    UPDATE advice_checks SET qa_case_id = ${caseId}, linked_by = ${u.username}, linked_at = now(), started_at = now()
     WHERE id = ${c.id} AND status = 'draft' RETURNING id`;
  if (linked.rows.length === 0) return NextResponse.json({ error: "This check has already been run." }, { status: 409 });
  await markQaBusy();

  const waiting = await pendingCalls(caseId);
  if (waiting === 0) waitUntil(runWaitingCheck(c.id).then(() => undefined));
  return NextResponse.json({ ok: true, case_id: caseId, waiting, sent: sent.sent, failed: sent.failed }, { status: 202 });
}
