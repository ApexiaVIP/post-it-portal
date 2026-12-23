"use client";

/**
 * TopQuote's ten client emails (Guy and James Evans, 22 and 23 Dec 2026):
 * after the first call, on the day of the sale, and when an insurer decides
 * on a referred application. Tick the cover, pick the email, fill in the form,
 * see exactly what the client would see, then send. While it's in test, an
 * email only ever goes to the person signed in and nothing is saved.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CALL_TIMES, emailLabel, EMAILS, kindFits, POSTPONED_FOR, PRODUCTS, reasonGroups, stageOf, STAGES, usesReason, WHO_FOR, type Kind, type Product,
} from "@/lib/client-emails/lists";
import { formatLongDate } from "@/lib/reci/welcome-email";
import type { Reminder } from "@/lib/client-emails/reminders";
import { clockTime, documentsFor, EMPTY_INPUT, EMPTY_POLICY, policiesFor, POLICY_FIELDS, reasonsFor, type EmailInput, type SoldPolicy } from "@/lib/client-emails/templates";
import { CallDatePicker } from "./call-date-picker";

interface Sent {
  id: number; kind: Kind; first_name: string; client_email: string; reasons: string[]; adviser_id: number; adviser_name: string;
  status: "sending" | "sent" | "failed"; created_at: string; products: Product[]; joint: boolean; childrens_ci: boolean;
  /** Only on 4B, so 5A to 5D can start from them. */
  policies: SoldPolicy[];
  reminder: Reminder | null;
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
const checkbox = "h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600";
const tab = (on: boolean) => `rounded px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent ${on ? "bg-teal-700 text-white" : "text-slate-700 hover:bg-slate-100"}`;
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

const MAX_POLICIES = 8;
const DATES = ["firstPayment", "startDate"];
const POLICY_LABELS: Record<keyof SoldPolicy, string> = {
  cover: "Cover type", insurer: "Insurer", amount: "Amount", whoFor: "Who it's for", term: "Term", premium: "Premium a month",
  firstPayment: "First payment", startDate: "Starts", newPremium: "New price (a month)", changes: "Changes to the cover", units: "Units", maxBenefit: "Maximum benefit",
};
function policyHint(kind: Kind, field: keyof SoldPolicy): string | undefined {
  if (field === "maxBenefit") return "In pounds, for any one accident or hospital stay.";
  if (field === "firstPayment" && kind === "sale_referred") return "Leave it blank if you don't know it yet.";
  if (field === "changes") return "Any exclusions or other changes, in plain words. Type None if there aren't any.";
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
    set(kind === "metlife" ? { metlife: { ...form.metlife, ...change } } : { policies: form.policies.map((p, i) => (i === n ? { ...p, ...change } : p)) });
  /** Changing the cover can rule out the email that's open, so move to the one that fits. */
  function setCover(products: Product[], change: Partial<EmailInput> = {}) {
    set({ ...change, products });
    if (!kindFits(kind, products)) setKind(kind === "metlife" ? "sale_accepted" : "metlife");
  }

  function startAgain() {
    setNote(null); setForm(EMPTY_INPUT); setClientEmail(""); setCheckId("");
  }
  const sameName = (a: string, b: string) => a.trim().toLowerCase().split(/\s+/)[0] === b.trim().toLowerCase().split(/\s+/)[0];
  async function fromCheck(id: string) {
    setCheckId(id);
    if (!id) return;
    const r = await fetch(`/api/client-emails?check=${id}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setErr("That advice check didn't load."); return; }
    const j = (await r.json()) as Pick<EmailInput, "firstName" | "products" | "joint" | "policies" | "metlife"> & { adviserId: number | null };
    // The address is always cleared: one client's policies must never go to the last client's email.
    setClientEmail("");
    const same = sameName(form.firstName, j.firstName);
    setCover(j.products, {
      ...EMPTY_INPUT, firstName: j.firstName, joint: j.joint, policies: j.policies, metlife: j.metlife,
      ...(same ? { reasons: form.reasons, metlifeReasons: form.metlifeReasons, childrensCi: form.childrensCi } : {}),
    });
    if (info?.sellers.some((s) => s.id === j.adviserId)) setSellerId(String(j.adviserId));
  }
  function fromEarlier(id: string) {
    const e = info?.sent.find((s) => s.id === Number(id));
    if (!e) return;
    const same = sameName(form.firstName, e.first_name);
    if (!same) setCheckId("");
    set({
      ...(same ? form : EMPTY_INPUT), firstName: e.first_name, reasons: e.reasons,
      products: e.products, joint: e.joint, childrensCi: e.childrens_ci,
      ...(e.policies.length ? { policies: e.policies } : {}),
    });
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
      // Emails 1 to 3 leave the form for the next one. After that, start clean so two clients can't mix.
      if (afterSale) startAgain();
      setNote(`Sent to ${body.sentTo!.join(" and ")}.`);
    } else setErr(body.error ?? "The email didn't send.");
    load();
  }
  async function stopReminders(e: Sent) {
    if (!window.confirm(`Stop reminders about ${e.first_name}, ${e.client_email}?`)) return;
    const r = await fetch("/api/client-emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop-reminders", id: e.id }) }).catch(() => null);
    if (!r?.ok) setErr("The reminders didn't stop. Refresh and try again.");
    load();
  }
  async function openSent(id: number) {
    const r = await fetch(`/api/client-emails?sent=${id}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setErr("That email didn't load."); return; }
    setOpened({ id, ...(await r.json()) });
  }

  const email = EMAILS.find((e) => e.kind === kind)!;
  const afterSale = stageOf(kind) !== "Before the sale";
  const deciding = stageOf(kind) === "When the insurer decides";
  const groups = reasonGroups(kind, form);
  const reasons = reasonsFor(kind, form);
  const setReasons = (picked: (string | undefined)[]) => {
    const list = picked.filter((r): r is string => !!r);
    set(kind === "metlife" ? { metlifeReasons: list } : { reasons: list });
  };
  const reasonNotes = groups.filter((g) => g.note && g.reasons.some((r) => reasons.includes(r))).map((g) => g.note).join(" ");
  const policies = policiesFor(kind, form);
  const seller = info?.sellers.find((s) => s.id === Number(sellerId));
  const documents = documentsFor(kind);
  // 4A and 4B start from an email 1 or 2 that hasn't had one yet; 5A to 5D from any 4B, as it may cover two insurers.
  const sentOk = (info?.sent ?? []).filter((e) => e.status !== "failed");
  const earlier = deciding ? sentOk.filter((e) => e.kind === "sale_referred")
    : kind === "sale_accepted" || kind === "sale_referred"
      ? sentOk.filter((e) => (e.kind === "one_call" || e.kind === "two_calls")
        && !sentOk.some((x) => (x.kind === "sale_accepted" || x.kind === "sale_referred") && x.client_email === e.client_email))
      : [];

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

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-slate-700">What cover is it? Tick everything that applies.</legend>
        <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-900">
          {PRODUCTS.map((p) => (
            <label key={p.type} className="inline-flex items-center gap-2">
              <input type="checkbox" className={checkbox} checked={form.products.includes(p.type)}
                onChange={(e) => setCover(e.target.checked ? [...form.products, p.type] : form.products.filter((x) => x !== p.type))} />
              {p.label}
            </label>
          ))}
        </div>
        {form.products.some((p) => p !== "metlife") && (
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-900">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" className={checkbox} checked={form.joint} onChange={(e) => set({ joint: e.target.checked })} />Joint policy
            </label>
            {form.products.includes("ci") && (
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" className={checkbox} checked={form.childrensCi} onChange={(e) => set({ childrensCi: e.target.checked })} />Children&apos;s cover on the critical illness
              </label>
            )}
          </div>
        )}
        <p className="mt-1.5 text-xs text-slate-500">Only the reasons and emails that fit can be picked.</p>
      </fieldset>

      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
        {STAGES.map((stage) => (
          <div key={stage} role="group" aria-label={stage}>
            <p className="text-xs font-medium text-slate-500">{stage}</p>
            <div className="mt-1 inline-flex flex-wrap rounded border border-slate-300 bg-white p-0.5">
              {EMAILS.filter((e) => e.stage === stage).map((e) => {
                const fits = kindFits(e.kind, form.products);
                return (
                  <button key={e.kind} type="button" aria-pressed={kind === e.kind} disabled={!fits} onClick={() => { setNote(null); setKind(e.kind); }}
                    title={fits ? undefined : e.kind === "metlife" ? "Tick MetLife to use this one" : "MetLife plans have their own email"} className={tab(kind === e.kind)}>
                    {e.tab}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-slate-700">
        {email.ringFirst && <strong className="font-medium">Ring the client first. </strong>}{email.when}{email.next && <strong className="font-medium"> {email.next}</strong>}
      </p>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <div className="space-y-4">
          {afterSale && (
            <Field label="Fill in the policies from an advice check" hint="Check them against what was sold.">
              <select className={input} value={checkId} onChange={(e) => fromCheck(e.target.value)}>
                <option value="">Type them in myself</option>
                {info?.checks.map((c) => (
                  <option key={c.id} value={c.id}>{c.client_label}{c.adviser_name && !info.own ? `, ${c.adviser_name}` : ""}, {shortDate(c.created_at)}</option>
                ))}
              </select>
            </Field>
          )}
          {earlier.length > 0 && (
            <Field label="Client you've already emailed" hint={`Fills in their name, email address, ${deciding ? "reason and policies" : "and the reason you picked"}.`}>
              <select className={input} value="" onChange={(e) => fromEarlier(e.target.value)}>
                <option value="">Choose</option>
                {earlier.map((e) => <option key={e.id} value={e.id}>{e.first_name}, {e.client_email}, {shortDate(e.created_at)}</option>)}
              </select>
            </Field>
          )}

          <Field label="Client's first name"><input className={input} value={form.firstName} autoComplete="off" onChange={(e) => set({ firstName: e.target.value })} /></Field>
          {info?.live && (
            <Field label="Client's email"><input type="email" className={input} value={clientEmail} autoComplete="off" onChange={(e) => { setNote(null); setClientEmail(e.target.value.trim()); }} /></Field>
          )}

          {usesReason(kind) && (
            <>
              <Field label="Reason" hint={reasonNotes || (form.products.length === 0 ? "Tick the cover first to see the reasons that fit." : "It has to match the fact find and the Suitability Report.")}>
                <select className={input} value={reasons[0] ?? ""} onChange={(e) => setReasons([e.target.value, reasons[1]])}>
                  <option value="">Choose</option>
                  {reasonOptions(reasons[1])}
                </select>
              </Field>
              {reasons.length > 0 && (
                <Field label="Second reason (optional)">
                  <select className={input} value={reasons[1] ?? ""} onChange={(e) => setReasons([reasons[0], e.target.value])}>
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

          {(kind === "sale_accepted" || kind === "sale_referred") && (
            <Field label="Why they did it, in their own words (optional)" hint="Only what the client actually said, word for word. Leave it blank and the email goes without it.">
              <textarea rows={3} maxLength={400} className={input} value={form.ownWords} onChange={(e) => set({ ownWords: e.target.value })} />
            </Field>
          )}
          {POLICY_FIELDS[kind].length > 0 && policies.map((p, n) => (
            <fieldset key={n} className="rounded border border-slate-200 bg-slate-50 p-3">
              <legend className="px-1 text-sm font-semibold text-slate-800">
                {policies.length > 1 ? `Policy ${n + 1}` : "Policy"}{(kind === "decision_declined" || kind === "decision_postponed") && p.cover ? `: ${p.cover}` : ""}
              </legend>
              <div className="grid grid-cols-2 gap-3">
                {POLICY_FIELDS[kind].map((f) => {
                  const change = (e: { target: { value: string } }) => setPolicy(n, { [f]: e.target.value });
                  return (
                    <div key={f} className={f === "changes" ? "col-span-2" : ""}>
                      <Field label={kind === "decision_new_price" && f === "premium" ? "Price we applied for (a month)" : POLICY_LABELS[f]} hint={policyHint(kind, f)}>
                        {f === "whoFor" ? (
                          <select className={input} value={p.whoFor} onChange={change}>
                            <option value="">Choose</option>
                            {WHO_FOR.map((w) => <option key={w} value={w}>{w}</option>)}
                          </select>
                        ) : <input type={DATES.includes(f) ? "date" : "text"} className={input} value={p[f]} onChange={change} />}
                      </Field>
                    </div>
                  );
                })}
              </div>
              {policies.length > 1 && (
                <button type="button" className="mt-2 text-sm text-red-700 hover:underline" onClick={() => set({ policies: form.policies.filter((_, i) => i !== n) })}>Remove policy</button>
              )}
            </fieldset>
          ))}
          {(kind === "sale_accepted" || kind === "sale_referred") && (
            <p className="text-xs text-slate-500">If one policy is accepted and another is referred, send 4A with the accepted one and 4B with the other, and only tick the cover that each one is about.</p>
          )}
          {POLICY_FIELDS[kind].length > 0 && kind !== "metlife" && kind !== "decision_declined" && kind !== "decision_postponed" && form.policies.length < MAX_POLICIES && (
            <button type="button" className="text-sm font-medium text-teal-800 hover:underline" onClick={() => set({ policies: [...form.policies, EMPTY_POLICY] })}>Add another policy</button>
          )}
          {kind === "metlife" && (
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" className={checkbox} checked={form.metlifeChildCover} onChange={(e) => set({ metlifeChildCover: e.target.checked })} />They took MetLife&apos;s Child Cover add-on
            </label>
          )}
          {kind === "decision_new_price" && (
            <Field label="Offer ends"><input type="date" className={input} value={form.offerEnds} onChange={(e) => set({ offerEnds: e.target.value })} /></Field>
          )}
          {kind === "decision_postponed" && (
            <Field label="Postponed for">
              <select className={input} value={form.postponedFor} onChange={(e) => set({ postponedFor: e.target.value })}>
                <option value="">Choose</option>
                {Object.keys(POSTPONED_FOR).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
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
              {email.ringFirst && <p className="mt-1">Only send this once you've rung them.</p>}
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
                  <tr>{["When", "Client", "Email", ...(info.own ? [] : ["Adviser"]), "Result", "Next reminder", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {info.sent.map((e) => (
                    <tr key={e.id} className="border-t border-slate-100">
                      <td className="whitespace-nowrap px-3 py-2">{dateAndTime(e.created_at)}</td>
                      <td className="px-3 py-2">{e.first_name}, {e.client_email}</td>
                      <td className="px-3 py-2">{emailLabel(e.kind)}</td>
                      {!info.own && <td className="px-3 py-2">{e.adviser_name}</td>}
                      <td className={`px-3 py-2 ${e.status === "sent" ? "" : "font-medium text-red-700"}`}>{e.status === "sent" ? "Sent" : e.status === "failed" ? "Not sent" : "Not confirmed"}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {e.reminder && <>{formatLongDate(e.reminder.on)}{e.reminder.to === "customer_services" && ", Customer Services"} <button type="button" className="ml-2 font-medium text-teal-800 hover:underline" onClick={() => stopReminders(e)}>Stop reminders</button></>}
                      </td>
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
