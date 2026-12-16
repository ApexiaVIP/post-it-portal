/**
 * GET  /api/notes-check  -> the notes checks this user may see (a seller's
 *                          own, everyone's for Call QA users), and the
 *                          seller's advice checks they can hold the notes to.
 * POST /api/notes-check  -> check a set of Concert Hub notes. Returns at once
 *                          with the new check's id; its page polls until the
 *                          outcome is saved.
 * Jimmy and Poz, 11 Dec 2026.
 */
import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sql } from "@vercel/postgres";
import { ukStatus } from "@/lib/qa/uk";
import { hasLeft } from "@/lib/leavers";
import { getCheck, canSee } from "@/lib/advice/db";
import { scrubSheet } from "@/lib/advice/scrub";
import { requireNotesCheck, notSetUp, NOT_SET_UP, expireStale, getNotesCheck, canSeeNotes } from "@/lib/notes/db";
import { runNotesCheck } from "@/lib/notes/run";
import { NOTE_KEYS, cleanNotes, notesText, wordCount, type NotesCheckResult } from "@/lib/notes/shared";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";
export const maxDuration = 800;

export async function GET() {
  const u = await requireNotesCheck();
  if (u instanceof NextResponse) return u;
  try {
    await expireStale();
    const r = await sql.query<{
      id: number; adviser_id: number | null; adviser_name: string | null; created_by: string; client_label: string;
      advice_check_id: number | null; previous_id: number | null; status: string; score: number | null;
      result: NotesCheckResult | null; created_at: string;
    }>(
      `SELECT n.id, n.adviser_id, a.name AS adviser_name, n.created_by, n.client_label, n.advice_check_id, n.previous_id,
              n.status, n.score, n.result, n.created_at::text AS created_at
         FROM notes_checks n LEFT JOIN advisers a ON a.id = n.adviser_id
        WHERE n.deleted_at IS NULL
          AND ($1::boolean OR n.created_by = $2 OR ($3::int IS NOT NULL AND n.adviser_id = $3))
        ORDER BY n.created_at DESC
        LIMIT 300`,
      [u.reviewer, u.username, u.adviserId],
    );
    // Advice checks to hold the notes to: the seller's own, finished, newest first.
    const advice = await sql.query<{ id: number; client_label: string; fact_find_date: string; previous_id: number | null; adviser_name: string | null; created_at: string }>(
      `SELECT k.id, k.client_label, k.fact_find_date::text AS fact_find_date, k.previous_id, a.name AS adviser_name, k.created_at::text AS created_at
         FROM advice_checks k LEFT JOIN advisers a ON a.id = k.adviser_id
        WHERE k.deleted_at IS NULL AND k.status = 'done'
          AND ($1::boolean OR k.created_by = $2 OR ($3::int IS NOT NULL AND k.adviser_id = $3))
        ORDER BY k.created_at DESC
        LIMIT 60`,
      [u.reviewer, u.username, u.adviserId],
    );
    const advisers = u.reviewer
      ? (await sql<{ id: number; name: string }>`SELECT id, name FROM advisers WHERE username IS NOT NULL AND active ORDER BY name`).rows.filter((a) => !hasLeft(a.name))
      : [];
    const uk = ukStatus();
    return NextResponse.json({
      checks: r.rows.map(({ result, ...c }) => ({ ...c, band: result?.score.band ?? null, rejects: result?.output.risks.filter((x) => x.level === "REJECT").length ?? 0 })),
      advice: advice.rows,
      advisers,
      me: { username: u.username, reviewer: u.reviewer, adviser_id: u.adviserId },
      uk: uk.ready ? { ready: true } : { ready: false, reason: uk.reason },
      ready: true,
    });
  } catch (e) {
    if (notSetUp(e)) {
      return NextResponse.json({ checks: [], advice: [], advisers: [], me: { username: u.username, reviewer: u.reviewer, adviser_id: u.adviserId }, uk: { ready: false, reason: NOT_SET_UP }, ready: false });
    }
    throw e;
  }
}

export async function POST(req: Request) {
  const u = await requireNotesCheck();
  if (u instanceof NextResponse) return u;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

  const uk = ukStatus();
  if (!uk.ready) return NextResponse.json({ error: uk.reason }, { status: 503 });

  // Checking again carries the client and the Fact Find over from the last check.
  let previous: Awaited<ReturnType<typeof getNotesCheck>> = null;
  try {
    if (b.previous_id != null) {
      previous = await getNotesCheck(Number(b.previous_id));
      if (!previous || !canSeeNotes(u, previous)) return NextResponse.json({ error: "Earlier check not found." }, { status: 404 });
    }
  } catch (e) {
    if (notSetUp(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    throw e;
  }

  const raw = b.notes && typeof b.notes === "object" ? b.notes as Record<string, unknown> : {};
  if (NOTE_KEYS.some((k) => typeof raw[k] === "string" && (raw[k] as string).length > 6000)) {
    return NextResponse.json({ error: "One of the notes is too long (6,000 characters at most)." }, { status: 400 });
  }
  // Personal details never get saved or sent: dates of birth, postcodes, contact details, long numbers.
  const typed = cleanNotes(raw);
  const notes = cleanNotes(Object.fromEntries(NOTE_KEYS.map((k) => [k, scrubSheet(typed[k], today)])));
  if (wordCount(notesText(notes)) < 15) {
    return NextResponse.json({ error: "Type or paste the notes you're going to enter on Concert Hub first." }, { status: 400 });
  }

  let adviceId: number | null = previous?.advice_check_id ?? null;
  let adviceAdviser: number | null = null;
  if (b.advice_check_id !== undefined && !previous) {
    adviceId = b.advice_check_id === null || b.advice_check_id === "" ? null : Number(b.advice_check_id);
  }
  let adviceLabel = "";
  if (adviceId !== null) {
    const a = await getCheck(adviceId);
    if (!a || !canSee(u, a)) return NextResponse.json({ error: "That advice check wasn't found." }, { status: 404 });
    adviceAdviser = a.adviser_id;
    adviceLabel = a.client_label;
  }

  const clientLabel = (str(b.client_label) || previous?.client_label || adviceLabel).slice(0, 80);
  if (!clientLabel) return NextResponse.json({ error: "Give the client's first name(s)." }, { status: 400 });

  // Sellers check their own notes; a reviewer's check goes on the seller of the advice check, if there is one.
  let adviserId: number | null = previous ? previous.adviser_id : u.reviewer ? adviceAdviser : u.adviserId;
  if (!previous && u.reviewer && adviserId === null && Number(b.adviser_id) > 0) adviserId = Number(b.adviser_id);

  try {
    const running = await sql<{ n: number }>`
      SELECT COUNT(*)::int AS n FROM notes_checks
       WHERE created_by = ${u.username} AND status = 'running' AND created_at > now() - interval '20 minutes'`;
    if (running.rows[0].n >= 3) {
      return NextResponse.json({ error: "You have three checks running already. Wait for one to finish." }, { status: 429 });
    }
    const r = await sql<{ id: number }>`
      INSERT INTO notes_checks (created_by, adviser_id, client_label, advice_check_id, previous_id, notes, status)
      VALUES (${u.username}, ${adviserId}, ${clientLabel}, ${adviceId}, ${previous?.id ?? null}, ${JSON.stringify(notes)}::jsonb, 'running')
      RETURNING id`;
    const id = r.rows[0].id;
    waitUntil(runNotesCheck(id));
    const scrubbed = NOTE_KEYS.some((k) => notes[k] !== typed[k]);
    return NextResponse.json({ ok: true, id, scrubbed }, { status: 202 });
  } catch (e) {
    if (notSetUp(e)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    throw e;
  }
}
