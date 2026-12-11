/**
 * Concert Hub notes check data access (Jimmy and Poz, 11 Dec 2026). Sellers
 * see and run only their own checks; Call QA users see every check.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { getSession, canUseNotesCheck, canUseCallQA } from "@/lib/auth";
import type { NotesCheckRow } from "./shared";

export interface NotesUser {
  username: string;
  reviewer: boolean;
  adviserId: number | null;
}

/** Session gate for every notes check API route (the middleware is the first lock). */
export async function requireNotesCheck(): Promise<NotesUser | NextResponse> {
  const session = await getSession();
  if (!canUseNotesCheck(session.username)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const username = session.username.toLowerCase();
  const a = await sql<{ id: number }>`SELECT id FROM advisers WHERE username = ${username} LIMIT 1`;
  return { username, reviewer: canUseCallQA(username), adviserId: a.rows[0]?.id ?? null };
}

/** The table isn't there until migration 0040 has been run. */
export function notSetUp(e: unknown): boolean {
  return (e as { code?: string })?.code === "42P01";
}
export const NOT_SET_UP = "The notes check isn't switched on yet: its database table hasn't been created.";

/** A check left running this long (the function was cut off) is marked as failed. */
const STALE = "20 minutes";
export async function expireStale(): Promise<void> {
  await sql.query(
    `UPDATE notes_checks SET status = 'failed', error = 'The check was cut off before it finished. Check again.', finished_at = now()
      WHERE status = 'running' AND created_at < now() - $1::interval`,
    [STALE],
  );
}

export async function getNotesCheck(id: number): Promise<NotesCheckRow | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const r = await sql<NotesCheckRow>`
    SELECT n.id, n.created_by, n.adviser_id, a.name AS adviser_name, n.client_label, n.advice_check_id,
           n.previous_id, n.notes, n.status, n.score, n.result, n.error,
           n.created_at::text AS created_at, n.finished_at::text AS finished_at
      FROM notes_checks n LEFT JOIN advisers a ON a.id = n.adviser_id
     WHERE n.id = ${id} AND n.deleted_at IS NULL`;
  return r.rows[0] ?? null;
}

export function canSeeNotes(u: NotesUser, c: Pick<NotesCheckRow, "created_by" | "adviser_id">): boolean {
  return u.reviewer || c.created_by === u.username || (u.adviserId !== null && c.adviser_id === u.adviserId);
}

/** The checks before this one for the same notes, oldest first, so the page can show the scores improving. */
export async function historyOf(c: Pick<NotesCheckRow, "id" | "previous_id">): Promise<{ id: number; score: number | null; status: string; created_at: string }[]> {
  if (!c.previous_id) return [];
  const r = await sql<{ id: number; score: number | null; status: string; created_at: string }>`
    WITH RECURSIVE chain AS (
      SELECT id, previous_id, score, status, created_at, 1 AS depth FROM notes_checks WHERE id = ${c.previous_id}
      UNION ALL
      SELECT n.id, n.previous_id, n.score, n.status, n.created_at, chain.depth + 1
        FROM notes_checks n JOIN chain ON n.id = chain.previous_id
       WHERE chain.depth < 50
    )
    SELECT id, score, status, created_at::text AS created_at FROM chain ORDER BY created_at`;
  return r.rows;
}
