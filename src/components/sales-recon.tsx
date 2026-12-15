"use client";

/**
 * Sales Booked Reconciliation (Poz, 10 Dec 2026): the day sheets, the week
 * summaries and the section the Business Tracker prints at its end.
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import {
  type ReconDay, type ReconLine, type ReconResult, type ReconSellerWeek, type ReconTotals,
  RECON_FIELD_LABELS, datesOfIsoWeek, formatWeeks, niceDate, weekdayShort,
} from "@/lib/reci/recon-shared";

function signed(n: number | null): string {
  if (n === null) return "–";
  if (n < 0) return `−${Math.abs(n)}`;
  return String(n);
}

function timeOf(ts: string | null): string {
  if (!ts) return "";
  const d = new Date(ts.includes("T") || ts.includes("Z") || /[+-]\d\d(:?\d\d)?$/.test(ts) ? ts : `${ts}Z`);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString("en-GB", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London",
  });
}

function explain(t: ReconTotals): string[] {
  const out: string[] = [];
  if (t.zero_extra) out.push(`${t.zero_extra} extra ${t.zero_extra === 1 ? "app" : "apps"} counted as 0`);
  if (t.cancelled) out.push(`${t.cancelled} ${t.cancelled === 1 ? "policy" : "policies"} since cancelled`);
  return out;
}

export function useRecon(query: string | null) {
  const [data, setData] = useState<ReconResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!query) return;
    const ctrl = new AbortController();
    setLoading(true); setErr(null);
    fetch(`/api/reci/reconciliation?${query}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (r.status === 403) { setForbidden(true); return; }
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        setData(j as ReconResult);
      })
      .catch((e) => { if (e?.name !== "AbortError") setErr(e instanceof Error ? e.message : "Couldn't load."); })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [query, tick]);
  return { data, err, loading, forbidden, reload };
}

// ---------------------------------------------------------------------------
// Day sheet
// ---------------------------------------------------------------------------

const TH = "border-b border-slate-300 px-2 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600";
const TD = "border-b border-slate-100 px-2 py-1 align-top tabular-nums";

function LineRow({ line, day, canEdit, onSaved }: {
  line: ReconLine; day: string; canEdit: boolean; onSaved: () => void;
}) {
  const [booked, setBooked] = useState(line.booked_typed === null ? "" : String(line.booked_typed));
  const [notComing, setNotComing] = useState(line.not_coming ? String(line.not_coming) : "");
  const [note, setNote] = useState(line.note);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    setBooked(line.booked_typed === null ? "" : String(line.booked_typed));
    setNotComing(line.not_coming ? String(line.not_coming) : "");
    setNote(line.note);
  }, [line.booked_typed, line.not_coming, line.note]);

  const dirty = booked !== (line.booked_typed === null ? "" : String(line.booked_typed))
    || notComing !== (line.not_coming ? String(line.not_coming) : "")
    || note !== line.note;

  async function save() {
    setState("saving"); setMsg(null);
    try {
      const r = await fetch("/api/reci/reconciliation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day, adviser_id: line.adviser_id,
          booked: booked.trim() === "" ? null : booked.trim(),
          not_coming: notComing.trim() === "" ? 0 : notComing.trim(),
          note,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setState("idle");
      onSaved();
    } catch (e) {
      setState("error");
      setMsg(e instanceof Error ? e.message : "Couldn't save.");
    }
  }

  const diff = line.booked - line.came - line.not_coming;
  const why = explain(line);
  const inputCls = "w-14 rounded border border-slate-300 px-1.5 py-0.5 text-right text-sm";

  return (
    <Fragment>
      <tr className="print-keep">
        <td className={`${TD} font-medium`}>{line.name}</td>
        <td className={`${TD} text-right text-slate-500`}>{signed(line.waiting_bf)}</td>
        <td className={`${TD} text-right`}>
          {canEdit ? (
            <span className="inline-flex items-center gap-1">
              <input inputMode="numeric" value={booked} onChange={(e) => setBooked(e.target.value)}
                placeholder={line.postit === null ? "0" : String(line.postit)}
                title="Leave blank to use the POST IT figure (UCF + CF)"
                className={`${inputCls} no-print`} />
              <span className="print-only">{line.booked}</span>
            </span>
          ) : line.booked}
          <div className="text-[10px] text-slate-400">
            {line.booked_typed !== null ? `typed (POST IT ${line.postit ?? "–"})` : line.postit !== null ? "POST IT" : ""}
          </div>
        </td>
        <td className={`${TD} text-right`}>
          {line.came}
          {line.policies !== line.came && <div className="text-[10px] text-slate-400">{line.policies} policies</div>}
        </td>
        <td className={`${TD} text-right`}>{line.deals}</td>
        <td className={`${TD} text-right`}>
          {canEdit ? (
            <>
              <input inputMode="numeric" value={notComing} onChange={(e) => setNotComing(e.target.value)}
                placeholder="0" className={`${inputCls} no-print`} />
              <span className="print-only">{line.not_coming}</span>
            </>
          ) : line.not_coming}
        </td>
        <td className={`${TD} text-right font-semibold ${diff === 0 ? "text-emerald-700" : "text-amber-700"}`}>{signed(diff)}</td>
        <td className={`${TD} text-right font-semibold ${line.waiting_cf ? "text-amber-700" : ""}`}>{signed(line.waiting_cf)}</td>
        <td className={`${TD} w-[34%]`}>
          {canEdit ? (
            <>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1}
                placeholder="Why the figures differ (rolled to tomorrow, client changed their mind...)"
                className="no-print w-full rounded border border-slate-300 px-1.5 py-0.5 text-sm" />
              <span className="print-only whitespace-pre-wrap">{line.note}</span>
            </>
          ) : <span className="whitespace-pre-wrap">{line.note}</span>}
          {why.length > 0 && <div className="text-[11px] text-slate-500">{why.join(" · ")}</div>}
          {canEdit && (
            <div className="no-print mt-0.5 flex items-center gap-2 text-[11px]">
              <button type="button" onClick={save} disabled={!dirty || state === "saving"}
                className="rounded bg-slate-900 px-2 py-0.5 font-medium text-white disabled:opacity-30">
                {state === "saving" ? "Saving…" : "Save"}
              </button>
              {msg && <span className="text-red-600">{msg}</span>}
              {!msg && line.updated_by && <span className="text-slate-400">Saved by {line.updated_by} {timeOf(line.updated_at)}</span>}
            </div>
          )}
        </td>
      </tr>
      {line.sales.length > 0 && (
        <tr className="print-keep">
          <td />
          <td colSpan={8} className="border-b border-slate-100 px-2 pb-1.5 pt-0 text-[11px] text-slate-600">
            {line.sales.map((s, i) => (
              <div key={i}>
                {s.client}
                {s.policy_types && ` · ${s.policy_types}`}
                {s.providers && ` · ${s.providers}`}
                {` · ${s.policies} ${s.policies === 1 ? "policy" : "policies"}, ${s.deals} ${s.deals === 1 ? "deal" : "deals"}`}
                {s.status && ` · ${s.status}`}
                {s.booked_date && s.booked_date !== day && ` · booked ${niceDate(s.booked_date)}`}
              </div>
            ))}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function DayCompletion({ day, canEdit, onSaved }: { day: ReconDay; canEdit: boolean; onSaved: () => void }) {
  const [note, setNote] = useState(day.note);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setNote(day.note), [day.note]);

  async function post(body: Record<string, unknown>) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/reci/reconciliation/day", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: day.date, ...body }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      onSaved();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-3 border-t border-slate-200 px-3 py-2 text-xs">
      <div className="min-w-[200px] flex-1">
        <div className="font-semibold text-slate-600">Day note</div>
        {canEdit ? (
          <>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1}
              className="no-print mt-0.5 w-full rounded border border-slate-300 px-1.5 py-0.5 text-sm" />
            <span className="print-only whitespace-pre-wrap">{day.note || "None"}</span>
            {note !== day.note && (
              <button type="button" disabled={busy} onClick={() => post({ note })}
                className="no-print mt-0.5 rounded bg-slate-900 px-2 py-0.5 font-medium text-white disabled:opacity-30">Save note</button>
            )}
          </>
        ) : <div className="whitespace-pre-wrap">{day.note || "None"}</div>}
      </div>
      <div className="text-right">
        {day.done_by ? (
          <div className="font-medium text-emerald-700">Completed by {day.done_by}, {timeOf(day.done_at)}</div>
        ) : (
          <div className="font-medium text-amber-700">{day.future ? "Not yet" : "Not marked complete"}</div>
        )}
        {canEdit && !day.future && (
          <button type="button" disabled={busy} onClick={() => post({ done: !day.done_by })}
            className={`no-print mt-1 rounded px-2 py-0.5 font-medium ${day.done_by ? "border border-slate-300 text-slate-600" : "bg-emerald-700 text-white"} disabled:opacity-30`}>
            {day.done_by ? "Undo complete" : "Mark day complete"}
          </button>
        )}
        {msg && <div className="text-red-600">{msg}</div>}
      </div>
    </div>
  );
}

export function ReconDaySheet({ day, canEdit, onSaved }: { day: ReconDay; canEdit: boolean; onSaved: () => void }) {
  const t = day.total;
  const diff = t.booked - t.came - t.not_coming;
  return (
    <section className="week-print-block rounded-lg border bg-white shadow-sm print-keep">
      <div className="flex items-baseline justify-between border-b border-slate-200 px-3 py-2">
        <div className="text-sm font-bold">{niceDate(day.date)} <span className="font-normal text-slate-500">· Week {day.week}</span></div>
        <div className="text-xs text-slate-600">
          Booked <strong>{t.booked}</strong> · Came through <strong>{t.came}</strong> · Deals <strong>{t.deals}</strong>
          {t.waiting_cf !== null && <> · Waiting <strong>{signed(t.waiting_cf)}</strong></>}
        </div>
      </div>
      {day.future ? (
        <div className="px-3 py-3 text-sm text-slate-500">This day hasn&apos;t happened yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={TH}>Seller</th>
                <th className={`${TH} text-right`} title="Booked sales still waiting from earlier days">Waiting b/f</th>
                <th className={`${TH} text-right`} title="Sales reported to Guy as booked">Booked</th>
                <th className={`${TH} text-right`} title="Sales that came through for confirmation today">Came through</th>
                <th className={`${TH} text-right`} title="Deal count for those sales, as on the Business Tracker">Deals</th>
                <th className={`${TH} text-right`}>Not coming through</th>
                <th className={`${TH} text-right`} title="Booked less came through less not coming through">Difference</th>
                <th className={`${TH} text-right`} title="Booked sales still waiting at the end of the day">Waiting c/f</th>
                <th className={TH}>Note</th>
              </tr>
            </thead>
            <tbody>
              {day.lines.map((l) => (
                <LineRow key={`${day.date}-${l.adviser_id}`} line={l} day={day.date} canEdit={canEdit} onSaved={onSaved} />
              ))}
              <tr className="bg-slate-50 font-semibold">
                <td className={TD}>Total</td>
                <td className={`${TD} text-right`}>{signed(t.waiting_bf)}</td>
                <td className={`${TD} text-right`}>{t.booked}</td>
                <td className={`${TD} text-right`}>{t.came}</td>
                <td className={`${TD} text-right`}>{t.deals}</td>
                <td className={`${TD} text-right`}>{t.not_coming}</td>
                <td className={`${TD} text-right`}>{signed(diff)}</td>
                <td className={`${TD} text-right`}>{signed(t.waiting_cf)}</td>
                <td className={`${TD} text-[11px] font-normal text-slate-500`}>{explain(t).join(" · ")}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <DayCompletion day={day} canEdit={canEdit} onSaved={onSaved} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Week summaries
// ---------------------------------------------------------------------------

function SummaryHead({ first }: { first: string }) {
  return (
    <thead>
      <tr>
        <th className={TH}>{first}</th>
        <th className={`${TH} text-right`}>Booked</th>
        <th className={`${TH} text-right`}>Came through</th>
        <th className={`${TH} text-right`}>Not coming through</th>
        <th className={`${TH} text-right`}>Difference</th>
        <th className={`${TH} text-right`} title="Deal count for the sales that came through">Deals from these sales</th>
        <th className={`${TH} text-right`} title="Deals on the Business Tracker for the same weeks, not counting the Call recordings column">Business Tracker deals</th>
        <th className={`${TH} text-right`}>Waiting at end</th>
      </tr>
    </thead>
  );
}

function SummaryCells({ t, waiting, tracker, bold }: {
  t: ReconTotals; waiting: number | null; tracker: number; bold?: boolean;
}) {
  const diff = t.booked - t.came - t.not_coming;
  const cls = `${TD} text-right${bold ? " font-semibold" : ""}`;
  return (
    <>
      <td className={cls}>{t.booked}</td>
      <td className={cls}>{t.came}</td>
      <td className={cls}>{t.not_coming}</td>
      <td className={`${cls} ${diff === 0 ? "text-emerald-700" : "text-amber-700"}`}>{signed(diff)}</td>
      <td className={cls}>{t.deals}</td>
      <td className={cls}>{tracker}</td>
      <td className={cls}>{signed(waiting)}</td>
    </>
  );
}

function SellerTable({ title, sellers, total }: {
  title: string; sellers: ReconSellerWeek[];
  total: ReconTotals & { waiting_end: number | null; tracker_deals: number };
}) {
  return (
    <section className="rounded-lg border bg-white shadow-sm print-keep">
      <div className="border-b border-slate-200 px-3 py-2 text-sm font-bold">{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <SummaryHead first="Seller" />
          <tbody>
            {sellers.map((s) => (
              <tr key={s.adviser_id}>
                <td className={`${TD} font-medium`}>{s.name}</td>
                <SummaryCells t={s} waiting={s.waiting_end} tracker={s.tracker_deals} />
              </tr>
            ))}
            <tr className="bg-slate-50">
              <td className={`${TD} font-semibold`}>Total</td>
              <SummaryCells t={total} waiting={total.waiting_end} tracker={total.tracker_deals} bold />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ReconReport({ data, onSaved, headline = false }: {
  data: ReconResult; onSaved: () => void; headline?: boolean;
}) {
  const multi = data.weekSummaries.length > 1;
  return (
    <div className="space-y-4">
      {!data.day && (
        <SellerTable
          title={multi
            ? `Weeks ${formatWeeks(data.weeks).replace(/,/g, ", ")} ${data.year} by seller`
            : `Week ${data.weeks[0]} ${data.year} by seller`}
          sellers={data.sellerTotals}
          total={data.total}
        />
      )}

      {multi && (
        <section className="week-print-block rounded-lg border bg-white shadow-sm print-keep">
          <div className="border-b border-slate-200 px-3 py-2 text-sm font-bold">Week by week</div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <SummaryHead first="Week" />
              <tbody>
                {[...data.weekSummaries].reverse().filter((w) => w.total.booked || w.total.came || w.total.tracker_deals).map((w) => (
                  <tr key={w.week}>
                    <td className={`${TD} font-medium`}>Wk {w.week} <span className="font-normal text-slate-500">{niceDate(w.from)}</span></td>
                    <SummaryCells t={w.total} waiting={w.total.waiting_end} tracker={w.total.tracker_deals} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!headline && data.days.map((d) => (
        <ReconDaySheet key={d.date} day={d} canEdit={data.canEdit} onSaved={onSaved} />
      ))}

      {!headline && data.history.length > 0 && (
        <details className="no-print rounded-lg border bg-white px-3 py-2 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-600">Changes ({data.history.length})</summary>
          <ul className="mt-2 space-y-0.5">
            {data.history.map((h, i) => (
              <li key={i}>
                <span className="text-slate-500">{timeOf(h.changed_at)}</span>{" "}
                <strong>{h.changed_by}</strong>: {niceDate(h.day)}{h.adviser ? `, ${h.adviser}` : ""},{" "}
                {RECON_FIELD_LABELS[h.field] ?? h.field} {h.old_value || "blank"} → {h.new_value || "blank"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ReconExplainer({ start }: { start: string }) {
  return (
    <p className="text-xs text-slate-500">
      Booked is the deals on the POST IT (UCF + CF) unless a figure is typed in. Came through is the sales (one per client)
      that reached the RECI boards that day. Deals is the Business Tracker count for those sales, with extra apps at 0
      and cancelled policies left out. Sales still in the Call recordings column are left out of every figure here;
      they come through on the day they are moved out of it. Waiting carries booked sales forward until they come
      through, from {niceDate(start)}.
    </p>
  );
}

/**
 * Booked this week, Monday to Friday, per seller, building up through the
 * week (Poz and Jimmy, 11 Dec 2026): sits on the Confirmation Planner under
 * the week totals, so the nightly print for Guy shows the booked figures. Booked is the same
 * figure as the reconciliation's: the POST IT UCF + CF unless Tan or Hayder
 * typed one in.
 */
export function BookedWeekBlock({ year, week }: { year: number; week: number }) {
  const { data, err, forbidden } = useRecon(`year=${year}&weeks=${week}`);
  if (forbidden) return null;
  const weekdays = datesOfIsoWeek(year, week).slice(0, 5);
  const byDay = new Map((data?.days ?? []).map((d) => [d.date, d]));
  const sellers: { id: number; name: string }[] = [];
  for (const d of data?.days ?? []) {
    for (const l of d.lines) if (!sellers.some((s) => s.id === l.adviser_id)) sellers.push({ id: l.adviser_id, name: l.name });
  }
  const bookedOn = (date: string, id: number | null): number | null => {
    const d = byDay.get(date);
    if (!d) return null;
    if (id === null) return d.lines.reduce((n, l) => n + l.booked, 0);
    return d.lines.find((l) => l.adviser_id === id)?.booked ?? 0;
  };
  const rows: { id: number | null; name: string }[] = [...sellers, { id: null, name: "Total" }];
  return (
    <section className="rounded-lg border-2 border-sky-700 bg-white shadow-sm print-keep">
      <h2 className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-sky-700 bg-sky-50 px-3 py-2 text-sm font-bold uppercase tracking-wide text-sky-900">
        <span>Booked this week: Week {week}</span>
        <span className="text-xs font-normal normal-case tracking-normal text-slate-600">
          {niceDate(weekdays[0])} to {niceDate(weekdays[4])}. Booked = POST IT UCF + CF, or the figure typed on the Sales Reconciliation.
        </span>
      </h2>
      {err && <div className="px-3 py-2 text-sm text-red-600">{err}</div>}
      {!data ? (
        <div className="px-3 py-3 text-sm text-slate-500">Loading…</div>
      ) : (
        <table className="planner w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={TH}>Seller</th>
              {weekdays.map((d) => (
                <th key={d} className={`${TH} text-right`}>{weekdayShort(d)} {Number(d.slice(8))}</th>
              ))}
              <th className={`${TH} text-right`}>Week</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              let toDate = 0;
              const isTotal = r.id === null;
              return (
                <tr key={r.id ?? "total"} className={isTotal ? "bg-slate-100 font-semibold" : ""}>
                  <td className={TD}>{r.name}</td>
                  {weekdays.map((d) => {
                    const n = bookedOn(d, r.id);
                    if (n === null) return <td key={d} className={`${TD} text-right text-slate-300`}>–</td>;
                    toDate += n;
                    return (
                      <td key={d} className={`${TD} text-right`}>
                        <div className="text-base">{n}</div>
                        <div className="text-[11px] font-normal text-slate-500">to date {toDate}</div>
                      </td>
                    );
                  })}
                  <td className={`${TD} text-right text-base font-semibold`}>{toDate}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/**
 * The reconciliation for the Business Tracker's weeks, printed at the end
 * of the tracker (Poz: it should form part of the daily printout).
 */
export function ReconTrackerSection({ year, weeks, headline }: { year: number; weeks: number[]; headline: boolean }) {
  const query = weeks.length ? `year=${year}&weeks=${formatWeeks(weeks)}` : null;
  const { data, err, loading, forbidden, reload } = useRecon(query);
  if (!query || forbidden) return null;
  return (
    <section className="space-y-3" style={{ breakBefore: "page" }}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold">Sales Booked Reconciliation</h2>
        <a href="/reci/reconciliation" className="no-print text-xs text-slate-500 underline hover:text-slate-900">Open to fill in</a>
      </div>
      {err && <div className="text-sm text-red-600">{err}</div>}
      {!data ? (
        <div className="rounded-lg border bg-white p-4 text-sm text-slate-500">{loading ? "Loading…" : ""}</div>
      ) : (
        <>
          <ReconExplainer start={data.start} />
          <ReconReport data={{ ...data, canEdit: false }} onSaved={reload} headline={headline} />
        </>
      )}
    </section>
  );
}
