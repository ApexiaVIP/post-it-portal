"use client";

/**
 * A case on the advice check's page (Poz, 17 Dec 2026): the red, amber or
 * green status with Pauline's confirmation, an answer box on every point, the
 * Concert Hub notes compared word for word, who did what and when, and the
 * one page summary to print. The rules are in lib/advice/case.ts.
 */
import { useState } from "react";
import Link from "next/link";
import {
  CASE_STATE_LABEL, HOW_FOR, HOW_HINT, noteNeeded, personName, pointsOf, pointState, POINT_HOW_LABEL,
  type CaseProgress, type CaseState, type CaseStep, type NoteDiff, type Point, type PointState,
} from "@/lib/advice/case";
import type { AdviceCheckResult, HistoryEntry, PointHow, PointResponse } from "@/lib/advice/shared";
import { EMPTY_NOTES, NOTE_KEYS, NOTE_LABEL, type Notes } from "@/lib/notes/shared";

function when(d: string): string {
  return new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
}

/** Posts to one of the check's routes: null if it worked, or why not. */
async function send(url: string, body?: unknown, method = "POST"): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (r.ok) return null;
    return (await r.json().catch(() => ({}))).error || `It didn't save (HTTP ${r.status}).`;
  } catch {
    return "It didn't save: check your connection and try again.";
  }
}

const STATE_CHIP: Record<PointState, { label: string; cls: string }> = {
  open: { label: "To answer", cls: "bg-red-100 text-red-800" },
  sent_back: { label: "Sent back", cls: "bg-red-100 text-red-800" },
  waiting: { label: "Answered, with Pauline", cls: "bg-amber-100 text-amber-900" },
  done: { label: "Done", cls: "bg-emerald-100 text-emerald-800" },
};

export interface AnswerContext {
  checkId: number;
  responses: Record<string, PointResponse>;
  reviewer: boolean;
  /** A newer check has replaced this one: shown, but not changed. */
  locked: boolean;
  onSaved: () => void | Promise<void>;
}

/** The answer box under one point. Saved on its own, straight away. */
export function PointAnswer({ point, ctx }: { point: Point | undefined; ctx: AnswerContext }) {
  const saved = point ? ctx.responses[point.key] : undefined;
  const [editing, setEditing] = useState(false);
  const [how, setHow] = useState<PointHow | "">("");
  const [note, setNote] = useState("");
  const [back, setBack] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!point) return null;
  const state = pointState(point, saved);
  const url = `/api/advice-check/${ctx.checkId}/points`;

  async function post(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    const fail = await send(url, { key: point!.key, ...body });
    if (!fail) await ctx.onSaved();
    setBusy(false);
    if (fail) { setError(fail); return; }
    setEditing(false); setBack(null); setHow(""); setNote("");
  }

  const showForm = !ctx.locked && (!saved || editing);
  const id = `point-${point.key}`;
  return (
    <div id={id} className="mt-2 scroll-mt-4 text-sm">
      {saved && (
        <div className="rounded bg-slate-50 px-3 py-1.5 text-xs">
          <p>
            <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATE_CHIP[state].cls}`}>{STATE_CHIP[state].label}</span>
            <span className="font-semibold">{POINT_HOW_LABEL[saved.how]}</span>{saved.note ? `: ${saved.note}` : ""}
            <span className="text-slate-500"> ({personName(saved.by)}, {when(saved.at)}{saved.from ? `, kept from check ${saved.from}` : ""})</span>
          </p>
          {saved.decision && (
            <p className="mt-1">
              {saved.decision.ok ? "Accepted" : <span className="font-semibold text-red-800">Sent back</span>} by {personName(saved.decision.by)}, {when(saved.decision.at)}{saved.decision.note ? `: ${saved.decision.note}` : ""}
            </p>
          )}
          {!ctx.locked && !editing && (
            <p className="no-print mt-1 flex flex-wrap items-center gap-3">
              {ctx.reviewer && point.needsOk && !saved.decision && back === null && (
                <>
                  <button type="button" disabled={busy} onClick={() => post({ decision: "accept", answered_at: saved.at })}
                    className="rounded bg-emerald-700 px-2 py-1 font-semibold text-white hover:bg-emerald-800 disabled:opacity-40">Accept</button>
                  <button type="button" disabled={busy} onClick={() => setBack("")} className="rounded border border-red-300 px-2 py-1 text-red-700 hover:bg-red-50">Send back</button>
                </>
              )}
              <button type="button" disabled={busy} onClick={() => { setEditing(true); setHow(saved.how); setNote(saved.note); }} className="text-teal-800 underline">Change the answer</button>
              <button type="button" disabled={busy} onClick={() => post({ clear: true })} className="text-slate-500 underline">Take it back</button>
            </p>
          )}
          {back !== null && (
            <div className="no-print mt-2 flex flex-wrap items-end gap-2">
              <textarea rows={2} maxLength={1000} value={back} onChange={(e) => setBack(e.target.value)} aria-label="What is still needed"
                placeholder="What's still needed" className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm" />
              <button type="button" disabled={busy || back.trim().length < 3} onClick={() => post({ decision: "send_back", note: back, answered_at: saved.at })}
                className="rounded bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800 disabled:opacity-40">Send back</button>
              <button type="button" onClick={() => setBack(null)} className="px-1 py-1.5 text-slate-600 underline">Cancel</button>
            </div>
          )}
        </div>
      )}
      {showForm && (
        <div className={`no-print flex flex-wrap items-start gap-2 ${saved ? "mt-2" : ""}`}>
          <select value={how} disabled={busy} onChange={(e) => setHow(e.target.value as PointHow | "")} aria-label={`How you dealt with: ${point.tag}`}
            className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
            <option value="">{point.kind === "confirm" ? "Is this exactly what you recommended?" : point.kind === "other" ? "Choose, then say what…" : point.optional ? "Answer it (optional)…" : "How did you deal with it?"}</option>
            {HOW_FOR[point.kind].map((h) => <option key={h} value={h}>{POINT_HOW_LABEL[h]}</option>)}
          </select>
          {point.kind === "from_call" && !saved && !how && (
            <button type="button" onClick={() => post({ how: "SHEET_UPDATED", note: "" })} disabled={busy}
              className="rounded border border-teal-700 px-3 py-1.5 font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-40">{busy ? "Saving…" : "It's on my sheet now"}</button>
          )}
          {how && (
            <>
              <textarea rows={2} maxLength={2000} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} aria-label="Your note"
                placeholder={noteNeeded(point.kind, how) ? HOW_HINT[how] : "Anything to add (optional)"}
                className="min-w-[14rem] flex-1 rounded border border-slate-300 px-2 py-1.5 text-sm" />
              <button type="button" onClick={() => post({ how, note })} disabled={busy || (noteNeeded(point.kind, how) && note.trim().length < 3)}
                className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-40">{busy ? "Saving…" : "Save"}</button>
            </>
          )}
          {editing && <button type="button" onClick={() => { setEditing(false); setHow(""); setNote(""); }} className="px-1 py-1.5 text-slate-600 underline">Cancel</button>}
        </div>
      )}
      {!saved && <p className="print-only text-xs">Not answered yet.</p>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Ticks off the points from the call together, once they are all on the paper sheet. */
export function TickTogether({ points, ctx }: { points: Point[]; ctx: AnswerContext }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (ctx.locked || points.length < 2) return null;
  const numbers = points.map((p) => p.key.slice(5)).join(", ");
  async function tick() {
    setBusy(true); setError(null);
    const fail = await send(`/api/advice-check/${ctx.checkId}/points`, { all_from_call: points.map((p) => p.key) });
    if (!fail) await ctx.onSaved();
    setBusy(false); setError(fail);
  }
  return (
    <div className="no-print mt-2 flex flex-wrap items-center gap-2 rounded bg-slate-50 px-3 py-2 text-sm">
      <button type="button" onClick={tick} disabled={busy} className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-40">
        {busy ? "Saving…" : `I've added these ${points.length} to my sheet: ${numbers}`}
      </button>
      <span className="min-w-[14rem] flex-1 text-xs text-slate-600">Ticks them off together, with your name and the time. Corrections, and anything that goes on the application, are ticked one at a time.</span>
      {error && <span className="w-full text-xs text-red-700">{error}</span>}
    </div>
  );
}

/** A later step of the case, folded until the points above it are answered. */
export function LaterStep({ ready, title, children }: { ready: boolean; title: string; children: React.ReactNode }) {
  if (ready) return <>{children}</>;
  return (
    <details className="mt-6 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
      <summary className="cursor-pointer font-bold">{title} <span className="font-normal text-slate-500">(next, once the points above are answered)</span></summary>
      {children}
    </details>
  );
}

const BOX: Record<CaseState, { box: string; text: string; light: string }> = {
  INCOMPLETE: { box: "border-red-600 bg-red-50", text: "text-red-800", light: "bg-red-600" },
  WITH_PAULINE: { box: "border-amber-500 bg-amber-50", text: "text-amber-900", light: "bg-amber-500" },
  READY: { box: "border-emerald-600 bg-emerald-50", text: "text-emerald-800", light: "bg-emerald-600" },
};

function stepLink(s: CaseStep, before: boolean, firstOpen: string | null): React.ReactNode {
  const cls = "no-print text-teal-800 underline";
  if (s.done) return null;
  if (s.key === "advice") return firstOpen ? <a href={`#point-${firstOpen}`} className={cls}>Go to the first one</a> : null;
  if (s.key === "notes") return <Link href="/notes-check" className={cls}>Open the Notes check and pick this client</Link>;
  if (s.key === "transfer") return s.detail === "After the notes have passed" ? null : <a href="#transfer" className={cls}>Compare them</a>;
  return before || s.detail === "Being checked" ? null : <a href="#report" className={cls}>Go to the report check</a>;
}

/** Red, amber or green, what is left, and Pauline's confirmation. Prints at the top. */
export function CaseStatus({ p, r, newer, before, ctx }: {
  p: CaseProgress; r: AdviceCheckResult; newer: number | null; before: boolean; ctx: AnswerContext;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (newer) {
    return (
      <div className="mt-4 rounded-lg border-2 border-slate-400 bg-slate-50 p-4">
        <p className="text-lg font-bold text-slate-700">REPLACED: use the <Link href={`/advice-check/${newer}`} className="underline">newer check</Link> on this case</p>
      </div>
    );
  }
  const s = BOX[p.state];
  const needed = pointsOf(r).filter((x) => !x.optional);
  const firstOpen = needed.find((x) => ["open", "sent_back"].includes(pointState(x, ctx.responses[x.key])))?.key ?? null;
  const url = `/api/advice-check/${ctx.checkId}/signoff`;
  async function act(method: "POST" | "DELETE") {
    setBusy(true); setError(null);
    const fail = await send(url, method === "POST" ? { note } : undefined, method);
    if (!fail) await ctx.onSaved();
    setBusy(false); setError(fail);
    if (!fail) setNote("");
  }
  return (
    <div className={`mt-4 break-inside-avoid rounded-lg border-2 p-4 ${s.box}`}>
      <p className={`flex items-center gap-2 text-lg font-bold ${s.text}`}>
        <span aria-hidden className={`inline-block h-4 w-4 shrink-0 rounded-full ${s.light}`} />
        {CASE_STATE_LABEL[p.state]}
      </p>
      {p.signoff && (
        <p className="mt-1 text-sm">Confirmed by {personName(p.signoff.by)}, {when(p.signoff.at)}{p.signoff.note ? `: ${p.signoff.note}` : ""}</p>
      )}
      {p.changed && <p className="mt-1 text-sm font-semibold">It was confirmed before, but something has changed since, so Pauline needs to confirm it again.</p>}
      <ul className="mt-2 space-y-1 text-sm">
        {p.steps.map((x) => (
          <li key={x.key} className="flex flex-wrap items-baseline gap-2">
            <span className={`w-14 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${x.done ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>{x.done ? "Done" : "To do"}</span>
            <span className="font-medium">{x.title}</span>
            <span className="text-slate-600">{x.detail}</span>
            {!ctx.locked && stepLink(x, before, firstOpen)}
          </li>
        ))}
        <li className="flex flex-wrap items-baseline gap-2">
          <span className={`w-14 rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${p.state === "READY" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{p.state === "READY" ? "Done" : "Waiting"}</span>
          <span className="font-medium">Pauline&apos;s confirmation</span>
          <span className="text-slate-600">
            {p.state === "READY" ? "Ready to submit"
              : p.toAccept > 0 ? `${p.toAccept} answer${p.toAccept === 1 ? "" : "s"} for Pauline or Guy to accept or send back`
              : p.left > 0 ? "Once the steps above are done" : "Everything is done: Pauline to confirm"}
          </span>
        </li>
      </ul>
      {ctx.reviewer && p.state === "WITH_PAULINE" && p.toAccept === 0 && (
        <div className="no-print mt-3 flex flex-wrap items-end gap-2 border-t border-amber-300 pt-3 text-sm">
          <input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} aria-label="A note with the confirmation" placeholder="A note with it (optional)"
            className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1.5" />
          <button type="button" onClick={() => act("POST")} disabled={busy}
            className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-40">{busy ? "Saving…" : "Confirm: ready to submit"}</button>
        </div>
      )}
      {ctx.reviewer && p.state === "READY" && (
        <button type="button" onClick={() => act("DELETE")} disabled={busy} className="no-print mt-2 text-xs text-slate-600 underline">Take the confirmation back</button>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** The notes in Concert Hub against the ones that passed. What is pasted here isn't kept. */
export function TransferPanel({ checkId, ready, matched, notesCheckId, locked, onSaved }: {
  checkId: number; ready: boolean; matched: boolean; notesCheckId: number | null; locked: boolean; onSaved: () => void | Promise<void>;
}) {
  const [notes, setNotes] = useState<Notes>({ ...EMPTY_NOTES });
  const [diffs, setDiffs] = useState<NoteDiff[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function compare() {
    setBusy(true); setError(null); setDiffs(null);
    try {
      const r = await fetch(`/api/advice-check/${checkId}/transfer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error || `HTTP ${r.status}`);
      else { setDiffs(j.diffs); await onSaved(); }
    } catch {
      setError("It didn't reach the portal: try again.");
    }
    setBusy(false);
  }
  if (!ready) return <p className="text-sm text-slate-600">Put the notes through the <Link href="/notes-check" className="text-teal-800 underline">Notes check</Link> first. Once they pass, come back here to check they went into Concert Hub as they were.</p>;
  return (
    <div className="text-sm">
      {matched && <p className="mb-2 font-semibold text-emerald-800">The notes in Concert Hub match the ones that passed.</p>}
      {notesCheckId && <p className="text-xs"><Link href={`/notes-check/${notesCheckId}`} className="no-print text-teal-800 underline">Open the notes that passed</Link></p>}
      {!locked && (
        <div className="no-print mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NOTE_KEYS.map((k) => (
            <label key={k} className="block">
              <span className="text-xs font-semibold">{NOTE_LABEL[k]}, copied from Concert Hub</span>
              <textarea rows={4} maxLength={6000} value={notes[k]} onChange={(e) => setNotes((n) => ({ ...n, [k]: e.target.value }))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs" />
            </label>
          ))}
          <div>
            <button type="button" onClick={compare} disabled={busy || !NOTE_KEYS.some((k) => notes[k].trim())}
              className="rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-40">{busy ? "Comparing…" : matched ? "Compare again" : "Compare"}</button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-red-700">{error}</p>}
      {diffs && diffs.some((d) => !d.matches) && (
        <div className="mt-3 space-y-2">
          <p className="font-semibold text-red-800">They don&apos;t match. Put it right in Concert Hub, copy it back and compare again.</p>
          <p className="text-xs text-slate-600"><span className="bg-red-100 text-red-800 line-through">Red</span> is missing from Concert Hub. <span className="bg-amber-200">Yellow</span> is in Concert Hub but wasn&apos;t in the notes that passed.</p>
          {diffs.map((d) => (
            <div key={d.key} className="rounded border border-slate-200 bg-white px-3 py-2 text-xs">
              <p className="font-semibold">{d.label}: {d.matches ? <span className="text-emerald-800">matches</span> : <span className="text-red-800">different</span>}</p>
              {!d.matches && (
                <p className="mt-1">
                  {d.parts.map((x, i) => (
                    <span key={i} className={x.kind === "missing" ? "bg-red-100 text-red-800 line-through" : x.kind === "extra" ? "bg-amber-200" : ""}>{x.text}{" "}</span>
                  ))}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Who did what, and when. */
export function CaseHistory({ history }: { history: HistoryEntry[] }) {
  if (history.length === 0) return null;
  return (
    <details className="mt-3 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
      <summary className="cursor-pointer font-bold">Who did what <span className="font-normal text-slate-500">({history.length} entr{history.length === 1 ? "y" : "ies"})</span></summary>
      <ul className="mt-2 space-y-1 text-xs">
        {[...history].reverse().map((h, i) => (
          <li key={i}><span className="text-slate-500">{when(h.at)}, {personName(h.by)}:</span> {h.what}</li>
        ))}
      </ul>
    </details>
  );
}

/** Answers given on the check this one repeats, so the trail carries on. */
export function EarlierAnswers({ answers }: { answers: { point: Pick<Point, "key" | "tag" | "text">; answer: PointResponse }[] }) {
  if (answers.length === 0) return null;
  return (
    <details className="mt-3 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
      <summary className="cursor-pointer font-bold">Answers given on the earlier checks <span className="font-normal text-slate-500">({answers.length})</span></summary>
      <ul className="mt-2 space-y-2 text-xs">
        {answers.map(({ point, answer }) => (
          <li key={point.key}>
            <span className="text-slate-600">{point.tag}: {point.text}</span><br />
            <span className="font-semibold">{POINT_HOW_LABEL[answer.how]}</span>{answer.note ? `: ${answer.note}` : ""}
            <span className="text-slate-500"> ({personName(answer.by)}, {when(answer.at)})</span>
            {answer.decision && <span> {answer.decision.ok ? "Accepted" : "Sent back"} by {personName(answer.decision.by)}{answer.decision.note ? `: ${answer.decision.note}` : ""}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The short print: where the case is, what was recommended, every point and its answer. */
export function PrintSummary({ title, sub, p, r }: { title: string; sub: string; p: CaseProgress; r: AdviceCheckResult }) {
  const answers = r.responses ?? {};
  const points = pointsOf(r).filter((x) => !x.optional || answers[x.key]);
  const todo = points.filter((x) => ["open", "sent_back"].includes(pointState(x, answers[x.key])));
  const answered = points.filter((x) => !todo.includes(x));
  const list = (some: Point[]) => (
    <ol className="list-decimal pl-7">
      {some.map((x) => {
        const a = answers[x.key];
        return (
          <li key={x.key} className="break-inside-avoid">
            {x.tag}: {x.text}
            {a && <>{" "}<b>{`${POINT_HOW_LABEL[a.how]}${a.note ? `: ${a.note}` : ""} (${personName(a.by)})${a.decision ? `. ${a.decision.ok ? "Accepted" : "Sent back"} by ${personName(a.decision.by)}${a.decision.note ? `: ${a.decision.note}` : ""}` : x.needsOk ? ". Not accepted yet" : ""}`}</b></>}
          </li>
        );
      })}
    </ol>
  );
  return (
    <section className="print-summary text-[11px] leading-snug">
      <h1 className="text-lg font-bold">{title}</h1>
      <p>{sub}</p>
      <p className="mt-2 border-2 border-black px-2 py-1 text-sm font-bold">{CASE_STATE_LABEL[p.state]}{p.signoff ? ` (${personName(p.signoff.by)}, ${when(p.signoff.at)})` : ""}</p>
      <ul className="mt-1">{p.steps.map((s) => <li key={s.key}><b>{s.done ? "Done" : "TO DO"}</b> {s.title}. {s.detail}</li>)}</ul>
      <h2 className="mt-2 font-bold">Recommended</h2>
      <ul>{r.part0.recommendation.map((x, i) => <li key={i}>{[x.policy, x.lives, x.product, x.sum_assured, x.term, x.premium, x.other].filter(Boolean).join(", ")}</li>)}</ul>
      {todo.length > 0 && <><h2 className="mt-2 font-bold">Still to answer ({todo.length})</h2>{list(todo)}</>}
      {answered.length > 0 && <><h2 className="mt-2 font-bold">Answered ({answered.length})</h2>{list(answered)}</>}
    </section>
  );
}
