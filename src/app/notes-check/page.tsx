"use client";

/**
 * Concert Hub notes check (Jimmy and Poz, 11 Dec 2026). The seller types or
 * pastes the notes they are about to enter on Openwork's Concert Hub; the
 * check scores them, lists what could get the case failed, and shows what the
 * notes should look like. Sellers see their own checks; Guy, Poz and Jimmy
 * see everyone's.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { NotesBoxes, useSubmitNotes } from "@/components/notes-editor";
import { BAND_LABEL, BAND_STYLE, EMPTY_NOTES, notesText, wordCount, type Band, type Notes } from "@/lib/notes/shared";

interface Row {
  id: number;
  adviser_id: number | null;
  adviser_name: string | null;
  created_by: string;
  client_label: string;
  advice_check_id: number | null;
  previous_id: number | null;
  status: "running" | "done" | "failed";
  score: number | null;
  band: Band | null;
  rejects: number;
  created_at: string;
}
interface AdviceLite { id: number; client_label: string; fact_find_date: string; previous_id: number | null; adviser_name: string | null; created_at: string }
interface ListData {
  checks: Row[];
  advice: AdviceLite[];
  advisers: { id: number; name: string }[];
  me: { username: string; reviewer: boolean; adviser_id: number | null };
  uk: { ready: boolean; reason?: string };
  ready: boolean;
}

const fmtDay = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const fmtWhen = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function ScoreChip({ row }: { row: Pick<Row, "status" | "score" | "band"> }) {
  if (row.status === "running") return <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">Checking</span>;
  if (row.status === "failed") return <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">Didn&apos;t finish</span>;
  if (row.score === null || !row.band) return <span className="text-xs text-slate-500">Done</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${BAND_STYLE[row.band]}`}>
      <span className="tabular-nums">{row.score}</span>
      <span className="font-normal">{BAND_LABEL[row.band]}</span>
    </span>
  );
}

export default function NotesCheckPage() {
  const [data, setData] = useState<ListData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [seller, setSeller] = useState("");
  const [client, setClient] = useState("");
  const [adviceId, setAdviceId] = useState("");
  const [adviserId, setAdviserId] = useState("");
  const [notes, setNotes] = useState<Notes>(EMPTY_NOTES);
  const { submit, busy, err: submitErr } = useSubmitNotes();

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/notes-check", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 403 ? "You don't have access to the notes check." : `HTTP ${r.status}`);
      setData(await r.json());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "load failed");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const running = !!data?.checks.some((c) => c.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => { void load(); }, 5000);
    return () => clearInterval(t);
  }, [running, load]);

  // Only the latest check of each set of notes is listed; the earlier ones are on its page.
  const rows = useMemo(() => {
    const all = data?.checks ?? [];
    const superseded = new Set(all.map((c) => c.previous_id).filter((x): x is number => x !== null));
    return all.filter((c) => !superseded.has(c.id) && (!seller || String(c.adviser_id) === seller));
  }, [data, seller]);
  const rounds = useMemo(() => {
    const byId = new Map((data?.checks ?? []).map((c) => [c.id, c]));
    const n = (c: Row): number => (c.previous_id && byId.has(c.previous_id) ? 1 + n(byId.get(c.previous_id)!) : 1);
    return (c: Row) => n(c);
  }, [data]);

  if (err) return <main className="p-8 text-red-700">{err}</main>;
  if (!data) return <main className="p-8 text-slate-500">Loading…</main>;
  const reviewer = data.me.reviewer;
  const picked = data.advice.find((a) => String(a.id) === adviceId);
  const enough = wordCount(notesText(notes)) >= 15;
  const clientName = client.trim() || picked?.client_label || "";

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <div className="border-b-2 border-slate-900 pb-3">
        <h1 className="text-2xl font-bold">Concert Hub notes check</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Openwork reads your Concert Hub notes without hearing your calls, and fails cases where the notes don&apos;t show the
          client&apos;s need, the options you looked at and why you recommended what you did. Type or paste the notes you&apos;re
          about to enter. The check gives them a score out of 100, tells you anything that could get the case failed, and shows
          you what the notes should look like. Improve them and check again until they&apos;re ready, then enter them on Concert Hub.
        </p>
      </div>

      {!data.uk.ready && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Checks are switched off for now: {data.uk.reason}
        </p>
      )}

      <section className="mt-5 rounded border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Check your notes</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="advice" className="text-sm font-semibold text-slate-800">Your advice check for this client</label>
            <p className="mb-1 text-xs text-slate-500">Optional, but much better: the notes are checked against the Fact Find sheet, and nothing is made up.</p>
            <select id="advice" value={adviceId} onChange={(e) => setAdviceId(e.target.value)} disabled={busy}
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm">
              <option value="">None, check the notes on their own</option>
              {data.advice.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.client_label}{reviewer && a.adviser_name ? ` (${a.adviser_name})` : ""}, fact find {fmtDay(a.fact_find_date)}{a.previous_id ? ", repeat" : ""}, run {fmtWhen(a.created_at)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="client" className="text-sm font-semibold text-slate-800">Client first name(s)</label>
            <p className="mb-1 text-xs text-slate-500">First names only, e.g. Anna and Ben.</p>
            <input id="client" value={client} onChange={(e) => setClient(e.target.value)} disabled={busy} maxLength={80}
              placeholder={picked?.client_label ?? ""}
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm" />
          </div>
          {reviewer && !picked && (
            <div>
              <label htmlFor="seller-new" className="text-sm font-semibold text-slate-800">Seller</label>
              <p className="mb-1 text-xs text-slate-500">Whose notes these are (optional for a test).</p>
              <select id="seller-new" value={adviserId} onChange={(e) => setAdviserId(e.target.value)} disabled={busy}
                className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm">
                <option value="">Nobody (a test)</option>
                {data.advisers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="mt-4">
          <NotesBoxes notes={notes} onChange={setNotes} disabled={busy} />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Use first names only. Dates of birth, postcodes, phone numbers, email addresses and policy numbers are taken out before the notes are saved.
        </p>
        {submitErr && <p className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{submitErr}</p>}
        <div className="mt-3 flex items-center gap-3">
          <button type="button"
            disabled={busy || !enough || !clientName || !data.uk.ready}
            onClick={() => submit({ client_label: clientName, advice_check_id: picked ? picked.id : null, adviser_id: adviserId ? Number(adviserId) : null, notes })}
            className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300">
            {busy ? "Starting…" : "Check my notes"}
          </button>
          {!clientName && <span className="text-xs text-slate-500">Add the client&apos;s first name.</span>}
          {clientName && !enough && <span className="text-xs text-slate-500">Type or paste your notes first.</span>}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">{reviewer ? "Notes checked" : "Your notes checked"}</h2>
        {reviewer && (
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="seller" className="text-slate-600">Seller</label>
            <select id="seller" value={seller} onChange={(e) => setSeller(e.target.value)} className="rounded border border-slate-300 px-2 py-1">
              <option value="">Everyone</option>
              {data.advisers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 rounded border border-slate-200 bg-white p-4 text-sm text-slate-500">No notes checked yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Client</th>
                {reviewer && <th className="px-3 py-2">Seller</th>}
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Could fail</th>
                <th className="px-3 py-2">Checks</th>
                <th className="px-3 py-2">Last checked</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <Link href={`/notes-check/${c.id}`} className="font-medium text-teal-800 hover:underline">{c.client_label}</Link>
                    {!c.advice_check_id && <span className="ml-2 text-xs text-slate-500">no Fact Find</span>}
                  </td>
                  {reviewer && <td className="px-3 py-2">{c.adviser_name ?? c.created_by}</td>}
                  <td className="px-3 py-2"><ScoreChip row={c} /></td>
                  <td className="px-3 py-2 tabular-nums">{c.status === "done" ? (c.rejects ? <span className="font-semibold text-red-700">{c.rejects}</span> : <span className="text-slate-400">0</span>) : ""}</td>
                  <td className="px-3 py-2 tabular-nums">{rounds(c)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-500">{fmtWhen(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
