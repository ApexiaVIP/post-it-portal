/**
 * POST /api/advice-check/[id]/sr  (multipart "file": the suitability report, .docx or .pdf)
 * Checks the suitability report against a finished check after the advice
 * call, before the seller issues it (Pauline, 9 Dec 2026). Returns at once;
 * the check's page polls until the outcome is saved on its result. The report
 * is read in memory and not stored.
 */
import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sql } from "@vercel/postgres";
import { requireAdviceCheck, getCheck, canSee } from "@/lib/advice/db";
import { isDocx } from "@/lib/advice/docx";
import { reportBlock, runSrCheck } from "@/lib/advice/sr";
import { stageOf, type AdviceCheckResult, type SrCheck } from "@/lib/advice/shared";
import { ukStatus } from "@/lib/qa/uk";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";
export const maxDuration = 800;

const MAX_BYTES = 4 * 1024 * 1024;
const STALE_MS = 15 * 60 * 1000;

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  const c = await getCheck(Number(params.id));
  if (!c || !canSee(u, c)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const r = c.result as AdviceCheckResult | null;
  if (c.status !== "done" || !r?.part0) return NextResponse.json({ error: "The check has to finish first." }, { status: 409 });
  if ((r.stage ?? stageOf(c)) === "before_advice") {
    return NextResponse.json({ error: "The suitability report check is for after the advice call: run the check with the advice call first." }, { status: 409 });
  }
  const last = r.sr_check;
  if (last?.status === "running" && Date.now() - new Date(last.started_at).getTime() < STALE_MS) {
    return NextResponse.json({ error: "The report is already being checked." }, { status: 409 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > MAX_BYTES) return NextResponse.json({ error: "The report is larger than 4MB." }, { status: 413 });
  const kind = buf.subarray(0, 5).toString("latin1") === "%PDF-" ? "pdf" : isDocx(buf) ? "docx" : null;
  if (!kind) return NextResponse.json({ error: "Drop in the suitability report as a Word document (.docx) or a PDF." }, { status: 400 });
  const block = reportBlock(buf, kind);
  if (!block) return NextResponse.json({ error: "That Word document has no text the check can read. Save it from ConcertHub again, or as a PDF." }, { status: 400 });

  const uk = ukStatus();
  if (!uk.ready) return NextResponse.json({ error: uk.reason }, { status: 503 });

  const sr: SrCheck = { status: "running", kind, by: u.username, started_at: new Date().toISOString(), runs: (last?.runs ?? 0) + 1 };
  await sql`
    UPDATE advice_checks SET result = jsonb_set(result, '{sr_check}', ${JSON.stringify(sr)}::jsonb, true)
     WHERE id = ${c.id}`;
  waitUntil(runSrCheck(c.id, block, sr));
  return NextResponse.json({ ok: true }, { status: 202 });
}
