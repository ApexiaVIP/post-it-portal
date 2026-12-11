/**
 * GET    /api/notes-check/[id]  -> one notes check, with the scores of the
 *                                  checks before it for the same notes.
 * DELETE /api/notes-check/[id]  -> hide it from the list (kept in the table).
 * Jimmy and Poz, 11 Dec 2026.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { requireNotesCheck, notSetUp, NOT_SET_UP, expireStale, getNotesCheck, canSeeNotes, historyOf } from "@/lib/notes/db";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await requireNotesCheck();
  if (u instanceof NextResponse) return u;
  try {
    await expireStale();
    const c = await getNotesCheck(Number(params.id));
    if (!c || !canSeeNotes(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
    const advice = c.advice_check_id
      ? (await sql<{ id: number; client_label: string; fact_find_date: string }>`
          SELECT id, client_label, fact_find_date::text AS fact_find_date FROM advice_checks
           WHERE id = ${c.advice_check_id} AND deleted_at IS NULL`).rows[0] ?? null
      : null;
    // The latest check of these notes, if this one has been checked again since.
    const next = (await sql<{ id: number }>`
      SELECT id FROM notes_checks WHERE previous_id = ${c.id} AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`).rows[0]?.id ?? null;
    return NextResponse.json({
      check: c,
      history: await historyOf(c),
      next,
      advice,
      me: { username: u.username, reviewer: u.reviewer },
    });
  } catch (e) {
    if (notSetUp(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    throw e;
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const u = await requireNotesCheck();
  if (u instanceof NextResponse) return u;
  const c = await getNotesCheck(Number(params.id)).catch(() => null);
  if (!c || !canSeeNotes(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
  await sql`UPDATE notes_checks SET deleted_at = now() WHERE id = ${c.id}`;
  return NextResponse.json({ ok: true });
}
