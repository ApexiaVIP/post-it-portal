/**
 * Outbound RECI emails (cancellation / clawback / NYS-checked / forecast /
 * notify / resolved).
 *
 * Provider migration June 2026: moved from personal Gmail (jamesacton007@
 * gmail.com via smtp.gmail.com) to data@topquote.uk on Purelymail.
 *
 * Env (set in Vercel):
 *   SMTP_USER              = data@topquote.uk
 *   SMTP_PASSWORD          = Purelymail account password
 *   SMTP_HOST              = smtp.purelymail.com  (default if unset)
 *   SMTP_PORT              = 465                  (default if unset)
 *   SMTP_FROM_NAME         = "Top Quote RECI"     (default if unset)
 *   RECI_CANCELLATION_CC   = comma-separated list (e.g. "pauline@...,jimmy@...")
 *
 * Legacy fallback: if SMTP_USER / SMTP_PASSWORD aren't set, falls back to
 * GMAIL_USER / GMAIL_APP_PASSWORD on smtp.gmail.com so a deploy doesn't
 * break if the Vercel env update lags the code change. Remove this fallback
 * once the Purelymail vars are verified live in production.
 */
import nodemailer from "nodemailer";
import { sql } from "@vercel/postgres";
import { hasLeft } from "@/lib/leavers";
import {
  CANCELLATION_REASON_LABELS,
  type CancellationReason,
  type Deal,
  type Adviser,
} from "./schema";

const DEFAULT_HOST = "smtp.purelymail.com";
const DEFAULT_PORT = 465;
const LEGACY_HOST  = "smtp.gmail.com";

// IMPORTANT: do NOT cache the transporter at module scope. We tried that
// against Gmail and it was fine, but Purelymail (and most strict SMTP
// providers) close idle connections aggressively. The serverless lambda
// can stay warm across multiple invocations, so a cached transporter from
// minutes ago will be holding a dead socket -- second send appears to
// succeed but silently never reaches the wire.
//
// Recreating per call costs ~microseconds at our volume (a few emails per
// day) and rules out the entire class of "first send works, later sends
// silently fail" bugs.
function getTransporter(): nodemailer.Transporter | null {
  const user = process.env.SMTP_USER  || process.env.GMAIL_USER;
  const pass = process.env.SMTP_PASSWORD || process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return null;
  const host = process.env.SMTP_HOST
            || (process.env.SMTP_USER ? DEFAULT_HOST : LEGACY_HOST);
  const port = Number(process.env.SMTP_PORT) || DEFAULT_PORT;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 465 = implicit TLS; 587 = STARTTLS
    auth: { user, pass },
    // Reasonable timeouts so a hanging SMTP server can't wedge the
    // serverless function.
    connectionTimeout: 10_000,
    socketTimeout:     10_000,
    greetingTimeout:    5_000,
  });
}

// Single source of truth for the From header. SMTP_USER beats GMAIL_USER
// so the new sender appears as soon as Vercel has the new env vars,
// regardless of which transport ended up being used.
function fromHeader(label: string): string {
  const addr = process.env.SMTP_USER || process.env.GMAIL_USER || "";
  const name = process.env.SMTP_FROM_NAME || label;
  return `"${name}" <${addr}>`;
}

// Deep-link from any notification or resolved email back into the
// Clawback Dashboard. The search box on the dashboard pre-fills from
// ?q= so passing the policy number drops the recipient straight onto
// the specific case (they can click the row to open the drawer).
//
// PUBLIC_DASHBOARD_URL is settable in Vercel for preview environments.
function clawbackCaseUrl(policyNumber: string): string {
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  return `${base}/reci/clawback?q=${encodeURIComponent(policyNumber)}`;
}

// Dispatch helper: opens a fresh transporter per call (Purelymail closes
// idle connections), sends the message, and ALWAYS console.errors both
// the envelope and the outcome so Vercel reliably logs every send. Vercel
// has been seen to drop async console.log lines from serverless functions
// when the response has already been sent, so success and failure both
// go through console.error.
async function dispatchMail(opts: {
  label: string;            // "cancellation" | "clawback" | "nys-check" | ...
  fromName: string;         // display name for the From header
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
}): Promise<{ sent: boolean; reason?: string }> {
  const transporter = getTransporter();
  if (!transporter) {
    console.error(`[reci-email:${opts.label}] no SMTP creds; aborting`);
    return { sent: false, reason: "no SMTP credentials" };
  }
  if (opts.to.length === 0) {
    console.error(`[reci-email:${opts.label}] no recipients; aborting`);
    return { sent: false, reason: "no recipient" };
  }
  const envelope = {
    label:   opts.label,
    from:    fromHeader(opts.fromName),
    to:      opts.to.join(","),
    cc:      opts.cc.length > 0 ? opts.cc.join(",") : "(none)",
    subject: opts.subject,
  };
  console.error(`[reci-email:${opts.label}] sending`, envelope);
  try {
    const info = await transporter.sendMail({
      from: envelope.from,
      to:   envelope.to,
      cc:   opts.cc.length > 0 ? opts.cc.join(",") : undefined,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
      attachments: opts.attachments,
    });
    // `info.response` is the SMTP server's 250 acknowledgement string.
    // `info.accepted` / `info.rejected` are arrays of addresses.
    console.error(`[reci-email:${opts.label}] sent`, {
      messageId: info.messageId,
      response:  info.response,
      accepted:  info.accepted,
      rejected:  info.rejected,
      envelopeFrom: info.envelope?.from,
      envelopeTo:   info.envelope?.to,
    });
    return { sent: true };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error(`[reci-email:${opts.label}] FAILED`, { reason, envelope });
    return { sent: false, reason };
  }
}

// ---------------------------------------------------------------------------
// Senior adviser CC chain. Pauline / Poz wants any cancellation / clawback /
// NYS-checked email to also notify the senior advisers above the deal owner:
//
//   - Tan sits at the top -- CC'd on every non-Tan deal.
//   - Hayder sits mid-level -- CC'd on deals belonging to Gurdaht, Atikur or
//     Jack (i.e. the juniors). Not CC'd on her own deals or on Tan's.
//   - Tan's own deals: no extra CC (only the existing management CC list).
//
// Names are looked up from the advisers table so we use whatever email is
// currently on file. If a senior row is missing an email we just skip them
// (fail-safe -- the existing management CC list still goes out).
// ---------------------------------------------------------------------------
async function fetchSeniorAdviserCc(ownerName: string): Promise<string[]> {
  if (ownerName === "Tan") return [];
  const needed = ownerName === "Hayder" ? ["Tan"] : ["Tan", "Hayder"];
  const { rows } = await sql<{ name: string; email: string | null }>`
    SELECT name, email FROM advisers
  `;
  const emailByName = new Map(rows.map((r) => [r.name, r.email]));
  const out: string[] = [];
  for (const n of needed) {
    const e = emailByName.get(n);
    if (e) out.push(e);
  }
  return out;
}

// Build the final CC array: managers + senior-chain, deduped, with anything
// already in the To line removed so nobody gets the email twice.
function buildCc(cc: string[], senior: string[], to: string[]): string[] {
  const toSet = new Set(to);
  const merged = new Set<string>();
  for (const e of [...cc, ...senior]) {
    if (e && !toSet.has(e)) merged.add(e);
  }
  return Array.from(merged);
}

export interface CancellationEmailInput {
  deal: Deal;
  adviser: Adviser;
  reason: CancellationReason;
  notes: string | null;
  changedBy: string;
}

type Seller = Pick<Adviser, "name" | "email">;
/**
 * The seller's own address, or null once they have left: the alert then goes
 * to management, with Tan and Hayder copied in (Poz, 16 Dec 2026).
 */
function sellerEmail(a: Seller): string | null {
  return hasLeft(a.name) ? null : a.email ?? null;
}
/** Who the alert greets, and whose deal it says it is. */
const greet = (a: Seller) => (hasLeft(a.name) ? "team" : a.name);
const whose = (a: Seller) => (hasLeft(a.name) ? `${a.name}'s` : "your");
const oneOfDeals = (a: Seller) => `one of ${whose(a)} deals`;
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function gbp(n: number) {
  return n.toLocaleString("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export async function sendCancellationEmail(i: CancellationEmailInput): Promise<{ sent: boolean; reason?: string }> {
  const ccList = (process.env.RECI_CANCELLATION_CC || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const to: string[] = [];
  const cc: string[] = [];

  // Adviser is the To. CC is Pauline / management.
  const own = sellerEmail(i.adviser);
  if (own) {
    to.push(own);
    cc.push(...ccList);
  } else if (ccList.length > 0) {
    // Adviser has no email on file — fall back to sending the alert to the CC list.
    to.push(...ccList);
  } else {
    return { sent: false, reason: "no recipient" };
  }

  // Senior chain (Tan / Hayder) on top of the configured management CC list.
  const seniorCc = await fetchSeniorAdviserCc(i.adviser.name);
  const ccArr = buildCc(cc, seniorCc, to);

  const reasonLabel = CANCELLATION_REASON_LABELS[i.reason];
  const subject = `[RECI] Cancelled: ${i.deal.client} — ${reasonLabel}`;

  const lines = [
    `Hi ${greet(i.adviser)},`,
    ``,
    `${sentence(oneOfDeals(i.adviser))} has been moved to Cancelled in the RECI portal.`,
    ``,
    `  Client:        ${i.deal.client}`,
    `  Postcode:      ${i.deal.postcode || "—"}`,
    `  Week:          ${i.deal.week}`,
    `  Provider:      ${i.deal.provider || "—"}`,
    `  Premium:       ${i.deal.premium != null ? gbp(Number(i.deal.premium)) : "—"}`,
    `  Reason:        ${reasonLabel}`,
    `  Notes:         ${i.notes || "—"}`,
    `  Cancelled by:  ${i.changedBy}`,
    ``,
    `Please call the client back to try to save / win back this deal.`,
    ``,
    `— RECI portal`,
  ];
  const text = lines.join("\n");

  const html =
    `<p>Hi ${escapeHtml(greet(i.adviser))},</p>` +
    `<p>${escapeHtml(sentence(oneOfDeals(i.adviser)))} has been moved to <strong>Cancelled</strong> in the RECI portal.</p>` +
    `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">` +
    row("Client", i.deal.client) +
    row("Postcode", i.deal.postcode || "—") +
    row("Week", String(i.deal.week)) +
    row("Provider", i.deal.provider || "—") +
    row("Premium", i.deal.premium != null ? gbp(Number(i.deal.premium)) : "—") +
    row("Reason", reasonLabel) +
    row("Notes", i.notes || "—") +
    row("Cancelled by", i.changedBy) +
    `</table>` +
    `<p>Please call the client back to try to save / win back this deal.</p>` +
    `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "cancellation",
    fromName: "RECI",
    to, cc: ccArr,
    subject, text, html,
  });
}

function row(label: string, value: string) {
  return (
    `<tr>` +
    `<td style="padding:4px 12px 4px 0;color:#555">${escapeHtml(label)}</td>` +
    `<td style="padding:4px 0"><strong>${escapeHtml(value)}</strong></td>` +
    `</tr>`
  );
}

// ---------------------------------------------------------------------------
// Clawback email — sent when a deal moves into the Clawback column (i.e. a
// previously Paid deal has had its commission reclaimed). Mirrors the
// cancellation email but is for post-completion refunds. Commission figure is
// deliberately omitted, same rule as the cancellation email.
// ---------------------------------------------------------------------------
export interface ClawbackEmailInput {
  deal: Deal;
  adviser: Adviser;
  notes: string | null;
  changedBy: string;
}

export async function sendClawbackEmail(i: ClawbackEmailInput): Promise<{ sent: boolean; reason?: string }> {
  const ccList = (process.env.RECI_CANCELLATION_CC || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const to: string[] = [];
  const cc: string[] = [];
  const own = sellerEmail(i.adviser);
  if (own) {
    to.push(own);
    cc.push(...ccList);
  } else if (ccList.length > 0) {
    to.push(...ccList);
  } else {
    return { sent: false, reason: "no recipient" };
  }

  const seniorCc = await fetchSeniorAdviserCc(i.adviser.name);
  const ccArr = buildCc(cc, seniorCc, to);

  const subject = `[RECI] Clawback: ${i.deal.client}`;

  const lines = [
    `Hi ${greet(i.adviser)},`,
    ``,
    `Commission has been clawed back on ${oneOfDeals(i.adviser)} in the RECI portal.`,
    ``,
    `  Client:        ${i.deal.client}`,
    `  Week:          ${i.deal.week}`,
    `  Provider:      ${i.deal.provider || "—"}`,
    `  Premium:       ${i.deal.premium != null ? gbp(Number(i.deal.premium)) : "—"}`,
    `  Notes:         ${i.notes || "—"}`,
    `  Clawback by:   ${i.changedBy}`,
    ``,
    `Please follow up with the client where appropriate.`,
    ``,
    `— RECI portal`,
  ];
  const text = lines.join("\n");

  const html =
    `<p>Hi ${escapeHtml(greet(i.adviser))},</p>` +
    `<p>Commission has been <strong>clawed back</strong> on ${escapeHtml(oneOfDeals(i.adviser))} in the RECI portal.</p>` +
    `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">` +
    row("Client", i.deal.client) +
    row("Week", String(i.deal.week)) +
    row("Provider", i.deal.provider || "—") +
    row("Premium", i.deal.premium != null ? gbp(Number(i.deal.premium)) : "—") +
    row("Notes", i.notes || "—") +
    row("Clawback by", i.changedBy) +
    `</table>` +
    `<p>Please follow up with the client where appropriate.</p>` +
    `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "clawback",
    fromName: "RECI",
    to, cc: ccArr,
    subject, text, html,
  });
}

// ---------------------------------------------------------------------------
// NYS "Checked" email — sent when Pauline marks a Not Yet Submitted deal as
// checked because she's not happy with it and wants the seller to address
// something before it can be submitted.
// ---------------------------------------------------------------------------
export interface NysCheckEmailInput {
  deal: Deal;
  adviser: Adviser;
  notes: string | null;
  changedBy: string;
}

export async function sendNysCheckEmail(i: NysCheckEmailInput): Promise<{ sent: boolean; reason?: string }> {
  const ccList = (process.env.RECI_CANCELLATION_CC || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const to: string[] = [];
  const cc: string[] = [];
  const own = sellerEmail(i.adviser);
  if (own) {
    to.push(own);
    cc.push(...ccList);
  } else if (ccList.length > 0) {
    to.push(...ccList);
  } else {
    return { sent: false, reason: "no recipient" };
  }

  const seniorCc = await fetchSeniorAdviserCc(i.adviser.name);
  const ccArr = buildCc(cc, seniorCc, to);

  const subject = `[RECI] Deal needs review: ${i.deal.client}`;

  const lines = [
    `Hi ${greet(i.adviser)},`,
    ``,
    `Pauline has reviewed one of ${whose(i.adviser)} Not Yet Submitted deals and has flagged it for attention before it can move forward.`,
    ``,
    `  Client:       ${i.deal.client}`,
    `  Week:         ${i.deal.week}`,
    `  Provider:     ${i.deal.provider || "—"}`,
    `  Premium:      ${i.deal.premium != null ? gbp(Number(i.deal.premium)) : "—"}`,
    `  Notes:        ${i.notes || "—"}`,
    `  Checked by:   ${i.changedBy}`,
    ``,
    `Please address the notes above. Once Pauline is happy she'll move the deal into In Processing or On Risk NYP, which will release the Checked status.`,
    ``,
    `— RECI portal`,
  ];
  const text = lines.join("\n");

  const html =
    `<p>Hi ${escapeHtml(greet(i.adviser))},</p>` +
    `<p>Pauline has reviewed one of ${escapeHtml(whose(i.adviser))} <strong>Not Yet Submitted</strong> deals and has flagged it for attention before it can move forward.</p>` +
    `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">` +
    row("Client", i.deal.client) +
    row("Week", String(i.deal.week)) +
    row("Provider", i.deal.provider || "—") +
    row("Premium", i.deal.premium != null ? gbp(Number(i.deal.premium)) : "—") +
    row("Notes", i.notes || "—") +
    row("Checked by", i.changedBy) +
    `</table>` +
    `<p>Please address the notes above. Once Pauline is happy she'll move the deal into In Processing or On Risk NYP, which will release the Checked status.</p>` +
    `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "nys-check",
    fromName: "RECI",
    to, cc: ccArr,
    subject, text, html,
  });
}

// ---------------------------------------------------------------------------
// Call QA callback list and draft suitability report (Poz and Guy, 19 and 20
// Nov 2026): sent to the seller from the case summary. The list is built by
// callbackListText() in src/lib/qa/triage.ts and the draft by letterText()
// in src/lib/qa/letter.ts.
// ---------------------------------------------------------------------------

/**
 * Call QA (Poz and Guy, 19 and 20 Nov 2026): Pauline sends the seller what
 * to put right with the client (the callback list), the learning points for
 * next time, and the draft suitability report written from the call. Guy:
 * this goes to the seller and Pauline only.
 */
export async function sendQaCallbackEmail(i: {
  adviser: { name: string; email: string | null };
  client: string;
  sentBy: string;
  /** The callback list and the learning points for next time. */
  list: string | null;
  /** There are points to go back to the client about. */
  callback: boolean;
  /** The draft suitability report as text, if one was written. */
  letter: string | null;
  /** Some points are about the recommendation itself. */
  adviceCheck: boolean;
  /** The sale has already gone to the insurer. */
  submitted: boolean;
}): Promise<{ sent: boolean; reason?: string }> {
  // Pauline only from the management list (Guy, 20 Nov 2026); the whole list
  // if her address can't be picked out.
  const mgmt = managementCc();
  const poz = mgmt.filter((a) => /pauline|poz/i.test(a));
  const ccList = poz.length > 0 ? poz : mgmt;
  const to: string[] = [];
  const cc: string[] = [];
  const own = sellerEmail(i.adviser);
  if (own) {
    to.push(own);
    cc.push(...ccList.filter((a) => a.toLowerCase() !== own.toLowerCase()));
  } else if (ccList.length > 0) {
    to.push(...ccList);
  } else {
    return { sent: false, reason: "no recipient" };
  }
  const who = /^(poz|pauline)$/i.test(i.sentBy) ? "Pauline" : i.sentBy.charAt(0).toUpperCase() + i.sentBy.slice(1);
  const when = i.submitted
    ? "as soon as you can, within the 30-day cancellation period"
    : "before the application is submitted";
  const intro = i.callback ? [
    `Hi ${greet(i.adviser)},`,
    ``,
    `${who} has checked the call with ${i.client}. A few things weren't covered on the call, so please call the client back ${when} and go through the points below. The times show where each one came up in the recording.`,
    ``,
    i.adviceCheck
      ? `Some of these points are about whether the recommendation still fits. Once you've spoken to the client, let ${who} know what they said, so the advice can be checked before the deal goes any further.`
      : `Let ${who} know once it's done.`,
    ``,
  ] : [
    `Hi ${greet(i.adviser)},`,
    ``,
    `${who} has checked the call with ${i.client}. There's nothing to go back to the client about.${i.list ? " The learning points for your next calls are below." : ""}`,
    ``,
  ];
  const letterIntro = i.callback
    ? `After the list is a draft of the suitability report, written from the call. Check every line, add what the client tells you on the callback in place of anything marked "To confirm", and change anything that isn't right before you use it in Concert. It's your report.`
    : `${i.list ? "After those" : "Below"} is a draft of the suitability report, written from the call. Check every line and change anything that isn't right before you use it in Concert. It's your report.`;
  const blocks: string[] = [];
  if (i.list) blocks.push(i.list);
  if (i.letter) blocks.push(`YOUR DRAFT SUITABILITY REPORT\n\n${i.letter}`);
  if (i.letter) intro.push(letterIntro, ``);
  const text = [...intro, blocks.join("\n\n"), ``, `RECI portal`].join("\n");
  const block = (b: string) =>
    `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap;border-left:3px solid #0f766e;padding-left:12px;margin:16px 0">${escapeHtml(b)}</div>`;
  const html =
    intro.filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
    blocks.map(block).join("") +
    `<p style="color:#888;font-size:12px">RECI portal</p>`;
  const subject = i.callback
    ? `[Call QA] Please call ${i.client} back ${i.submitted ? "as soon as you can" : "before submitting"}`
    : `[Call QA] Draft suitability report for ${i.client}`;
  return dispatchMail({ label: "qa-callback", fromName: "RECI", to, cc, subject, text, html });
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// POST-COMPLETION CLAWBACK EMAILS
// ---------------------------------------------------------------------------
//
// Two flows from Pauline's brief:
//
//   1. "New notification" -- when Poz hits Notify on a clawback case, the
//      relevant CAM gets the email so they can act. Routing per bucket:
//        - adviser  -> To = the CAM; CC = Guy + management
//        - xstaff   -> To = Tan + Hayder; CC = Guy + management
//        - legacy / needs_review -> To = Guy + management (no CAM to chase)
//
//   2. "Resolved" -- when a case lands in saved / resold / dead / etc. on
//      the dashboard, an email goes back to Guy with Poz / Jimmy on CC.
//
// Both deliberately omit the £ figures (per Pauline's existing rule on
// the cancellation / clawback / NYS emails) -- the dashboard is where
// money detail lives. Guy still gets the policy + client identifiers
// so he can look the case up himself.
//
// Env:
//   RECI_CLAWBACK_GUY_EMAIL    = single address for Guy
//   RECI_CANCELLATION_CC       = reused for management CC (Pauline / Jimmy)
// ---------------------------------------------------------------------------

// V2 statuses (10 Jul 2026) + legacy names so history strings in old
// emails still render sensibly.
const RESOLVED_STATUS_LABELS: Record<string, string> = {
  open:            "Not worked",
  saved_cfo:       "Saved CFO",
  saved_lapse:     "Saved Lapse",
  resold_on:       "Resold On",
  redraw_on:       "Redraw On",
  dd_reinstated:   "DD Reinstated",
  bp_saved:        "BP Saved",
  lost_cfo:        "Lost CFO",
  lost_lapse:      "Lost Lapse",
  resold_off:      "Resold Off",
  redraw_off:      "Redraw Off",
  dd_cancelled:    "DD Mandate Cancelled",
  bp_off:          "Bounced Premium Off",
  dead_client:     "Dead Client - Claim Declined",
  post_completion: "Post Completion - Medical Decline",
  closed:          "Closed",
  // legacy
  saved:      "Saved",
  resold:     "Resold",
  dead:       "Lost",
  reinstated: "Reinstated",
  redraw:     "Redraw",
};

function managementCc(): string[] {
  return (process.env.RECI_CANCELLATION_CC || "")
    .split(",").map((s) => s.trim()).filter(Boolean);
}

function guyEmail(): string | null {
  const v = (process.env.RECI_CLAWBACK_GUY_EMAIL || "").trim();
  return v.length > 0 ? v : null;
}

// Resolve the CAM email + name for a clawback case based on its bucket /
// adviser_id. For adviser returns just that adviser. Anything NOT routed
// to a named adviser (xstaff, legacy, needs_review, unknown buckets, or an
// adviser who has left or has no email on file) goes to Tan + Hayder: Poz 21 Sep 2026,
// after an orphan-case digest landed only with management.
async function resolveCamRecipients(adviserId: number | null, bucket: string): Promise<{ to: string[]; label: string }> {
  if (bucket === "adviser" && adviserId !== null) {
    const r = await sql<{ name: string; email: string | null }>`
      SELECT name, email FROM advisers WHERE id = ${adviserId}
    `;
    const a = r.rows[0];
    if (a?.email && !hasLeft(a.name)) return { to: [a.email], label: a.name };
  }
  const r = await sql<{ name: string; email: string | null }>`
    SELECT name, email FROM advisers WHERE name = ANY(ARRAY['Tan','Hayder'])
  `;
  const emails = r.rows.map((x) => x.email).filter((e): e is string => !!e);
  return { to: emails, label: "Tan + Hayder" };
}

export interface ClawbackNotifyInput {
  caseId: number;
  clientName: string;
  /** Client date of birth, ISO yyyy-mm-dd. Helpful for CRM lookups. */
  clientDob?: string | null;
  policyNumber: string;
  postcode: string | null;
  provider: string;
  policyType: string | null;
  ebahWarning: string | null;
  clawbackDate: string | null;
  /** Date L&G generated the EBAH report. Only set on auto-Notify from ingest. */
  ebahReportDate?: string | null;
  ebahAgentName: string;
  adviserId: number | null;
  agentBucket: string;
  /** "new_ow" => subject gets a [NEW OW] prefix so it stands out in the inbox. */
  source?: string | null;
  pozNote: string | null;
  actor: string;
}

/** Inline ISO -> UK formatter (matches the dashboard's fmtDate). */
function ukDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export async function sendClawbackNotifyEmail(i: ClawbackNotifyInput): Promise<{ sent: boolean; reason?: string }> {
  const cam = await resolveCamRecipients(i.adviserId, i.agentBucket);
  const cc = managementCc();
  // Guy asked (7 Jul 2026) to come off per-case notifications. He only
  // gets the daily stale-case summary now.

  // If the bucket has no CAM (legacy / needs_review) fall back to sending
  // straight to management so the case isn't silently lost.
  let to: string[];
  if (cam.to.length > 0) {
    to = cam.to;
  } else {
    to = [...cc];
    if (to.length === 0) return { sent: false, reason: "no recipient" };
  }
  const finalCc = buildCc(cc, [], to);

  const newOwPrefix = i.source === "new_ow" ? "[NEW OW] " : "";
  const postcodeTag = i.postcode ? ` [${i.postcode}]` : "";
  const subject = `${newOwPrefix}[RECI Clawback]${postcodeTag} ${i.clientName} (${i.policyNumber})`;

  const greeting = cam.to.length > 0
    ? `Hi ${escapeHtml(cam.label)},`
    : `Hi team,`;

  const reason = i.ebahWarning || "Clawback notification";

  const lines = [
    cam.to.length > 0
      ? `Hi ${cam.label},`
      : `Hi team,`,
    ``,
    `A post-completion clawback case needs your attention.`,
    ``,
    `  Client:        ${i.clientName}`,
    `  DOB:           ${ukDate(i.clientDob)}`,
    `  Postcode:      ${i.postcode || "—"}`,
    `  Policy No:     ${i.policyNumber}`,
    `  Provider:      ${i.provider.toUpperCase()}`,
    `  Product:       ${i.policyType || "—"}`,
    `  Status:        ${reason}`,
    `  CB Date:       ${ukDate(i.clawbackDate)}`,
    `  EBAH report:   ${ukDate(i.ebahReportDate)}`,
    `  Sales agent:   ${i.ebahAgentName}`,
    ``,
    i.pozNote ? `Notes from Pauline:` : ``,
    i.pozNote ? `  ${i.pozNote}` : ``,
    i.pozNote ? `` : ``,
    `Please contact the client to attempt to save / reinstate the policy and update the Clawback Dashboard with what was done.`,
    ``,
    `Open the case: ${clawbackCaseUrl(i.policyNumber)}`,
    ``,
    `— RECI portal`,
  ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));
  const text = lines.join("\n");

  const caseUrl = clawbackCaseUrl(i.policyNumber);
  const html =
    `<p>${greeting}</p>` +
    `<p>A post-completion clawback case needs your attention.</p>` +
    `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">` +
    row("Client", i.clientName) +
    row("DOB", ukDate(i.clientDob)) +
    row("Postcode", i.postcode || "—") +
    row("Policy No", i.policyNumber) +
    row("Provider", i.provider.toUpperCase()) +
    row("Product", i.policyType || "—") +
    row("Status", reason) +
    row("CB Date", ukDate(i.clawbackDate)) +
    row("EBAH report", ukDate(i.ebahReportDate)) +
    row("Sales agent", i.ebahAgentName) +
    `</table>` +
    (i.pozNote
      ? `<p style="margin-top:12px"><strong>Notes from Pauline:</strong><br>${escapeHtml(i.pozNote).replace(/\n/g, "<br>")}</p>`
      : "") +
    `<p>Please contact the client to attempt to save / reinstate the policy and update the Clawback Dashboard with what was done.</p>` +
    `<p style="margin:18px 0"><a href="${caseUrl}" style="display:inline-block;background:#b45309;color:#fff;padding:8px 14px;text-decoration:none;border-radius:4px;font-weight:600">Open this case in the Clawback Dashboard</a></p>` +
    `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "clawback-notify",
    fromName: "RECI Clawback",
    to, cc: finalCc,
    subject, text, html,
  });
}

export interface ClawbackNotifyDigestCase {
  caseId: number;
  clientName: string;
  clientDob?: string | null;
  policyNumber: string;
  postcode: string | null;
  provider: string;
  policyType: string | null;
  ebahWarning: string | null;
  clawbackDate: string | null;
  source?: string | null;
}

export interface ClawbackNotifyDigestInput {
  /** Adviser routing identity. Same shape as ClawbackNotifyInput so the
   *  caller can reuse the CAM lookup it already had to do for the case. */
  adviserId: number | null;
  agentBucket: string;
  /** Cases for this recipient group. Any order is fine; the digest
   *  sorts internally by postcode then surname so duplicate-surname
   *  rows sit next to each other under the right postcode bucket. */
  cases: ClawbackNotifyDigestCase[];
  /** Date L&G generated the EBAH report (auto-Notify path) or null
   *  for backfill / manual bulk sends. */
  ebahReportDate?: string | null;
  /** Actor for the audit log entry, e.g. "ebah-upload" or session.username. */
  actor: string;
}

/**
 * Digest variant of the per-case Notify email. Sends ONE email to the
 * adviser/CAM (CC'd to management + Guy) containing every case in the
 * batch, grouped by postcode so duplicate surnames are obvious.
 *
 * Used by:
 *   - notify-unnotified backfill (admin button)
 *   - ingest auto-Notify (one digest per adviser per upload)
 *
 * Manual single-case Notify (Pauline opens a case + clicks the button)
 * still uses sendClawbackNotifyEmail.
 */
export async function sendClawbackNotifyDigestEmail(
  i: ClawbackNotifyDigestInput,
): Promise<{ sent: boolean; reason?: string }> {
  if (i.cases.length === 0) return { sent: false, reason: "no cases" };
  const cam = await resolveCamRecipients(i.adviserId, i.agentBucket);
  const cc = managementCc();
  // Guy asked (7 Jul 2026) to come off per-case notifications. He only
  // gets the daily stale-case summary now.

  let to: string[];
  if (cam.to.length > 0) {
    to = cam.to;
  } else {
    to = [...cc];
    if (to.length === 0) return { sent: false, reason: "no recipient" };
  }
  const finalCc = buildCc(cc, [], to);

  // Group by postcode (case-insensitive, trimmed, "—" for blank), then
  // within each postcode sort by surname to make dupes visible.
  const norm = (p: string | null) =>
    (p || "").trim().toUpperCase().replace(/\s+/g, " ") || "(no postcode)";
  const surname = (full: string) => {
    const parts = full.trim().split(/\s+/);
    return (parts[parts.length - 1] || full).toUpperCase();
  };
  const byPostcode = new Map<string, ClawbackNotifyDigestCase[]>();
  for (const c of i.cases) {
    const key = norm(c.postcode);
    const arr = byPostcode.get(key);
    if (arr) arr.push(c); else byPostcode.set(key, [c]);
  }
  const groups = Array.from(byPostcode.entries())
    .map(([postcode, cases]) => ({
      postcode,
      cases: cases.slice().sort((a, b) => surname(a.clientName).localeCompare(surname(b.clientName))),
    }))
    .sort((a, b) => a.postcode.localeCompare(b.postcode));

  const totalCases = i.cases.length;
  const totalPostcodes = groups.length;
  const newOwAny = i.cases.some((c) => c.source === "new_ow");
  const newOwPrefix = newOwAny ? "[NEW OW] " : "";
  const subject = `${newOwPrefix}[RECI Clawback] ${totalCases} case${totalCases === 1 ? " needs" : "s need"} attention (${totalPostcodes} postcode${totalPostcodes === 1 ? "" : "s"})`;

  const greeting = cam.to.length > 0
    ? `Hi ${escapeHtml(cam.label)},`
    : `Hi team,`;

  // Plain-text body. Pauline's house style: no em dashes, basic language,
  // no commission figures.
  const textLines: string[] = [];
  textLines.push(cam.to.length > 0
    ? `Hi ${cam.label},`
    : `Hi team,`);
  textLines.push("");
  textLines.push(`${totalCases} post-completion clawback case${totalCases === 1 ? "" : "s"} need${totalCases === 1 ? "s" : ""} your attention.`);
  if (i.ebahReportDate) {
    textLines.push(`Source: L&G EBAH report ${ukDate(i.ebahReportDate)}.`);
  }
  textLines.push("");
  for (const g of groups) {
    textLines.push(`Postcode ${g.postcode}:`);
    for (const c of g.cases) {
      textLines.push(`  - ${c.clientName} (DOB ${ukDate(c.clientDob)})`);
      textLines.push(`    Policy ${c.policyNumber} - ${c.provider.toUpperCase()} ${c.policyType || ""}`.trimEnd());
      textLines.push(`    Status: ${c.ebahWarning || "Clawback notification"}`);
      textLines.push(`    CB Date: ${ukDate(c.clawbackDate)}`);
      textLines.push(`    Open: ${clawbackCaseUrl(c.policyNumber)}`);
      textLines.push("");
    }
  }
  textLines.push("Please contact each client to attempt to save / reinstate the policy and update the Clawback Dashboard with what was done.");
  textLines.push("");
  textLines.push("— RECI portal");
  const text = textLines.join("\n");

  // HTML body, same shape as the plain text. Each group renders as a
  // postcode header followed by a small table of cases with an Open link.
  let html = `<p>${greeting}</p>` +
    `<p>${totalCases} post-completion clawback case${totalCases === 1 ? "" : "s"} need${totalCases === 1 ? "s" : ""} your attention` +
    (i.ebahReportDate ? ` (L&amp;G EBAH report ${escapeHtml(ukDate(i.ebahReportDate))})` : "") + `.</p>`;
  for (const g of groups) {
    html += `<p style="margin:18px 0 4px 0"><strong>Postcode ${escapeHtml(g.postcode)}</strong> <span style="color:#888">(${g.cases.length} case${g.cases.length === 1 ? "" : "s"})</span></p>`;
    html += `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;width:100%;margin-bottom:8px">`;
    for (const c of g.cases) {
      const newOwTag = c.source === "new_ow" ? ` <span style="background:#fee2e2;color:#991b1b;padding:1px 6px;border-radius:3px;font-size:11px;font-weight:600">NEW OW</span>` : "";
      html += `<tr style="border-top:1px solid #e5e7eb">` +
        `<td style="padding:6px 8px;vertical-align:top">` +
        `<div><strong>${escapeHtml(c.clientName)}</strong>${newOwTag} <span style="color:#666">(DOB ${escapeHtml(ukDate(c.clientDob))})</span></div>` +
        `<div style="color:#444;font-size:13px">Policy ${escapeHtml(c.policyNumber)} · ${escapeHtml(c.provider.toUpperCase())} ${escapeHtml(c.policyType || "")}</div>` +
        `<div style="color:#444;font-size:13px">${escapeHtml(c.ebahWarning || "Clawback notification")} · CB date ${escapeHtml(ukDate(c.clawbackDate))}</div>` +
        `</td>` +
        `<td style="padding:6px 8px;vertical-align:top;text-align:right;white-space:nowrap">` +
        `<a href="${clawbackCaseUrl(c.policyNumber)}" style="display:inline-block;background:#b45309;color:#fff;padding:6px 10px;text-decoration:none;border-radius:4px;font-size:12px;font-weight:600">Open case</a>` +
        `</td>` +
        `</tr>`;
    }
    html += `</table>`;
  }
  html += `<p>Please contact each client to attempt to save / reinstate the policy and update the Clawback Dashboard with what was done.</p>`;
  html += `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "clawback-notify-digest",
    fromName: "RECI Clawback",
    to, cc: finalCc,
    subject, text, html,
  });
}

export interface ClawbackResolvedInput {
  caseId: number;
  clientName: string;
  policyNumber: string;
  postcode: string | null;
  newStatus: string;
  oldStatus: string;
  note: string | null;
  actor: string;
  ebahAgentName: string;
  adviserId: number | null;
  agentBucket: string;
}

export async function sendClawbackResolvedEmail(i: ClawbackResolvedInput): Promise<{ sent: boolean; reason?: string }> {
  const cc = managementCc();
  // CAM hears about their own case being updated too.
  const cam = await resolveCamRecipients(i.adviserId, i.agentBucket);
  for (const e of cam.to) if (!cc.includes(e)) cc.push(e);
  // Guy came OFF per-case update emails on 7 Jul 2026 (too many). He
  // only gets the daily stale-case summary now. Management (Poz) is
  // the To line; the CAM stays in CC.
  const to = [...cc];
  if (to.length === 0) return { sent: false, reason: "no recipient" };
  const finalCc = buildCc(cc, [], to);

  const statusLabel = RESOLVED_STATUS_LABELS[i.newStatus] || i.newStatus;
  // Per Poz: use "updated" not "resolved" -- Lost cases aren't
  // resolved, they're just closed out.
  const subject = `[RECI Clawback] Updated (${statusLabel}): ${i.clientName} (${i.policyNumber})`;
  const greeting = `Hi team,`;

  const lines = [
    greeting,
    ``,
    `A clawback case has been updated on the dashboard.`,
    ``,
    `  Client:        ${i.clientName}`,
    `  Postcode:      ${i.postcode || "—"}`,
    `  Policy No:     ${i.policyNumber}`,
    `  Sales agent:   ${i.ebahAgentName}`,
    `  Status moved:  ${RESOLVED_STATUS_LABELS[i.oldStatus] || i.oldStatus} -> ${statusLabel}`,
    `  Updated by:    ${i.actor}`,
    ``,
    i.note ? `Notes:` : ``,
    i.note ? `  ${i.note}` : ``,
    i.note ? `` : ``,
    `Full detail is on the Clawback Dashboard.`,
    ``,
    `Open the case: ${clawbackCaseUrl(i.policyNumber)}`,
    ``,
    `— RECI portal`,
  ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));
  const text = lines.join("\n");

  const caseUrl = clawbackCaseUrl(i.policyNumber);
  const html =
    `<p>${greeting}</p>` +
    `<p>A clawback case has been updated on the dashboard.</p>` +
    `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">` +
    row("Client", i.clientName) +
    row("Postcode", i.postcode || "—") +
    row("Policy No", i.policyNumber) +
    row("Sales agent", i.ebahAgentName) +
    row("Status moved",
      `${RESOLVED_STATUS_LABELS[i.oldStatus] || i.oldStatus} → ${statusLabel}`) +
    row("Updated by", i.actor) +
    `</table>` +
    (i.note
      ? `<p style="margin-top:12px"><strong>Notes:</strong><br>${escapeHtml(i.note).replace(/\n/g, "<br>")}</p>`
      : "") +
    `<p>Full detail is on the Clawback Dashboard.</p>` +
    `<p style="margin:18px 0"><a href="${caseUrl}" style="display:inline-block;background:#0f172a;color:#fff;padding:8px 14px;text-decoration:none;border-radius:4px;font-weight:600">Open this case in the Clawback Dashboard</a></p>` +
    `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "clawback-updated",
    fromName: "RECI Clawback",
    to, cc: finalCc,
    subject, text, html,
  });
}

export interface StaleDigestCase {
  policyNumber: string;
  clientName: string;
  seller: string;
  clawback: number;
  daysIdle: number;
  trigger: string | null;
}

/**
 * Weekday digest to Guy + management (Poz) listing OPEN cases with no
 * human action inside the stale threshold. Fired from the cron at the
 * 10:00 UTC run, London weekdays only. One email, grouped by seller,
 * biggest CB first.
 */
export async function sendStaleCaseDigest(
  cases: StaleDigestCase[],
  staleDays: number,
): Promise<{ sent: boolean; reason?: string }> {
  if (cases.length === 0) return { sent: false, reason: "no stale cases" };
  const guy = guyEmail();
  const cc = managementCc();
  const to: string[] = [];
  if (guy) to.push(guy);
  if (to.length === 0) {
    to.push(...cc);
    if (to.length === 0) return { sent: false, reason: "no recipient" };
  }
  const finalCc = buildCc(cc, [], to);

  const totalCb = cases.reduce((n, c) => n + c.clawback, 0);
  // Vocabulary per Poz 14 Jul: "not worked" is reserved for cases
  // nobody has ever touched; this digest covers open cases that have
  // gone quiet, so it says "no activity".
  const subject = `[RECI Clawback] ${cases.length} open case${cases.length === 1 ? "" : "s"} with no activity for ${staleDays}+ days (${totalCb.toLocaleString("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 })} exposure)`;

  // Group by seller for both bodies.
  const bySeller = new Map<string, StaleDigestCase[]>();
  for (const c of cases) {
    const arr = bySeller.get(c.seller);
    if (arr) arr.push(c); else bySeller.set(c.seller, [c]);
  }
  const groups = Array.from(bySeller.entries())
    .map(([seller, rows]) => ({
      seller,
      rows: rows.slice().sort((a, b) => b.clawback - a.clawback),
    }))
    .sort((a, b) => a.seller.localeCompare(b.seller));

  const gbpFmt = (n: number) => n.toLocaleString("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2 });

  const textLines: string[] = [
    `Hi ${guy ? "Guy" : "team"},`,
    ``,
    `These open clawback cases have had no action logged for ${staleDays} days or more.`,
    ``,
  ];
  for (const g of groups) {
    textLines.push(`${g.seller}:`);
    for (const c of g.rows) {
      textLines.push(`  - ${c.clientName} · ${c.policyNumber} · ${gbpFmt(c.clawback)} · idle ${c.daysIdle}d${c.trigger ? ` · ${c.trigger}` : ""}`);
      textLines.push(`    Open: ${clawbackCaseUrl(c.policyNumber)}`);
    }
    textLines.push(``);
  }
  textLines.push(`Total exposure sitting untouched: ${gbpFmt(totalCb)}.`);
  textLines.push(``);
  textLines.push(`— RECI portal`);
  const text = textLines.join("\n");

  let html = `<p>Hi ${guy ? "Guy" : "team"},</p>` +
    `<p>These open clawback cases have had no action logged for <strong>${staleDays} days or more</strong>.</p>`;
  for (const g of groups) {
    html += `<p style="margin:14px 0 4px 0"><strong>${escapeHtml(g.seller)}</strong> <span style="color:#888">(${g.rows.length})</span></p>`;
    html += `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px;width:100%">`;
    for (const c of g.rows) {
      html += `<tr style="border-top:1px solid #e5e7eb">` +
        `<td style="padding:5px 8px"><strong>${escapeHtml(c.clientName)}</strong><br>` +
        `<span style="color:#666;font-size:12px">${escapeHtml(c.policyNumber)}${c.trigger ? ` · ${escapeHtml(c.trigger)}` : ""}</span></td>` +
        `<td style="padding:5px 8px;text-align:right;white-space:nowrap">${gbpFmt(c.clawback)}<br>` +
        `<span style="color:#b91c1c;font-size:12px;font-weight:600">idle ${c.daysIdle}d</span></td>` +
        `<td style="padding:5px 8px;text-align:right;white-space:nowrap">` +
        `<a href="${clawbackCaseUrl(c.policyNumber)}" style="display:inline-block;background:#b45309;color:#fff;padding:5px 9px;text-decoration:none;border-radius:4px;font-size:12px;font-weight:600">Open</a></td>` +
        `</tr>`;
    }
    html += `</table>`;
  }
  html += `<p style="margin-top:12px">Total exposure sitting untouched: <strong>${gbpFmt(totalCb)}</strong>.</p>`;
  html += `<p style="color:#888;font-size:12px">— RECI portal</p>`;

  return dispatchMail({
    label: "clawback-stale-digest",
    fromName: "RECI Clawback",
    to, cc: finalCc,
    subject, text, html,
  });
}

/**
 * POST IT workbook email, relayed from the post-it-automation GitHub
 * Action (15 Jul 2026). The Action generates the xlsx and hands it to
 * the portal via /api/post-it-email; the portal sends it through the
 * same Purelymail transport as every other email, so all outbound
 * mail lives in one place with one set of credentials.
 */
export async function sendPostItWorkbookEmail(i: {
  recipients: string[];
  subject: string;
  body: string;
  filename: string;
  xlsxBase64: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const content = Buffer.from(i.xlsxBase64, "base64");
  return dispatchMail({
    label: "post-it-workbook",
    fromName: "Top Quote POST IT",
    to: i.recipients,
    cc: [],
    subject: i.subject,
    text: i.body,
    html: `<pre style="font-family:inherit;white-space:pre-wrap">${escapeHtml(i.body)}</pre>`,
    attachments: [{ filename: i.filename, content }],
  });
}

/**
 * Nurture journey email to a CLIENT (16 Jul 2026, Guy's journey doc).
 * The only email in the system sent to policyholders rather than staff,
 * so the From name is forced to the client-facing brand ("TopQuote")
 * rather than SMTP_FROM_NAME, and there is no CC. Body is the plain
 * text from the journey template; the HTML variant just preserves the
 * line breaks. Never include commission figures in journey copy.
 */
export async function sendJourneyClientEmail(i: {
  to: string;
  subject: string;
  body: string;
  label: string; // e.g. "journey-a1_email"
}): Promise<{ sent: boolean; reason?: string }> {
  const transporter = getTransporter();
  if (!transporter) {
    console.error(`[reci-email:${i.label}] no SMTP creds; aborting`);
    return { sent: false, reason: "no SMTP credentials" };
  }
  const addr = process.env.SMTP_USER || process.env.GMAIL_USER || "";
  const envelope = {
    label: i.label,
    from: `"TopQuote" <${addr}>`,
    to: i.to,
    subject: i.subject,
  };
  console.error(`[reci-email:${i.label}] sending`, envelope);
  try {
    const info = await transporter.sendMail({
      from: envelope.from,
      to: i.to,
      subject: i.subject,
      text: i.body,
      html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${escapeHtml(i.body)}</div>`,
    });
    console.error(`[reci-email:${i.label}] sent`, {
      messageId: info.messageId,
      response: info.response,
      accepted: info.accepted,
      rejected: info.rejected,
    });
    return { sent: true };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error(`[reci-email:${i.label}] FAILED`, { reason, envelope });
    return { sent: false, reason };
  }
}

/**
 * The mailbox Guy's client emails go to clients from. Kept apart from the
 * portal mailbox above, which is hosted in the US: client details have to
 * stay in the UK, so without these four settings nothing can go to a client.
 */
function clientMailbox(): { transporter: nodemailer.Transporter; from: string } | null {
  const [host, user, pass, from] = ["CLIENT_SMTP_HOST", "CLIENT_SMTP_USER", "CLIENT_SMTP_PASSWORD", "CLIENT_SMTP_FROM"]
    .map((k) => (process.env[k] || "").trim());
  if (!host || !user || !pass || !from) return null;
  return {
    from,
    transporter: nodemailer.createTransport({
      host, port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 10_000, socketTimeout: 20_000, greetingTimeout: 5_000,
    }),
  };
}

/** Client emails reach clients only with the switch on and the UK mailbox set up. */
export function clientEmailsLive(): boolean {
  return (process.env.CLIENT_EMAILS_LIVE || "").trim().toLowerCase() === "true" && clientMailbox() !== null;
}

/**
 * Welcome / thank-you email to a client (Poz, 28 Sep 2026). Sent as
 * "TopQuote" from the portal mailbox, with replies going to the shared
 * customer inbox rather than the data@ sending address.
 */
export async function sendWelcomeEmail(i: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  label: string;
  /** Guy's client emails say "reply to this email", meaning the adviser. */
  replyTo?: string;
  attachments?: { filename: string; content: Buffer }[];
  /** Guy's client emails, live: send from the UK mailbox and keep the address out of the logs. */
  toClient?: boolean;
}): Promise<{ sent: boolean; reason?: string }> {
  const box = i.toClient ? clientMailbox() : null;
  const transporter = i.toClient ? box?.transporter : getTransporter();
  if (!transporter) {
    console.error(`[reci-email:${i.label}] no SMTP creds; aborting`);
    return { sent: false, reason: "no SMTP credentials" };
  }
  const addr = box?.from ?? (process.env.SMTP_USER || process.env.GMAIL_USER || "");
  const replyTo = (i.replyTo || process.env.WELCOME_REPLY_TO || "hello@topquote.uk.com").trim();
  const loggedTo = i.toClient ? "client" : i.to;
  try {
    const info = await transporter.sendMail({
      from: `"TopQuote" <${addr}>`,
      replyTo,
      to: i.to.join(", "),
      subject: i.subject,
      text: i.text,
      html: i.html,
      attachments: i.attachments,
    });
    console.error(`[reci-email:${i.label}] sent`, { to: loggedTo, messageId: info.messageId, rejected: info.rejected.length });
    return { sent: true };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    const code = (e as { code?: string }).code ?? "unknown";
    console.error(`[reci-email:${i.label}] FAILED`, { reason: i.toClient ? code : reason, to: loggedTo });
    return { sent: false, reason };
  }
}

/** Test mode recipients for the welcome email: management (Poz + Jimmy). */
export function welcomeTestRecipients(): string[] {
  return managementCc();
}

/** Tests of Guy's client emails go to whoever is signed in: a seller, Guy, or management (Poz + Jimmy). */
export function clientEmailTestRecipients(username: string, sellerEmail: string | null): string[] {
  if (sellerEmail) return [sellerEmail];
  return username === "guy" ? [guyEmail() ?? "guycodling@topquote.uk.com"] : managementCc();
}

/**
 * Call QA (22 Oct 2026): a sale Poz sent for transcription has been
 * transcribed and checked. Names and counts only; the report itself stays
 * behind the portal login.
 */
/**
 * The call 1 check is done (Guy, 26 Nov 2026): the points to cover on the
 * advice call, listed in full so Poz can pass them to the seller before it.
 */
export async function sendQaCall1Ready(i: {
  caseId: number; client: string; adviser: string | null;
  result: { call1: { summary: string; for_call_2: { point: string; action: string; why: string }[]; sheet_vs_call: unknown[] }; fact_find: number | null } | null;
  error: string | null;
}): Promise<{ sent: boolean; reason?: string }> {
  const transporter = getTransporter();
  if (!transporter) return { sent: false, reason: "no SMTP credentials" };
  const to = (process.env.QA_DIGEST_TO || "").split(",").map((s) => s.trim()).filter(Boolean);
  const recipients = to.length ? to : managementCc();
  if (recipients.length === 0) return { sent: false, reason: "no recipients" };
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  const addr = process.env.SMTP_USER || process.env.GMAIL_USER || "";
  const who = `${i.client}${i.adviser ? ` (${i.adviser})` : ""}`;
  const r = i.result;
  const subject = r ? `Call 1 check ready: ${who}` : `Call 1 check didn't finish: ${who}`;
  const say: Record<string, string> = {
    ASK_CLIENT: "Ask the client", TELL_CLIENT: "Tell the client", FIX_SHEET: "Fix the Fact Find", SPEAK_TO_GUY: "Speak to Guy",
  };
  const diffs = r?.call1.sheet_vs_call.length ?? 0;
  const lines = r ? [
    `The fact find call for ${who} is checked, ready for the advice call.`,
    "",
    r.call1.summary,
    "",
    ...(r.call1.for_call_2.length
      ? ["Points for call 2:", ...r.call1.for_call_2.map((p, n) => `${n + 1}. ${say[p.action] ?? p.action}: ${p.point} (${p.why})`)]
      : ["Nothing to put right on call 2."]),
    "",
    r.fact_find === null
      ? "No online Fact Find is linked to this sale, so the call wasn't compared with it. Link the seller's advice check on the case and the call 1 check runs again by itself with it."
      : diffs ? `${diffs} difference${diffs === 1 ? "" : "s"} between the online Fact Find and the call: see the case.` : "The online Fact Find matches the call.",
    "",
    `Open the case: ${base}/qa/${i.caseId}`,
  ] : [
    `The fact find call for ${who} was transcribed but the call 1 check didn't finish.`,
    "",
    `Reason: ${i.error ?? "unknown"}`,
    "",
    `You can run it again from the case: ${base}/qa/${i.caseId}`,
  ];
  try {
    await transporter.sendMail({ from: `"Top Quote Systems" <${addr}>`, to: recipients.join(", "), subject, text: lines.join("\n") });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

export async function sendQaReportReady(i: {
  caseId: number; client: string; adviser: string | null; ok: boolean;
  fails: number; reviews: number; disclosuresMissed: number; error: string | null;
  priorities?: { recap: string; notAddressed: number } | null;
  /** Shortfalls that come from the script rather than the seller. */
  scriptGaps?: number;
  /** What the summary says to do (from 20 Nov 2026); leads the email when given. */
  summary?: { outcome: string; callback: number; decide: number; coach: number; script: number; met: number } | null;
  /** The red lines in a sentence (from 24 Nov 2026): the callback count is then red lines only. */
  redSummary?: string | null;
}): Promise<{ sent: boolean; reason?: string }> {
  const transporter = getTransporter();
  if (!transporter) return { sent: false, reason: "no SMTP credentials" };
  const to = (process.env.QA_DIGEST_TO || "").split(",").map((s) => s.trim()).filter(Boolean);
  const recipients = to.length ? to : managementCc();
  if (recipients.length === 0) return { sent: false, reason: "no recipients" };
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  const addr = process.env.SMTP_USER || process.env.GMAIL_USER || "";
  const who = `${i.client}${i.adviser ? ` (${i.adviser})` : ""}`;
  const subject = i.ok ? `Call QA report ready: ${who}` : `Call QA check didn't finish: ${who}`;
  const s = i.summary;
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const seller = i.adviser ?? "The seller";
  const lines = i.ok && s ? [
    `The call check for ${who} is ready.`,
    "",
    ...(i.redSummary ? [i.redSummary, ""] : []),
    ...(s.decide ? [`${n(s.decide, "point")} for your decision first.`] : []),
    ...(s.callback ? [`${seller} should call the client back: ${n(s.callback, i.redSummary ? "red line" : "point")} on the callback list.`]
      : s.decide ? [] : ["Nothing to put right with the client."]),
    ...(s.outcome === "callback_review" ? ["Some of them are about the recommendation itself, so check the advice still fits after the callback."] : []),
    `${n(s.coach, "learning point")} for next time${s.script ? `, ${n(s.script, "script gap")} for Guy` : ""}, ${s.met} met.`,
    "",
    "The draft suitability report will be on the case within about 10 minutes.",
    "",
    `Open the summary: ${base}/qa/${i.caseId}`,
  ] : i.ok ? [
    `The call check for ${who} is ready to review.`,
    "",
    ...(i.priorities ? [
      `Priorities and concerns: recap ${i.priorities.recap.replace(/_/g, " ").toLowerCase()}, ${i.priorities.notAddressed} not fully addressed.`,
    ] : []),
    `${i.fails} fail${i.fails === 1 ? "" : "s"}, ${i.reviews} to review, ${i.disclosuresMissed} disclosure${i.disclosuresMissed === 1 ? "" : "s"} missed or partial.`,
    ...(i.scriptGaps ? [
      `${i.scriptGaps} script gap${i.scriptGaps === 1 ? "" : "s"}: points the script doesn't cover, not counted against the seller.`,
    ] : []),
    "",
    `Open the report: ${base}/qa/${i.caseId}`,
  ] : [
    `The calls for ${who} were transcribed but the check didn't finish.`,
    "",
    `Reason: ${i.error ?? "unknown"}`,
    "",
    `You can run it again from the case: ${base}/qa/${i.caseId}`,
  ];
  try {
    await transporter.sendMail({ from: `"Top Quote Systems" <${addr}>`, to: recipients.join(", "), subject, text: lines.join("\n") });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * To the seller when their advice check has run on the sheet and the
 * sale's calls together (4 Dec 2026): they dropped both in and carried on.
 */
export async function sendAdviceCheckReady(i: {
  to: string; checkId: number; client: string; seller: string | null;
  ok: boolean; summary: string | null; error: string | null;
}): Promise<{ sent: boolean; reason?: string }> {
  const transporter = getTransporter();
  if (!transporter) return { sent: false, reason: "no SMTP credentials" };
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  const addr = process.env.SMTP_USER || process.env.GMAIL_USER || "";
  const first = (i.seller ?? "").trim().split(/\s+/)[0];
  const link = `${base}/advice-check/${i.checkId}`;
  const subject = i.ok ? `Advice check ready: ${i.client}` : `Advice check didn't finish: ${i.client}`;
  const lines = i.ok ? [
    `Hi${first ? ` ${first}` : ""},`,
    "",
    `Your advice check for ${i.client} has run on the sheet and the call.`,
    "",
    ...(i.summary ? [`Outcome: ${i.summary}.`, ""] : []),
    `Open it: ${link}`,
  ] : [
    `Hi${first ? ` ${first}` : ""},`,
    "",
    `Your advice check for ${i.client} didn't finish.`,
    "",
    `Reason: ${i.error ?? "unknown"}`,
    "",
    `You can run it again from the check: ${link}`,
  ];
  try {
    await transporter.sendMail({ from: `"Top Quote Systems" <${addr}>`, to: i.to, subject, text: lines.join("\n") });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
