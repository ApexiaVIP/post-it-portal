/**
 * What the sellers pick from on the client emails: the cover, which email,
 * the reason, who it's for, and the next call. All of it is James Evans's
 * approved list (the final set, 23 Dec 2026, 16:24). Only reasons from this
 * list can reach a client, so change them here and nowhere else.
 */
export type Product = "term" | "fib" | "ci" | "ip" | "wol" | "metlife";
export const PRODUCTS: { type: Product; label: string }[] = [
  { type: "term", label: "Term life" },
  { type: "fib", label: "Family income benefit" },
  { type: "ci", label: "Critical illness" },
  { type: "ip", label: "Income protection" },
  { type: "wol", label: "Whole of life" },
  { type: "metlife", label: "MetLife" },
];
export const isProduct = (v: unknown): v is Product => PRODUCTS.some((p) => p.type === v);

/** What the client is taking out. It decides which reasons and emails fit. */
export interface Cover { products: Product[]; joint: boolean; childrensCi: boolean }

export type Kind =
  | "one_call" | "two_calls" | "no_call"
  | "sale_accepted" | "sale_referred" | "metlife"
  | "decision_accepted" | "decision_new_price" | "decision_declined" | "decision_postponed";
export type Stage = "Before the sale" | "After the sale" | "When the insurer decides";
export const STAGES: Stage[] = ["Before the sale", "After the sale", "When the insurer decides"];

const SEND_4 = "send 4A if the insurer accepts straight away, or 4B if it's referred. If they took a MetLife plan, send M too.";
export const EMAILS: { kind: Kind; stage: Stage; tab: string; label: string; when: string; next?: string; ringFirst?: true }[] = [
  { kind: "one_call", stage: "Before the sale", tab: "1. One call", label: "1. One call", when: "Send this after the first call when the sale was done on that call.", next: `Then ${SEND_4}` },
  { kind: "two_calls", stage: "Before the sale", tab: "2. Two calls", label: "2. Two calls", when: "Send this after the first call when a second call has been booked.", next: `After the second call, ${SEND_4}` },
  { kind: "no_call", stage: "Before the sale", tab: "3. No call booked", label: "3. No call booked", when: "Send this after the first call when no second call was booked." },
  { kind: "sale_accepted", stage: "After the sale", tab: "4A. Accepted", label: "4A. After the sale, accepted", when: "Send this on the day of the sale when the insurer has accepted straight away. It tells the client when their cover starts." },
  { kind: "sale_referred", stage: "After the sale", tab: "4B. Referred", label: "4B. After the sale, referred", when: "Send this on the day of the sale when the insurer has referred it. It tells the client their cover isn't in place yet.", next: "When the insurer decides, send 5A, 5B, 5C or 5D." },
  { kind: "metlife", stage: "After the sale", tab: "M. MetLife", label: "M. MetLife, after the sale", when: "Send this on the day of the sale for a MetLife accident plan. If they also took a life policy, send 4A or 4B for that." },
  { kind: "decision_accepted", stage: "When the insurer decides", tab: "5A. Accepted", label: "5A. Insurer decided, accepted", when: "Send this when a referred application is accepted at the price applied for." },
  { kind: "decision_new_price", stage: "When the insurer decides", tab: "5B. New price", label: "5B. Insurer decided, new price", when: "Send this when a referred application comes back at a new price or with changes. On the call, check the new terms still suit them and are affordable, and record that on the file.", ringFirst: true },
  { kind: "decision_declined", stage: "When the insurer decides", tab: "5C. Declined", label: "5C. Insurer decided, declined", when: "Send this when a referred application is declined outright.", ringFirst: true },
  { kind: "decision_postponed", stage: "When the insurer decides", tab: "5D. Postponed", label: "5D. Insurer decided, postponed", when: "Send this when the insurer has postponed its decision. Customer Services chase it when the time is up.", ringFirst: true },
];
export const isKind = (v: unknown): v is Kind => EMAILS.some((e) => e.kind === v);
export const emailLabel = (k: Kind) => EMAILS.find((e) => e.kind === k)!.label;
export const stageOf = (k: Kind) => EMAILS.find((e) => e.kind === k)!.stage;
/** M is only for MetLife, and 4A to 5D only for everything else. Emails 1 to 3 go to every client. */
export function kindFits(k: Kind, products: Product[]): boolean {
  if (products.length === 0 || stageOf(k) === "Before the sale") return true;
  return k === "metlife" ? products.includes("metlife") : products.some((p) => p !== "metlife");
}
/** The emails that say what the client told the seller it was about. */
export const usesReason = (k: Kind) => ["two_calls", "sale_accepted", "sale_referred", "metlife", "decision_accepted"].includes(k);

interface Reason { text: string; for: Product[] | "any"; jointOnly?: true; childrensCiOnly?: true; email2Only?: true }
const LIFE: Product[] = ["term", "fib"];
const REASONS: { group: string; note?: string; reasons: Reason[] }[] = [
  { group: "Family", note: "Only pick a family reason if the fact find shows dependants.", reasons: [
    { text: "making sure your family would be looked after financially if you passed away", for: LIFE },
    { text: "making sure your partner and children could stay in your home if you passed away", for: LIFE },
    { text: "making sure your children would be provided for while they depend on you, if you passed away", for: LIFE },
  ] },
  // Family income benefit pays a monthly income, so it can't pay off a mortgage.
  { group: "Mortgage", reasons: [
    { text: "making sure your mortgage could be paid off in full if you passed away", for: ["term"] },
    { text: "making sure part of your mortgage could be paid off if you passed away", for: ["term"] },
    { text: "making sure your mortgage could be paid off if either of you passed away", for: ["term"], jointOnly: true },
  ] },
  { group: "Serious illness", reasons: [
    { text: "having a lump sum if you were diagnosed with one of the serious illnesses the policy covers", for: ["ci"] },
    { text: "having a lump sum if one of your children was diagnosed with one of the serious illnesses the policy covers", for: ["ci"], childrensCiOnly: true },
  ] },
  { group: "Income", reasons: [
    { text: "keeping money coming in if illness or injury stopped you working", for: ["ip"] },
    { text: "keeping your mortgage payments covered if illness or injury stopped you working", for: ["ip"] },
  ] },
  // Inheritance tax and leaving a legacy aren't here on purpose: they aren't permitted.
  { group: "Funeral costs", note: "Funeral costs is for single life whole of life, up to £15,000.", reasons: [
    { text: "helping to cover your funeral costs", for: ["wol"] },
  ] },
  { group: "Existing cover", reasons: [
    { text: "checking whether the cover you already have still fits your needs", for: "any", email2Only: true },
  ] },
];
/** Email M's own list. Kept apart so an accident plan is never described as doing a life policy's job. */
const METLIFE_REASONS = [
  "having cover if an accident left you injured",
  "having cover if one of your children was injured in an accident",
];

/** The reasons that fit this email and what the client is taking out, by group. */
export function reasonGroups(kind: Kind, cover: Cover): { group: string; note?: string; reasons: string[] }[] {
  if (kind === "metlife") return [{ group: "MetLife", reasons: METLIFE_REASONS }];
  return REASONS.map((g) => ({
    group: g.group, note: g.note,
    reasons: g.reasons.filter((r) => (r.for === "any" || r.for.some((p) => cover.products.includes(p)))
      && (!r.jointOnly || cover.joint) && (!r.childrensCiOnly || cover.childrensCi) && (!r.email2Only || kind === "two_calls")).map((r) => r.text),
  })).filter((g) => g.reasons.length > 0);
}
/** One reason, or two at most, and only from the list. */
export function allowedReasons(kind: Kind, cover: Cover, picked: string[]): string[] {
  const list = reasonGroups(kind, cover).flatMap((g) => g.reasons);
  return Array.from(new Set(picked)).filter((r) => list.includes(r)).slice(0, 2);
}

/** How long an insurer has postponed for (5D), in months. */
export const POSTPONED_FOR: Record<string, number> = { "3 months": 3, "6 months": 6, "12 months": 12, "18 months": 18, "2 years": 24 };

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
