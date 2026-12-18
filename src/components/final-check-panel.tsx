"use client";

/**
 * Final Sales Check (Poz, 18 Dec 2026). Poz's last sign-off on a sale once
 * the application is in. She ticks each point she has confirmed; the check
 * is only saved once every point is ticked, with her name and the time.
 * An undo is allowed and kept in the deal's history.
 */
import { useState } from "react";
import { FINAL_CHECK_POINTS, type Deal } from "@/lib/reci/schema";

export function whoName(username: string | null | undefined): string {
  if (!username) return "";
  return username.charAt(0).toUpperCase() + username.slice(1);
}

export function whenText(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function FinalCheckPanel({ deal, onClose }: { deal: Deal; onClose: (changed: boolean) => void }) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const done = !!deal.final_check_at;
  const allTicked = FINAL_CHECK_POINTS.every((p) => ticked.has(p.key));

  function toggle(key: string) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  async function save(method: "POST" | "DELETE") {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/reci/deals/${deal.id}/final-check`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify({ points: Array.from(ticked) }) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      onClose(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "save failed");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/40 p-4"
      onPointerDown={(e) => e.stopPropagation()}>
      <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
        <header className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="font-semibold">Final sales check: {deal.client}</h2>
          <button type="button" onClick={() => onClose(false)} className="text-slate-400 hover:text-slate-700">✕</button>
        </header>
        <div className="space-y-3 p-4 text-sm">
          {done ? (
            <>
              <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-900">
                Final sales check completed by {whoName(deal.final_check_by)} on {whenText(deal.final_check_at)}.
                Every point below was confirmed.
              </div>
              <ul className="list-disc space-y-1 pl-5 text-slate-700">
                {FINAL_CHECK_POINTS.map((p) => <li key={p.key}>{p.label}</li>)}
              </ul>
              <p className="text-xs text-slate-500">
                Undo only if it was ticked by mistake. The undo is kept in the deal&apos;s history with your name.
              </p>
            </>
          ) : (
            <>
              <p className="text-slate-600">Tick each point once you&apos;ve confirmed it. The check saves with your name and the time.</p>
              <div className="space-y-2">
                {FINAL_CHECK_POINTS.map((p) => (
                  <label key={p.key} className="flex cursor-pointer items-start gap-2">
                    <input type="checkbox" className="mt-0.5" checked={ticked.has(p.key)} onChange={() => toggle(p.key)} />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          {err && <p className="text-red-700">{err}</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t px-4 py-3">
          <button type="button" onClick={() => onClose(false)}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100">
            Close
          </button>
          {done ? (
            <button type="button" disabled={busy} onClick={() => save("DELETE")}
              className="rounded border border-rose-300 bg-white px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-50">
              {busy ? "Saving…" : "Undo final check"}
            </button>
          ) : (
            <button type="button" disabled={busy || !allTicked} onClick={() => save("POST")}
              className="rounded bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-40">
              {busy ? "Saving…" : "Final sales check completed"}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
