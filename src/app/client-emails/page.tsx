"use client";

/**
 * Guy's two client emails (22 Dec 2026): the pre-call email after the Fact
 * Find and the post-sale email on the day. Fill in the form, see exactly
 * what the client would see, and send a test to yourself. Nothing typed
 * here is saved and nothing goes to a client.
 */
import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_PHONE, EMPTY_POLICY, type PostSaleInput, type PreCallInput, type SoldPolicy,
} from "@/lib/client-emails/templates";

type Kind = "pre_call" | "post_sale";
interface Info {
  advisers: { id: number; name: string }[];
  checks: { id: number; client_label: string; adviser_name: string | null; created_at: string }[];
  testTo: string[];
  documents: string[];
}
interface Preview { missing: string[]; subject: string | null; html: string | null }

const EMPTY_PRE: PreCallInput = { firstName: "", whoFor: "", callDate: "", callTime: "", clientPhone: "" };
const EMPTY_POST: PostSaleInput = { firstName: "", whoFor: "", reason: "", policies: [EMPTY_POLICY], beneficiary: "", trustForm: "attached" };
const input = "mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

export default function ClientEmailsPage() {
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("pre_call");
  const [adviser, setAdviser] = useState({ id: "", jobTitle: "", phone: DEFAULT_PHONE });
  const [pre, setPre] = useState(EMPTY_PRE);
  const [post, setPost] = useState(EMPTY_POST);
  const [checkId, setCheckId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetch("/api/client-emails", { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); setInfo(await r.json()); })
      .catch(() => setErr("This page didn't load. Refresh to try again."));
  }, []);

  const payload = useMemo(
    () => JSON.stringify({ kind, adviser, input: kind === "pre_call" ? pre : post }),
    [kind, adviser, pre, post],
  );

  // The preview follows the form, a moment after the typing stops.
  useEffect(() => {
    let alive = true;
    setNote(null);
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/client-emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload });
        const j = await r.json();
        if (!alive) return;
        if (!r.ok) { setErr(j.error ?? "The preview didn't load."); return; }
        setErr(null);
        setPreview(j);
      } catch { if (alive) setErr("The preview didn't load."); }
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [payload]);

  async function startFrom(id: string) {
    setCheckId(id);
    if (!id) return;
    const r = await fetch(`/api/client-emails?check=${id}`, { cache: "no-store" });
    if (!r.ok) { setErr("That advice check didn't load."); return; }
    const j = (await r.json()) as { firstName: string; adviserId: number | null; policies: SoldPolicy[] };
    // A new client: nothing typed for the last one carries over.
    setPost({ ...EMPTY_POST, firstName: j.firstName, policies: j.policies.length ? j.policies : [EMPTY_POLICY] });
    if (j.adviserId && info?.advisers.some((a) => a.id === j.adviserId)) setAdviser((a) => ({ ...a, id: String(j.adviserId) }));
  }

  async function sendTest() {
    setSending(true); setErr(null); setNote(null);
    try {
      const r = await fetch("/api/client-emails", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...JSON.parse(payload), action: "test" }),
      });
      const j = await r.json();
      if (!r.ok || !j.sentTo) setErr(j.error ?? "The test didn't send.");
      else setNote(`Test sent to ${j.sentTo.join(" and ")}.`);
    } catch { setErr("The test didn't send."); }
    setSending(false);
  }

  const setPolicy = (n: number, change: Partial<SoldPolicy>) =>
    setPost((x) => ({ ...x, policies: x.policies.map((p, i) => (i === n ? { ...p, ...change } : p)) }));
  const anyTrust = post.policies.some((p) => p.trust);

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6">
      <h1 className="text-xl font-semibold text-slate-900">Client emails</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        In test. Emails go to {info?.testTo.length ? info.testTo.join(" and ") : "you"} only, never to a client, and nothing you type here is saved.
      </p>

      <div className="mt-4 inline-flex rounded border border-slate-300 bg-white p-0.5" role="group" aria-label="Which email">
        {([["pre_call", "Before the next call"], ["post_sale", "After the sale"]] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`rounded px-3 py-1.5 text-sm font-medium ${kind === k ? "bg-teal-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <div className="space-y-4">
          {kind === "post_sale" && (
            <Field label="Start from an advice check" hint="Fills in the first name, adviser and each policy. Check them against what was sold.">
              <select className={input} value={checkId} onChange={(e) => startFrom(e.target.value)}>
                <option value="">Type it in myself</option>
                {info?.checks.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.client_label}{c.adviser_name ? `, ${c.adviser_name}` : ""}, {new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Client's first name">
            <input className={input} value={kind === "pre_call" ? pre.firstName : post.firstName} autoComplete="off"
              onChange={(e) => (kind === "pre_call" ? setPre({ ...pre, firstName: e.target.value }) : setPost({ ...post, firstName: e.target.value }))} />
          </Field>
          <Field label="Who it is for" hint="As it should read in the email, for example: your wife and two boys">
            <input className={input} value={kind === "pre_call" ? pre.whoFor : post.whoFor} autoComplete="off"
              onChange={(e) => (kind === "pre_call" ? setPre({ ...pre, whoFor: e.target.value }) : setPost({ ...post, whoFor: e.target.value }))} />
          </Field>

          {kind === "pre_call" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Next call date"><input type="date" className={input} value={pre.callDate} onChange={(e) => setPre({ ...pre, callDate: e.target.value })} /></Field>
                <Field label="Time"><input type="time" className={input} value={pre.callTime} onChange={(e) => setPre({ ...pre, callTime: e.target.value })} /></Field>
              </div>
              <Field label="Client's phone"><input type="tel" className={input} value={pre.clientPhone} autoComplete="off" onChange={(e) => setPre({ ...pre, clientPhone: e.target.value })} /></Field>
              <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">The five documents aren&apos;t loaded yet, so a test arrives without them:</p>
                <ul className="mt-1 list-disc pl-5">{info?.documents.map((d) => <li key={d}>{d}</li>)}</ul>
              </div>
            </>
          ) : (
            <>
              <Field label="Their reason, in their own words" hint="From the Fact Find sheet: what matters most to them. Exactly as they said it.">
                <textarea rows={3} maxLength={400} className={input} value={post.reason} onChange={(e) => setPost({ ...post, reason: e.target.value })} />
              </Field>
              {post.policies.map((p, n) => (
                <fieldset key={n} className="rounded border border-slate-200 bg-slate-50 p-3">
                  <legend className="px-1 text-sm font-semibold text-slate-800">{post.policies.length > 1 ? `Policy ${n + 1}` : "Policy"}</legend>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Cover type"><input className={input} value={p.cover} onChange={(e) => setPolicy(n, { cover: e.target.value })} /></Field>
                    <Field label="Insurer"><input className={input} value={p.insurer} onChange={(e) => setPolicy(n, { insurer: e.target.value })} /></Field>
                    <Field label="Amount"><input className={input} value={p.amount} onChange={(e) => setPolicy(n, { amount: e.target.value })} /></Field>
                    <Field label="Term"><input className={input} value={p.term} onChange={(e) => setPolicy(n, { term: e.target.value })} /></Field>
                    <Field label="Premium a month"><input className={input} value={p.premium} onChange={(e) => setPolicy(n, { premium: e.target.value })} /></Field>
                    <Field label="Who it's for, if different"><input className={input} value={p.whoFor} onChange={(e) => setPolicy(n, { whoFor: e.target.value })} /></Field>
                    <Field label="First payment"><input type="date" className={input} value={p.firstPayment} onChange={(e) => setPolicy(n, { firstPayment: e.target.value })} /></Field>
                    <Field label="Starts"><input type="date" className={input} value={p.startDate} onChange={(e) => setPolicy(n, { startDate: e.target.value })} /></Field>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">No dates yet? Leave them blank and the email says the insurer will confirm them.</p>
                  <div className="mt-3 flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={p.trust} onChange={(e) => setPolicy(n, { trust: e.target.checked })} /> Going into trust
                    </label>
                    {post.policies.length > 1 && (
                      <button type="button" className="text-sm text-red-700 hover:underline"
                        onClick={() => setPost({ ...post, policies: post.policies.filter((_, i) => i !== n) })}>Remove policy</button>
                    )}
                  </div>
                </fieldset>
              ))}
              {post.policies.length < 8 && (
                <button type="button" className="text-sm font-medium text-teal-800 hover:underline"
                  onClick={() => setPost({ ...post, policies: [...post.policies, EMPTY_POLICY] })}>Add another policy</button>
              )}
              {anyTrust && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Trust beneficiary"><input className={input} value={post.beneficiary} onChange={(e) => setPost({ ...post, beneficiary: e.target.value })} /></Field>
                  <Field label="The trust form">
                    <select className={input} value={post.trustForm} onChange={(e) => setPost({ ...post, trustForm: e.target.value === "sent" ? "sent" : "attached" })}>
                      <option value="attached">is attached</option>
                      <option value="sent">has been sent</option>
                    </select>
                  </Field>
                </div>
              )}
            </>
          )}

          <fieldset className="rounded border border-slate-200 bg-slate-50 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">From</legend>
            <div className="space-y-3">
              <Field label="Adviser">
                <select className={input} value={adviser.id} onChange={(e) => setAdviser({ ...adviser, id: e.target.value })}>
                  <option value="">Choose</option>
                  {info?.advisers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Job title"><input className={input} value={adviser.jobTitle} onChange={(e) => setAdviser({ ...adviser, jobTitle: e.target.value })} /></Field>
                <Field label="Phone"><input type="tel" className={input} value={adviser.phone} onChange={(e) => setAdviser({ ...adviser, phone: e.target.value })} /></Field>
              </div>
            </div>
          </fieldset>
        </div>

        <div className="lg:sticky lg:top-16 lg:self-start">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={sendTest} disabled={sending || !preview?.html}
              className="rounded bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50">
              {sending ? "Sending" : "Send me a test"}
            </button>
            <p role="status" className="text-sm text-slate-600">
              {note ?? (preview?.missing.length ? `Still needed: ${preview.missing.join(", ")}.` : preview?.subject ? <>Subject: <strong className="font-medium text-slate-900">{preview.subject}</strong></> : "")}
            </p>
          </div>
          {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
          {preview?.html
            ? <iframe title="What the client would see" sandbox="" srcDoc={preview.html} className="mt-3 h-[78vh] w-full rounded border border-slate-200 bg-white" />
            : <div className="mt-3 flex h-64 items-center justify-center rounded border border-dashed border-slate-300 text-sm text-slate-500">The email appears here once the form is filled in.</div>}
        </div>
      </div>
    </main>
  );
}
