/**
 * POST /api/advice-check/[id]/transfer { notes }  (Poz and Guy, 17 Dec 2026)
 * Compares what is in Concert Hub now with the notes that passed the Notes
 * check, word for word. The seller copies the notes back out of Concert Hub
 * and pastes them in. A match is saved on the case; what was pasted isn't.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { requireAdviceCheck, getCheck, canSee, notCurrent, progressOf } from "@/lib/advice/db";
import { compareNotes, NOTES_PASS } from "@/lib/advice/case";
import type { HistoryEntry, NotesTransfer } from "@/lib/advice/shared";
import { cleanNotes, notesText, type Notes } from "@/lib/notes/shared";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  const c = await getCheck(Number(params.id));
  if (!c || !canSee(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const why = await notCurrent(c);
  if (why) return NextResponse.json({ error: why }, { status: 409 });
  const { notes } = await progressOf(c);
  if (!notes || (notes.score ?? 0) < NOTES_PASS) {
    return NextResponse.json({ error: `The notes have to score ${NOTES_PASS} or more on the Notes check first.` }, { status: 409 });
  }
  const b = await req.json().catch(() => ({})) as { notes?: Record<string, unknown> };
  const entered = cleanNotes(b.notes);
  if (!notesText(entered)) return NextResponse.json({ error: "Paste the notes from Concert Hub first." }, { status: 400 });
  const row = (await sql<{ notes: Notes }>`SELECT notes FROM notes_checks WHERE id = ${notes.id}`).rows[0];
  if (!row) return NextResponse.json({ error: "The checked notes weren't found." }, { status: 404 });

  const diffs = compareNotes(cleanNotes(row.notes), entered);
  const matches = diffs.every((d) => d.matches);
  const at = new Date().toISOString();
  const log: HistoryEntry[] = [{
    at, by: u.username,
    what: matches ? "Concert Hub notes compared with the checked notes: they match"
      : `Concert Hub notes compared with the checked notes: different in ${diffs.filter((d) => !d.matches).map((d) => d.label).join(", ")}`,
  }];
  if (matches) {
    const transfer: NotesTransfer = { notes_id: notes.id, by: u.username, at };
    await sql`
      UPDATE advice_checks
         SET result = jsonb_set(jsonb_set(result, '{transfer}', ${JSON.stringify(transfer)}::jsonb, true),
                                '{history}', COALESCE(result->'history', '[]'::jsonb) || ${JSON.stringify(log)}::jsonb, true)
       WHERE id = ${c.id}`;
  } else {
    // Entered differently from what was checked: an earlier match no longer stands.
    await sql`
      UPDATE advice_checks
         SET result = jsonb_set(result - 'transfer', '{history}',
                                COALESCE(result->'history', '[]'::jsonb) || ${JSON.stringify(log)}::jsonb, true)
       WHERE id = ${c.id}`;
  }
  return NextResponse.json({ matches, diffs });
}
