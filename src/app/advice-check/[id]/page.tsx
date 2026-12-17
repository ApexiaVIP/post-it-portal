"use client";

/**
 * Advice check: one check (Guy, 22 Nov 2026; triaged 24 Nov). Can this advice
 * be given, and the red lines, come first; the rest of the gap check is folded
 * away. After the advice call comes the Concert Hub page, in the order of its
 * screens. The full justification and every statement in it are folded away
 * for the file. Once the sale's calls are in Call QA, the statements are
 * tested against them and the result shows at the end.
 *
 * Every point has its own answer box (Poz, 17 Dec 2026), saved as it is
 * typed, so a case is worked through here without running it again.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  CLOSING_LINE, GAP_ITEMS, GAP_LABEL, GAP_STATUS_LABEL, JUSTIFICATION_HEADING, JUSTIFICATION_KEYS,
  READINESS_STYLE, RED_LINE_KIND_LABEL, SCENARIO_LABEL, VERDICT_LABEL, FROM_CALL_LABEL, justificationText, summarise, unreadable,
  CALL_COVERAGE_LABEL, DISCLOSURE_STATUS_LABEL, HOW_DEALT_LABEL, SR_ELEMENT_LABEL, SR_ELEMENT_STATUS_LABEL, SR_REPLACEMENT_LABEL,
  type AdviceCheckResult, type CallCoverage, type CallsReview, type CheckCall, type GapItem, type GapStatus,
  type PointResponse, type SrCheck, type SrElementStatus,
} from "@/lib/advice/shared";
import { missingOnlyFromCalls, pointsOf, pointState, tickTogether, type CaseProgress, type Point } from "@/lib/advice/case";
import { CaseHistory, CaseStatus, EarlierAnswers, LaterStep, PointAnswer, PrintSummary, TickTogether, TransferPanel, type AnswerContext } from "@/components/advice-case";
import { hubFilled } from "@/lib/advice/concert-hub";
import { ConcertHubPage } from "@/components/concert-hub-page";
import { STATEMENT_LABEL, STATEMENT_STYLE } from "@/lib/qa/notes-check";
import { plainReason } from "@/lib/qa/shared";
import type { StatementsRunResult } from "@/lib/qa/schemas";

interface Check {
  id: number;
  adviser_name: string | null;
  created_by: string;
  client_label: string;
  case_type: "one_call" | "two_call";
  fact_find_date: string;
  recommendation: string;
  presented: boolean;
  notes_anyway: boolean;
  sheet_text: string | null;
  status: "draft" | "running" | "done" | "failed";
  result: AdviceCheckResult | null;
  error: string | null;
  previous_id: number | null;
  fact_find_id: number | null;
  qa_case_id: number | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}
interface Detail {
  check: Check;
  pages: number;
  previous: { id: number; created_at: string; gaps: { item: GapItem; status: GapStatus }[]; answers?: { point: Point; answer: PointResponse }[] } | null;
  next_id: number | null;
  progress: CaseProgress | null;
  /** The newest notes check on the case. */
  notes_check_id: number | null;
  /** The linked sale's transcribed calls. */
  calls_ready: CheckCall[];
  against_calls: { id: number; status: string; result: StatementsRunResult | null; error: string | null; finished_at: string | null } | null;
  me: { reviewer: boolean };
  cost_usd?: number | null;
  standards?: { doc: string; title: string; effective_from: string }[] | null;
}

const GAP_STYLE: Record<GapStatus, string> = {
  RECORDED: "bg-emerald-100 text-emerald-800",
  MISSING: "bg-red-100 text-red-800",
  CLIENT_DECLINED: "bg-amber-100 text-amber-900",
  ON_ADVICE_CALL: "bg-sky-100 text-sky-900",
  NOT_APPLICABLE: "bg-slate-100 text-slate-600",
};

function fmtDay(d: string): string {
  return new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function fmtWhen(d: string): string {
  return new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const CALL_KIND: Record<string, string> = { fact_find: "fact find", advice: "advice call", one_call: "one call", other: "other call" };
function callLine(k: CheckCall): string {
  return `Call ${k.call_number} (${CALL_KIND[k.call_type] ?? k.call_type}${k.call_date ? `, ${fmtDay(k.call_date)}` : ""}, ${k.minutes} min)`;
}

function useCopy(): [string | null, (key: string, text: string) => Promise<void>] {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      alert("Couldn't copy: select the text and copy it instead.");
    }
  }, []);
  return [copied, copy];
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="border-b border-slate-300 pb-1 text-lg font-bold">{title}</h2>
      {note && <p className="mt-1 text-xs text-slate-600">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export default function AdviceCheckPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = Number(params.id);
  const [data, setData] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [copied, copy] = useCopy();
  const [full, setFull] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/advice-check/${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 404 ? "Check not found." : r.status === 403 ? "You don't have access to the advice check." : `HTTP ${r.status}`);
      setData(await r.json());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "load failed");
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  // Printing gives the summary, however it is started. The full file is asked for, and opens every folded part for the paper.
  useEffect(() => {
    if (!full) return;
    const folded = Array.from(document.querySelectorAll<HTMLDetailsElement>("main details:not([open])"));
    folded.forEach((d) => { d.open = true; });
    const done = () => { folded.forEach((d) => { d.open = false; }); setFull(false); };
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, [full]);
  const srRunning = data?.check.result?.sr_check?.status === "running"
    && Date.now() - new Date(data.check.result.sr_check.started_at).getTime() < 15 * 60 * 1000;
  const running = data?.check.status === "running" || data?.against_calls?.status === "running" || srRunning;
  // Sent with the sale's call: it runs by itself once the call is transcribed (4 Dec 2026).
  const waiting = data?.check.status === "draft" && !!data.check.started_at && !!data.check.qa_case_id;
  useEffect(() => {
    if (!running && !waiting) return;
    const t = setInterval(() => { void load(); }, running ? 4000 : 30000);
    return () => clearInterval(t);
  }, [running, waiting, load]);

  async function start() {
    setBusy(true); setActionErr(null);
    const r = await fetch(`/api/advice-check/${id}/run`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setActionErr(j.error || `HTTP ${r.status}`);
    void load();
  }
  async function withCall() {
    setBusy(true); setActionErr(null);
    const r = await fetch(`/api/advice-check/${id}/with-call`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok || !j.id) { setActionErr(j.error || `HTTP ${r.status}`); return; }
    router.push(`/advice-check/${j.id}`);
  }
  async function remove() {
    if (!confirm("Delete this check?")) return;
    const r = await fetch(`/api/advice-check/${id}`, { method: "DELETE" });
    if (r.ok) router.push("/advice-check");
    else setActionErr((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  }

  if (err) return <main className="p-8 text-red-700">{err}</main>;
  if (!data) return <main className="p-8 text-slate-500">Loading…</main>;
  const c = data.check;
  const r = c.status === "done" ? c.result : null;
  const sum = summarise(r);
  const before = r?.stage === "before_advice";
  const notRead = r ? unreadable(c.sheet_text) : [];
  const usedCalls = r?.calls ?? [];
  // Calls on the sale this check hasn't read yet.
  const newCalls = data.calls_ready.filter((k) => !usedCalls.some((u) => u.id === k.id));
  const canAddCall = c.status === "done" && !!c.sheet_text && newCalls.length > 0 && !data.next_id;
  const responses = r?.responses ?? {};
  const canRunAnswers = !canAddCall && c.status === "done" && !!c.sheet_text && (Object.keys(responses).length > 0 || !!c.previous_id) && !data.next_id;
  const points = new Map(pointsOf(r).map((p) => [p.key, p]));
  const ctx: AnswerContext = { checkId: c.id, responses, reviewer: data.me.reviewer, locked: !!data.next_id, onSaved: load };
  const answer = (key: string) => <PointAnswer key={key} point={points.get(key)} ctx={ctx} />;
  const step = (key: string) => data.progress?.steps.find((s) => s.key === key);
  // The red lines, once every one has an answer, and once every answer is accepted.
  const lineStates = [...points.values()].filter((p) => p.kind === "red_line" || p.kind === "fit").map((p) => pointState(p, responses[p.key]));
  const linesAccepted = lineStates.length > 0 && lineStates.every((s) => s === "done");
  const linesAnswered = lineStates.length > 0 && lineStates.every((s) => s === "done" || s === "waiting");
  const smallGaps = [...points.values()].filter((p) => p.kind === "gap");
  const title = c.client_label;
  const sub = `${c.adviser_name ?? c.created_by}, fact find call ${fmtDay(c.fact_find_date)}, check ${c.id}, printed ${fmtWhen(new Date().toISOString())}`;

  return (
    <main className={`mx-auto max-w-5xl px-4 py-6 ${!full && r && data.progress ? "print-short" : ""}`}>
      {r && data.progress && <PrintSummary title={title} sub={sub} p={data.progress} r={r} />}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
        <div>
          <div className="no-print text-sm text-slate-500"><Link href="/advice-check" className="hover:underline">Advice check</Link> / check {c.id}</div>
          <h1 className="text-2xl font-bold">{c.client_label}</h1>
          <p className="text-sm text-slate-600">
            {c.adviser_name ?? c.created_by} · fact find call {fmtDay(c.fact_find_date)} · {c.case_type === "one_call" ? "one call" : "two calls"}
            {" · "}{c.presented ? "already presented" : "not yet presented"}
            {c.finished_at && c.status === "done" ? ` · checked ${fmtWhen(c.finished_at)}` : ""}
          </p>
          {c.previous_id && <p className="text-xs text-slate-500">Repeats <Link href={`/advice-check/${c.previous_id}`} className="underline">the earlier check</Link>.</p>}
          {data.next_id && <p className="text-xs font-semibold text-amber-800">There is a newer check on this case: <Link href={`/advice-check/${data.next_id}`} className="underline">open it</Link>.</p>}
          {usedCalls.length > 0 && <p className="text-xs text-slate-600">Checked with the sheet and the recorded call: {usedCalls.map(callLine).join("; ")}.</p>}
          {canRunAnswers && <p className="no-print mt-1 max-w-xl text-xs text-slate-600">You don&apos;t need to run it again once you&apos;ve answered: Pauline sees your answers here. Only run it again if the sheet or the recommendation has changed, or the check misread something that matters. Your answers come with it.</p>}
          {canAddCall && <p className="no-print text-xs font-semibold text-teal-800">The sale&apos;s call is transcribed: run this again with the call, so what the call covers comes off the list.</p>}
        </div>
        <div className="no-print flex flex-wrap gap-2 text-sm">
          {canAddCall && (
            <button type="button" onClick={withCall} disabled={busy}
              className="rounded bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800 disabled:opacity-40">
              {busy ? "Starting…" : "Run it again with the call"}
            </button>
          )}
          {canRunAnswers && (
            <button type="button" onClick={withCall} disabled={busy} title="Runs it on the same sheet with your answers. Nothing to key again."
              className="rounded border border-teal-700 px-3 py-1.5 font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-40">
              {busy ? "Starting…" : "Run it again with my answers"}
            </button>
          )}
          {c.status === "done" && !data.next_id && (
            <Link href={c.fact_find_id ? `/advice-check/form/${c.fact_find_id}` : `/advice-check/new?from=${c.id}`} className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
              {c.fact_find_id ? "Back to the form" : "Run it again with a new sheet"}
            </Link>
          )}
          {c.status === "done" && <button type="button" onClick={() => window.print()} className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">Print</button>}
          {c.status === "done" && data.progress && <button type="button" onClick={() => setFull(true)} title="Every section, opened out: for the file" className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">Print the full file</button>}
          {c.status !== "running" && <button type="button" onClick={remove} className="rounded border border-red-300 px-3 py-1.5 text-red-700 hover:bg-red-50">Delete</button>}
        </div>
      </div>

      {c.status === "running" && (
        <p className="mt-6 rounded border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          Checking{c.sheet_text ? "" : ": reading your sheet first, then"}{c.qa_case_id ? ", with the sale's recorded call," : ""} against the framework and the documents Openwork assesses us on.
          This takes three to five minutes and the page updates itself. You can leave it and come back.
        </p>
      )}
      {waiting && (
        <div className="mt-6 rounded border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          <p>
            Waiting for the sale&apos;s call to be transcribed. The check then runs by itself on your sheet and the call
            together, and you&apos;ll get an email when it&apos;s done (usually within half an hour). You can leave this page.
          </p>
          <button type="button" onClick={start} disabled={busy}
            className="mt-2 rounded border border-sky-300 bg-white px-3 py-1.5 text-sky-900 hover:bg-sky-100 disabled:opacity-40">
            {busy ? "Starting…" : "Don't wait: check the sheet now without the call"}
          </button>
        </div>
      )}
      {!waiting && (c.status === "failed" || c.status === "draft") && (
        <div className="mt-6 rounded border border-slate-200 bg-white p-4 text-sm">
          <p className={c.status === "failed" ? "text-red-700" : "text-slate-600"}>
            {c.status === "failed" ? `The check didn't finish: ${plainReason(c.error)}` : `This check hasn't been run yet${data.pages ? ` (${data.pages} page${data.pages === 1 ? "" : "s"} uploaded)` : ""}.`}
          </p>
          <button type="button" onClick={start} disabled={busy}
            className="mt-2 rounded bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800 disabled:opacity-40">
            {busy ? "Starting…" : c.status === "failed" ? "Try again" : "Run the check"}
          </button>
        </div>
      )}
      {actionErr && <p className="mt-2 text-sm text-red-700">{actionErr}</p>}

      {r && sum && (
        <>
          {data.progress && <CaseStatus p={data.progress} r={r} newer={data.next_id} before={before} ctx={ctx} />}
          <Verdict r={r} answer={answer} />

          <div className={`mt-4 rounded-lg border-2 p-4 ${sum.readiness === "ready" || linesAccepted ? "border-emerald-600 bg-emerald-50" : ["missing", "confirm", "no_recommendation", "unclear"].includes(sum.readiness) || linesAnswered ? "border-amber-500 bg-amber-50" : "border-red-600 bg-red-50"}`}>
            <p className="flex items-center gap-2">
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${READINESS_STYLE[sum.readiness]}`}>{sum.label}</span>
            </p>
            <p className="mt-2 font-semibold">
              {linesAccepted ? "Every one is answered and accepted."
                : linesAnswered ? "Every one is answered. Pauline or Guy to accept or send back."
                : sum.readiness === "doesnt_fit" ? "Change the recommendation or speak to Guy. Don't write notes for it as it stands."
                : sum.readiness === "speak_to_guy" ? "Speak to Guy before you present this."
                : sum.readiness === "no_recommendation" ? "No recommendation was found. Fill in the policy pages (7 to 9) or type it, then run the check again."
                : sum.readiness === "unclear" ? "The check couldn't tell whether your recommendation fits. Answer what it says above."
                : sum.readiness === "red_lines" ? (c.fact_find_id ? "Put these right, then run it again. Don't work around them with wording." : "Answer each one in its box: where it was covered, what you corrected, or what the client told you. Pauline or Guy then accepts it. Don't work around them with wording.")
                : sum.readiness === "missing" ? (before ? "No red lines. Pick up the smaller gaps on the advice call if you can." : `No red lines, but close the smaller gaps before you submit${sum.onPage > 0 ? `, including what's marked in amber below` : ""}.`)
                : sum.readiness === "from_call" ? "No red lines. Put the points from the call below on your sheet, so the file matches the call."
                : sum.readiness === "confirm" ? "You gave the check something that isn't on your sheet. Confirm it below."
                : before ? "No red lines. Go ahead with the advice call."
                : "Nothing is missing. Complete Concert Hub from the page below, and enter every figure you gathered, mandatory or not."}
            </p>
            {r.red_lines.length > 0 && (
              <ol className="mt-3 space-y-2">
                {r.red_lines.map((x, i) => (
                  <li key={i} className="flex gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
                    <span className="font-bold">{i + 1}.</span>
                    <span className="flex-1">
                      {x.action}
                      {r.repeat && !x.earlier && x.new_because && <span className="mt-0.5 block text-xs text-slate-500">New because: {x.new_because}</span>}
                      {answer(`red-${i + 1}`)}
                    </span>
                    <span className="flex h-fit flex-col items-end gap-1">
                      <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{RED_LINE_KIND_LABEL[x.kind]}</span>
                      {r.repeat && (x.earlier
                        ? <span className="whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">Still open</span>
                        : <span className="whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">New</span>)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {before && (
              <p className="no-print mt-3 text-sm">
                After the advice call, <Link href={c.fact_find_id ? `/advice-check/form/${c.fact_find_id}#s-after` : `/advice-check/new?from=${c.id}&after=1`} className="font-semibold text-teal-800 underline">run it again for your Concert Hub page</Link>.
              </p>
            )}
          </div>

          <CallsPanel calls={usedCalls} review={r.calls_review} missing={missingOnlyFromCalls(r)} answer={answer} />

          {(r.from_call ?? []).length > 0 && (
            <div className="mt-4 rounded border border-amber-300 bg-white p-3 text-sm">
              <p className="font-bold">From the call: put these on your sheet</p>
              <p className="text-xs text-slate-600">The call covers these, so they aren&apos;t questions for the client. Add or correct each one on the paper sheet so it matches the call, then say so here: there&apos;s no need to run the check again. Listen again if one doesn&apos;t sound right: the transcript is machine made.</p>
              <TickTogether points={tickTogether(r)} ctx={ctx} />
              <ol className="mt-2 space-y-1.5">
                {(r.from_call ?? []).map((x, i) => (
                  <li key={i} className="flex gap-2 rounded border border-slate-200 px-3 py-1.5">
                    <span className="font-bold">{i + 1}.</span>
                    <span className="flex-1">{x.what} <span className="whitespace-nowrap text-xs text-slate-500">{x.at}</span>{answer(`call-${i + 1}`)}</span>
                    <span className="h-fit whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{FROM_CALL_LABEL[x.kind]}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {r.not_on_sheet.length > 0 && (
            <div className="mt-4 rounded border border-amber-300 bg-white p-3 text-sm">
              <p className="font-bold">You told the check this, but it isn&apos;t on your sheet</p>
              <p className="text-xs text-slate-600">Only if it was said on a recorded call. If you can&apos;t confirm it, leave it out and say so.</p>
              <ul className="mt-1 list-disc space-y-1 pl-6">{r.not_on_sheet.map((x, i) => <li key={i}><span className="font-medium">{x.statement}</span> {x.note}{answer(`sheet-${i + 1}`)}</li>)}</ul>
            </div>
          )}

          {notRead.length > 0 && (
            <div className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="font-bold">Couldn&apos;t be read clearly</p>
              <p className="text-xs text-slate-600">{usedCalls.length > 0 ? "How the sheet was read. Where the call settles one of these, it's under From the call above." : "Check these against your sheet. If any is wrong, say so in the box below."}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-6">{notRead.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}

          <div className="mt-4 rounded border border-slate-200 bg-white p-3 text-sm">
            <p className="font-bold">Something else wrong, or the check should know?</p>
            <p className="text-xs text-slate-600">For example a tick or a figure it misread. It goes to the Notes check and the report check too, so the mistake isn&apos;t carried on.</p>
            {answer("other")}
          </div>

          <Changes previous={data.previous} r={r} />
          <EarlierAnswers answers={r.earlier_answers ? r.earlier_answers.map((x, i) => ({ point: { key: `earlier-${i}`, tag: x.tag, text: x.text }, answer: x.answer })) : data.previous?.answers ?? []} />

          {hubFilled(r.hub) && (
            <LaterStep ready={before || !!step("advice")?.done} title="Concert Hub"><Section title="Concert Hub" note={`Work down this with Concert Hub open: it's in the order of the screens. Check every choice and note against what was said on the call. Where something is marked in amber, don't choose for yourself: put it right first. If you've corrected something above, correct it here as well.`}>
              <ConcertHubPage hub={r.hub} copied={copied} copy={copy} />
            </Section></LaterStep>
          )}

          {!before && data.progress && (
            <div id="transfer" className="scroll-mt-4">
              <LaterStep ready={!!step("advice")?.done} title="Notes entered in Concert Hub"><Section title="Notes entered in Concert Hub" note="Once the notes have passed and you've entered them, copy each one back out of Concert Hub and paste it here. The portal compares them word for word with the notes that passed, so nothing changes on the way in. What you paste isn't kept.">
                <TransferPanel checkId={c.id} ready={!!step("notes")?.done} matched={!!step("transfer")?.done} notesCheckId={data.notes_check_id} locked={!!data.next_id} onSaved={load} />
              </Section></LaterStep>
            </div>
          )}

          {!before && <div id="report"><LaterStep ready={!!step("advice")?.done || !!r.sr_check} title="Suitability report check"><SrPanel id={c.id} sr={r.sr_check} openLines={step("advice")?.done ? 0 : r.red_lines.filter((_, i) => !responses[`red-${i + 1}`]).length} onChange={load} /></LaterStep></div>}

          {data.against_calls && <AgainstCalls run={data.against_calls} r={r} />}

          <details className="mt-6 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
            <summary className="cursor-pointer font-bold">
              Everything else <span className="font-normal text-slate-500">(the full gap check{sum.smaller > 0 ? `, ${sum.smaller} smaller gap${sum.smaller === 1 ? "" : "s"}` : ""})</span>
            </summary>
            {r.questions.length > 0 && (
              <div className="mt-3">
                <p className="font-bold">Worth asking on the same call</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-6">{r.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
              </div>
            )}
            {smallGaps.length > 0 && (
              <div className="mt-3">
                <p className="font-bold">Smaller gaps</p>
                <p className="text-xs text-slate-600">These don&apos;t hold the case up. Answer any you can, so Pauline can see why.</p>
                <ul className="mt-1 space-y-2">
                  {smallGaps.map((p) => <li key={p.key} className="rounded border border-slate-200 px-3 py-1.5"><span className="font-medium">{p.tag}:</span> {p.text}{answer(p.key)}</li>)}
                </ul>
              </div>
            )}
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">What the sheet shows, or what to ask</th></tr>
                </thead>
                <tbody>
                  {[...r.gaps].sort((x, y) => GAP_ITEMS.indexOf(x.item) - GAP_ITEMS.indexOf(y.item)).map((g) => (
                    <tr key={g.item} className="break-inside-avoid border-b border-slate-100 align-top last:border-0">
                      <td className="px-3 py-2">{GAP_LABEL[g.item] ?? g.item}<div className="text-xs text-slate-500">{g.source}</div></td>
                      <td className="px-3 py-2"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${GAP_STYLE[g.status]}`}>{GAP_STATUS_LABEL[g.status]}</span></td>
                      <td className="px-3 py-2">{g.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {r.documents_differ.length > 0 && (
              <div className="mt-3">
                <p className="font-bold">Where the documents differ</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-6 text-slate-700">{r.documents_differ.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            )}
          </details>

          {(r.justification.length > 0 || r.statements.length > 0) && (
            <details className="mt-3 rounded border border-slate-200 bg-white px-3 py-2 text-sm">
              <summary className="cursor-pointer font-bold">
                For the file <span className="font-normal text-slate-500">(the full justification, and every statement with where it came from)</span>
              </summary>
              {r.justification.length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="text-right"><button type="button" onClick={() => copy("j-all", justificationText(r))} className="no-print text-xs text-teal-800 underline">{copied === "j-all" ? "Copied" : "Copy the justification"}</button></p>
                  {[...r.justification].sort((a, b) => JUSTIFICATION_KEYS.indexOf(a.key) - JUSTIFICATION_KEYS.indexOf(b.key)).map((j) => (
                    <div key={j.key} className="break-inside-avoid rounded border border-slate-200 bg-white px-3 py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-bold">{JUSTIFICATION_HEADING[j.key]}</p>
                        <button type="button" onClick={() => copy(`j-${j.key}`, j.text.trim())} className="no-print text-xs text-teal-800 underline">{copied === `j-${j.key}` ? "Copied" : "Copy"}</button>
                      </div>
                      <p className="mt-1 whitespace-pre-line">{j.text.trim()}</p>
                      {j.cites && <p className="mt-1 text-xs text-slate-500">({j.cites})</p>}
                    </div>
                  ))}
                </div>
              )}
              {r.statements.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1 text-xs text-slate-600">Once the sale&apos;s calls are in, each of these is tested against the recording. If you&apos;re not sure it was said on the call, take it out.</p>
                  <ol className="space-y-1 text-sm">
                    {r.statements.map((s) => (
                      <li key={s.n} className="break-inside-avoid">
                        <span className="mr-1 font-bold">{s.n}.</span>{s.text}{" "}
                        <span className="text-xs text-slate-500">({s.where})</span>
                        {s.from_adviser && <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] font-semibold text-amber-900">from you, not the sheet</span>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </details>
          )}

          <CaseHistory history={r.history ?? []} />

          <p className="mt-8 border-t border-slate-200 pt-3 text-xs italic text-slate-600">{CLOSING_LINE}</p>
        </>
      )}

      {c.status !== "draft" && (
        <details className="mt-8 text-sm">
          <summary className="cursor-pointer font-semibold">What you gave the check</summary>
          {c.recommendation && (
            <>
              <p className="mt-2 font-semibold">Recommendation and reasons, as typed</p>
              <p className="whitespace-pre-line rounded border border-slate-200 bg-white p-2">{c.recommendation}</p>
            </>
          )}
          <p className="mt-3 font-semibold">The sheet, as the check read it</p>
          <pre className="whitespace-pre-wrap rounded border border-slate-200 bg-white p-2 text-xs">{c.sheet_text ?? "Not read yet."}</pre>
        </details>
      )}

      {data.me.reviewer && c.status !== "draft" && (
        <div className="no-print mt-6 text-xs text-slate-500">
          {c.qa_case_id ? <p>On <Link href={`/qa/${c.qa_case_id}`} className="underline">Call QA case {c.qa_case_id}</Link>.</p> : <p>Not linked to a Call QA sale yet: link it from the sale&apos;s case page.</p>}
          {data.cost_usd != null && <p>Estimated cost ${data.cost_usd.toFixed(2)} (list prices).</p>}
          {data.standards && data.standards.length > 0 && (
            <p>Checked against: {data.standards.map((s) => `${s.title}`).join("; ")}.</p>
          )}
        </div>
      )}
    </main>
  );
}

function Verdict({ r, answer }: { r: AdviceCheckResult; answer: (key: string) => React.ReactNode }) {
  const p = r.part0;
  const bad = p.fit.result === "DOES_NOT_FIT" || p.speak_to_guy || p.verdict === "SPEAK_TO_GUY" || p.verdict === "CANNOT_ADVISE";
  return (
    <Section title="Can this advice be given?">
      <div className={`rounded border-l-4 bg-white p-3 text-sm ${bad ? "border-red-600" : p.verdict === "CAN_ADVISE_IF" ? "border-amber-500" : "border-emerald-600"}`}>
        <p className="font-bold">{VERDICT_LABEL[p.verdict]}</p>
        {p.rows.length > 0 && <p className="text-xs text-slate-600">Scenario sheet: {p.rows.map((x) => SCENARIO_LABEL[x] ?? x).join("; ")}</p>}
        <p className="mt-1">{p.summary}</p>
        {p.speak_to_guy && <p className="mt-1 font-semibold text-red-800">Speak to Guy before you present{p.rows.includes("retired_couple") ? " term cover" : ""}.</p>}
        <p className="mt-2">
          <span className="font-semibold">Does it fit? </span>
          {p.fit.result === "FITS" ? "Yes." : p.fit.result === "DOES_NOT_FIT" ? <span className="font-semibold text-red-800">No.</span> : p.fit.about === "RECORD" ? "The advice looks right, but the record doesn't show it yet." : "Can't tell from what's here."}{" "}
          {p.fit.explanation}
        </p>
        {answer("guy")}
        {answer("fit")}
        {p.recommendation.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <p className="text-xs font-semibold text-slate-600">Your recommendation, as the check read it. Check every figure, and whether each policy is level, decreasing or indexed.</p>
            <table className="mt-1 w-full text-left text-xs">
              <thead className="text-slate-500"><tr>{["", "Who", "Product", "Sum assured", "Term", "Premium", "Other"].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {p.recommendation.map((x, i) => (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    {[x.policy, x.lives, x.product, x.sum_assured, x.term, x.premium, x.other].map((v, j) => <td key={j} className="py-1 pr-3">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {answer("rec")}
          </div>
        )}
      </div>
    </Section>
  );
}

const COVERAGE_STYLE: Record<CallCoverage, string> = {
  COMPLETE: "bg-emerald-100 text-emerald-800",
  PARTLY: "bg-amber-100 text-amber-900",
  NOT_ON_THE_CALLS: "bg-red-100 text-red-800",
  NOT_YET: "bg-slate-100 text-slate-700",
};

/** What the calls held (Pauline, 9 Dec 2026), so everyone sees what the outcome was based on. */
function CallsPanel({ calls, review, missing, answer }: { calls: CheckCall[]; review?: CallsReview; missing: string[]; answer: (key: string) => React.ReactNode }) {
  if (calls.length === 0) {
    return (
      <div className="mt-4 rounded border border-slate-200 bg-white p-3 text-sm">
        <p className="font-bold">Call recordings</p>
        <p className="text-slate-700">No call recording was included in this check: it read the sheet only.</p>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded border border-slate-200 bg-white p-3 text-sm">
      <p className="font-bold">Call recordings: {calls.length} included and reviewed</p>
      <ul className="mt-1 list-disc pl-6 text-slate-700">{calls.map((k) => <li key={k.id}>{callLine(k)}</li>)}</ul>
      {review ? (
        <>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Fact find conversation: <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${COVERAGE_STYLE[review.fact_find]}`}>{CALL_COVERAGE_LABEL[review.fact_find]}</span></span>
            <span>Advice and recommendation: <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${COVERAGE_STYLE[review.advice]}`}>{CALL_COVERAGE_LABEL[review.advice]}</span></span>
          </p>
          {missing.length > 0 && (
            <>
              <p className="mt-2 font-semibold">Also not found on the calls</p>
              <ul className="list-disc space-y-0.5 pl-6">{missing.map((m, i) => <li key={i}>{m}</li>)}</ul>
            </>
          )}
          <p className="mt-2 font-semibold">Mandatory disclosures</p>
          {review.disclosures.length === 0 ? <p className="text-emerald-800">All given in full on the calls.</p> : (
            <ul className="mt-1 space-y-1">
              {review.disclosures.map((d, i) => (
                <li key={i} className="flex gap-2 rounded border border-red-200 bg-red-50/50 px-3 py-1.5">
                  <span className="h-fit whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">{DISCLOSURE_STATUS_LABEL[d.status]}</span>
                  <span className="flex-1"><span className="font-medium">{d.disclosure}</span>{d.note ? `: ${d.note}` : ""}{answer(`disc-${i + 1}`)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : <p className="mt-1 text-xs text-slate-500">This check ran before the calls summary was added. Run it again to see whether the calls are complete and the disclosures given.</p>}
    </div>
  );
}

const SR_STATUS_STYLE: Record<SrElementStatus, string> = {
  PRESENT: "bg-emerald-100 text-emerald-800",
  WEAK: "bg-amber-100 text-amber-900",
  MISSING: "bg-red-100 text-red-800",
  WRONG: "bg-red-100 text-red-800",
};

/**
 * The suitability report check (Pauline, 9 Dec 2026): the seller drops the
 * report from ConcertHub in before issuing it and gets what to fix first.
 */
function SrPanel({ id, sr, openLines, onChange }: { id: number; sr?: SrCheck; openLines: number; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const stale = sr?.status === "running" && Date.now() - new Date(sr.started_at).getTime() >= 15 * 60 * 1000;
  const running = sr?.status === "running" && !stale;
  const o = sr?.status === "done" ? sr.output : undefined;

  async function send(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!/\.(docx|pdf)$/i.test(file.name)) { setError("Drop in the suitability report as a Word document (.docx) or a PDF."); return; }
    if (file.size > 4 * 1024 * 1024) { setError("The report is larger than 4MB."); return; }
    setBusy(true);
    const body = new FormData();
    body.append("file", file);
    const r = await fetch(`/api/advice-check/${id}/sr`, { method: "POST", body });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setError(j.error || `HTTP ${r.status}`);
    onChange();
  }

  return (
    <Section title="Suitability report check" note="Before you issue the suitability report, drop it in here (the Word document from ConcertHub, or a PDF). It's checked against the sheet, your recommendation, your Concert Hub notes, the calls and the SAF, and you get a list of what to fix first. The report isn't kept.">
      {openLines > 0 && (
        <p className="mb-2 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          This check still has {openLines} red line{openLines === 1 ? "" : "s"} without an answer. Deal with {openLines === 1 ? "it" : "them"} before you issue the report.
        </p>
      )}
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!running && !busy) void send(e.dataTransfer.files[0]); }}
        className={`no-print flex cursor-pointer flex-col items-center rounded border-2 border-dashed px-4 py-5 text-sm ${over ? "border-teal-600 bg-teal-50" : "border-slate-300 bg-white hover:bg-slate-50"} ${running || busy ? "pointer-events-none opacity-60" : ""}`}>
        <span className="font-semibold">{busy ? "Sending…" : running ? "Checking the report…" : o || sr?.status === "failed" || stale ? "Drop in the updated report to check it again" : "Drop the suitability report here, or click to choose it"}</span>
        <span className="text-xs text-slate-500">Word (.docx) or PDF, up to 4MB</span>
        <input type="file" accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden"
          disabled={running || busy} onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      {running && <p className="mt-2 rounded border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">Checking the report. This takes two to four minutes and the page updates itself.</p>}
      {(sr?.status === "failed" || stale) && <p className="mt-2 text-sm text-red-700">The report check didn&apos;t finish{sr?.error ? `: ${sr.error}` : ""}. Drop it in again.</p>}
      {o && sr && (
        <div className="mt-3 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-bold ${o.verdict === "READY_TO_ISSUE" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
              {o.verdict === "READY_TO_ISSUE" ? "Ready to issue" : "Fix before you issue it"}
            </span>
            <span className="text-xs text-slate-500">
              Checked {sr.finished_at ? fmtWhen(sr.finished_at) : ""} by {sr.by}, with {sr.calls ? `${sr.calls} call recording${sr.calls === 1 ? "" : "s"}` : "no call recording"}{(sr.runs ?? 1) > 1 ? ` (check ${sr.runs} of the report)` : ""}
            </span>
          </p>
          <p className="mt-1">{o.summary}</p>
          {o.fix_before_issue.length > 0 && (
            <>
              <p className="mt-3 font-semibold">Fix before you issue it</p>
              <ol className="mt-1 space-y-1">
                {o.fix_before_issue.map((f, i) => (
                  <li key={i} className="flex gap-2 rounded border border-red-200 bg-red-50/50 px-3 py-1.5">
                    <span className="font-bold">{i + 1}.</span>
                    <span className="flex-1"><span className="font-medium">{f.where}:</span> {f.fix}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          <p className="mt-3 font-semibold">The terms against what was recommended and agreed</p>
          <ul className="mt-1 space-y-1">
            {o.policies.map((p, i) => (
              <li key={i} className="rounded border border-slate-200 bg-white px-3 py-1.5">
                <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${p.terms === "MATCHES" ? "bg-emerald-100 text-emerald-800" : p.terms === "DIFFERS" ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700"}`}>
                  {p.terms === "MATCHES" ? "Matches" : p.terms === "DIFFERS" ? "Differs" : "Can't tell"}
                </span>
                {p.policy}
                {p.differences.length > 0 && <ul className="mt-1 list-disc pl-6">{p.differences.map((d, j) => <li key={j}>{d}</li>)}</ul>}
              </li>
            ))}
          </ul>
          <p className="mt-3">
            <span className="font-semibold">Replacement: </span>
            the report says {SR_REPLACEMENT_LABEL[o.replacement.report_says].toLowerCase()}, the case shows {SR_REPLACEMENT_LABEL[o.replacement.case_shows].toLowerCase()}.{" "}
            {o.replacement.correct ? <span className="text-emerald-800">Correct.</span> : <span className="font-semibold text-red-700">Put this right.</span>}
            {o.replacement.note ? ` ${o.replacement.note}` : ""}
          </p>
          <p className="mt-3 font-semibold">What the SAF needs in the report</p>
          <table className="mt-1 w-full text-left text-xs">
            <tbody>
              {o.elements.map((e) => (
                <tr key={e.element} className="border-b border-slate-100 align-top">
                  <td className="py-1 pr-2 font-medium">{SR_ELEMENT_LABEL[e.element]}</td>
                  <td className="py-1 pr-2"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${SR_STATUS_STYLE[e.status]}`}>{SR_ELEMENT_STATUS_LABEL[e.status]}</span></td>
                  <td className="py-1">{e.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">The check can&apos;t see the provider&apos;s application or when the report is issued: Pauline still checks those.</p>
        </div>
      )}
    </Section>
  );
}

function Changes({ previous, r }: { previous: Detail["previous"]; r: AdviceCheckResult }) {
  if (!previous) return null;
  const before = new Map(previous.gaps.map((g) => [g.item, g.status]));
  const changed = r.gaps.filter((g) => before.has(g.item) && before.get(g.item) !== g.status);
  const cleared = r.repeat?.cleared ?? [];
  const open = r.red_lines.filter((x) => x.earlier).length;
  const fresh = r.repeat ? r.red_lines.filter((x) => !x.earlier).length : 0;
  return (
    <div className="mt-4 rounded border border-slate-200 bg-white p-3 text-sm">
      <p className="font-bold">Since the check of {fmtWhen(previous.created_at)}</p>
      {r.repeat && (
        <>
          <p className="text-slate-700">
            {cleared.length} red line{cleared.length === 1 ? "" : "s"} cleared, {open} still open{fresh ? `, ${fresh} new` : ""}.
            {r.repeat.fit_kept ? " The fit is as the last check had it: nothing you changed bears on it." : ""}
          </p>
          {r.repeat.notes && (
            <p className="mt-2 rounded bg-slate-50 px-3 py-1.5 text-xs"><span className="font-semibold">The seller&apos;s notes for the check:</span> {r.repeat.notes}</p>
          )}
          {r.repeat.record && r.repeat.record.length > 0 ? (
            <div className="mt-2 overflow-x-auto">
              <p className="text-xs font-semibold text-slate-600">How the red lines from the last check were dealt with</p>
              <table className="mt-1 w-full text-left text-xs">
                <thead><tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-1 pr-2">Red line</th><th className="py-1 pr-2">What the seller did</th><th className="py-1">Outcome</th>
                </tr></thead>
                <tbody>
                  {r.repeat.record.map((x) => (
                    <tr key={x.n} className="border-b border-slate-100 align-top">
                      <td className="py-1.5 pr-2"><span className="font-bold">{x.n}.</span> {x.issue}</td>
                      <td className="py-1.5 pr-2">
                        {x.how ? <span className="font-semibold">{HOW_DEALT_LABEL[x.how]}{x.answer ? ": " : ""}</span> : null}
                        {x.answer || (!x.how && <span className="text-slate-500">No answer given</span>)}
                      </td>
                      <td className="py-1.5">
                        {x.outcome === "cleared"
                          ? <span className="mr-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">Cleared</span>
                          : <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">Still open</span>}
                        {x.why}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : cleared.length > 0 && (
            <ul className="mt-1 space-y-1">
              {cleared.map((x) => (
                <li key={x.n} className="flex gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5">
                  <span className="font-bold text-emerald-800">✓</span>
                  <span className="flex-1"><span className="line-through decoration-emerald-700/50">{x.action}</span>
                    {x.why && <span className="mt-0.5 block text-xs text-emerald-900">{x.why}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs font-semibold text-slate-600">In the gap check</p>
        </>
      )}
      {changed.length === 0 ? <p className="text-slate-600">No change in the gap check.</p> : (
        <ul className="mt-1 space-y-0.5">
          {changed.map((g) => (
            <li key={g.item}>{GAP_LABEL[g.item]}: {GAP_STATUS_LABEL[before.get(g.item)!]} → <span className="font-semibold">{GAP_STATUS_LABEL[g.status]}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AgainstCalls({ run, r }: { run: NonNullable<Detail["against_calls"]>; r: AdviceCheckResult }) {
  if (run.status === "running") {
    return <Section title="Your notes against the call"><p className="text-sm text-slate-600">Testing each statement against the recording. This takes a few minutes.</p></Section>;
  }
  if (run.status !== "done" || !run.result) {
    return <Section title="Your notes against the call"><p className="text-sm text-red-700">The test against the calls didn&apos;t finish: {plainReason(run.error)}</p></Section>;
  }
  const res = run.result.statements;
  const byN = new Map(r.statements.map((s) => [s.n, s]));
  const order = { CONTRADICTED: 0, NOT_ON_CALL: 1, REVIEW_REQUIRED: 2, SUPPORTED: 3 } as const;
  const list = [...res.statements].sort((a, b) => order[a.result] - order[b.result] || a.n - b.n);
  const bad = res.statements.filter((s) => s.result === "NOT_ON_CALL" || s.result === "CONTRADICTED").length;
  return (
    <Section title="Your notes against the call" note={`Tested against the recorded call${run.finished_at ? ` on ${fmtWhen(run.finished_at)}` : ""}, as Openwork's supervision team will.`}>
      <p className={`text-sm font-semibold ${bad ? "text-red-800" : "text-emerald-800"}`}>
        {bad ? `${bad} statement${bad === 1 ? "" : "s"} the call doesn't back up. Cover ${bad === 1 ? "it" : "them"} with the client on a callback, or take ${bad === 1 ? "it" : "them"} out of your notes.` : "Every statement is on the call."}
      </p>
      <p className="text-sm text-slate-700">{res.summary}</p>
      <ul className="mt-2 space-y-1 text-sm">
        {list.map((s) => (
          <li key={s.n} className="break-inside-avoid rounded border border-slate-200 bg-white px-3 py-1.5">
            <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATEMENT_STYLE[s.result]}`}>{STATEMENT_LABEL[s.result]}</span>
            <span className="font-bold">{s.n}.</span> {byN.get(s.n)?.text ?? ""}
            {s.result !== "SUPPORTED" && s.call_says && <div className="mt-0.5 text-xs text-slate-700">On the call: {s.call_says}</div>}
            {s.evidence[0] && <div className="text-xs text-slate-500">Call {s.evidence[0].call} at {s.evidence[0].time}: &ldquo;{s.evidence[0].quote}&rdquo;</div>}
          </li>
        ))}
      </ul>
      {res.missing_from_notes.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-bold">Said on the call but not in your notes</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-6">
            {res.missing_from_notes.map((m, i) => <li key={i}>{m.item}{m.evidence[0] ? <span className="text-xs text-slate-500"> (call {m.evidence[0].call} at {m.evidence[0].time})</span> : null}</li>)}
          </ul>
        </div>
      )}
    </Section>
  );
}
