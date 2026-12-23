"use client";

/**
 * Guy's four client emails (22 and 23 Dec 2026): one of three after the
 * first call, and the post-sale email on the day. Fill in the form, see
 * exactly what the client would see, then send. While it's in test, an
 * email only ever goes to the person signed in and nothing is saved.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { allowedReasons, CALL_TIMES, emailLabel, EMAILS, reasonGroups, WHO_FOR, type Kind } from "@/lib/client-emails/lists";
import { clockTime, documentsFor, EMPTY_INPUT, EMPTY_POLICY, type EmailInput, type SoldPolicy } from "@/lib/client-emails/templates";
import { CallDatePicker } from "./call-date-picker";

interface Sent {
  id: number; kind: Kind; first_name: string; client_email: string; reasons: string[]; adviser_id: number; adviser_name: string;
  status: "sending" | "sent" | "failed"; created_at: string;
}
interface Info {
  live: boolean;
  /** Signed in as a seller, so everything here is their own. */
  own: boolean;
  sellers: { id: number; name: string; jobTitle: string; phone: string; email: string }[];
  checks: { id: number; client_label: string; adviser_name: string | null; created_at: string }[];
  sent: Sent[];
  testTo: string[];
}
interface Preview { missing: string[]; subject: string | null; html: string | null }

const input = "mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600";
const primary = "rounded bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "rounded border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const shortDate = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
const dateAndTime = (s: string) => new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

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
  const [kind, setKind] = useState<Kind>("two_calls");
  const [sellerId, setSellerId] = useState("");
  const [form, setForm] = useState<EmailInput>(EMPTY_INPUT);
  const [clientEmail, setClientEmail] = useState("");
  const [checkId, setCheckId] = useState("");
  const [preview, setPreview] = useState<(Preview & { of: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  /** The confirm step. sendKey is made once per confirm, so one confirm can only ever send once. */
  const [confirm, setConfirm] = useState<{ sendKey: string; sentBefore: string | null } | null>(null);

  const [opened, setOpened] = useState<{ id: number; subject: string; body_text: string; documents: string[] } | null>(null);

  const load = useCallback(() => {
    fetch("/api/client-emails", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const j = (await r.json()) as Info;
        setInfo(j);
        if (j.own) setSellerId(String(j.sellers[0].id));
      })
      .catch(() => setErr("This page didn't load. Refresh to try again."));
  }, []);
  useEffect(load, [load]);

  const payload = useMemo(() => JSON.stringify({ kind, adviserId: Number(sellerId) || null, input: form }), [kind, sellerId, form]);
  const ready = preview?.of === payload && !!preview.html;

  // The preview follows the form, a moment after the typing stops.
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/client-emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload });
        const j = await r.json();
        if (!alive) return;
        if (!r.ok) { setErr(j.error ?? "The preview didn't load."); return; }
        setErr(null);
        setPreview({ ...j, of: payload });
      } catch { if (alive) setErr("The preview didn't load."); }
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [payload]);
  // Anything changed after "Send to client" means checking it again.
  useEffect(() => setConfirm(null), [payload, clientEmail]);

  const set = (change: Partial<EmailInput>) => { setNote(null); setForm((x) => ({ ...x, ...change })); };
  const setPolicy = (n: number, change: Partial<SoldPolicy>) =>
    set({ policies: form.policies.map((p, i) => (i === n ? { ...p, ...change } : p)) });

  function startAgain() {
    setNote(null); setForm(EMPTY_INPUT); setClientEmail(""); setCheckId("");
  }
  const sameName = (a: string, b: string) => a.trim().toLowerCase().split(/\s+/)[0] === b.trim().toLowerCase().split(/\s+/)[0];
  async function fromCheck(id: string) {
    setCheckId(id);
    if (!id) return;
    const r = await fetch(`/api/client-emails?check=${id}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setErr("That advice check didn't load."); return; }
    const j = (await r.json()) as { firstName: string; adviserId: number | null; policies: SoldPolicy[] };
    // The address is always cleared: one client's policies must never go to the last client's email.
    setClientEmail("");
    set({
      ...EMPTY_INPUT, firstName: j.firstName, policies: j.policies.length ? j.policies : [EMPTY_POLICY],
      reasons: sameName(form.firstName, j.firstName) ? form.reasons : [],
    });
    if (info?.sellers.some((s) => s.id === j.adviserId)) setSellerId(String(j.adviserId));
  }
  function fromEarlier(id: string) {
    const e = info?.sent.find((s) => s.id === Number(id));
    if (!e) return;
    const same = sameName(form.firstName, e.first_name);
    if (!same) setCheckId("");
    set({ ...(same ? form : EMPTY_INPUT), firstName: e.first_name, reasons: e.reasons });
    setClientEmail(e.client_email); setSellerId(String(e.adviser_id));
  }

  async function post(extra: object, failed: string): Promise<{ ok: boolean; body: { error?: string; sentTo?: string[]; sentBefore?: string } }> {
    setBusy(true); setErr(null); setNote(null);
    try {
      const r = await fetch("/api/client-emails", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...JSON.parse(payload), ...extra }),
      });
      return { ok: r.ok, body: await r.json() };
    } catch { return { ok: false, body: { error: failed } }; } finally { setBusy(false); }
  }
  async function sendTest() {
    const { ok, body } = await post({ action: "test" }, "The test didn't send.");
    if (ok) setNote(`Test sent to ${body.sentTo!.join(" and ")}.`); else setErr(body.error ?? "The test didn't send.");
  }
  async function sendToClient() {
    if (!confirm) return;
    const { ok, body } = await post(
      { action: "send", clientEmail, sendKey: confirm.sendKey, again: confirm.sentBefore !== null, checkId: Number(checkId) || null },
      "The connection dropped, so check the list below before sending it again.",
    );
    if (body.sentBefore) { setConfirm({ ...confirm, sentBefore: body.sentBefore }); return; }
    setConfirm(null);
    if (ok) {
      // Emails 1 to 3 leave the form for email 4. After that, the client is finished with.
      if (kind === "post_sale") startAgain();
      setNote(`Sent to ${body.sentTo!.join(" and ")}.`);
    } else setErr(body.error ?? "The email didn't send.");
    load();
  }
  async function openSent(id: number) {
    const r = await fetch(`/api/client-emails?sent=${id}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setErr("That email didn't load."); return; }
    setOpened({ id, ...(await r.json()) });
  }

  const email = EMAILS.find((e) => e.kind === kind)!;
  const groups = reasonGroups(kind);
  const reasons = allowedReasons(kind, form.reasons);
  const seller = info?.sellers.find((s) => s.id === Number(sellerId));
  const documents = documentsFor(kind);
  // Emails 1 and 2 that haven't been followed by a post-sale email yet.
  const waiting = (info?.sent ?? []).filter((e) => (e.kind === "one_call" || e.kind === "two_calls") && e.status === "sent"
    && !info!.sent.some((x) => x.kind === "post_sale" && x.status !== "failed" && x.client_email === e.client_email));

  const reasonOptions = (not?: string) => groups.map((g) => (
    <optgroup key={g.group} label={g.group}>
      {g.reasons.filter((r) => r !== not).map((r) => <option key={r} value={r}>{r}</option>)}
    </optgroup>
  ));

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-6">
      <h1 className="text-xl font-semibold text-slate-900">Client emails</h1>
      {info && !info.live && (
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          In test, so please use made-up details. Emails go to {info.testTo.join(" and ") || "you"} only, never to a client, and nothing you type here is saved.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {([["Before the sale", EMAILS.filter((e) => e.kind !== "post_sale")], ["After the sale", EMAILS.filter((e) => e.kind === "post_sale")]] as const).map(([title, list]) => (
          <div key={title} role="group" aria-label={title}>
            <p className="text-xs font-medium text-slate-500">{title}</p>
            <div className="mt-1 inline-flex rounded border border-slate-300 bg-white p-0.5">
              {list.map((e) => (
                <button key={e.kind} type="button" aria-pressed={kind === e.kind} onClick={() => { setNote(null); setKind(e.kind); }}
                  className={`rounded px-3 py-1.5 text-sm font-medium ${kind === e.kind ? "bg-teal-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                  {e.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-slate-700">{email.when}{email.next && <strong className="font-medium"> {email.next}</strong>}</p>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <div className="space-y-4">
          {kind === "post_sale" && (
            <Field label="Fill in the policies from an advice check" hint="Check them against what was sold.">
              <select className={input} value={checkId} onChange={(e) => fromCheck(e.target.value)}>
                <option value="">Type them in myself</option>
                {info?.checks.map((c) => (
                  <option key={c.id} value={c.id}>{c.client_label}{c.adviser_name && !info.own ? `, ${c.adviser_name}` : ""}, {shortDate(c.created_at)}</option>
                ))}
              </select>
            </Field>
          )}
          {kind === "post_sale" && waiting.length > 0 && (
            <Field label="Client you've already emailed" hint="Fills in their name, email address and the reason you picked.">
              <select className={input} value="" onChange={(e) => fromEarlier(e.target.value)}>
                <option value="">Choose</option>
                {waiting.map((e) => <option key={e.id} value={e.id}>{e.first_name}, {e.client_email}, {shortDate(e.created_at)}</option>)}
              </select>
            </Field>
          )}

          <Field label="Client's first name"><input className={input} value={form.firstName} autoComplete="off" onChange={(e) => set({ firstName: e.target.value })} /></Field>
          {info?.live && (
            <Field label="Client's email"><input type="email" className={input} value={clientEmail} autoComplete="off" onChange={(e) => { setNote(null); setClientEmail(e.target.value.trim()); }} /></Field>
          )}

          {(kind === "two_calls" || kind === "post_sale") && (
            <>
              <Field label="Reason">
                <select className={input} value={reasons[0] ?? ""} onChange={(e) => set({ reasons: [e.target.value, reasons[1]].filter(Boolean) })}>
                  <option value="">Choose</option>
                  {reasonOptions(reasons[1])}
                </select>
              </Field>
              {reasons.length > 0 && (
                <Field label="Second reason (optional)">
                  <select className={input} value={reasons[1] ?? ""} onChange={(e) => set({ reasons: [reasons[0], e.target.value].filter(Boolean) })}>
                    <option value="">None</option>
                    {reasonOptions(reasons[0])}
                  </select>
                </Field>
              )}
            </>
          )}

          {kind === "two_calls" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="text-sm font-medium text-slate-700">Next call date<CallDatePicker className={input} value={form.callDate} onChange={(callDate) => set({ callDate })} /></div>
                <Field label="Time">
                  <select className={input} value={form.callTime} onChange={(e) => set({ callTime: e.target.value })}>
                    <option value="">Choose</option>
                    {CALL_TIMES.map((t) => <option key={t} value={t}>{clockTime(t)}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Client's phone"><input type="tel" className={input} value={form.clientPhone} autoComplete="off" onChange={(e) => set({ clientPhone: e.target.value })} /></Field>
            </>
          )}

          {kind === "post_sale" && (
            <>
              <Field label="Why they did it, in their own words" hint="Type what the client actually said, word for word.">
                <textarea rows={3} maxLength={400} className={input} value={form.ownWords} onChange={(e) => set({ ownWords: e.target.value })} />
              </Field>
              {form.policies.map((p, n) => (
                <fieldset key={n} className="rounded border border-slate-200 bg-slate-50 p-3">
                  <legend className="px-1 text-sm font-semibold text-slate-800">{form.policies.length > 1 ? `Policy ${n + 1}` : "Policy"}</legend>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Cover type"><input className={input} value={p.cover} onChange={(e) => setPolicy(n, { cover: e.target.value })} /></Field>
                    <Field label="Insurer"><input className={input} value={p.insurer} onChange={(e) => setPolicy(n, { insurer: e.target.value })} /></Field>
                    <Field label="Amount"><input className={input} value={p.amount} onChange={(e) => setPolicy(n, { amount: e.target.value })} /></Field>
                    <Field label="Who it's for">
                      <select className={input} value={p.whoFor} onChange={(e) => setPolicy(n, { whoFor: e.target.value })}>
                        <option value="">Choose</option>
                        {WHO_FOR.map((w) => <option key={w} value={w}>{w}</option>)}
                      </select>
                    </Field>
                    <Field label="Term"><input className={input} value={p.term} onChange={(e) => setPolicy(n, { term: e.target.value })} /></Field>
                    <Field label="Premium a month"><input className={input} value={p.premium} onChange={(e) => setPolicy(n, { premium: e.target.value })} /></Field>
                    <Field label="First payment"><input type="date" className={input} value={p.firstPayment} onChange={(e) => setPolicy(n, { firstPayment: e.target.value })} /></Field>
                    <Field label="Starts"><input type="date" className={input} value={p.startDate} onChange={(e) => setPolicy(n, { startDate: e.target.value })} /></Field>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">No dates yet? Leave them blank and the email says the insurer will confirm them.</p>
                  {form.policies.length > 1 && (
                    <button type="button" className="mt-2 text-sm text-red-700 hover:underline" onClick={() => set({ policies: form.policies.filter((_, i) => i !== n) })}>Remove policy</button>
                  )}
                </fieldset>
              ))}
              {form.policies.length < 8 && (
                <button type="button" className="text-sm font-medium text-teal-800 hover:underline" onClick={() => set({ policies: [...form.policies, EMPTY_POLICY] })}>Add another policy</button>
              )}
            </>
          )}

          {!info?.own && (
            <Field label="Adviser">
              <select className={input} value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
                <option value="">Choose</option>
                {info?.sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          )}
          {seller && <p className="text-sm text-slate-600">From {seller.name}, {seller.jobTitle}, {seller.phone}. Replies go to {seller.email}.</p>}
          <button type="button" className="text-sm font-medium text-teal-800 hover:underline" onClick={startAgain}>Clear the form for a new client</button>
        </div>

        <div className="lg:sticky lg:top-16 lg:self-start">
          <div className="flex flex-wrap items-center gap-3">
            {info?.live && (
              <button type="button" className={primary} disabled={busy || !ready || !clientEmail || !!confirm}
                onClick={() => setConfirm({ sendKey: crypto.randomUUID(), sentBefore: null })}>Send to client</button>
            )}
            <button type="button" onClick={sendTest} disabled={busy || !ready} className={info?.live ? secondary : primary}>Send me a test</button>
            <p role="status" className="text-sm text-slate-600">
              {note ?? (preview?.missing.length ? `Still needed: ${preview.missing.join(", ")}.`
                : info?.live && !clientEmail ? "Still needed: client's email."
                : preview?.subject ? <>Subject: <strong className="font-medium text-slate-900">{preview.subject}</strong></> : "")}
            </p>
          </div>
          {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
          {confirm && seller && (
            <div role="group" aria-label="Check before sending" className="mt-3 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="font-semibold">{confirm.sentBefore ? `This address already had this email on ${dateAndTime(confirm.sentBefore)}. Send it again?` : "Check the address. An email can't be called back."}</p>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
                <dt>To</dt><dd className="break-all font-semibold">{form.firstName.trim()}, {clientEmail}</dd>
                <dt>Email</dt><dd>{email.label}</dd>
                <dt>Replies to</dt><dd className="break-all">{seller.email}</dd>
                <dt>Attached</dt><dd>{documents.length ? documents.join(", ") : "Nothing"}</dd>
              </dl>
              <div className="mt-3 flex gap-3">
                <button type="button" className={primary} disabled={busy} onClick={sendToClient}>{busy ? "Sending" : confirm.sentBefore ? "Send it again" : "Send it now"}</button>
                <button type="button" className={secondary} disabled={busy} onClick={() => setConfirm(null)}>Go back</button>
              </div>
            </div>
          )}
          {preview?.html
            ? <iframe title="What the client would see" sandbox="" srcDoc={preview.html} className="mt-3 h-[78vh] w-full rounded border border-slate-200 bg-white" />
            : <div className="mt-3 flex h-64 items-center justify-center rounded border border-dashed border-slate-300 text-sm text-slate-500">The email appears here once the form is filled in.</div>}
          {preview?.html && documents.length > 0 && <p className="mt-2 text-sm text-slate-600">Attached: {documents.join(", ")}.</p>}
        </div>
      </div>

      {info?.live && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-slate-900">Sent in the last 90 days</h2>
          {info.sent.length === 0 ? <p className="mt-1 text-sm text-slate-600">Nothing has been sent yet.</p> : (
            <div className="mt-2 overflow-x-auto rounded border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>{["When", "Client", "Email", ...(info.own ? [] : ["Adviser"]), "Result", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {info.sent.map((e) => (
                    <tr key={e.id} className="border-t border-slate-100">
                      <td className="whitespace-nowrap px-3 py-2">{dateAndTime(e.created_at)}</td>
                      <td className="px-3 py-2">{e.first_name}, {e.client_email}</td>
                      <td className="px-3 py-2">{emailLabel(e.kind)}</td>
                      {!info.own && <td className="px-3 py-2">{e.adviser_name}</td>}
                      <td className={`px-3 py-2 ${e.status === "sent" ? "" : "font-medium text-red-700"}`}>{e.status === "sent" ? "Sent" : e.status === "failed" ? "Not sent" : "Not confirmed"}</td>
                      <td className="px-3 py-2 text-right"><button type="button" className="font-medium text-teal-800 hover:underline" onClick={() => openSent(e.id)}>View</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {opened && (
            <div className="mt-3 rounded border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-4">
                <p className="font-semibold text-slate-900">{opened.subject}</p>
                <button type="button" className="text-sm font-medium text-teal-800 hover:underline" onClick={() => setOpened(null)}>Close</button>
              </div>
              {opened.documents.length > 0 && <p className="mt-1 text-sm text-slate-600">Attached: {opened.documents.join(", ")}.</p>}
              <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-slate-800">{opened.body_text}</pre>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
