"use client";

/**
 * Advice check: a new check, or a repeat after a callback (?from=<id>)
 * (Guy, 22 Nov 2026). The seller uploads the completed Fact Find sheet (or
 * types it). Their recommendation is read from its policy pages, 7 to 9
 * (Jimmy, 24 Nov 2026), and they can type it as well or instead.
 *
 * A new check can bring the sale's call recording(s) too (Poz, 4 Dec 2026):
 * they go on the sale, which is sent to be transcribed, and the check runs
 * on the sheet and the call together once the call is in. The seller is
 * emailed then, so they can drop both in and carry on.
 *
 * Running it again can bring a call too, e.g. the advice call after the fact
 * find check (Hayder, 9 Dec 2026). A recording dropped in the sheet box goes
 * to the call box instead of failing at the end.
 */
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { uploadPage } from "@/lib/advice/upload";
import { HOW_DEALT, HOW_DEALT_LABEL, RED_LINE_KIND_LABEL, type AdviceCheckResult, type HowDealt } from "@/lib/advice/shared";
import { redLineAnswers } from "@/lib/advice/case";
import { AUDIO_ACCEPT, CALL_TYPE_OPTIONS, isAudio, uploadRecordings, type PickedRecording } from "@/lib/reci/upload-recordings";

interface Sale { id: number; client: string; booked_date: string | null; held: number; sent: number }
interface Sales { slug: string | null; can_upload: boolean; sales: Sale[] }

interface Prefill {
  id: number;
  client_label: string;
  case_type: "one_call" | "two_call";
  fact_find_date: string;
  recommendation: string;
  presented: boolean;
  notes_anyway: boolean;
  sheet_text: string | null;
  adviser_id: number | null;
  adviser_name: string | null;
  status: string;
  result: AdviceCheckResult | null;
}

function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

function NewCheckForm() {
  const router = useRouter();
  const params = useSearchParams();
  const from = params.get("from");
  const after = params.get("after") === "1";
  const [reviewer, setReviewer] = useState(false);
  const [advisers, setAdvisers] = useState<{ id: number; name: string }[]>([]);
  const [prev, setPrev] = useState<Prefill | null>(null);
  const [loading, setLoading] = useState(true);

  const [adviserId, setAdviserId] = useState("");
  const [client, setClient] = useState("");
  const [caseType, setCaseType] = useState<"two_call" | "one_call">("two_call");
  const [date, setDate] = useState(today());
  const [files, setFiles] = useState<File[]>([]);
  const [typed, setTyped] = useState("");
  const [rec, setRec] = useState("");
  const [presented, setPresented] = useState(false);
  const [notesAnyway, setNotesAnyway] = useState(false);
  // Answers to the last check's red lines, by number (Poz, 4 Dec 2026).
  const [answers, setAnswers] = useState<Record<number, string>>({});
  // How each was dealt with, and notes for the check (Pauline, 9 Dec 2026).
  const [hows, setHows] = useState<Record<number, HowDealt | "">>({});
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The sale's call recording(s). On a repeat linked to a sale, only that sale.
  const [linkedDeal, setLinkedDeal] = useState<number | null>(null);
  const [sales, setSales] = useState<Sales | null>(null);
  const [calls, setCalls] = useState<PickedRecording[]>([]);
  const [sale, setSale] = useState("");
  const [surname, setSurname] = useState("");

  useEffect(() => {
    (async () => {
      const list = await fetch("/api/advice-check", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (list) { setReviewer(!!list.me?.reviewer); setAdvisers(list.advisers ?? []); }
      if (from) {
        const r = await fetch(`/api/advice-check/${from}`, { cache: "no-store" });
        if (r.ok) {
          const j = await r.json();
          const c = j.check as Prefill;
          setPrev(c);
          setLinkedDeal(typeof j.linked_deal_id === "number" ? j.linked_deal_id : null);
          setClient(c.client_label); setCaseType(c.case_type); setDate(c.fact_find_date);
          setRec(c.recommendation); setPresented(c.presented || after); setNotesAnyway(c.notes_anyway);
          setTyped(c.sheet_text ?? "");
          // What they already answered on the check itself (Poz, 17 Dec 2026).
          const given = c.status === "done" ? redLineAnswers(c.result) : [];
          setAnswers(Object.fromEntries(given.map((a) => [a.n, a.answer])));
          setHows(Object.fromEntries(given.map((a) => [a.n, a.how])));
        } else {
          setError("Couldn't find the earlier check.");
        }
      }
      setLoading(false);
    })();
  }, [from, after]);

  // The seller's board and open sales, once we know whose case it is.
  const salesFor = prev ? (reviewer ? String(prev.adviser_id ?? "") : "own") : reviewer ? adviserId : "own";
  useEffect(() => {
    if (loading || !salesFor) { setSales(null); return; }
    let live = true;
    const q = reviewer ? `?adviser_id=${encodeURIComponent(salesFor)}` : "";
    fetch(`/api/advice-check/sales${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((j: Sales | null) => { if (live) setSales(j); });
    return () => { live = false; };
  }, [loading, reviewer, salesFor]);

  // A repeat linked to a sale adds calls to that sale only.
  useEffect(() => {
    if (linkedDeal && sales?.sales.some((x) => x.id === linkedDeal)) setSale(String(linkedDeal));
  }, [linkedDeal, sales]);
  const linkedSale = linkedDeal ? sales?.sales.find((x) => x.id === linkedDeal) ?? null : null;
  const callBox = !!sales?.can_upload && (!linkedDeal || !!linkedSale);

  function takeCalls(all: File[]) {
    setCalls((cur) => {
      const have = new Set(cur.map((x) => `${x.file.name}|${x.file.size}`));
      return [...cur, ...all.filter((f) => !have.has(`${f.name}|${f.size}`)).map((file) => ({ file, callType: "" }))];
    });
  }

  function addCalls(list: FileList | null) {
    if (!list) return;
    const all = Array.from(list);
    const audio = all.filter(isAudio);
    setError(audio.length < all.length ? "Only call recordings go in the call box; other files were left out." : null);
    takeCalls(audio);
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    // Copied now: the list empties as soon as the file box is cleared for the next pick.
    const picked = Array.from(list);
    const audio = picked.filter(isAudio);
    const sheet = picked.filter((f) => !isAudio(f) && (f.type.startsWith("image/") || f.type === "application/pdf" || /\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(f.name)));
    const other = picked.filter((f) => !isAudio(f) && !sheet.includes(f));
    setNotice(null);
    setError(null);
    if (audio.length) {
      const names = audio.map((f) => f.name).join(", ");
      if (callBox) {
        takeCalls(audio);
        setNotice(`${names} is a call recording, so it's gone in the call box below. Choose its call type and the sale there.`);
      } else {
        setError(`${names} is a call recording. Only the sheet goes in this box: drop the call on the sale on your RECI board and the check reads it from there.`);
      }
    }
    if (other.length) {
      setError(`Couldn't use ${other.map((f) => f.name).join(", ")}. The sheet goes in as JPEG or PNG photos, or a PDF.`);
    }
    if (sheet.length) setFiles((f) => [...f, ...sheet].slice(0, 20));
  }

  // A repeat with new photos and the last reading left as it was: the photos
  // replace it. Sent as well, the sheet was checked twice and the old reading
  // contradicted the new one (Hayder, 1 Dec 2026).
  const replacing = !!prev && files.length > 0 && typed.trim() === (prev.sheet_text ?? "").trim();
  const lines = prev?.status === "done" ? prev.result?.red_lines ?? [] : [];
  const answered = Object.entries(answers)
    .map(([n, answer]) => ({ n: Number(n), answer: answer.trim(), how: hows[Number(n)] || null }))
    .filter((a) => a.answer);
  const noHow = answered.find((a) => !a.how);
  const chosen = sales?.sales.find((x) => String(x.id) === sale) ?? null;
  // A repeat already linked to its sale reads that sale's calls anyway: only new recordings go through the call box.
  const withCall = callBox && (calls.length > 0 || (!!chosen && !linkedDeal));
  const callProblem = !withCall ? null
    : calls.some((x) => !x.callType) ? "Choose the call type for each recording."
    : !sale ? "Say which sale the recording is for."
    : sale === "new" && !surname.trim() ? "Enter the client's surname for the new sale."
    : calls.length === 0 && chosen && chosen.held + chosen.sent === 0 ? "That sale has no recordings yet: add the recording."
    : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (files.length === 0 && !typed.trim() && answered.length === 0) { setError("Upload the pages of your sheet, or type it in."); return; }
    if (noHow) { setError(`Say how you dealt with red line ${noHow.n}.`); return; }
    if (prev && files.length === 0 && answered.length === 0 && !notes.trim() && !withCall && typed.trim() === (prev.sheet_text ?? "").trim()) {
      setError(lines.length ? "Answer the red lines you can, or change the sheet, before you run it again." : "Change the sheet before you run it again.");
      return;
    }
    if (callProblem) { setError(callProblem); return; }

    // The recordings first: if anything after fails, the sale keeps them and
    // is chosen here, so trying again doesn't upload them twice.
    let dealId: number | null = chosen?.id ?? null;
    if (withCall && calls.length > 0 && sales?.slug) {
      try {
        dealId = await uploadRecordings({
          slug: sales.slug, files: calls, dealId, surname,
          onProgress: (t) => setBusy(`Uploading the call: ${t}`),
          confirmOtherSeller: (name, seller) => confirm(`${name} was recorded on ${seller}, not this seller's phone.\n\nAdd it to this sale anyway?`),
        });
      } catch (err) {
        setBusy(null); setError(err instanceof Error ? err.message : "The recording didn't upload."); return;
      }
      setCalls([]);
      setSales((cur) => (cur && !cur.sales.some((x) => x.id === dealId)
        ? { ...cur, sales: [{ id: dealId!, client: surname.trim(), booked_date: null, held: 1, sent: 0 }, ...cur.sales] }
        : cur));
      setSale(String(dealId));
    }

    setBusy("Saving…");
    const r = await fetch("/api/advice-check", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_label: client, case_type: caseType, fact_find_date: date, recommendation: rec,
        presented, notes_anyway: notesAnyway, sheet_typed: replacing ? "" : typed, previous_id: prev?.id ?? null, answers: answered, notes: prev ? notes : undefined,
        adviser_id: reviewer && !prev ? Number(adviserId) || null : undefined,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setBusy(null); setError(j.error || `HTTP ${r.status}`); return; }
    const id = j.id as number;
    for (let i = 0; i < files.length; i++) {
      setBusy(`Uploading page ${i + 1} of ${files.length}…`);
      const fail = await uploadPage(id, files[i]);
      if (fail) {
        await fetch(`/api/advice-check/${id}`, { method: "DELETE" });
        setBusy(null); setError(fail); return;
      }
    }
    if (withCall && dealId) {
      setBusy("Sending the call to be transcribed…");
      const ws = await fetch(`/api/advice-check/${id}/with-sale`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deal_id: dealId }),
      });
      if (!ws.ok) {
        const wj = await ws.json().catch(() => ({}));
        setBusy(null);
        setError(`${wj.error || `HTTP ${ws.status}`} Your check and the recording are saved: open the check from the list to run it on the sheet.`);
        return;
      }
      router.push(`/advice-check/${id}`);
      return;
    }
    setBusy("Starting the check…");
    const run = await fetch(`/api/advice-check/${id}/run`, { method: "POST" });
    if (!run.ok) {
      const rj = await run.json().catch(() => ({}));
      setBusy(null);
      setError(`${rj.error || `HTTP ${run.status}`} Your check is saved: open it from the list to try again.`);
      return;
    }
    router.push(`/advice-check/${id}`);
  }

  if (loading) return <main className="p-8 text-slate-500">Loading…</main>;

  const field = "mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm";
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <div className="text-sm text-slate-500"><Link href="/advice-check" className="hover:underline">Advice check</Link> / {prev ? "run again" : "new"}</div>
      <h1 className="mt-1 text-2xl font-bold">{prev ? `Run the check again: ${prev.client_label}` : "New advice check"}</h1>
      {prev && (
        <p className="mt-1 text-sm text-slate-600">
          {lines.length
            ? "Only needed if the sheet, the recommendation or the calls have changed. Anything you answered on the last check goes with it, so you don't need to type it again. The check starts from its last findings, so only what you answer or change moves."
            : "Update the sheet below with what the client told you on the call, or upload new photos of the updated sheet, then run it again."}
        </p>
      )}

      <form onSubmit={submit} className="mt-5 space-y-5">
        {lines.length > 0 && (
          <fieldset className="rounded-lg border-2 border-red-200 bg-red-50/40 p-4">
            <legend className="px-1 text-sm font-semibold">The red lines from the last check</legend>
            <p className="text-xs text-slate-600">
              For each one you&apos;ve dealt with, say how, then write what the client told you (in their words where it matters), what you corrected, what Guy agreed, or why it doesn&apos;t apply. A short plain answer is enough.
              Leave it empty if you haven&apos;t got the answer yet. Your answers go on the sheet for the check, so put them on your paper sheet too.
              Pauline and Guy see each red line, what you did and the outcome. The check still decides: a note can&apos;t clear a compliance concern on its own.
            </p>
            <ol className="mt-3 space-y-3">
              {lines.map((x, i) => (
                <li key={i} className="rounded border border-slate-200 bg-white p-3 text-sm">
                  <div className="flex gap-2">
                    <span className="font-bold">{i + 1}.</span>
                    <label htmlFor={`a${i + 1}`} className="flex-1">{x.action}</label>
                    <span className="h-fit whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{RED_LINE_KIND_LABEL[x.kind]}</span>
                  </div>
                  <select aria-label={`How you dealt with red line ${i + 1}`} value={hows[i + 1] ?? ""}
                    onChange={(e) => setHows((h) => ({ ...h, [i + 1]: e.target.value as HowDealt | "" }))}
                    className={`${field} mt-2 ${answers[i + 1]?.trim() && !hows[i + 1] ? "border-amber-400 bg-amber-50" : ""}`}>
                    <option value="">How you dealt with it…</option>
                    {HOW_DEALT.map((h) => <option key={h} value={h}>{HOW_DEALT_LABEL[h]}</option>)}
                  </select>
                  <textarea id={`a${i + 1}`} rows={2} maxLength={2000} value={answers[i + 1] ?? ""}
                    onChange={(e) => setAnswers((a) => ({ ...a, [i + 1]: e.target.value }))}
                    placeholder="Your answer" className={`${field} mt-2`} />
                </li>
              ))}
            </ol>
          </fieldset>
        )}

        {prev && (
          <div>
            <label className="text-sm font-semibold" htmlFor="notes">Anything else the check should know <span className="font-normal text-slate-500">(optional)</span></label>
            <p className="text-xs text-slate-600">
              Clear up anything the check misread or misunderstood, or add context it needs to look again. Facts about the client must be what they said on the call.
            </p>
            <textarea id="notes" rows={3} maxLength={3000} value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="For example: the smoker tick on page 2 is No, the check read it as Yes." className={field} />
          </div>
        )}

        {reviewer && !prev && (
          <div>
            <label className="text-sm font-semibold" htmlFor="adviser">Whose case is it?</label>
            <select id="adviser" required value={adviserId} onChange={(e) => setAdviserId(e.target.value)} className={field}>
              <option value="">Choose the seller</option>
              {advisers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-sm font-semibold" htmlFor="client">Client first name(s)</label>
            <input id="client" required maxLength={80} value={client} onChange={(e) => setClient(e.target.value)}
              placeholder="e.g. Sarah and Tom" className={field} />
          </div>
          <div>
            <label className="text-sm font-semibold" htmlFor="date">Date of the fact find call</label>
            <input id="date" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Calls</legend>
          <div className="mt-1 flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="type" checked={caseType === "two_call"} onChange={() => setCaseType("two_call")} />
              Two calls (fact find, then advice)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="type" checked={caseType === "one_call"} onChange={() => setCaseType("one_call")} />
              One call
            </label>
          </div>
        </fieldset>

        <div>
          <p className="text-sm font-semibold">Your completed Fact Find sheet</p>
          <p className="text-xs text-slate-600">Photos or a scan of every page, both sides, sharp enough to read every figure. A phone photo is fine. If your writing won&apos;t be readable, type it below instead. Only the sheet: no emails from Openwork. Call recordings go in the call box below.</p>
          <p className="mt-1 text-xs text-slate-600">
            <span className="font-semibold">Your recommendation and reasons are read from pages 7, 8 and 9</span> (Policy 1, 2 and 3, for each person),
            so fill those in first. Pages 7 and 8 are the front and back of one page.
          </p>
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
            className="mt-2 block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm" />
          {files.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between rounded border border-slate-200 bg-white px-2 py-1">
                  <span>Page {i + 1}: {f.name}</span>
                  <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="text-xs text-red-700 underline">Remove</button>
                </li>
              ))}
            </ul>
          )}
          <label className="mt-3 block text-sm" htmlFor="typed">
            {prev && lines.length
              ? "The sheet as the last check read it. Correct any line that is wrong here (for example a tick read as Yes). Your answers above don't need repeating."
              : prev
                ? "The sheet as the last check read it. This is where what the client told you goes: change any line that is wrong (for example a tick read as Yes) and add the rest on the line it belongs to."
                : "Or type or paste it instead (or as well):"}
          </label>
          <textarea id="typed" rows={prev ? 14 : 5} value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} font-mono text-xs`} />
          {replacing && (
            <p className="mt-1 text-xs text-teal-800">Your new photos replace the last reading, so this box won&apos;t be sent. Change anything in it first if you want it kept as well.</p>
          )}
          {prev && files.length > 0 && !replacing && typed.trim() && (
            <p className="mt-1 text-xs text-amber-800">This box and your new photos will both be read. If the photos show the whole updated sheet, clear the box.</p>
          )}
          {prev && typed && (
            <button type="button" onClick={() => setTyped("")} className="mt-1 text-xs text-teal-800 underline">
              Clear it (if you&apos;re uploading photos of the whole updated sheet)
            </button>
          )}
        </div>

        <div>
          <label className="text-sm font-semibold" htmlFor="rec">Your recommendation and reasons</label>
          {prev && (
            <p className="text-xs font-semibold text-amber-800">Only your recommendation goes here. Anything the client told you goes in {lines.length ? "your answers or the sheet box" : "the sheet box"} above, or it won&apos;t clear a red line.</p>
          )}
          <p className="text-xs text-slate-600">Leave this empty if pages 7 to 9 are filled in and easy to read. Use it for what they have no box for (trust, joint or single life, a fourth policy), or if your writing won&apos;t scan clearly.</p>
          <textarea id="rec" rows={3} maxLength={6000} value={rec} onChange={(e) => setRec(e.target.value)} className={field} />
        </div>

        {sales && callBox && (
          <fieldset className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <legend className="px-1 text-sm font-semibold">{prev ? "Add a call recording (optional)" : "The call recording (optional)"}</legend>
            <p className="text-xs text-slate-600">
              {prev ? "Add any call the last check didn't have (for example the advice call) from 3CX" : "Add the call from 3CX"} and the check reads it with your sheet, so what the call covers comes off the list. It waits while
              the call is transcribed (usually 10 to 20 minutes), then runs by itself and emails you. You can carry on with something else.
            </p>
            {linkedSale && (
              <p className="mt-1 text-xs text-slate-600">This case is on the sale for {linkedSale.client}: the recording goes on that sale, and the check reads the calls already on it as well.</p>
            )}
            <input type="file" multiple accept={AUDIO_ACCEPT} disabled={!!busy}
              onChange={(e) => { addCalls(e.target.files); e.target.value = ""; }}
              className="mt-2 block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-white file:px-3 file:py-1.5 file:text-sm" />
            {calls.length > 0 && (
              <ul className="mt-2 space-y-1">
                {calls.map((x) => (
                  <li key={`${x.file.name}|${x.file.size}`} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white px-2 py-1 text-xs">
                    <span className="min-w-0 flex-1 truncate" title={x.file.name}>{x.file.name}</span>
                    <span className="text-slate-500">{(x.file.size / 1048576).toFixed(1)} MB</span>
                    <select value={x.callType} disabled={!!busy} aria-label="Call type"
                      onChange={(e) => setCalls((cur) => cur.map((y) => (y === x ? { ...y, callType: e.target.value } : y)))}
                      className={`rounded border px-1 py-0.5 ${x.callType ? "border-slate-300" : "border-amber-400 bg-amber-50"}`}>
                      <option value="">Call type…</option>
                      {CALL_TYPE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    {!busy && <button type="button" onClick={() => setCalls((cur) => cur.filter((y) => y !== x))} className="text-slate-400 hover:text-red-700">Remove</button>}
                  </li>
                ))}
              </ul>
            )}
            {(calls.length > 0 || sales.sales.length > 0) && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="text-xs font-semibold text-slate-700">Which sale is it?</span>
                  <select value={sale} disabled={!!busy || !!linkedSale} onChange={(e) => setSale(e.target.value)} className={field}>
                    <option value="">{calls.length ? "Choose…" : "No call: check the sheet only"}</option>
                    {calls.length > 0 && !linkedSale && <option value="new">A new sale</option>}
                    {(linkedSale ? [linkedSale] : sales.sales).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.client}{x.booked_date ? `, ${x.booked_date.split("-").reverse().join("/")}` : ""}
                        {x.held + x.sent ? ` (${x.held + x.sent} recording${x.held + x.sent === 1 ? "" : "s"} on it)` : " (no recordings yet)"}
                      </option>
                    ))}
                  </select>
                </label>
                {sale === "new" && calls.length > 0 && (
                  <label className="block text-sm">
                    <span className="text-xs font-semibold text-slate-700">Client surname (for the sale on your board)</span>
                    <input value={surname} onChange={(e) => setSurname(e.target.value)} disabled={!!busy} maxLength={200}
                      placeholder="e.g. Smith" className={field} />
                  </label>
                )}
              </div>
            )}
            {sales.sales.length > 0 && calls.length === 0 && !linkedSale && (
              <p className="mt-2 text-xs text-slate-500">Already dropped the call on your board? Choose that sale above instead of adding it again.</p>
            )}
            {callProblem && <p className="mt-2 text-xs text-amber-800">{callProblem}</p>}
          </fieldset>
        )}

        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={presented} onChange={(e) => setPresented(e.target.checked)} />
            I have already presented the recommendation to the client
          </label>
          {caseType === "two_call" && !presented ? (
            <p className="text-xs text-slate-600">
              This checks the case before your advice call: whether we can advise, and any red lines. After the advice call, run it again with
              the box above ticked and it fills in your Concert Hub page.
            </p>
          ) : (
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={notesAnyway} onChange={(e) => setNotesAnyway(e.target.checked)} />
              If something is missing, still fill in the Concert Hub page for the parts that are complete
            </label>
          )}
        </div>

        <p className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Leave surnames, dates of birth, addresses and policy or bank details off anything you type. First names and ages are enough.
          The check reads your photos in London and leaves those details out of what it keeps, and the photos are deleted once read.
        </p>

        {notice && <p className="text-sm text-teal-800">{notice}</p>}
        {error && <p className="text-sm text-red-700">{error}</p>}
        <div className="flex items-center gap-3">
          <button type="submit" disabled={!!busy}
            className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
            {busy ?? (withCall ? "Send the sheet and the call" : "Run the check")}
          </button>
          <Link href={prev ? `/advice-check/${prev.id}` : "/advice-check"} className="text-sm text-slate-600 hover:underline">Cancel</Link>
        </div>
      </form>
    </main>
  );
}

export default function NewAdviceCheckPage() {
  return (
    <Suspense fallback={<main className="p-8 text-slate-500">Loading…</main>}>
      <NewCheckForm />
    </Suspense>
  );
}
