"use client";

/**
 * One Concert Hub notes check (Jimmy and Poz, 11 Dec 2026): the score, what
 * could get the case failed, each point a reviewer looks for, and the notes as
 * they should be entered. The seller improves the notes here and checks again;
 * each check keeps the score before it, so the improvement shows.
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { NotesBoxes, useSubmitNotes } from "@/components/notes-editor";
import {
  BAND_LABEL, BAND_STYLE, CRITERIA, CRITERION_STATUS_LABEL, CRITERION_STATUS_STYLE, NOTE_KEYS, NOTE_LABEL, NOTE_WORDS,
  EMPTY_NOTES, REJECT_CAP, RISK_LABEL, wordCount, type NoteKey, type Notes, type NotesCheckRow,
} from "@/lib/notes/shared";

interface Detail {
  check: NotesCheckRow;
  history: { id: number; score: number | null; status: string; created_at: string }[];
  next: number | null;
  advice: { id: number; client_label: string; fact_find_date: string } | null;
  me: { username: string; reviewer: boolean };
}

const fmtWhen = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The suggested note with the [ADD: ...] prompts picked out. */
function Highlighted({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\])/g);
  return (
    <>
      {parts.map((p, i) => (/^\[[^\]]+\]$/.test(p)
        ? <mark key={i} className="rounded bg-amber-200 px-0.5 text-amber-950">{p}</mark>
        : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button"
      onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}
      className="rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-100">
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export default function NotesCheckDetailPage() {
  const { id } = useParams<{ id: string }>();
  // Set by the page that started the check when personal details were taken out.
  const [scrubbed, setScrubbed] = useState(false);
  useEffect(() => { setScrubbed(new URLSearchParams(window.location.search).has("scrubbed")); }, []);
  const [data, setData] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Notes | null>(null);
  const [showMine, setShowMine] = useState(false);
  const { submit, busy, err: submitErr } = useSubmitNotes();

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/notes-check/${id}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 404 ? "Check not found." : j.error ?? `HTTP ${r.status}`);
      setData(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "load failed");
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const running = data?.check.status === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => { void load(); }, 4000);
    return () => clearInterval(t);
  }, [running, load]);

  if (err) return <main className="p-8 text-red-700">{err}</main>;
  if (!data) return <main className="p-8 text-slate-500">Loading…</main>;
  const c = data.check;
  const r = c.result;
  const out = r?.output;
  const editing = draft ?? c.notes;
  const rejects = out?.risks.filter((x) => x.level === "REJECT") ?? [];
  const queries = out?.risks.filter((x) => x.level === "QUERY") ?? [];
  const trail = [...data.history, { id: c.id, score: c.score, status: c.status, created_at: c.created_at }];
  const suggestedKeys = out ? NOTE_KEYS.filter((k) => out.suggested[k]?.trim()) : [];
  const startFromSuggested = () => {
    if (!out) return;
    setDraft({ ...EMPTY_NOTES, ...Object.fromEntries(NOTE_KEYS.map((k) => [k, out.suggested[k] ?? ""])) as Notes });
    document.getElementById("again")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <p className="text-sm"><Link href="/notes-check" className="text-teal-800 hover:underline">Notes check</Link> /</p>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
        <div>
          <h1 className="text-2xl font-bold">{c.client_label}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {data.me.reviewer && <>{c.adviser_name ?? c.created_by}, </>}checked {fmtWhen(c.created_at)}
            {data.advice
              ? <>, against the Fact Find from <Link href={`/advice-check/${data.advice.id}`} className="text-teal-800 hover:underline">advice check of {fmtDay(data.advice.fact_find_date)}</Link></>
              : <>, on their own (no Fact Find picked)</>}
          </p>
        </div>
        {data.next && (
          <Link href={`/notes-check/${data.next}`} className="rounded border border-teal-700 px-3 py-1.5 text-sm font-semibold text-teal-800 hover:bg-teal-50">
            These notes were checked again: see the latest
          </Link>
        )}
      </div>

      {scrubbed && (
        <p className="mt-4 rounded border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          Some personal details (a date of birth, postcode, phone number, email address or long number) were taken out of your notes before they were saved.
        </p>
      )}

      {c.status === "running" && (
        <p className="mt-6 rounded border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          Checking your notes. This usually takes a minute or two; the page updates by itself.
        </p>
      )}
      {c.status === "failed" && (
        <div className="mt-6 rounded border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">The check didn&apos;t finish.</p>
          {c.error && <p className="mt-1">{c.error}</p>}
          <button type="button" disabled={busy}
            onClick={() => submit({ previous_id: c.id, notes: c.notes })}
            className="mt-3 rounded bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-slate-300">
            {busy ? "Starting…" : "Run it again"}
          </button>
          {submitErr && <p className="mt-2 text-red-800">{submitErr}</p>}
        </div>
      )}

      {c.status === "done" && r && out && (
        <>
          <section className="mt-6 grid gap-4 sm:grid-cols-[auto,1fr]">
            <div className={`flex min-w-[11rem] flex-col items-center justify-center rounded border-2 px-6 py-4 ${BAND_STYLE[r.score.band]}`}>
              <div className="text-5xl font-bold tabular-nums">{r.score.score}</div>
              <div className="text-xs">out of 100</div>
              <div className="mt-1 text-sm font-semibold">{BAND_LABEL[r.score.band]}</div>
            </div>
            <div className="rounded border border-slate-200 bg-white p-4">
              <p className="text-sm leading-relaxed text-slate-800">{out.summary}</p>
              {r.score.capped && (
                <p className="mt-2 text-xs text-slate-600">
                  The notes scored {r.score.points} on the points below, but anything that could get the case failed holds the score at {REJECT_CAP} until it&apos;s fixed.
                </p>
              )}
              {!r.had_sheet && (
                <p className="mt-2 text-xs text-slate-600">
                  No Fact Find was picked, so the notes were checked on their own. Pick your advice check for this client next time for a fuller check.
                </p>
              )}
              {trail.length > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                  <span>Each check:</span>
                  {trail.map((t, i) => (
                    <Fragment key={t.id}>
                      {i > 0 && <span aria-hidden>→</span>}
                      {t.id === c.id
                        ? <span className="rounded bg-slate-900 px-1.5 py-0.5 font-semibold tabular-nums text-white">{t.score ?? "–"}</span>
                        : <Link href={`/notes-check/${t.id}`} className="rounded bg-slate-100 px-1.5 py-0.5 tabular-nums hover:bg-slate-200">{t.score ?? "–"}</Link>}
                    </Fragment>
                  ))}
                </div>
              )}
            </div>
          </section>

          {(rejects.length > 0 || queries.length > 0) && (
            <section className="mt-6">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">What a reviewer would pick up</h2>
              <ol className="mt-2 grid gap-2">
                {[...rejects, ...queries].map((x, i) => (
                  <li key={i} className={`rounded border p-3 text-sm ${x.level === "REJECT" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${x.level === "REJECT" ? "bg-red-600 text-white" : "bg-amber-500 text-white"}`}>{RISK_LABEL[x.level]}</span>
                      <span className="text-xs text-slate-500">{x.note === "all" ? "All the notes" : `${NOTE_LABEL[x.note as NoteKey]} note`}</span>
                    </div>
                    <p className="mt-1 font-medium text-slate-900">{x.issue}</p>
                    <p className="mt-0.5 text-slate-700"><span className="font-semibold">Fix: </span>{x.fix}</p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">What the notes should look like</h2>
              <button type="button" onClick={startFromSuggested} className="text-sm text-teal-800 underline">Start from these and check again</button>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Fill in everything <mark className="rounded bg-amber-200 px-0.5">[in yellow]</mark> from what the client actually told you, and change anything that isn&apos;t right. Never enter a note you can&apos;t back up from the calls.
            </p>
            <div className="mt-2 grid gap-3">
              {suggestedKeys.map((k) => (
                <div key={k} className="rounded border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">{NOTE_LABEL[k]}</h3>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500">{wordCount(out.suggested[k])} words{NOTE_WORDS[k] ? `, aim for ${NOTE_WORDS[k]} or fewer` : ""}</span>
                      <CopyButton text={out.suggested[k]} />
                    </div>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800"><Highlighted text={out.suggested[k]} /></p>
                </div>
              ))}
            </div>
            {out.changes.length > 0 && (
              <>
                <h3 className="mt-4 text-sm font-semibold text-slate-700">What changed, and why</h3>
                <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
                  {out.changes.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </>
            )}
          </section>

          <section className="mt-6">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">How the score was worked out</h2>
            <div className="mt-2 overflow-x-auto rounded border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-2">What a reviewer looks for</th><th className="px-3 py-2">In your notes</th><th className="px-3 py-2 text-right">Points</th><th className="px-3 py-2">What to add</th></tr>
                </thead>
                <tbody>
                  {CRITERIA.map((k) => {
                    const x = out.criteria.find((y) => y.criterion === k.key);
                    const st = x?.status ?? "MISSING";
                    const got = st === "MET" ? k.weight : st === "PARTLY" ? k.weight / 2 : 0;
                    return (
                      <tr key={k.key} className="border-b border-slate-100 align-top last:border-0">
                        <td className="px-3 py-2 font-medium">{k.label}</td>
                        <td className="px-3 py-2"><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${CRITERION_STATUS_STYLE[st]}`}>{CRITERION_STATUS_LABEL[st]}</span></td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-600">{st === "NOT_NEEDED" ? "–" : `${got} of ${k.weight}`}</td>
                        <td className="px-3 py-2 text-slate-700">{x?.note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-xs text-slate-500">Points for anything not needed here are left out and the rest scaled to 100.</p>
          </section>
        </>
      )}

      <section className="mt-6">
        <button type="button" onClick={() => setShowMine((v) => !v)} className="text-sm font-semibold text-teal-800 underline">
          {showMine ? "Hide" : "Show"} the notes as you entered them
        </button>
        {showMine && (
          <div className="mt-2 grid gap-2">
            {NOTE_KEYS.filter((k) => c.notes[k]?.trim()).map((k) => (
              <div key={k} className="rounded border border-slate-200 bg-slate-50 p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{NOTE_LABEL[k]}</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{c.notes[k]}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {c.status === "done" && !data.next && (
        <section id="again" className="mt-8 rounded border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Improve your notes and check again</h2>
          <p className="mt-1 text-xs text-slate-500">
            Edit your notes below, or press &quot;Start from these&quot; above to work from the suggested notes. Fill in every [ADD: …] before you check again.
          </p>
          <div className="mt-3">
            <NotesBoxes notes={editing} onChange={setDraft} disabled={busy} />
          </div>
          {submitErr && <p className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{submitErr}</p>}
          <button type="button" disabled={busy}
            onClick={() => submit({ previous_id: c.id, notes: editing })}
            className="mt-3 rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-slate-300">
            {busy ? "Starting…" : "Check again"}
          </button>
        </section>
      )}
    </main>
  );
}
