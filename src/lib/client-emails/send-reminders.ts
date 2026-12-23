/**
 * Sends the day's client email reminders (see reminders.ts), one email per
 * person. Run by /api/cron at 11am on weekdays. Does nothing until client
 * sending is on, because until then no client emails are recorded.
 *
 * They name the client, so they go from the UK mailbox like the client
 * emails do, never the portal's own.
 */
import { sql } from "@vercel/postgres";
import { formatLongDate } from "@/lib/reci/welcome-email";
import { clientEmailsLive, sendWelcomeEmail, welcomeTestRecipients } from "@/lib/reci/email";
import { esc } from "./layout";
import { emailLabel, ukToday } from "./lists";
import { nextReminder, type Reminder, type SentEmail } from "./reminders";

type Row = SentEmail & { adviser_name: string; adviser_address: string | null; adviser_active: boolean };
interface Due { e: Row; r: Reminder }

function line({ e, r }: Due): string {
  const who = `${e.first_name} (${e.client_email})`;
  const insurer = r.insurers.join(" and ");
  if (e.kind === "sale_referred") return `${who}: ${insurer} hasn't decided yet. You sent ${emailLabel(e.kind)} on ${formatLongDate(e.sent_on)}. Please chase it.`;
  if (e.kind === "decision_new_price") return `${who}: ${insurer}'s offer is open until ${formatLongDate(e.offer_ends!)}. Please check what they want to do.`;
  return `${who}: the ${e.postponed_for} ${insurer} postponed for is up. Please get in touch with them. ${e.adviser_name} was the adviser.`;
}

export async function sendClientEmailReminders(): Promise<{ due: number; sent: number; failed: number }> {
  if (!clientEmailsLive()) return { due: 0, sent: 0, failed: 0 };
  const today = ukToday();
  const { rows } = await sql<Row>`
    SELECT e.id, e.kind, e.adviser_id, e.first_name, e.client_email, e.status, e.policies,
           (e.created_at AT TIME ZONE 'Europe/London')::date::text AS sent_on, e.offer_ends::text AS offer_ends,
           e.postponed_for, e.reminded_on::text AS reminded_on, e.reminders_off_at IS NOT NULL AS reminders_off,
           COALESCE(NULLIF(a.full_name, ''), a.name) AS adviser_name, a.email AS adviser_address, a.active AS adviser_active
      FROM client_emails e JOIN advisers a ON a.id = e.adviser_id
     WHERE e.status = 'sent' AND e.kind IN ('sale_referred', 'decision_accepted', 'decision_new_price', 'decision_declined', 'decision_postponed')`;
  const due = rows.map((e) => ({ e, r: nextReminder(e, rows) })).filter((d): d is Due => d.r !== null && d.r.on <= today);

  const people = new Map<string, { to: string[]; due: Due[] }>();
  for (const d of due) {
    // A seller who has left can't chase it, so it goes to Customer Services.
    const seller = d.r.to === "seller" && d.e.adviser_active ? d.e.adviser_address : null;
    const to = seller ? [seller] : welcomeTestRecipients();
    const key = to.join();
    people.set(key, { to, due: [...(people.get(key)?.due ?? []), d] });
  }

  let sent = 0, failed = 0;
  for (const p of Array.from(people.values())) {
    const lines = p.due.map(line);
    const n = lines.length;
    const end = "To stop a reminder, open Client emails on the portal and pick Stop reminders next to it.";
    const r = p.to.length === 0 ? { sent: false } : await sendWelcomeEmail({
      to: p.to, subject: `Client emails: ${n} to follow up`, label: "client-email-reminders", toClient: true,
      text: `${lines.map((l) => `- ${l}`).join("\n")}\n\n${end}\n`,
      html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5"><ul>${lines.map((l) => `<li style="margin-bottom:8px">${esc(l)}</li>`).join("")}</ul><p>${end}</p></div>`,
    });
    // Only marked once it has gone, so a failed one is tried again the next day.
    if (!r.sent) { failed += n; continue; }
    sent += n;
    await sql.query("UPDATE client_emails SET reminded_on = $1 WHERE id = ANY($2::int[])", [today, p.due.map((d) => d.e.id)]);
  }
  return { due: due.length, sent, failed };
}
