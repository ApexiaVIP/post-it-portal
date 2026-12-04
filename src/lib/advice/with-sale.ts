/**
 * The sheet and the call in one go (Poz, 4 Dec 2026). The seller drops the
 * sheet and the sale's call recording(s) on the New check page and carries
 * on: the recordings go on the sale, the check is linked to it and waits
 * while the calls are transcribed in London, then runs on the sheet and the
 * calls together and the seller is emailed.
 *
 * A check waiting for its sale's calls is a draft that has been sent: its
 * started_at is set and it is linked to the sale. Nothing else leaves a
 * draft with started_at set (running it sets the status too).
 */
import { sql } from "@vercel/postgres";
import { runAdviceCheck } from "./run";
import { summarise } from "./shared";
import { ukModel } from "@/lib/qa/uk";
import { sendAdviceCheckReady } from "@/lib/reci/email";

/** Longest a check waits for a call that never finishes transcribing; then it runs on what it has. */
const MAX_WAIT = "2 hours";

/** The sale's calls still on their way (uploading or being transcribed). */
export async function pendingCalls(caseId: number): Promise<number> {
  const r = await sql<{ n: number }>`
    SELECT COUNT(*)::int AS n FROM qa_calls
     WHERE case_id = ${caseId} AND deleted_at IS NULL AND status IN ('uploading', 'transcribing')`;
  return r.rows[0]?.n ?? 0;
}

/**
 * Runs a waiting check now (claiming it, so it can't run twice) and emails
 * the seller the outcome. Returns false if it was already taken.
 */
export async function runWaitingCheck(id: number): Promise<{ ran: boolean; status?: string; emailed?: boolean }> {
  const claimed = await sql`
    UPDATE advice_checks SET status = 'running', model = ${ukModel()}, error = NULL, started_at = now(), finished_at = NULL
     WHERE id = ${id} AND status = 'draft' AND deleted_at IS NULL RETURNING id`;
  if (claimed.rows.length === 0) return { ran: false };
  await runAdviceCheck(id);
  const k = (await sql<{
    status: string; client_label: string; result: Parameters<typeof summarise>[0]; error: string | null;
    adviser_name: string | null; email: string | null;
  }>`
    SELECT k.status, k.client_label, k.result, k.error, a.name AS adviser_name, a.email
      FROM advice_checks k LEFT JOIN advisers a ON a.id = k.adviser_id
     WHERE k.id = ${id}`).rows[0];
  if (!k) return { ran: true };
  const sent = k.email
    ? await sendAdviceCheckReady({
        to: k.email, checkId: id, client: k.client_label, seller: k.adviser_name,
        ok: k.status === "done", summary: summarise(k.result)?.label ?? null, error: k.error,
      })
    : { sent: false, reason: "no email on the seller's record" };
  if (!sent.sent) console.error(`[advice] check ${id}: seller not emailed (${sent.reason})`);
  return { ran: true, status: k.status, emailed: sent.sent };
}

/**
 * Cron step: the next check whose sale's calls are all in (transcribed, or
 * failed), or that has waited too long, runs now.
 */
export async function autoAdviceNext(): Promise<{ checkId: number; status: string } | null> {
  const r = await sql<{ id: number }>`
    SELECT k.id FROM advice_checks k
     WHERE k.status = 'draft' AND k.deleted_at IS NULL AND k.started_at IS NOT NULL AND k.qa_case_id IS NOT NULL
       AND (k.started_at < now() - ${MAX_WAIT}::interval
            OR NOT EXISTS (SELECT 1 FROM qa_calls q WHERE q.case_id = k.qa_case_id AND q.deleted_at IS NULL
                              AND q.status IN ('uploading', 'transcribing')))
     ORDER BY k.started_at LIMIT 1`;
  const id = r.rows[0]?.id;
  if (!id) return null;
  const out = await runWaitingCheck(id);
  return { checkId: id, status: out.ran ? `advice check ${out.status ?? "unknown"}${out.emailed ? ", seller emailed" : ""}` : "taken" };
}
