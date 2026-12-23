/**
 * Customer Services' welcome email, sent when a client's cover starts.
 *
 * Poz's email of 28 Sep 2026, reworded by James Evans (email W, 23 Dec 2026)
 * to match the other client emails. One client often has several deals
 * (3-for-2 sales, joint + single cover) and should get ONE email that lists
 * every policy that started that day. Policies that start on different days
 * each get their own.
 *
 * Framework-free: the API route renders previews and sends from here.
 */
import { email, greeting, heading, joinAnd, nth, para, signature, table, ticks } from "@/lib/client-emails/layout";

export interface WelcomePolicy {
  provider: string;
  cover: string;
  policyNumber: string;
  startDate: string;      // yyyy-mm-dd
  premium: number;
  firstDdDate: string;    // yyyy-mm-dd
}

/** What happened to the policy the new one replaces, if there was one. "" is not picked yet. */
export type ExistingCoverChoice = "" | "none" | "cancelled" | "client_cancels";
export const EXISTING_COVER: { choice: ExistingCoverChoice; label: string }[] = [
  { choice: "none", label: "No existing cover" },
  { choice: "cancelled", label: "We have cancelled the old policy" },
  { choice: "client_cancels", label: "The client needs to cancel it" },
];
export interface ExistingCover { choice: ExistingCoverChoice; insurer: string; cancelledFrom: string }

export interface WelcomeInput {
  firstName: string;
  adviserName: string;
  policies: WelcomePolicy[];
  existing: ExistingCover;
}

export const TOPQUOTE_PHONE = "0161 974 3710";
export const TOPQUOTE_EMAIL = "hello@topquote.uk.com";

export const WELCOME_SUBJECT = "Your cover has started: your policy details";

/**
 * Insurer names as typed on the RECI vary ("L&G", "AVIVA", "MetLIfe").
 * Known spellings map to the insurer's proper name for the client; any
 * other value is used as typed and flagged in the send panel.
 */
const PROVIDER_NAMES: Record<string, string> = {
  lg: "Legal & General",
  legalgeneral: "Legal & General",
  legalandgeneral: "Legal & General",
  metlife: "MetLife",
  metlifw: "MetLife",
  metife: "MetLife",
  zurich: "Zurich",
  vitality: "Vitality",
  exeter: "The Exeter",
  theexeter: "The Exeter",
  aviva: "Aviva",
  lv: "LV=",
  royallondon: "Royal London",
};

export function providerDisplayName(raw: string | null | undefined): { name: string; recognised: boolean } {
  const typed = (raw ?? "").trim();
  const key = typed.toLowerCase().replace(/[^a-z]/g, "");
  const mapped = PROVIDER_NAMES[key];
  return mapped ? { name: mapped, recognised: true } : { name: typed, recognised: false };
}

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];

/** 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st (Guy, 28 Sep 2026). */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

export function formatLongDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return `${ordinal(d.getUTCDate())} ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function money(n: number): string {
  return `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A first guess at what to call them, for Poz to check. Blank when the sale only has a title and surname, or two people. */
export function firstNameFrom(client: string): string {
  const words = client.trim().split(/\s+/);
  if (/[&+/]|\band\b/i.test(client) || /^(mr|mrs|ms|miss|mx|dr)\.?$/i.test(words[0])) return "";
  return words.length > 1 ? words[0] : "";
}

/** "Level term life insurance" reads as "level term life insurance" mid-sentence; "MultiProtect" stays as it is. */
const midSentence = (cover: string) => cover.replace(/^[A-Z][a-z]+(?=\s|$)/, (w) => w.toLowerCase());

/** What still has to be filled in before it can be shown or sent. */
export function missingFromWelcome(i: Pick<WelcomeInput, "firstName" | "existing">): string[] {
  const m: string[] = [];
  if (!i.firstName.trim()) m.push("first name");
  if (!i.existing.choice) m.push("existing cover");
  if (i.existing.choice === "cancelled" || i.existing.choice === "client_cancels") {
    if (!i.existing.insurer.trim()) m.push("old insurer");
    if (i.existing.choice === "cancelled" && !/^\d{4}-\d{2}-\d{2}$/.test(i.existing.cancelledFrom)) m.push("cancellation date");
  }
  return m;
}

function existingCover({ choice, insurer, cancelledFrom }: ExistingCover): { lead: string; text: string }[] {
  const unsure = `If you're not sure, call us on ${TOPQUOTE_PHONE} before you do anything.`;
  const old = providerDisplayName(insurer).name;
  if (choice === "cancelled") return [{ lead: "Your existing cover.", text: `We have arranged for your old policy with ${old} to be cancelled from ${formatLongDate(cancelledFrom)}. You don't need to do anything. ${unsure}` }];
  if (choice === "client_cancels") return [{ lead: "Your existing cover.", text: `Your old policy with ${old} has not been cancelled. Please keep paying for it until your new cover has started, then contact ${old} to cancel it. ${unsure}` }];
  return [];
}

/** Every policy passed in has to start on the same day; the route checks that. */
export function renderWelcomeEmail(i: WelcomeInput): { subject: string; html: string; text: string } {
  const many = i.policies.length > 1;
  const insurers = joinAnd(Array.from(new Set(i.policies.map((p) => p.provider))));
  const start = formatLongDate(i.policies[0].startDate);
  const adviser = i.adviserName;
  const what = many ? `policies with ${insurers} are` : `${midSentence(i.policies[0].cover)} policy with ${insurers} is`;
  // A MetLife MultiProtect plan can't be put in trust, so it never gets this line.
  const forTrust = i.policies.filter((p) => p.provider !== "MetLife");
  const trust = forTrust.length > 1 ? "policies" : "policy";

  return email(WELCOME_SUBJECT, `Your cover with ${insurers} has started. Here are your policy details.`, [
    greeting(i.firstName.trim(), "your cover has started."),
    para(`We are delighted to confirm that your new ${what} now in force, with your cover starting on ${start}.`),
    para("Thank you for choosing TopQuote to arrange your protection. We really appreciate your business."),
    heading("Your policy details"),
    ...i.policies.map((p, n) => table(nth(n, "policy"), [
      ["Insurer", p.provider],
      ["Cover", p.cover],
      ["Policy number", p.policyNumber],
      ["Start date", formatLongDate(p.startDate)],
      ["Monthly premium", money(p.premium)],
      ["First collection date", formatLongDate(p.firstDdDate)],
      ["Adviser", adviser],
    ])),
    para(`Please keep these details for your records. ${many ? "The first Direct Debit for each policy" : "Your first Direct Debit"} will be collected by ${many && insurers.includes(" and ") ? "the insurer" : insurers} on or shortly after the first collection date shown above.`),
    heading("What happens next"),
    ticks([
      {
        lead: "Your policy documents.",
        text: "Your insurer will send these by email or post, depending on what you chose when you applied, normally within 7 to 10 days. If they have not arrived by then, let us know and we will arrange copies.",
      },
      {
        lead: "Checking your details.",
        text: `Your insurer will send you a copy of the application you completed with ${adviser} and ask you to check that the personal, lifestyle and medical information is correct. This is an important final opportunity to make sure it is accurate, so please do this as soon as possible and make any changes needed.`,
      },
      ...existingCover(i.existing),
      ...(forTrust.length > 0 ? [{
        lead: `Placing your ${trust} in trust.`,
        text: `If you would like to place your ${trust} in trust and this was not arranged with ${adviser}, please contact the trust department at ${joinAnd(Array.from(new Set(forTrust.map((p) => p.provider))))} as soon as possible. We cannot complete the trust documents for you, but we can guide you on a standard discretionary trust.`,
      }] : []),
    ]),
    heading("We're here to help"),
    para(`Our relationship with you doesn't end here. If your circumstances change or you have a question about your cover, now or in the future, please call us on ${TOPQUOTE_PHONE} or email ${TOPQUOTE_EMAIL}.`),
    para("Thank you once again for choosing TopQuote.", "margin:30px 0 18px;"),
    para("Kind regards,", "margin-bottom:4px;"),
    signature("The TopQuote Customer Services Team", ["TopQuote Ltd", TOPQUOTE_EMAIL], TOPQUOTE_PHONE),
  ], { name: "TopQuote", phone: TOPQUOTE_PHONE });
}
