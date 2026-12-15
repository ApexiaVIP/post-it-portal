/**
 * Sales Booked Reconciliation (Poz, 10 Dec 2026): types and date helpers
 * shared by the API and the pages. No server imports here.
 *
 * Weeks are ISO 8601 weeks, the same as the Business Tracker. A month is
 * the weeks whose Monday falls in it (week 1 counts as January even when
 * its Monday is in late December). Quarters are the tracker's straight
 * 13-week bins: 1-13, 14-26, 27-39, 40-53.
 */

export interface ReconTotals {
  booked: number;      // sales reported to Guy as booked
  came: number;        // sales that came through for confirmation
  policies: number;    // policy records behind those sales
  deals: number;       // deal count, extra apps at 0, cancelled left out
  zero_extra: number;  // live policies counted as 0 deals
  cancelled: number;   // policies since cancelled or clawed back
  not_coming: number;  // booked sales noted as not coming through
}

export interface ReconSale {
  client: string;
  policies: number;
  deals: number;
  policy_types: string;
  providers: string;
  status: string;
  booked_date: string | null;
}

export interface ReconLine extends ReconTotals {
  adviser_id: number;
  name: string;
  postit: number | null;          // POST IT UCF + CF, null when not on POST IT
  booked_typed: number | null;    // typed figure, overrides POST IT
  waiting_bf: number | null;      // null before the running balance starts
  waiting_cf: number | null;
  note: string;
  updated_by: string | null;
  updated_at: string | null;
  sales: ReconSale[];
}

export interface ReconDay {
  date: string;
  week: number;
  lines: ReconLine[];
  total: ReconTotals & { waiting_bf: number | null; waiting_cf: number | null };
  done_by: string | null;
  done_at: string | null;
  note: string;
  future: boolean;
}

export interface ReconSellerWeek extends ReconTotals {
  adviser_id: number;
  name: string;
  waiting_end: number | null;
  tracker_deals: number;          // the Business Tracker's deal count for the week
}

export interface ReconWeek {
  week: number;
  from: string;
  to: string;
  sellers: ReconSellerWeek[];
  total: ReconTotals & { waiting_end: number | null; tracker_deals: number };
}

export interface ReconHistoryRow {
  day: string;
  adviser: string | null;
  field: string;
  old_value: string | null;
  new_value: string | null;
  changed_by: string;
  changed_at: string;
}

export interface ReconResult {
  year: number;
  weeks: number[];
  day: string | null;
  today: string;
  start: string;                  // first day of the running "waiting" balance
  days: ReconDay[];               // day sheets (day and single-week views)
  weekSummaries: ReconWeek[];
  sellerTotals: ReconSellerWeek[];
  total: ReconTotals & { waiting_end: number | null; tracker_deals: number };
  history: ReconHistoryRow[];
  canEdit: boolean;
}

export function emptyTotals(): ReconTotals {
  return { booked: 0, came: 0, policies: 0, deals: 0, zero_extra: 0, cancelled: 0, not_coming: 0 };
}

export function addTotals(a: ReconTotals, b: ReconTotals): ReconTotals {
  return {
    booked: a.booked + b.booked,
    came: a.came + b.came,
    policies: a.policies + b.policies,
    deals: a.deals + b.deals,
    zero_extra: a.zero_extra + b.zero_extra,
    cancelled: a.cancelled + b.cancelled,
    not_coming: a.not_coming + b.not_coming,
  };
}

// ---- dates ----

const DAY_MS = 86400000;

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return isoDate(new Date(d.getTime() + n * DAY_MS));
}

export function isValidIsoDate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && isoDate(d) === s;
}

/** Monday (UTC midnight) of ISO week `week` of ISO year `year`. */
export function isoWeekMonday(year: number, week: number): Date {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Mon = new Date(jan4.getTime() - (jan4Day - 1) * DAY_MS);
  return new Date(week1Mon.getTime() + (week - 1) * 7 * DAY_MS);
}

/** ISO week-year and week of a calendar date. */
export function isoWeekOf(iso: string): { year: number; week: number } {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  const thu = new Date(d.getTime() + (4 - day) * DAY_MS);
  const year = thu.getUTCFullYear();
  const week = 1 + Math.floor((thu.getTime() - isoWeekMonday(year, 1).getTime()) / (7 * DAY_MS));
  return { year, week };
}

export function weeksInIsoYear(year: number): number {
  return isoWeekOf(`${year}-12-28`).week;
}

/** Monday to Sunday of an ISO week. */
export function datesOfIsoWeek(year: number, week: number): string[] {
  const mon = isoDate(isoWeekMonday(year, week));
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

export function quarterOfWeek(week: number): number {
  if (week <= 13) return 1;
  if (week <= 26) return 2;
  if (week <= 39) return 3;
  return 4;
}

export function weeksForQuarters(year: number, quarters: number[]): number[] {
  const max = weeksInIsoYear(year);
  const out: number[] = [];
  for (let w = 1; w <= max; w++) if (quarters.includes(quarterOfWeek(w))) out.push(w);
  return out;
}

export function weeksForMonth(year: number, month: number): number[] {
  const max = weeksInIsoYear(year);
  const out: number[] = [];
  for (let w = 1; w <= max; w++) {
    const m = w === 1 ? 1 : isoWeekMonday(year, w).getUTCMonth() + 1;
    if (m === month) out.push(w);
  }
  return out;
}

/** "50" or "1-13,40-53" into a sorted list of weeks. */
export function parseWeeks(raw: string | null, year: number): number[] {
  const max = weeksInIsoYear(year);
  const set = new Set<number>();
  for (const part of (raw ?? "").split(",")) {
    const m = part.trim().match(/^(\d{1,2})(?:-(\d{1,2}))?$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let w = Math.max(1, Math.min(a, b)); w <= Math.min(max, Math.max(a, b)); w++) set.add(w);
  }
  return Array.from(set).sort((x, y) => x - y);
}

/** Compact "1-13,40-53" form of a week list, for query strings. */
export function formatWeeks(weeks: number[]): string {
  const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(",");
}

export function weekdayShort(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
}

export function niceDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
}

export const RECON_FIELD_LABELS: Record<string, string> = {
  booked: "Booked",
  not_coming: "Not coming through",
  note: "Note",
  day_note: "Day note",
  done: "Day complete",
};
