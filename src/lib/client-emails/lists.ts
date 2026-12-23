/**
 * What the sellers pick from on the client emails: the cover, which email,
 * the reason, who it's for, and the next call. All of it is James Evans's
 * approved list (23 Dec 2026). Only reasons from this list can reach a
 * client, so change them here and nowhere else.
 */
export type CoverType = "term" | "whole_of_life" | "metlife";
export const COVER_TYPES: { type: CoverType; label: string; about: string }[] = [
  { type: "term", label: "Term cover", about: "Covers a set number of years. The Later life reasons can't be picked." },
  { type: "whole_of_life", label: "Whole of life", about: "Pick this if any of their policies is whole of life. It adds the Later life reasons." },
  { type: "metlife", label: "MetLife", about: "MetLife accident plans have their own email. Anything else the client took out goes in 4A or 4B." },
];
export const isCoverType = (v: unknown): v is CoverType => COVER_TYPES.some((c) => c.type === v);

export type Kind =
  | "one_call" | "two_calls" | "no_call"
  | "sale_accepted" | "sale_referred" | "metlife"
  | "decision_accepted" | "decision_new_price" | "decision_declined";
export type Stage = "Before the sale" | "After the sale" | "When the insurer decides";
export const STAGES: Stage[] = ["Before the sale", "After the sale", "When the insurer decides"];

const SEND_4 = "send 4A if the insurer accepts straight away, or 4B if it's referred.";
export const EMAILS: { kind: Kind; stage: Stage; tab: string; label: string; when: string; next?: string; ringFirst?: true }[] = [
  { kind: "one_call", stage: "Before the sale", tab: "1. One call", label: "1. One call", when: "Send this after the first call when the sale was done on that call.", next: `Then ${SEND_4}` },
  { kind: "two_calls", stage: "Before the sale", tab: "2. Two calls", label: "2. Two calls", when: "Send this after the first call when a second call has been booked.", next: `After the second call, ${SEND_4}` },
  { kind: "no_call", stage: "Before the sale", tab: "3. No call booked", label: "3. No call booked", when: "Send this after the first call when no second call was booked." },
  { kind: "sale_accepted", stage: "After the sale", tab: "4A. Accepted", label: "4A. After the sale, accepted", when: "Send this on the day of the sale when the insurer has accepted straight away. It tells the client their cover is in place." },
  { kind: "sale_referred", stage: "After the sale", tab: "4B. Referred", label: "4B. After the sale, referred", when: "Send this on the day of the sale when the insurer has referred it. It tells the client their cover isn't in place yet.", next: "When the insurer decides, send 5A, 5B or 5C." },
  { kind: "metlife", stage: "After the sale", tab: "M. MetLife", label: "M. MetLife, after the sale", when: "Send this on the day of the sale for a MetLife accident plan." },
  { kind: "decision_accepted", stage: "When the insurer decides", tab: "5A. Accepted", label: "5A. Insurer decided, accepted", when: "Send this when a referred application is accepted at the price applied for." },
  { kind: "decision_new_price", stage: "When the insurer decides", tab: "5B. New price", label: "5B. Insurer decided, new price", when: "Send this when a referred application comes back at a new price or with changes.", ringFirst: true },
  { kind: "decision_declined", stage: "When the insurer decides", tab: "5C. Declined", label: "5C. Insurer decided, declined or postponed", when: "Send this when a referred application is declined or postponed.", ringFirst: true },
];
export const isKind = (v: unknown): v is Kind => EMAILS.some((e) => e.kind === v);
export const emailLabel = (k: Kind) => EMAILS.find((e) => e.kind === k)!.label;
export const stageOf = (k: Kind) => EMAILS.find((e) => e.kind === k)!.stage;
/** MetLife plans only ever get email M, and nothing else does. */
export const kindFits = (k: Kind, cover: CoverType) => (k === "metlife") === (cover === "metlife");
/** The emails that say what the client told the seller it was about. */
export const usesReason = (k: Kind) => ["two_calls", "sale_accepted", "sale_referred", "metlife", "decision_accepted"].includes(k);

const REVIEW_EXISTING = "checking whether the cover you already have still fits your needs";
const LATER_LIFE = "Later life (HOL)";
const REASONS: { group: string; reasons: string[] }[] = [
  { group: "Family", reasons: [
    "making sure your family would be looked after financially if you passed away",
    "making sure your partner and children could stay in your home if you passed away",
    "leaving a lump sum for your children if you passed away",
  ] },
  { group: "Mortgage", reasons: [
    "making sure your mortgage could be paid off in full if you passed away",
    "making sure part of your mortgage could be paid off if you passed away",
    "making sure your mortgage could be paid off if either of you passed away",
    "keeping your mortgage payments covered if illness or injury stopped you working",
  ] },
  { group: "Illness and income", reasons: [
    "having a lump sum if you were diagnosed with a serious illness",
    "keeping money coming in if illness or injury stopped you working",
    "having cover if an accident left you injured",
    "having cover if one of your children became seriously ill",
  ] },
  // Inheritance tax isn't here on purpose: those clients go to a wealth adviser.
  { group: LATER_LIFE, reasons: [
    "helping to cover your funeral costs",
    "leaving something behind for the people you love",
  ] },
  { group: "Existing cover", reasons: [REVIEW_EXISTING] },
];

/**
 * Later life is for whole of life policies only. The emails after the sale
 * say "today you put that in place", which checking existing cover can't
 * follow, so that one is only on email 2.
 */
export function reasonGroups(kind: Kind, cover: CoverType) {
  return REASONS.filter((g) => (g.group !== LATER_LIFE || cover === "whole_of_life")
    && (kind === "two_calls" || !g.reasons.includes(REVIEW_EXISTING)));
}
/** One reason, or two at most, and only from the list. */
export function allowedReasons(kind: Kind, cover: CoverType, picked: string[]): string[] {
  const list = reasonGroups(kind, cover).flatMap((g) => g.reasons);
  return Array.from(new Set(picked)).filter((r) => list.includes(r)).slice(0, 2);
}

export const WHO_FOR = ["You", "Your partner", "Your children", "Your partner and children", "Your family", "Your partner and family"];

/** England and Wales. Add 2028 before the end of 2027: no date past LAST_CALL_DAY can be picked. */
const BANK_HOLIDAYS = [
  "2026-12-25", "2026-12-28", "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
];
const LAST_CALL_DAY = "2027-12-31";

/** Today in the UK, yyyy-mm-dd. */
export const ukToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** From tomorrow on, never a weekend or a bank holiday. */
export function isCallDay(iso: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return false;
  return iso > today && iso <= LAST_CALL_DAY && d.getUTCDay() % 6 !== 0 && !BANK_HOLIDAYS.includes(iso);
}

/** Every half hour from 9am to 7pm. */
export const CALL_TIMES = Array.from({ length: 21 }, (_, n) => `${String(9 + Math.floor(n / 2)).padStart(2, "0")}:${n % 2 ? "30" : "00"}`);

/** Job titles and direct lines, by advisers.username. Their names and email addresses come from the advisers table. */
export const SELLERS: Record<string, { jobTitle: string; phone: string }> = {
  tan: { jobTitle: "Protection Adviser", phone: "0161 974 5389" },
  hayder: { jobTitle: "Protection Adviser", phone: "0161 974 3703" },
  gurdaht: { jobTitle: "Protection Adviser", phone: "0161 974 5395" },
  ben: { jobTitle: "Protection Adviser", phone: "0161 974 5393" },
};
