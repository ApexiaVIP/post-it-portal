"use client";

/** The next call date, as in James Evans's demo: weekends, bank holidays and today can't be picked. */
import { useEffect, useRef, useState } from "react";
import { isCallDay, ukToday } from "@/lib/client-emails/lists";
import { dayAndDate } from "@/lib/client-emails/templates";

const pad = (n: number) => String(n).padStart(2, "0");

export function CallDatePicker({ value, onChange, className }: { value: string; onChange: (iso: string) => void; className: string }) {
  const today = ukToday();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState((value || today).slice(0, 7)); // yyyy-mm
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); opener.current?.focus(); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const blanks = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const move = (by: number) => setMonth(new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7));
  const arrow = "rounded px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-30";

  return (
    <div ref={box} className="relative">
      <button ref={opener} type="button" aria-haspopup="dialog" aria-expanded={open} className={`${className} text-left`}
        onClick={() => { setMonth((value || today).slice(0, 7)); setOpen(!open); }}>
        {value ? dayAndDate(value) : <span className="text-slate-500">Choose a day</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Next call date" className="absolute left-0 z-20 mt-1 w-72 rounded border border-slate-300 bg-white p-3 shadow-lg">
          <div className="flex items-center justify-between">
            <button type="button" aria-label="Previous month" disabled={month <= today.slice(0, 7)} className={arrow} onClick={() => move(-1)}>&lsaquo;</button>
            <span className="text-sm font-semibold text-slate-900">{first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</span>
            <button type="button" aria-label="Next month" className={arrow} onClick={() => move(1)}>&rsaquo;</button>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-0.5 text-center text-sm">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d} className="py-1 text-xs text-slate-500">{d}</span>)}
            {Array.from({ length: blanks }, (_, n) => <span key={`b${n}`} />)}
            {Array.from({ length: days }, (_, n) => {
              const iso = `${month}-${pad(n + 1)}`;
              return (
                <button key={iso} type="button" disabled={!isCallDay(iso, today)} aria-label={dayAndDate(iso)} aria-pressed={iso === value}
                  onClick={() => { onChange(iso); setOpen(false); opener.current?.focus(); }}
                  className={`rounded py-1.5 disabled:text-slate-300 ${iso === value ? "bg-teal-700 font-semibold text-white" : "text-slate-900 enabled:hover:bg-teal-50"}`}>
                  {n + 1}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">Weekends and bank holidays are greyed out.</p>
        </div>
      )}
    </div>
  );
}
