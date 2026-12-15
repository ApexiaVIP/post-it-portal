// Shape of the manual data captured by the portal.
// Data is stored per-date so admins can back-fill past days.

// Jack removed from POST IT 13 Aug 2026 (Poz): moved to Xstaff in June,
// stays on the RECI boards / Business Tracker for his completed business.
// Josh removed 19 Nov 2026 (Poz): left TopQuote, no numbers or sales on file.
export const ADVISERS = ["Tan", "Hayder", "Gurdaht", "Atikur", "Ben"] as const;
export type Adviser = (typeof ADVISERS)[number];

export const ADVISER_FIELDS = [
  { key: "UCF",        label: "UCF",         col: "C" },
  { key: "CF",         label: "CF",          col: "D" },
  { key: "ORPHANS",    label: "ORPHANS L&G", col: "E" },
  { key: "TQ_Comp",    label: "TQ Comp",     col: "F" },
  { key: "Fact_Find",  label: "Fact Find",   col: "K" },
  { key: "Quotes",     label: "Quotes",      col: "M" },
  { key: "Closes",     label: "Closes",      col: "O" },
  { key: "Declines",   label: "Declines",    col: "Q" },
  { key: "Postpones",  label: "Postpones",   col: "R" },
  { key: "Acc",        label: "Acc",         col: "S" },
  { key: "Ref",        label: "Ref",         col: "T" },
] as const;
export type AdviserFieldKey = (typeof ADVISER_FIELDS)[number]["key"];

export const RIC_FIELDS = [
  { key: "TQ_Card_Life",      label: "TQ Card (Life)",  cell: "C22" },
  { key: "TQ_DD_Life",        label: "TQ DD (Life)",    cell: "E22" },
  { key: "Conf_Checks",       label: "Conf Checks",     cell: "G22" },
  { key: "Passed",            label: "Passed",          cell: "J22" },
  { key: "Resold",            label: "Resold",          cell: "K22" },
  { key: "Go_Live_Call",      label: "Go Live – Call",      cell: "B24" },
  { key: "Go_Live_CYD",       label: "Go Live – CYD",       cell: "C24" },
  { key: "Go_Live_Trust_Out", label: "Go Live – Trust Out", cell: "D24" },
  { key: "Go_Live_Trust_In",  label: "Go Live – Trust In",  cell: "E24" },
] as const;
export type RicFieldKey = (typeof RIC_FIELDS)[number]["key"];

/**
 * Deals a seller booked on a day: UCF + CF, and nothing else on the POST IT
 * (Tan, 15 Dec 2026). Quotes and Closes aren't necessarily deals.
 */
export function bookedDeals(f: Partial<Record<AdviserFieldKey, number>> | null | undefined): number {
  return (Number(f?.UCF ?? 0) || 0) + (Number(f?.CF ?? 0) || 0);
}

export interface ManualData {
  daily: Record<Adviser, Record<AdviserFieldKey, number>>;
  ric: Record<RicFieldKey, number>;
  ricComments: string;
  updatedAt: string;
  updatedBy: string;
}

export function emptyManualData(): ManualData {
  const daily = Object.fromEntries(
    ADVISERS.map((a) => [
      a,
      Object.fromEntries(ADVISER_FIELDS.map((f) => [f.key, 0])),
    ]),
  ) as ManualData["daily"];
  const ric = Object.fromEntries(RIC_FIELDS.map((f) => [f.key, 0])) as ManualData["ric"];
  return {
    daily,
    ric,
    ricComments: "",
    updatedAt: new Date(0).toISOString(),
    updatedBy: "",
  };
}

// ---- date helpers ----

/** KV key for a specific London date (ISO "YYYY-MM-DD"). */
export function kvKeyForDate(isoDate: string): string {
  return `post-it:manual:v2:${isoDate}`;
}

/** Today in Europe/London as "YYYY-MM-DD". */
export function londonDateIso(d: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  });
  return fmt.format(d);
}

/**
 * ISO 8601 week number (1-53) for the given moment in London time. Week 1
 * is the week containing the first Thursday of the calendar year. Matches
 * the convention used in the deals table and the Deal Tracker rollups.
 */
export function isoWeekNumber(d: Date = new Date()): number {
  const [y, m, day] = londonDateIso(d).split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, day));
  const dayNum = (utc.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  utc.setUTCDate(utc.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(utc.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  return 1 + Math.round((utc.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000));
}

/** Monday of the week containing the given London date. */
export function londonMondayOf(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();               // 0=Sun ... 6=Sat
  const daysFromMonday = (dow + 6) % 7;     // 0 if Monday
  dt.setUTCDate(dt.getUTCDate() - daysFromMonday);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** All dates from Monday-of-week through the given date inclusive. */
export function datesInWeekUpTo(isoDate: string): string[] {
  const monday = londonMondayOf(isoDate);
  const out: string[] = [];
  let cur = monday;
  while (cur <= isoDate) {
    out.push(cur);
    const [y, m, d] = cur.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + 1);
    cur = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  }
  return out;
}
