/**
 * Advice check data access (Guy, 22 Nov 2026). Sellers see and run only
 * their own checks; Call QA users see and can act on every check.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { getSession, canUseAdviceCheck, isAdviceReviewer } from "@/lib/auth";
import type { CaseType } from "@/lib/qa/shared";
import type { AdviceCheckResult, CheckStatus } from "./shared";
import { caseProgress, type CaseProgress, type NotesScore } from "./case";

export interface AdviceUser {
  username: string;
  reviewer: boolean;
  /** The seller's own adviser row, if their login is linked to one. */
  adviserId: number | null;
}

/** Session gate for every advice check API route (the middleware is the first lock). */
export async function requireAdviceCheck(): Promise<AdviceUser | NextResponse> {
  const session = await getSession();
  if (!canUseAdviceCheck(session.username)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const username = session.username.toLowerCase();
  const a = await sql<{ id: number }>`SELECT id FROM advisers WHERE username = ${username} LIMIT 1`;
  return { username, reviewer: isAdviceReviewer(username), adviserId: a.rows[0]?.id ?? null };
}

export interface CheckRow {
  id: number;
  adviser_id: number | null;
  adviser_name: string | null;
  created_by: string;
  client_label: string;
  case_type: CaseType;
  fact_find_date: string;
  recommendation: string;
  presented: boolean;
  notes_anyway: boolean;
  sheet_typed: string | null;
  sheet_text: string | null;
  status: CheckStatus;
  model: string | null;
  result: AdviceCheckResult | null;
  usage: unknown;
  standards: unknown;
  error: string | null;
  previous_id: number | null;
  fact_find_id: number | null;
  qa_case_id: number | null;
  linked_by: string | null;
  linked_at: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export async function getCheck(id: number): Promise<CheckRow | null> {
  const r = await sql<CheckRow>`
    SELECT k.id, k.adviser_id, a.name AS adviser_name, k.created_by, k.client_label, k.case_type,
           k.fact_find_date::text AS fact_find_date, k.recommendation, k.presented, k.notes_anyway,
           k.sheet_typed, k.sheet_text, k.status, k.model, k.result, k.usage, k.standards, k.error,
           k.previous_id, k.fact_find_id, k.qa_case_id, k.linked_by, k.linked_at::text AS linked_at,
           k.created_at::text AS created_at, k.started_at::text AS started_at, k.finished_at::text AS finished_at
      FROM advice_checks k LEFT JOIN advisers a ON a.id = k.adviser_id
     WHERE k.id = ${id} AND k.deleted_at IS NULL`;
  return r.rows[0] ?? null;
}

/** A seller's own check: they ran it, or it is on their adviser record. */
export function canSee(u: AdviceUser, c: Pick<CheckRow, "created_by" | "adviser_id">): boolean {
  return u.reviewer || c.created_by === u.username || (u.adviserId !== null && c.adviser_id === u.adviserId);
}

/**
 * The latest finished notes check for each advice check, so a case can show
 * whether its Concert Hub notes have passed. A notes check can be held to an
 * earlier run of the same advice check, so callers look along the chain.
 */
export async function notesScores(checkIds: number[]): Promise<Map<number, NotesScore & { created_at: string }>> {
  if (checkIds.length === 0) return new Map();
  try {
    const r = await sql.query<NotesScore & { advice_check_id: number; created_at: string }>(
      `SELECT DISTINCT ON (advice_check_id) advice_check_id, id, score, created_at::text AS created_at
         FROM notes_checks
        WHERE advice_check_id = ANY($1::int[]) AND status = 'done' AND deleted_at IS NULL
        ORDER BY advice_check_id, created_at DESC, id DESC`,
      [checkIds],
    );
    return new Map(r.rows.map((x) => [x.advice_check_id, { id: x.id, score: x.score, created_at: x.created_at }]));
  } catch (e) {
    if ((e as { code?: string })?.code === "42P01") return new Map();
    throw e;
  }
}

/** This check and the ones it repeats, newest first. */
export async function chainOf(id: number): Promise<number[]> {
  const r = await sql<{ id: number }>`
    WITH RECURSIVE chain AS (
      SELECT id, previous_id, 1 AS depth FROM advice_checks WHERE id = ${id}
      UNION ALL
      SELECT k.id, k.previous_id, chain.depth + 1 FROM advice_checks k JOIN chain ON k.id = chain.previous_id WHERE chain.depth < 50
    )
    SELECT id FROM chain ORDER BY depth`;
  return r.rows.map((x) => x.id);
}

/** The newest notes check along a chain of advice checks. */
export function latestNotes(chain: number[], scores: Awaited<ReturnType<typeof notesScores>>): NotesScore | null {
  const found = chain.map((id) => scores.get(id)).filter((x): x is NotesScore & { created_at: string } => !!x);
  found.sort((a, b) => b.id - a.id);
  return found[0] ? { id: found[0].id, score: found[0].score } : null;
}

/** Where a finished check's case has got to. */
export async function progressOf(c: Pick<CheckRow, "id" | "status" | "result">): Promise<{ progress: CaseProgress | null; notes: NotesScore | null }> {
  if (c.status !== "done") return { progress: null, notes: null };
  const chain = await chainOf(c.id);
  const notes = latestNotes(chain, await notesScores(chain));
  return { progress: caseProgress(c.result, notes), notes };
}

/** Why a check can't be answered or confirmed now, if it can't: only a finished check, and only the newest on a case. */
export async function notCurrent(c: Pick<CheckRow, "id" | "status" | "result">): Promise<string | null> {
  if (c.status !== "done" || !c.result?.part0) return "The check has to finish first.";
  const next = await sql`SELECT 1 FROM advice_checks WHERE previous_id = ${c.id} AND deleted_at IS NULL LIMIT 1`;
  return next.rows.length ? "There is a newer check on this case: use that one." : null;
}
