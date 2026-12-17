/**
 * POST   /api/advice-check/[id]/signoff { note } -> Pauline confirms the case can be submitted
 * DELETE /api/advice-check/[id]/signoff          -> she takes it back
 *
 * Only once every step is done and every answer that needs an OK has one
 * (Poz, 17 Dec 2026). What she confirmed is stamped, so a later change to an
 * answer, the notes or the report puts the case back with her.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { requireAdviceCheck, getCheck, notCurrent, progressOf, type AdviceUser, type CheckRow } from "@/lib/advice/db";
import { caseStamp } from "@/lib/advice/case";
import type { HistoryEntry, SignOff } from "@/lib/advice/shared";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";

async function open(params: { id: string }): Promise<{ u: AdviceUser; c: CheckRow } | NextResponse> {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  if (!u.reviewer) return NextResponse.json({ error: "Only Pauline or Guy can confirm a case." }, { status: 403 });
  const c = await getCheck(Number(params.id));
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  const why = await notCurrent(c);
  return why ? NextResponse.json({ error: why }, { status: 409 }) : { u, c };
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const o = await open(params);
  if (o instanceof NextResponse) return o;
  const { u, c } = o;
  const { progress, notes } = await progressOf(c);
  if (!progress || progress.left > 0) return NextResponse.json({ error: "The case isn't complete yet: see what's still to do at the top." }, { status: 409 });
  if (progress.toAccept > 0) {
    return NextResponse.json({ error: `${progress.toAccept} answer${progress.toAccept === 1 ? "" : "s"} still need${progress.toAccept === 1 ? "s" : ""} accepting or sending back.` }, { status: 409 });
  }
  const b = await req.json().catch(() => ({})) as { note?: unknown };
  const at = new Date().toISOString();
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : "";
  const signoff: SignOff = { by: u.username, at, note, stamp: caseStamp(c.result!, notes) };
  const log: HistoryEntry[] = [{ at, by: u.username, what: `Confirmed: ready to submit${note ? `. ${note}` : ""}` }];
  await sql`
    UPDATE advice_checks
       SET result = jsonb_set(jsonb_set(result, '{signoff}', ${JSON.stringify(signoff)}::jsonb, true),
                              '{history}', COALESCE(result->'history', '[]'::jsonb) || ${JSON.stringify(log)}::jsonb, true)
     WHERE id = ${c.id}`;
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const o = await open(params);
  if (o instanceof NextResponse) return o;
  const { u, c } = o;
  if (!c.result!.signoff) return NextResponse.json({ ok: true });
  const log: HistoryEntry[] = [{ at: new Date().toISOString(), by: u.username, what: "Confirmation taken back" }];
  await sql`
    UPDATE advice_checks
       SET result = jsonb_set(result - 'signoff', '{history}',
                              COALESCE(result->'history', '[]'::jsonb) || ${JSON.stringify(log)}::jsonb, true)
     WHERE id = ${c.id}`;
  return NextResponse.json({ ok: true });
}
