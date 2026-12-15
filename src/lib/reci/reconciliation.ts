/**
 * Sales Booked Reconciliation (Poz, 10 Dec 2026).
 *
 * For each seller and day it puts side by side:
 *   - Booked: the sales reported to Guy as booked. The POST IT UCF + CF
 *     for that day unless Tan or Hayder type a figure in.
 *   - Came through: sales (one per client) that reached Poz that day, i.e.
 *     a RECI deal record created that day in London, whether the seller
 *     dropped the recording or Poz entered it.
 *   - Deals: the Business Tracker's deal count for those sales (extra apps
 *     at 0, cancelled and clawback left out), so the two sets of figures
 *     can be followed through.
 *   - Not coming through: booked sales Tan notes won't come through.
 *   - Waiting: booked sales still to come through, carried forward day to
 *     day from the start date, so a roll-over shows until it arrives.
 *
 * It reads the existing figures and never changes them.
 */
import { sql } from "@vercel/postgres";
import { loadBookedFor } from "@/lib/store";
import { ADVISERS as POSTIT_ADVISERS, londonDateIso } from "@/lib/schema";
import {
  type ReconDay, type ReconHistoryRow, type ReconLine, type ReconResult, type ReconSale,
  type ReconSellerWeek, type ReconTotals, type ReconWeek,
  addDays, addTotals, datesOfIsoWeek, emptyTotals, isoWeekOf, isValidIsoDate,
} from "./recon-shared";

/** First day of the running "waiting" balance (when Tan starts filling it in). */
export const RECON_START = isValidIsoDate(process.env.SALES_RECON_START)
  ? process.env.SALES_RECON_START
  : "2026-12-14";

/**
 * POST IT sellers who don't get a line every day (Poz, 11 Dec: take Atikur
 * off). They still show on a day they have a booked figure or a sale.
 */
const LEAVE_OUT = new Set(
  (process.env.SALES_RECON_LEAVE_OUT ?? "atikur").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
);

const DEAD = new Set(["cancelled", "clawback"]);

const STATUS_LABEL: Record<string, string> = {
  not_yet_submitted: "Not Yet Submitted",
  in_processing: "In Processing",
  on_risk_nyp: "On Risk NYP",
  paid: "Paid",
  cancelled: "Cancelled",
  clawback: "Clawback",
};

interface DealRow {
  adviser_id: number;
  client: string;
  policy_type: string | null;
  provider: string | null;
  no_of_deals: number;
  status: string;
  in_call_recordings: boolean | null;
  booked_date: string | null;
  came: string;
}

interface LineRow {
  day: string;
  adviser_id: number;
  booked: number | null;
  not_coming: number;
  note: string;
  updated_by: string;
  updated_at: string;
}

interface DayRow {
  day: string;
  done_by: string | null;
  done_at: string | null;
  note: string;
}

/** Before migration 0039 is run the reconciliation tables don't exist: read them as empty. */
async function orEmpty<T>(q: Promise<{ rows: T[] }>): Promise<{ rows: T[] }> {
  try {
    return await q;
  } catch (e) {
    if ((e as { code?: string })?.code === "42P01") return { rows: [] };
    throw e;
  }
}

function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

function saleKey(adviserId: number, client: string): string {
  return `${adviserId}|${(client ?? "").trim().toLowerCase()}`;
}

/**
 * Build the reconciliation for a set of ISO weeks of one ISO year, or for
 * a single day. Day sheets come back for a single day or a single week.
 */
export async function buildReconciliation(opts: {
  year: number;
  weeks: number[];
  day?: string | null;
  canEdit: boolean;
}): Promise<ReconResult> {
  const today = londonDateIso();
  const day = opts.day && isValidIsoDate(opts.day) ? opts.day : null;
  const year = day ? isoWeekOf(day).year : opts.year;
  const weeks = day ? [isoWeekOf(day).week] : opts.weeks;

  const scopeDays = day ? [day] : weeks.flatMap((w) => datesOfIsoWeek(year, w));
  const withSheets = Boolean(day) || weeks.length === 1;
  const empty: ReconResult = {
    year, weeks, day, today, start: RECON_START, days: [], weekSummaries: [], sellerTotals: [],
    total: { ...emptyTotals(), waiting_end: null, tracker_deals: 0 }, history: [], canEdit: opts.canEdit,
  };
  if (scopeDays.length === 0) return empty;

  const firstScope = scopeDays[0];
  const lastScope = scopeDays[scopeDays.length - 1];
  // Work out every day from the earlier of the start date and the scope,
  // up to today, so the waiting balance carries in correctly.
  const calcFrom = firstScope < RECON_START ? firstScope : RECON_START;
  const calcTo = lastScope < today ? lastScope : today;
  const calcDays = calcFrom <= calcTo ? dayRange(calcFrom, calcTo) : [];

  const [advisersR, dealsR, linesR, daysR, trackerR, postitBooked] = await Promise.all([
    sql<{ id: number; name: string; active: boolean; sort_order: number }>`
      SELECT id, name, active, sort_order FROM advisers ORDER BY sort_order, name`,
    calcDays.length
      ? sql<DealRow>`
          SELECT * FROM (
            SELECT d.id, d.created_at, d.adviser_id, d.client, d.policy_type, d.provider,
                   COALESCE(d.no_of_deals, 0)::int AS no_of_deals, d.status, d.in_call_recordings,
                   d.booked_date::text AS booked_date,
                   -- A sale in the Call recordings column hasn't come through
                   -- yet (Poz, 11 Dec). One that was in it comes through on the
                   -- day Poz moved it out; any other sale on the day it was made.
                   ((COALESCE(
                      CASE WHEN d.notes ILIKE 'Created from % call recording%'
                             OR EXISTS (SELECT 1 FROM deal_history h0
                                         WHERE h0.deal_id = d.id AND h0.note = 'moved to Call recordings')
                        THEN (SELECT MIN(h.changed_at) FROM deal_history h
                               WHERE h.deal_id = d.id
                                 AND h.changed_at >= COALESCE(
                                       (SELECT MAX(h2.changed_at) FROM deal_history h2
                                         WHERE h2.deal_id = d.id AND h2.note = 'moved to Call recordings'),
                                       d.created_at)
                                 AND (h.note = 'moved from Call recordings to Not Yet Submitted'
                                      OR (h.old_status IS NOT NULL AND h.old_status IS DISTINCT FROM h.new_status)))
                      END,
                      d.created_at)) AT TIME ZONE 'Europe/London')::date::text AS came
            FROM deals d
            WHERE NOT (d.status = 'not_yet_submitted' AND d.in_call_recordings)
              AND (d.created_at AT TIME ZONE 'Europe/London')::date <= ${calcTo}::date
          ) x
          WHERE x.came BETWEEN ${calcFrom} AND ${calcTo}
          ORDER BY x.created_at, x.id`
      : Promise.resolve({ rows: [] as DealRow[] }),
    calcDays.length
      ? orEmpty(sql<LineRow>`
          SELECT day::text AS day, adviser_id, booked, not_coming, note, updated_by, updated_at::text AS updated_at
          FROM sales_recon_lines WHERE day BETWEEN ${calcFrom}::date AND ${calcTo}::date`)
      : Promise.resolve({ rows: [] as LineRow[] }),
    orEmpty(sql<DayRow>`
      SELECT day::text AS day, done_by, done_at::text AS done_at, note
      FROM sales_recon_days WHERE day BETWEEN ${firstScope}::date AND ${lastScope}::date`),
    sql<{ adviser_id: number; week: number; deals: number }>`
      SELECT adviser_id, week, COALESCE(SUM(no_of_deals), 0)::int AS deals
      FROM deals
      WHERE year = ${year} AND week = ANY(${`{${weeks.map((w) => Math.trunc(w)).join(",")}}`}::int[])
        AND status NOT IN ('cancelled', 'clawback')
        AND NOT (status = 'not_yet_submitted' AND in_call_recordings)
      GROUP BY adviser_id, week`,
    calcDays.length ? loadBookedFor(calcDays) : Promise.resolve({} as Record<string, Record<string, number> | null>),
  ]);

  const advisers = advisersR.rows;
  const nameById = new Map(advisers.map((a) => [a.id, a.name]));
  const postitName = (adviserName: string): string | null =>
    POSTIT_ADVISERS.find((p) => p.toLowerCase() === adviserName.toLowerCase()) ?? null;

  // Deals grouped by the day they came through, then by sale (client).
  const salesByDay = new Map<string, Map<string, { adviser_id: number; rows: DealRow[] }>>();
  for (const r of dealsR.rows) {
    const m = salesByDay.get(r.came) ?? new Map();
    const k = saleKey(r.adviser_id, r.client);
    const s = m.get(k) ?? { adviser_id: r.adviser_id, rows: [] };
    s.rows.push(r);
    m.set(k, s);
    salesByDay.set(r.came, m);
  }
  const lineByKey = new Map(linesR.rows.map((l) => [`${l.day}|${l.adviser_id}`, l]));
  const dayRowByDay = new Map(daysR.rows.map((d) => [d.day, d]));
  const trackerByKey = new Map(trackerR.rows.map((t) => [`${t.adviser_id}|${t.week}`, Number(t.deals) || 0]));

  // Who gets a line: the POST IT sellers always (bar LEAVE_OUT), anyone
  // else on a day they have something.
  const postitIds = advisers
    .filter((a) => postitName(a.name) && !LEAVE_OUT.has(a.name.toLowerCase()))
    .map((a) => a.id);
  const leftOut = advisers
    .filter((a) => postitName(a.name) && LEAVE_OUT.has(a.name.toLowerCase()))
    .map((a) => ({ id: a.id, pName: postitName(a.name)! }));

  const waiting = new Map<number, number>();     // running balance per adviser
  const lineAt = new Map<string, ReconLine>();   // `${day}|${adviser}` for every calc day
  const linesByDay = new Map<string, ReconLine[]>();

  for (const d of calcDays) {
    const sales = salesByDay.get(d) ?? new Map<string, { adviser_id: number; rows: DealRow[] }>();
    const ids = new Set<number>(postitIds);
    for (const a of leftOut) if ((postitBooked[d]?.[a.pName] ?? 0) > 0) ids.add(a.id);
    for (const s of sales.values()) ids.add(s.adviser_id);
    for (const l of linesR.rows) if (l.day === d) ids.add(l.adviser_id);
    for (const [id, bal] of waiting) if (bal !== 0) ids.add(id);

    for (const id of ids) {
      const name = nameById.get(id) ?? `Adviser ${id}`;
      const pName = postitName(name);
      const postitDay = postitBooked[d];
      const postit = pName ? (postitDay ? postitDay[pName] ?? 0 : 0) : null;
      const typed = lineByKey.get(`${d}|${id}`);
      const booked = typed?.booked ?? postit ?? 0;

      const mine = Array.from(sales.values()).filter((s) => s.adviser_id === id);
      const t: ReconTotals = emptyTotals();
      t.booked = booked;
      t.came = mine.length;
      t.not_coming = typed?.not_coming ?? 0;
      const saleList: ReconSale[] = mine.map((s) => {
        let deals = 0;
        for (const r of s.rows) {
          t.policies += 1;
          if (DEAD.has(r.status)) t.cancelled += 1;
          else {
            deals += r.no_of_deals;
            if (r.no_of_deals === 0) t.zero_extra += 1;
          }
        }
        t.deals += deals;
        const uniq = (xs: (string | null)[]) => Array.from(new Set(xs.filter(Boolean))).join(", ");
        const statuses = uniq(s.rows.map((r) =>
          r.status === "not_yet_submitted" && r.in_call_recordings ? "Call recordings" : STATUS_LABEL[r.status] ?? r.status));
        const booked_date = s.rows.map((r) => r.booked_date).filter(Boolean).sort()[0] ?? null;
        return {
          client: s.rows[0].client,
          policies: s.rows.length,
          deals,
          policy_types: uniq(s.rows.map((r) => r.policy_type)),
          providers: uniq(s.rows.map((r) => r.provider)),
          status: statuses,
          booked_date,
        };
      });

      let bf: number | null = null;
      let cf: number | null = null;
      if (d >= RECON_START) {
        bf = waiting.get(id) ?? 0;
        cf = bf + t.booked - t.came - t.not_coming;
        waiting.set(id, cf);
      }
      const line: ReconLine = {
        ...t,
        adviser_id: id,
        name,
        postit,
        booked_typed: typed?.booked ?? null,
        waiting_bf: bf,
        waiting_cf: cf,
        note: typed?.note ?? "",
        updated_by: typed?.updated_by ?? null,
        updated_at: typed?.updated_at ?? null,
        sales: saleList,
      };
      lineAt.set(`${d}|${id}`, line);
      const dayLines = linesByDay.get(d) ?? [];
      dayLines.push(line);
      linesByDay.set(d, dayLines);
    }
  }

  const order = new Map(advisers.map((a, i) => [a.id, i]));
  const linesFor = (d: string): ReconLine[] =>
    [...(linesByDay.get(d) ?? [])]
      .sort((a, b) => (order.get(a.adviser_id) ?? 99) - (order.get(b.adviser_id) ?? 99));

  const sumWaiting = (ls: ReconLine[], key: "waiting_bf" | "waiting_cf"): number | null =>
    ls.some((l) => l[key] !== null) ? ls.reduce((n, l) => n + (l[key] ?? 0), 0) : null;

  // Day sheets.
  const days: ReconDay[] = [];
  if (withSheets) {
    for (const d of scopeDays) {
      const lines = linesFor(d);
      const dr = dayRowByDay.get(d);
      const isWeekend = [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
      const busy = lines.some((l) => l.booked || l.came || l.note || l.not_coming);
      if (!day && isWeekend && !busy && !dr) continue;
      days.push({
        date: d,
        week: isoWeekOf(d).week,
        lines,
        total: {
          ...lines.reduce((acc, l) => addTotals(acc, l), emptyTotals()),
          waiting_bf: sumWaiting(lines, "waiting_bf"),
          waiting_cf: sumWaiting(lines, "waiting_cf"),
        },
        done_by: dr?.done_by ?? null,
        done_at: dr?.done_at ?? null,
        note: dr?.note ?? "",
        future: d > today,
      });
    }
  }

  // Week summaries, per seller.
  const sellerAcc = new Map<number, ReconSellerWeek>();
  const weekSummaries: ReconWeek[] = weeks.map((w) => {
    const wDays = datesOfIsoWeek(year, w).filter((d) => d <= calcTo && d >= calcFrom);
    const lastDay = wDays[wDays.length - 1] ?? null;
    const ids = new Set<number>();
    for (const d of wDays) for (const l of linesFor(d)) ids.add(l.adviser_id);
    for (const t of trackerR.rows) if (t.week === w) ids.add(t.adviser_id);
    const sellers: ReconSellerWeek[] = Array.from(ids)
      .sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
      .map((id) => {
        let t = emptyTotals();
        for (const d of wDays) {
          const l = lineAt.get(`${d}|${id}`);
          if (l) t = addTotals(t, l);
        }
        const end = lastDay ? lineAt.get(`${lastDay}|${id}`)?.waiting_cf ?? null : null;
        return {
          ...t,
          adviser_id: id,
          name: nameById.get(id) ?? `Adviser ${id}`,
          waiting_end: end,
          tracker_deals: trackerByKey.get(`${id}|${w}`) ?? 0,
        };
      })
      .filter((s) => s.booked || s.came || s.tracker_deals || s.not_coming || s.waiting_end);
    for (const s of sellers) {
      const acc = sellerAcc.get(s.adviser_id);
      sellerAcc.set(s.adviser_id, acc
        ? { ...acc, ...addTotals(acc, s), tracker_deals: acc.tracker_deals + s.tracker_deals, waiting_end: s.waiting_end ?? acc.waiting_end }
        : { ...s });
    }
    const dates = datesOfIsoWeek(year, w);
    return {
      week: w,
      from: dates[0],
      to: dates[6],
      sellers,
      total: {
        ...sellers.reduce((acc, s) => addTotals(acc, s), emptyTotals()),
        waiting_end: sellers.some((s) => s.waiting_end !== null)
          ? sellers.reduce((n, s) => n + (s.waiting_end ?? 0), 0) : null,
        tracker_deals: sellers.reduce((n, s) => n + s.tracker_deals, 0),
      },
    };
  });

  const sellerTotals = Array.from(sellerAcc.values())
    .sort((a, b) => (order.get(a.adviser_id) ?? 99) - (order.get(b.adviser_id) ?? 99));
  const lastWeekWithDays = [...weekSummaries].reverse().find((w) => w.total.waiting_end !== null);

  // Change history for the days shown on sheets.
  let history: ReconHistoryRow[] = [];
  if (withSheets) {
    const h = await orEmpty(sql<ReconHistoryRow>`
      SELECT h.day::text AS day, a.name AS adviser, h.field, h.old_value, h.new_value, h.changed_by,
             h.changed_at::text AS changed_at
      FROM sales_recon_history h LEFT JOIN advisers a ON a.id = h.adviser_id
      WHERE h.day BETWEEN ${firstScope}::date AND ${lastScope}::date
      ORDER BY h.changed_at DESC LIMIT 200`);
    history = h.rows;
  }

  return {
    ...empty,
    days,
    weekSummaries,
    sellerTotals,
    total: {
      ...weekSummaries.reduce((acc, w) => addTotals(acc, w.total), emptyTotals()),
      waiting_end: lastWeekWithDays?.total.waiting_end ?? null,
      tracker_deals: weekSummaries.reduce((n, w) => n + w.total.tracker_deals, 0),
    },
    history,
  };
}

// ---- saving ----

function cleanCount(v: unknown): number | null {
  if (v === null || v === "" || v === undefined) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error("Use a whole number from 0 to 99.");
  return n;
}

function cleanNote(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length > 1000) throw new Error("Keep the note under 1,000 characters.");
  return s;
}

export function checkEditableDay(d: unknown): string {
  if (typeof d !== "string" || !isValidIsoDate(d)) throw new Error("That isn't a valid day.");
  if (d > londonDateIso()) throw new Error("You can't fill in a day that hasn't happened yet.");
  if (d < "2026-01-01") throw new Error("That day is too far back.");
  return d;
}

async function logChange(day: string, adviserId: number | null, field: string, oldV: unknown, newV: unknown, by: string) {
  const o = oldV === null || oldV === undefined ? null : String(oldV);
  const n = newV === null || newV === undefined ? null : String(newV);
  if (o === n) return;
  await sql`
    INSERT INTO sales_recon_history (day, adviser_id, field, old_value, new_value, changed_by)
    VALUES (${day}::date, ${adviserId}, ${field}, ${o}, ${n}, ${by})`;
}

/** Save one seller's line for a day. Fields left out keep their value. */
export async function saveLine(input: {
  day: unknown; adviser_id: unknown; booked?: unknown; not_coming?: unknown; note?: unknown;
}, by: string): Promise<void> {
  const day = checkEditableDay(input.day);
  const adviserId = Number(input.adviser_id);
  if (!Number.isInteger(adviserId)) throw new Error("Pick a seller.");
  const a = await sql`SELECT 1 FROM advisers WHERE id = ${adviserId}`;
  if (!a.rowCount) throw new Error("Pick a seller.");

  const cur = (await sql<LineRow>`
    SELECT day::text AS day, adviser_id, booked, not_coming, note, updated_by, updated_at::text AS updated_at
    FROM sales_recon_lines WHERE day = ${day}::date AND adviser_id = ${adviserId}`).rows[0];
  const booked = "booked" in input ? cleanCount(input.booked) : cur?.booked ?? null;
  const notComing = "not_coming" in input ? cleanCount(input.not_coming) ?? 0 : cur?.not_coming ?? 0;
  const note = "note" in input ? cleanNote(input.note) : cur?.note ?? "";

  await sql`
    INSERT INTO sales_recon_lines (day, adviser_id, booked, not_coming, note, updated_at, updated_by)
    VALUES (${day}::date, ${adviserId}, ${booked}, ${notComing}, ${note}, now(), ${by})
    ON CONFLICT (day, adviser_id) DO UPDATE
      SET booked = EXCLUDED.booked, not_coming = EXCLUDED.not_coming, note = EXCLUDED.note,
          updated_at = now(), updated_by = EXCLUDED.updated_by`;
  await logChange(day, adviserId, "booked", cur?.booked ?? null, booked, by);
  await logChange(day, adviserId, "not_coming", cur?.not_coming ?? 0, notComing, by);
  await logChange(day, adviserId, "note", cur?.note ?? "", note, by);
}

/** Mark a day complete (or not) and/or set its note. */
export async function saveDay(input: { day: unknown; done?: unknown; note?: unknown }, by: string): Promise<void> {
  const day = checkEditableDay(input.day);
  const cur = (await sql<DayRow>`
    SELECT day::text AS day, done_by, done_at::text AS done_at, note
    FROM sales_recon_days WHERE day = ${day}::date`).rows[0];
  const note = "note" in input ? cleanNote(input.note) : cur?.note ?? "";
  const wasDone = Boolean(cur?.done_by);
  const done = "done" in input ? Boolean(input.done) : wasDone;
  const doneBy = done ? (wasDone ? cur!.done_by : by) : null;

  await sql`
    INSERT INTO sales_recon_days (day, done_by, done_at, note, updated_at, updated_by)
    VALUES (${day}::date, ${doneBy}, ${done ? (wasDone ? cur!.done_at : new Date().toISOString()) : null}, ${note}, now(), ${by})
    ON CONFLICT (day) DO UPDATE
      SET done_by = EXCLUDED.done_by, done_at = EXCLUDED.done_at, note = EXCLUDED.note,
          updated_at = now(), updated_by = EXCLUDED.updated_by`;
  await logChange(day, null, "done", wasDone ? "yes" : "no", done ? "yes" : "no", by);
  await logChange(day, null, "day_note", cur?.note ?? "", note, by);
}
