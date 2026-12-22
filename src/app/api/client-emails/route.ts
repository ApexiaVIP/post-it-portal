/**
 * Guy's pre-call and post-sale client emails (22 Dec 2026).
 *
 * GET            -> advisers, recent advice checks to start from, and where a test goes
 * GET ?check=ID  -> what that advice check can fill in on the post-sale email
 * POST { kind: "pre_call" | "post_sale", action: "preview" | "test", adviser, input }
 *
 * Test only: an email goes to the person signed in and nowhere else, and
 * nothing typed here is saved. There is no way to email a client from this
 * route until Guy has signed the wording off.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { canUseClientEmails, getSession } from "@/lib/auth";
import { hasLeft } from "@/lib/leavers";
import type { AdviceCheckResult } from "@/lib/advice/shared";
import { policiesFromCheck } from "@/lib/client-emails/prefill";
import {
  missingPostSale, missingPreCall, renderPostSale, renderPreCall, TOB_DOCUMENTS,
  type Adviser, type PostSaleInput, type PreCallInput,
} from "@/lib/client-emails/templates";
import { clientEmailTestRecipients, sendWelcomeEmail } from "@/lib/reci/email";

export const dynamic = "force-dynamic";

const MAX_POLICIES = 8;

async function signedIn(): Promise<string | null> {
  const session = await getSession();
  return canUseClientEmails(session.username) ? session.username.toLowerCase() : null;
}
const forbidden = () => NextResponse.json({ error: "forbidden" }, { status: 403 });

export async function GET(req: Request) {
  const username = await signedIn();
  if (!username) return forbidden();

  const check = new URL(req.url).searchParams.get("check");
  if (check !== null) {
    const id = Number(check);
    if (!Number.isInteger(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
    const r = await sql<{ client_label: string; adviser_id: number | null; result: AdviceCheckResult | null }>`
      SELECT client_label, adviser_id, result FROM advice_checks
       WHERE id = ${id} AND status = 'done' AND deleted_at IS NULL`;
    const c = r.rows[0];
    if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ firstName: c.client_label, adviserId: c.adviser_id, policies: policiesFromCheck(c.result) });
  }

  const advisers = await sql<{ id: number; short: string; name: string }>`
    SELECT id, name AS short, COALESCE(NULLIF(full_name, ''), name) AS name FROM advisers WHERE active ORDER BY sort_order, id`;
  const checks = await sql<{ id: number; client_label: string; adviser_name: string | null; created_at: string }>`
    SELECT k.id, k.client_label, a.name AS adviser_name, k.created_at::text AS created_at
      FROM advice_checks k LEFT JOIN advisers a ON a.id = k.adviser_id
     WHERE k.status = 'done' AND k.deleted_at IS NULL
       AND k.created_at > now() - interval '60 days'
       AND NOT EXISTS (SELECT 1 FROM advice_checks n WHERE n.previous_id = k.id AND n.deleted_at IS NULL)
     ORDER BY k.created_at DESC LIMIT 50`;
  return NextResponse.json({
    advisers: advisers.rows.filter((a) => !hasLeft(a.short)).map(({ id, name }) => ({ id, name })),
    checks: checks.rows,
    testTo: clientEmailTestRecipients(username),
    documents: TOB_DOCUMENTS.map((d) => d.title),
  });
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v : "").trim().slice(0, max);

function readPreCall(b: Record<string, unknown>): PreCallInput {
  return {
    firstName: text(b.firstName, 60), whoFor: text(b.whoFor, 200),
    callDate: text(b.callDate, 10), callTime: text(b.callTime, 5), clientPhone: text(b.clientPhone, 30),
  };
}
function readPostSale(b: Record<string, unknown>): PostSaleInput {
  const list = Array.isArray(b.policies) ? b.policies.slice(0, MAX_POLICIES) as Record<string, unknown>[] : [];
  return {
    firstName: text(b.firstName, 60), whoFor: text(b.whoFor, 200), reason: text(b.reason, 400),
    policies: list.map((p) => ({
      cover: text(p?.cover, 120), insurer: text(p?.insurer, 60), amount: text(p?.amount, 60), whoFor: text(p?.whoFor, 200),
      term: text(p?.term, 60), premium: text(p?.premium, 30), firstPayment: text(p?.firstPayment, 10), startDate: text(p?.startDate, 10),
      trust: p?.trust === true,
    })),
    beneficiary: text(b.beneficiary, 200), trustForm: b.trustForm === "sent" ? "sent" : "attached",
  };
}

export async function POST(req: Request) {
  const username = await signedIn();
  if (!username) return forbidden();
  const body = (await req.json().catch(() => null)) as {
    kind?: string; action?: string; adviser?: Record<string, unknown>; input?: Record<string, unknown>;
  } | null;
  if (body?.kind !== "pre_call" && body?.kind !== "post_sale") return NextResponse.json({ error: "Unknown email." }, { status: 400 });

  const a = await sql<{ short: string; name: string; email: string | null }>`
    SELECT name AS short, COALESCE(NULLIF(full_name, ''), name) AS name, email FROM advisers
     WHERE active AND id = ${Number(body.adviser?.id) || 0}`;
  const seller = a.rows.find((x) => !hasLeft(x.short));
  const adviser: Adviser = {
    name: seller?.name ?? "", jobTitle: text(body.adviser?.jobTitle, 80), phone: text(body.adviser?.phone, 30),
  };
  const raw = body.input ?? {};
  const pre = body.kind === "pre_call" ? readPreCall(raw) : null;
  const post = pre ? null : readPostSale(raw);
  const missing = pre ? missingPreCall(pre, adviser) : missingPostSale(post!, adviser);
  if (missing.length) return NextResponse.json({ ok: true, missing, subject: null, html: null });
  const mail = pre ? renderPreCall(pre, adviser) : renderPostSale(post!, adviser);

  if (body.action !== "test") return NextResponse.json({ ok: true, missing, subject: mail.subject, html: mail.html });

  const to = clientEmailTestRecipients(username);
  if (to.length === 0) return NextResponse.json({ error: "There is no test address set up for you." }, { status: 500 });
  const sent = await sendWelcomeEmail({
    to, subject: `[TEST] ${mail.subject}`, html: mail.html, text: mail.text,
    replyTo: seller?.email ?? undefined, label: `client-${body.kind}-test`,
  });
  if (!sent.sent) return NextResponse.json({ error: `Email failed: ${sent.reason}` }, { status: 502 });
  return NextResponse.json({ ok: true, sentTo: to });
}
