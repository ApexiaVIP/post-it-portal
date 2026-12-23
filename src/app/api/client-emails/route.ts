/**
 * TopQuote's ten client emails (Guy and James Evans, 22 and 23 Dec 2026).
 *
 * GET            -> sellers, recent advice checks to start from, what's been sent, and where a test goes
 * GET ?check=ID  -> what that advice check can fill in on the emails after the sale
 * GET ?sent=ID   -> the wording of an email that has been sent
 * POST { action: "stop-reminders", id } -> no more reminders about that email
 * POST { kind, action: "preview" | "test" | "send", adviserId, input, ... }
 *   test: goes to the person signed in, with the documents, and isn't saved
 *   send: goes to the client. Needs clientEmail and sendKey, and `again` if
 *         that address has already had this email
 *
 * "send" is refused until clientEmailsLive() (see lib/reci/email). Sellers
 * only ever see and send as themselves.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { canUseClientEmails, getSession, seesAllClientEmails } from "@/lib/auth";
import { hasLeft } from "@/lib/leavers";
import type { AdviceCheckResult } from "@/lib/advice/shared";
import { attachmentsFor } from "@/lib/client-emails/documents";
import { isKind, isProduct, SELLERS, stageOf, ukToday, usesReason, type Kind } from "@/lib/client-emails/lists";
import { fromAdviceCheck } from "@/lib/client-emails/prefill";
import { nextReminder, type SentEmail } from "@/lib/client-emails/reminders";
import { documentsFor, missingFrom, policiesFor, reasonsFor, renderEmail, type Adviser, type EmailInput, type SoldPolicy } from "@/lib/client-emails/templates";
import { EMAIL_RE } from "@/lib/reci/welcome-fields";
import { clientEmailsLive, clientEmailTestRecipients, sendWelcomeEmail } from "@/lib/reci/email";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_POLICIES = 8;
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

interface Seller extends Adviser { id: number; email: string }
interface User { username: string; sellers: Seller[]; ownId: number | null; testTo: string[] }

/** Who is signed in, and the sellers they can send as: all of them, or just themselves. */
async function signedIn(): Promise<User | null> {
  const session = await getSession();
  if (!canUseClientEmails(session.username)) return null;
  const username = session.username.toLowerCase();
  const r = await sql<{ id: number; username: string; name: string; email: string | null }>`
    SELECT id, lower(username) AS username, COALESCE(NULLIF(full_name, ''), name) AS name, email
      FROM advisers WHERE active AND username IS NOT NULL ORDER BY sort_order, id`;
  const all = r.rows.flatMap((a) => {
    const details = SELLERS[a.username];
    return details && a.email && !hasLeft(a.username) ? [{ id: a.id, name: a.name, email: a.email, username: a.username, ...details }] : [];
  });
  const everyone = seesAllClientEmails(username);
  const own = everyone ? null : all.find((a) => a.username === username) ?? null;
  if (!everyone && !own) return null;
  return {
    username, ownId: own?.id ?? null, testTo: clientEmailTestRecipients(username, own?.email ?? null),
    sellers: (own ? [own] : all).map(({ username: _, ...s }) => s),
  };
}
const forbidden = () => NextResponse.json({ error: "forbidden" }, { status: 403 });
const notFound = () => NextResponse.json({ error: "not found" }, { status: 404 });
const refuse = (error: string, status = 400, extra: object = {}) => NextResponse.json({ error, ...extra }, { status });

export async function GET(req: Request) {
  const user = await signedIn();
  if (!user) return forbidden();
  const live = clientEmailsLive();
  const query = new URL(req.url).searchParams;

  if (query.has("check")) {
    const id = Number(query.get("check"));
    if (!Number.isInteger(id)) return notFound();
    const r = await sql<{ client_label: string; adviser_id: number | null; result: AdviceCheckResult | null }>`
      SELECT client_label, adviser_id, result FROM advice_checks
       WHERE id = ${id} AND status = 'done' AND deleted_at IS NULL
         AND (${user.ownId}::int IS NULL OR adviser_id = ${user.ownId})`;
    const c = r.rows[0];
    return c ? NextResponse.json({ firstName: c.client_label, adviserId: c.adviser_id, ...fromAdviceCheck(c.result) }) : notFound();
  }
  if (query.has("sent")) {
    const id = Number(query.get("sent"));
    if (!live || !Number.isInteger(id)) return notFound();
    const r = await sql<{ subject: string; body_text: string; documents: string[] }>`
      SELECT subject, body_text, documents FROM client_emails
       WHERE id = ${id} AND (${user.ownId}::int IS NULL OR adviser_id = ${user.ownId})`;
    return r.rows[0] ? NextResponse.json(r.rows[0]) : notFound();
  }

  const checks = await sql`
    SELECT k.id, k.client_label, a.name AS adviser_name, k.created_at::text AS created_at
      FROM advice_checks k LEFT JOIN advisers a ON a.id = k.adviser_id
     WHERE k.status = 'done' AND k.deleted_at IS NULL
       AND k.created_at > now() - interval '60 days'
       AND (${user.ownId}::int IS NULL OR k.adviser_id = ${user.ownId})
       AND NOT EXISTS (SELECT 1 FROM advice_checks n WHERE n.previous_id = k.id AND n.deleted_at IS NULL)
     ORDER BY k.created_at DESC LIMIT 50`;
  // 90 days, or as long as a postponement can run for the emails that still have a reminder to come.
  const sent = live ? await sql<SentEmail>`
    SELECT e.id, e.kind, e.first_name, e.client_email, e.reasons, e.adviser_id, a.name AS adviser_name, e.status, e.created_at::text AS created_at,
           e.products, e.joint, e.childrens_ci, e.policies,
           (e.created_at AT TIME ZONE 'Europe/London')::date::text AS sent_on, e.offer_ends::text AS offer_ends,
           e.postponed_for, e.reminded_on::text AS reminded_on, e.reminders_off_at IS NOT NULL AS reminders_off
      FROM client_emails e JOIN advisers a ON a.id = e.adviser_id
     WHERE (e.created_at > now() - interval '90 days' OR (e.kind = 'decision_postponed' AND e.reminded_on IS NULL AND e.reminders_off_at IS NULL))
       AND (${user.ownId}::int IS NULL OR e.adviser_id = ${user.ownId})
     ORDER BY e.created_at DESC LIMIT 200` : null;
  const sentRows = (sent?.rows ?? []).map((e) => ({
    ...e, reminder: nextReminder(e, sent!.rows),
    // Only a 4B's policies carry over, to the email for what the insurer decides.
    policies: e.kind === "sale_referred" ? e.policies : [],
  }));
  return NextResponse.json({
    live, own: user.ownId !== null, sellers: user.sellers, checks: checks.rows, sent: sentRows, testTo: user.testTo,
  });
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v : "").trim().slice(0, max);

function readPolicy(v: unknown): SoldPolicy {
  const p = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    cover: text(p.cover, 120), insurer: text(p.insurer, 60), amount: text(p.amount, 60), whoFor: text(p.whoFor, 60),
    term: text(p.term, 60), premium: text(p.premium, 30), firstPayment: text(p.firstPayment, 10), startDate: text(p.startDate, 10),
    newPremium: text(p.newPremium, 30), changes: text(p.changes, 400), units: text(p.units, 10), maxBenefit: text(p.maxBenefit, 30),
  };
}
const texts = (v: unknown) => (Array.isArray(v) ? v.map((r) => text(r, 200)) : []);
function readInput(b: Record<string, unknown>): EmailInput {
  return {
    products: Array.isArray(b.products) ? Array.from(new Set(b.products.filter(isProduct))) : [],
    joint: b.joint === true, childrensCi: b.childrensCi === true,
    firstName: text(b.firstName, 60),
    reasons: texts(b.reasons),
    callDate: text(b.callDate, 10), callTime: text(b.callTime, 5), clientPhone: text(b.clientPhone, 30), ownWords: text(b.ownWords, 400),
    policies: Array.isArray(b.policies) ? b.policies.slice(0, MAX_POLICIES).map(readPolicy) : [],
    metlife: readPolicy(b.metlife),
    metlifeReasons: texts(b.metlifeReasons), metlifeChildCover: b.metlifeChildCover === true,
    offerEnds: text(b.offerEnds, 10), postponedFor: text(b.postponedFor, 20),
  };
}

export async function POST(req: Request) {
  const user = await signedIn();
  if (!user) return forbidden();
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.action === "stop-reminders") return stopReminders(Number(body.id), user);
  const kind = body?.kind;
  if (!body || !isKind(kind)) return refuse("Unknown email.");

  const seller = user.sellers.find((s) => s.id === Number(body.adviserId)) ?? null;
  const input = readInput((body.input ?? {}) as Record<string, unknown>);
  const missing = missingFrom(kind, input, seller, ukToday());
  if (missing.length || !seller) {
    return body.action === "test" || body.action === "send"
      ? refuse(`Still needed: ${missing.join(", ")}.`)
      : NextResponse.json({ missing, subject: null, html: null });
  }
  const mail = renderEmail(kind, input, seller);

  if (body.action === "test") {
    if (user.testTo.length === 0) return refuse("There is no test address set up for you.", 500);
    const r = await sendWelcomeEmail({
      to: user.testTo, subject: `[TEST] ${mail.subject}`, html: mail.html, text: mail.text,
      replyTo: seller.email, attachments: await attachmentsFor(kind), label: `client-${kind}-test`,
    });
    return r.sent ? NextResponse.json({ sentTo: user.testTo }) : refuse(`Email failed: ${r.reason}`, 502);
  }
  if (body.action === "send") return sendToClient(kind, body, input, seller, mail, user.username);
  return NextResponse.json({ missing, subject: mail.subject, html: mail.html });
}

async function stopReminders(id: number, user: User) {
  if (!clientEmailsLive() || !Number.isInteger(id)) return notFound();
  const r = await sql`
    UPDATE client_emails SET reminders_off_at = now()
     WHERE id = ${id} AND reminders_off_at IS NULL AND (${user.ownId}::int IS NULL OR adviser_id = ${user.ownId})
    RETURNING id`;
  return r.rows[0] ? NextResponse.json({ ok: true }) : notFound();
}

async function sendToClient(
  kind: Kind, body: Record<string, unknown>, input: EmailInput, seller: Seller, mail: ReturnType<typeof renderEmail>, username: string,
) {
  if (!clientEmailsLive()) return refuse("Client emails are still in test, so nothing can go to a client yet.", 403);
  const to = text(body.clientEmail, 200).toLowerCase();
  if (!EMAIL_RE.test(to) || /[,;<>"]/.test(to)) return refuse("Check the client's email address.");
  const sendKey = text(body.sendKey, 36);
  if (!UUID_RE.test(sendKey)) return refuse("Refresh the page and try again.");

  if (body.again !== true) {
    const before = await sql<{ at: string }>`
      SELECT created_at::text AS at FROM client_emails
       WHERE lower(client_email) = ${to} AND kind = ${kind} AND status <> 'failed' AND send_key <> ${sendKey}::uuid
       ORDER BY created_at DESC LIMIT 1`;
    if (before.rows[0]) return refuse("This address has already had this email.", 409, { sentBefore: before.rows[0].at });
  }

  const attachments = await attachmentsFor(kind);
  const afterSale = stageOf(kind) !== "Before the sale";
  const checkId = afterSale && Number.isInteger(body.checkId) ? Number(body.checkId) : null;
  // Recorded before it goes, so nothing can be sent without a record of it.
  const row = await sql.query<{ id: number }>(
    `INSERT INTO client_emails (send_key, kind, adviser_id, first_name, client_email, products, reasons, policies, subject, body_text, documents, advice_check_id, sent_by, joint, childrens_ci, offer_ends, postponed_for)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, (SELECT id FROM advice_checks WHERE id = $12 AND adviser_id = $3), $13, $14, $15, $16, $17)
     ON CONFLICT (send_key) DO NOTHING RETURNING id`,
    [sendKey, kind, seller.id, input.firstName, to, input.products, usesReason(kind) ? reasonsFor(kind, input) : [],
      JSON.stringify(afterSale ? policiesFor(kind, input) : []), mail.subject, mail.text, documentsFor(kind), checkId, username,
      input.joint, input.childrensCi, kind === "decision_new_price" ? input.offerEnds : null, kind === "decision_postponed" ? input.postponedFor : null],
  );
  const id = row.rows[0]?.id;
  if (!id) return refuse("This one has already been sent. Refresh the page to see it.", 409);

  const r = await sendWelcomeEmail({
    to: [to], subject: mail.subject, html: mail.html, text: mail.text,
    replyTo: seller.email, attachments, label: `client-${kind}-${id}`, toClient: true,
  });
  if (!r.sent) {
    await sql`UPDATE client_emails SET status = 'failed', error = ${(r.reason ?? "").slice(0, 500)} WHERE id = ${id}`;
    return refuse("The email wasn't confirmed as sent. Check the address and try again.", 502);
  }
  await sql`UPDATE client_emails SET status = 'sent', sent_at = now() WHERE id = ${id}`;
  return NextResponse.json({ sentTo: [to] });
}
