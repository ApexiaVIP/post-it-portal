"use client";

/**
 * Sales Booked Reconciliation (Poz, 10 Dec 2026). Bridges the sales
 * reported to Guy as booked and the deals confirmed on the Business
 * Tracker. Tan fills it in each day (Hayder can too), Guy views it, admins
 * print it. History by day, week, weeks, month, quarter and year, on the
 * same ISO week numbers as the Business Tracker.
 */
import { useEffect, useMemo, useState } from "react";
import { PrintButton, PrintHeader } from "@/components/print";
import { ReconExplainer, ReconReport, useRecon } from "@/components/sales-recon";
import {
  addDays, formatWeeks, isoWeekOf, niceDate, weeksForMonth, weeksForQuarters, weeksInIsoYear,
} from "@/lib/reci/recon-shared";

type Kind = "day" | "week" | "range" | "month" | "quarter" | "year";

const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

function londonToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

export default function SalesReconciliationPage() {
  const today = useMemo(() => londonToday(), []);
  const now = useMemo(() => isoWeekOf(today), [today]);
  const [kind, setKind] = useState<Kind>("day");
  const [day, setDay] = useState(today);
  const [year, setYear] = useState(now.year);
  const [week, setWeek] = useState(now.week);
  const [from, setFrom] = useState(Math.max(1, now.week - 4));
  const [to, setTo] = useState(now.week);
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [quarters, setQuarters] = useState<Set<number>>(() => new Set([Math.min(4, Math.ceil(now.week / 13))]));

  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = "@media print { @page { size: A4 landscape; margin: 8mm; } }";
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, []);

  const weeks = useMemo(() => {
    const max = weeksInIsoYear(year);
    if (kind === "week") return [Math.min(week, max)];
    if (kind === "range") {
      const lo = Math.min(from, to), hi = Math.min(max, Math.max(from, to));
      return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    }
    if (kind === "month") return weeksForMonth(year, month);
    if (kind === "quarter") return weeksForQuarters(year, Array.from(quarters));
    if (kind === "year") {
      const last = year === now.year ? now.week : max;
      return Array.from({ length: last }, (_, i) => i + 1);
    }
    return [];
  }, [kind, year, week, from, to, month, quarters, now]);

  const query = kind === "day" ? `day=${day}` : weeks.length ? `year=${year}&weeks=${formatWeeks(weeks)}` : null;
  const { data, err, loading, reload } = useRecon(query);

  const label = kind === "day" ? niceDate(day)
    : kind === "week" ? `Week ${week} ${year}`
    : kind === "range" ? `Weeks ${Math.min(from, to)}-${Math.max(from, to)} ${year}`
    : kind === "month" ? `${MONTHS[month - 1]} ${year} (weeks ${formatWeeks(weeks)})`
    : kind === "quarter" ? `${Array.from(quarters).sort().map((q) => `Q${q}`).join(" + ")} ${year}`
    : `${year} year to date`;

  const num = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number(v) || lo));
  const btn = (on: boolean) => `px-2.5 py-1 ${on ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`;
  const inp = "rounded border border-slate-300 px-2 py-1 text-right";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="no-print border-b bg-white">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-lg font-semibold">Sales Booked Reconciliation</h1>
            <span className="text-sm text-slate-500">{label}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white text-xs">
              {(["day", "week", "range", "month", "quarter", "year"] as Kind[]).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={btn(kind === k)}>
                  {k === "range" ? "Weeks" : k[0].toUpperCase() + k.slice(1)}
                </button>
              ))}
            </div>
            {kind === "day" ? (
              <span className="inline-flex items-center gap-1">
                <button type="button" onClick={() => setDay(addDays(day, -1))} className="rounded border border-slate-300 bg-white px-2 py-1" aria-label="Previous day">‹</button>
                <input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1" />
                <button type="button" onClick={() => setDay(addDays(day, 1))} disabled={day >= today}
                  className="rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-30" aria-label="Next day">›</button>
                {day !== today && <button type="button" onClick={() => setDay(today)} className="text-xs underline text-slate-500">Today</button>}
              </span>
            ) : (
              <label className="flex items-center gap-1">
                <span className="text-slate-600">Year</span>
                <input type="number" value={year} onChange={(e) => setYear(num(e.target.value, 2025, 2100))} className={`${inp} w-20`} />
              </label>
            )}
            {kind === "week" && (
              <label className="flex items-center gap-1">
                <span className="text-slate-600">Wk</span>
                <input type="number" min={1} max={53} value={week} onChange={(e) => setWeek(num(e.target.value, 1, 53))} className={`${inp} w-16`} />
              </label>
            )}
            {kind === "range" && (
              <span className="inline-flex items-center gap-1">
                <span className="text-slate-600">Wk</span>
                <input type="number" min={1} max={53} value={from} onChange={(e) => setFrom(num(e.target.value, 1, 53))} className={`${inp} w-16`} />
                <span className="text-slate-600">to</span>
                <input type="number" min={1} max={53} value={to} onChange={(e) => setTo(num(e.target.value, 1, 53))} className={`${inp} w-16`} />
              </span>
            )}
            {kind === "month" && (
              <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded border border-slate-300 px-2 py-1">
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            )}
            {kind === "quarter" && (
              <div className="inline-flex overflow-hidden rounded border border-slate-300 bg-white text-xs">
                {[1, 2, 3, 4].map((q) => (
                  <button key={q} type="button" className={btn(quarters.has(q))}
                    onClick={() => setQuarters((prev) => {
                      const next = new Set(prev);
                      if (next.has(q)) { if (next.size > 1) next.delete(q); } else next.add(q);
                      return next;
                    })}>Q{q}</button>
                ))}
              </div>
            )}
            <a href="/reci/tracker" className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100">Business Tracker</a>
            <PrintButton />
          </div>
        </div>
        {(loading || err) && (
          <div className="mx-auto max-w-[1500px] px-4 pb-2 text-xs">
            {err ? <span className="text-red-600">{err}</span> : <span className="text-slate-500">Loading…</span>}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1500px] space-y-4 px-4 py-4">
        <PrintHeader title="Sales Booked Reconciliation" subtitle={label} />
        {data && <ReconExplainer start={data.start} />}
        {data && !data.canEdit && <p className="no-print text-xs text-slate-500">View only.</p>}
        {data ? <ReconReport data={data} onSaved={reload} /> : !err && (
          <div className="rounded-lg border bg-white p-6 text-sm text-slate-500">Loading…</div>
        )}
      </main>
    </div>
  );
}
