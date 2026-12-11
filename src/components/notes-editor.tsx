"use client";

/**
 * The Concert Hub notes boxes (Jimmy and Poz, 11 Dec 2026): used for a new
 * notes check and for checking again after improving the notes.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { NOTE_KEYS, NOTE_LABEL, NOTE_HINT, NOTE_MAX_CHARS, wordCount, type Notes } from "@/lib/notes/shared";

export function NotesBoxes({ notes, onChange, disabled }: { notes: Notes; onChange: (n: Notes) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-4">
      {NOTE_KEYS.map((k) => (
        <div key={k}>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={`note-${k}`} className="text-sm font-semibold text-slate-800">{NOTE_LABEL[k]}</label>
            <span className="text-xs text-slate-500">{wordCount(notes[k])} words</span>
          </div>
          <p className="mb-1 text-xs text-slate-500">{NOTE_HINT[k].charAt(0).toUpperCase() + NOTE_HINT[k].slice(1)}.</p>
          <textarea
            id={`note-${k}`}
            value={notes[k]}
            disabled={disabled}
            maxLength={NOTE_MAX_CHARS}
            onChange={(e) => onChange({ ...notes, [k]: e.target.value })}
            rows={k === "recommendation" ? 9 : k === "other" ? 4 : 5}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm leading-relaxed focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 disabled:bg-slate-50"
          />
        </div>
      ))}
    </div>
  );
}

/** Sends the notes to be checked and opens the result. */
export function useSubmitNotes() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(body: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/notes-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      router.push(`/notes-check/${j.id}${j.scrubbed ? "?scrubbed=1" : ""}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't start the check");
      setBusy(false);
    }
  }
  return { submit, busy, err };
}
