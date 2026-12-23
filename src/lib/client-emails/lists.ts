/**
 * What the sellers pick from on the client emails: which email, the reason,
 * who the cover is for, and the next call. All of it is James Evans's
 * approved list (23 Dec 2026). Only text from these lists can reach a client,
 * so change them here and nowhere else.
 */
export type Kind = "one_call" | "two_calls" | "no_call" | "post_sale";

export const EMAILS: { kind: Kind; label: string; when: string; next?: string }[] = [
  { kind: "one_call", label: "1. One call", when: "Send this after the first call when the sale was done on that call.", next: "Then send email 4, Post-sale." },
  { kind: "two_calls", label: "2. Two calls", when: "Send this after the first call when a second call has been booked.", next: "After the second call, send email 4, Post-sale." },
  { kind: "no_call", label: "3. No call booked", when: "Send this after the first call when no second call was booked." },
  { kind: "post_sale", label: "4. Post-sale", when: "Send this on the day of the sale, after email 1 or email 2." },
];
export const isKind = (v: unknown): v is Kind => EMAILS.some((e) => e.kind === v);
export const emailLabel = (k: Kind) => EMAILS.find((e) => e.kind === k)!.label;

const REVIEW_EXISTING = "checking whether the cover you already have still fits your needs";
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
  { group: "Later life (HOL)", reasons: [
    "helping to cover your funeral costs",
    "leaving money to help with an inheritance tax bill",
    "leaving something behind for the people you love",
  ] },
  { group: "Existing cover", reasons: [REVIEW_EXISTING] },
];

/**
 * The post-sale email says "today you put that in place", which checking
 * existing cover can't follow, so that one is left off it.
 */
export function reasonGroups(kind: Kind) {
  return kind === "post_sale" ? REASONS.filter((g) => !g.reasons.includes(REVIEW_EXISTING)) : REASONS;
}
/** One reason, or two at most, and only from the list. */
export function allowedReasons(kind: Kind, picked: string[]): string[] {
  const list = reasonGroups(kind).flatMap((g) => g.reasons);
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
