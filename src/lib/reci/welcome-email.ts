/**
 * "Thank you for choosing TopQuote" welcome email (Poz, 28 Sep 2026).
 *
 * The copy is Poz's, word for word. The only logic is merge fields and
 * singular/plural wording, because one client often has several deals
 * (3-for-2 sales, joint + single cover) and should get ONE email that
 * lists every policy rather than a string of near-identical ones.
 *
 * It wears the same look as Guy's client emails (James Evans, 23 Dec 2026).
 *
 * Framework-free: the API route renders previews and sends from here.
 */
import { email, esc, heading, joinAnd, para, signature, table, ticks, title, type Part } from "@/lib/client-emails/layout";

export interface WelcomePolicy {
  provider: string;
  policyNumber: string;
  startDate: string;      // yyyy-mm-dd
  premium: number;
  firstDdDate: string;    // yyyy-mm-dd
}

export interface WelcomeInput {
  clientName: string;
  adviserName: string;
  policies: WelcomePolicy[];
}

export const TOPQUOTE_PHONE = "0161 974 3710";
export const TOPQUOTE_EMAIL = "hello@topquote.uk.com";

export const WELCOME_SUBJECT = "Thank you for choosing TopQuote to help look after you and your family";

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

/**
 * Shortened 2 Oct 2026 (Guy found the first version too long): every
 * point from Poz's copy is kept, but each is said once and the four
 * "what to do now" sections sit together as a short list.
 */
function buildParts(i: WelcomeInput): { intro: string; parts: Part[] } {
  const many = i.policies.length > 1;
  const providers = Array.from(new Set(i.policies.map((p) => p.provider)));
  const providerList = joinAnd(providers);
  const starts = Array.from(new Set(i.policies.map((p) => p.startDate)));
  const adviser = i.adviserName;
  const pol = many ? "policies" : "policy";

  const intro = starts.length === 1
    ? `We are delighted to confirm that your new protection ${pol} with ${providerList} ${many ? "are" : "is"} now in force, with your cover starting on ${formatLongDate(starts[0])}.`
    : `We are delighted to confirm that your new protection ${pol} with ${providerList} are now in force. The start date for each policy is shown below.`;

  const collector = providers.length === 1 ? providerList : "the insurer";
  return { intro, parts: [
    title(esc(WELCOME_SUBJECT), WELCOME_SUBJECT),
    para(`Dear ${i.clientName},`),
    para(intro),
    para("Thank you for choosing TopQuote to arrange your protection. We really appreciate your business."),
    heading("Your policy details"),
    ...i.policies.map((p, n) => table(many ? `Policy ${n + 1} of ${i.policies.length}` : "Policy Information", [
      ["Insurance Provider", p.provider],
      ["Policy Number", p.policyNumber],
      ["Policy Start Date", formatLongDate(p.startDate)],
      ["Monthly Premium", money(p.premium)],
      ["First Collection Date", formatLongDate(p.firstDdDate)],
      ["Adviser", adviser],
    ])),
    para(`Please keep these details for your records. ${many ? "The first Direct Debit for each policy" : "Your first Direct Debit"} will be collected by ${collector} on or shortly after the first collection date shown above.`),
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
      {
        lead: "Existing cover.",
        text: `If your new ${pol} ${many ? "replace" : "replaces"} existing cover, please do not cancel your old policy until you are sure the new cover is in force and you know whether the cancellation has already been arranged. Where we have replaced a policy with the same insurer, we may have arranged this already. If you are unsure, please call us before taking any action.`,
      },
      {
        lead: `Placing your ${pol} in Trust.`,
        text: `If you would like to place your ${pol} in Trust and this was not arranged with ${adviser}, please contact the Trust department at ${providerList} as soon as possible. We cannot complete the Trust documents for you, but we can guide you on a standard discretionary trust.`,
      },
    ]),
    heading("We’re here to help"),
    para(`Our relationship with you doesn’t end here. If your circumstances change or you have a question about your cover, now or in the future, please call us on ${TOPQUOTE_PHONE} or email ${TOPQUOTE_EMAIL}.`),
    para("Thank you once again for choosing TopQuote to help look after you and your family.", "margin:30px 0 18px;"),
    para("Kind regards,", "margin-bottom:4px;"),
    signature("The TopQuote Customer Services Team", ["TopQuote Ltd", TOPQUOTE_EMAIL], TOPQUOTE_PHONE),
  ] };
}

export function renderWelcomeEmail(i: WelcomeInput): { subject: string; html: string; text: string } {
  const { intro, parts } = buildParts(i);
  return email(WELCOME_SUBJECT, intro, parts, { name: "TopQuote", phone: TOPQUOTE_PHONE });
}
