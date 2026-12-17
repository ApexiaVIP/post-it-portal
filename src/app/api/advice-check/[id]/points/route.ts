/**
 * POST /api/advice-check/[id]/points  (Poz, 17 Dec 2026)
 *   { key, how, note }                 -> the seller's answer to one point, saved at once
 *   { key, clear: true }               -> take an answer back
 *   { key, decision: "accept" | "send_back", note } -> Pauline or Guy's decision on an answer
 *   { all_from_call: [keys] }      -> these points from the call are all on the sheet now, in one go
 *
 * Nothing is run again. Answers sit on the check's result, one update each so
 * two saved together don't overwrite one another, and every change is added
 * to its history with who and when.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { requireAdviceCheck, getCheck, canSee, notCurrent } from "@/lib/advice/db";
import { POINT_HOW_LABEL, pointsOf, readResponse, tickTogether } from "@/lib/advice/case";
import type { HistoryEntry, PointResponse } from "@/lib/advice/shared";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  const c = await getCheck(Number(params.id));
  if (!c || !canSee(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const why = await notCurrent(c);
  if (why) return NextResponse.json({ error: why }, { status: 409 });

  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (Array.isArray(b.all_from_call)) {
    // Only the ones they were looking at, and only those still without an answer.
    const keys = b.all_from_call;
    const points = tickTogether(c.result).filter((x) => keys.includes(x.key));
    if (points.length === 0) return NextResponse.json({ error: "Those are already answered. Refresh the page." }, { status: 409 });
    const at = new Date().toISOString();
    const given = Object.fromEntries(points.map((x) => [x.key, { how: "SHEET_UPDATED", note: "", by: u.username, at } satisfies PointResponse]));
    const entry = JSON.stringify([{ at, by: u.username, what: `${POINT_HOW_LABEL.SHEET_UPDATED}: ${points.length} point${points.length === 1 ? "" : "s"} from the call, ticked together` } satisfies HistoryEntry]);
    // An answer saved meanwhile wins over the tick.
    await sql`
      UPDATE advice_checks
         SET result = jsonb_set(
               jsonb_set(result, '{responses}', ${JSON.stringify(given)}::jsonb || COALESCE(result->'responses', '{}'::jsonb), true),
               '{history}', COALESCE(result->'history', '[]'::jsonb) || ${entry}::jsonb, true)
       WHERE id = ${c.id}`;
    return NextResponse.json({ ok: true, ticked: points.length });
  }
  const p = pointsOf(c.result).find((x) => x.key === b.key);
  if (!p) return NextResponse.json({ error: "That point isn't on this check any more. Refresh the page." }, { status: 404 });
  const now = new Date().toISOString();
  const saved = c.result!.responses?.[p.key];
  const label = p.kind === "other" ? p.tag : `${p.tag}: ${p.text.length > 120 ? `${p.text.slice(0, 117)}...` : p.text}`;
  const log = (what: string): string => JSON.stringify([{ at: now, by: u.username, what: `${what} (${label})` } satisfies HistoryEntry]);

  if (b.clear === true) {
    if (!saved) return NextResponse.json({ ok: true });
    await sql`
      UPDATE advice_checks
         SET result = jsonb_set(result #- ARRAY['responses', ${p.key}::text], '{history}',
                                COALESCE(result->'history', '[]'::jsonb) || ${log("Answer taken back")}::jsonb, true)
       WHERE id = ${c.id}`;
    return NextResponse.json({ ok: true });
  }

  let next: PointResponse;
  let what: string;
  if (b.decision !== undefined) {
    if (!u.reviewer) return NextResponse.json({ error: "Only Pauline or Guy can accept an answer." }, { status: 403 });
    if (!saved) return NextResponse.json({ error: "There's no answer to decide on yet." }, { status: 409 });
    // Decided on the answer they were looking at, not one changed since.
    if (b.answered_at !== saved.at) return NextResponse.json({ error: "The answer has changed since you opened the page. Refresh and read it again." }, { status: 409 });
    const ok = b.decision === "accept";
    if (!ok && b.decision !== "send_back") return NextResponse.json({ error: "Accept it or send it back." }, { status: 400 });
    const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : "";
    if (!ok && note.length < 3) return NextResponse.json({ error: "Say what's still needed." }, { status: 400 });
    next = { ...saved, decision: { ok, note, by: u.username, at: now } };
    what = `${ok ? "Accepted" : "Sent back"}${note ? `: ${note}` : ""}`;
  } else {
    const a = readResponse(p, b.how, b.note);
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
    next = { ...a, by: u.username, at: now };
    what = `${POINT_HOW_LABEL[a.how]}${a.note ? `: ${a.note}` : ""}`;
  }
  await sql`
    UPDATE advice_checks
       SET result = jsonb_set(
             jsonb_set(
               jsonb_set(result, '{responses}', COALESCE(result->'responses', '{}'::jsonb), true),
               ARRAY['responses', ${p.key}::text], ${JSON.stringify(next)}::jsonb, true),
             '{history}', COALESCE(result->'history', '[]'::jsonb) || ${log(what)}::jsonb, true)
     WHERE id = ${c.id}`;
  return NextResponse.json({ ok: true });
}
