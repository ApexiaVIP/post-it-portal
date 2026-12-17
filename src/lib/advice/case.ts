/**
 * Where a case has got to (Poz, 16 and 17 Dec 2026). Safe in the browser.
 *
 * Every point on a finished check that needs something from the seller has
 * an answer box, so it can be dealt with there and then, with a note and who
 * and when, without keying the sheet again or running the check a third
 * time. An answer never clears a compliance concern on its own: a red line,
 * a missed disclosure or a problem with the fit needs Pauline's or Guy's OK.
 *
 * A case is red while the seller has something to do, amber once it is with
 * Pauline, and green only when she has confirmed it.
 */
import {
  DISCLOSURE_STATUS_LABEL, FROM_CALL_LABEL, GAP_LABEL, HOW_DEALT, RED_LINE_KIND_LABEL, summarise,
  type AdviceCheckResult, type GapItem, type PointHow, type PointResponse,
} from "./shared";
import { NOTE_KEYS, NOTE_LABEL, type NoteKey, type Notes } from "@/lib/notes/shared";

/** The score Concert Hub notes need before they go in (Jimmy and Poz, 11 and 16 Dec 2026). */
export const NOTES_PASS = 80;
/** The latest finished notes check on a case. */
export interface NotesScore { id: number; score: number | null }

export const POINT_KINDS = ["guy", "fit", "red_line", "disclosure", "confirm", "from_call", "not_on_sheet", "gap", "other"] as const;
export type PointKind = (typeof POINT_KINDS)[number];

export interface Point {
  key: string;
  kind: PointKind;
  /** What it is, for the chip beside it. */
  tag: string;
  text: string;
  /** Where on the call, if the check says. */
  at?: string;
  /** Pauline or Guy has to accept the answer. */
  needsOk: boolean;
  /** The case can go to Pauline without it. */
  optional: boolean;
}

export const POINT_HOW_LABEL: Record<PointHow, string> = {
  SHEET_UPDATED: "Corrected on the sheet",
  ON_THE_CALL: "Already covered on the call",
  CORRECTED: "The check misread it",
  ASKED_CLIENT: "Went back to the client",
  DOESNT_APPLY: "Doesn't apply to this client",
  GUY_AGREED: "Spoke to Guy and Guy agreed",
  LEFT_OUT: "Can't confirm it, so it's left out",
  CONFIRMED: "Yes, this is what I recommended",
};

/** The answers that make sense for each kind of point, the likeliest first. */
export const HOW_FOR: Record<PointKind, readonly PointHow[]> = {
  guy: ["GUY_AGREED"],
  fit: ["SHEET_UPDATED", "ON_THE_CALL", "CORRECTED", "ASKED_CLIENT", "GUY_AGREED"],
  red_line: ["ON_THE_CALL", "SHEET_UPDATED", "ASKED_CLIENT", "CORRECTED", "GUY_AGREED", "DOESNT_APPLY"],
  disclosure: ["ON_THE_CALL", "ASKED_CLIENT", "DOESNT_APPLY"],
  confirm: ["CONFIRMED", "CORRECTED"],
  from_call: ["SHEET_UPDATED", "CORRECTED", "ASKED_CLIENT", "DOESNT_APPLY"],
  not_on_sheet: ["LEFT_OUT", "ASKED_CLIENT", "ON_THE_CALL"],
  gap: ["ON_THE_CALL", "SHEET_UPDATED", "ASKED_CLIENT", "CORRECTED", "DOESNT_APPLY"],
  other: ["CORRECTED", "ON_THE_CALL", "ASKED_CLIENT"],
};

/** What to write for each answer. */
export const HOW_HINT: Record<PointHow, string> = {
  SHEET_UPDATED: "What the sheet says now",
  ON_THE_CALL: "Where on the call (the time), and what was said",
  CORRECTED: "What it should say",
  ASKED_CLIENT: "When, and what was said",
  DOESNT_APPLY: "Why it doesn't apply",
  GUY_AGREED: "When, and what Guy agreed",
  LEFT_OUT: "Anything to add (optional)",
  CONFIRMED: "Anything to add (optional)",
};

/** Whether an answer needs a note with it. Putting a point from the call on the sheet says it all. */
export function noteNeeded(kind: PointKind, how: PointHow): boolean {
  return !(how === "CONFIRMED" || how === "LEFT_OUT" || (kind === "from_call" && how === "SHEET_UPDATED"));
}

/** Everything on a finished check for the seller to answer, most serious first, each point once. */
export function pointsOf(r: AdviceCheckResult | null | undefined): Point[] {
  if (!r?.part0 || !Array.isArray(r.gaps)) return [];
  const out: Point[] = [];
  const p0 = r.part0;
  const lines = r.red_lines ?? [];
  const guyLine = lines.some((x) => x.kind === "SPEAK_TO_GUY");
  if ((p0.speak_to_guy || p0.verdict === "SPEAK_TO_GUY" || p0.verdict === "CANNOT_ADVISE") && !guyLine) {
    out.push({ key: "guy", kind: "guy", tag: "Speak to Guy", text: p0.summary, needsOk: true, optional: false });
  }
  // Advice that is wrong in itself always needs an answer; "can't tell" only where no red line says why.
  if (p0.recommendation?.length && (p0.fit?.result === "DOES_NOT_FIT" || (p0.fit?.result === "CANNOT_TELL" && lines.length === 0))) {
    out.push({ key: "fit", kind: "fit", tag: "Does it fit?", text: p0.fit.explanation, needsOk: true, optional: false });
  }
  lines.forEach((x, i) => out.push({
    key: `red-${i + 1}`, kind: "red_line", tag: `Red line: ${RED_LINE_KIND_LABEL[x.kind].toLowerCase()}`, text: x.action, needsOk: true, optional: false,
  }));
  (r.calls_review?.disclosures ?? []).forEach((d, i) => out.push({
    key: `disc-${i + 1}`, kind: "disclosure", tag: `Disclosure: ${DISCLOSURE_STATUS_LABEL[d.status].toLowerCase()}`,
    text: `${d.disclosure}${d.note ? `: ${d.note}` : ""}`, needsOk: true, optional: false,
  }));
  if (p0.recommendation?.length) {
    out.push({
      key: "rec", kind: "confirm", tag: "Confirm", needsOk: false, optional: false,
      text: "Is the recommendation in the table above exactly what you recommended? Check each policy's type, sum assured, term, premium and extras.",
    });
  }
  (r.from_call ?? []).forEach((x, i) => out.push({
    key: `call-${i + 1}`, kind: "from_call", tag: FROM_CALL_LABEL[x.kind], text: x.what, at: x.at, needsOk: false, optional: false,
  }));
  (r.not_on_sheet ?? []).forEach((x, i) => out.push({
    key: `sheet-${i + 1}`, kind: "not_on_sheet", tag: "Not on the sheet or the call", text: x.statement, needsOk: false, optional: false,
  }));
  const asked = new Set<GapItem>(lines.flatMap((x) => x.items));
  for (const g of r.gaps) {
    if (g.status !== "MISSING" || asked.has(g.item)) continue;
    out.push({ key: `gap-${g.item}`, kind: "gap", tag: GAP_LABEL[g.item] ?? g.item, text: g.detail, needsOk: false, optional: true });
  }
  out.push({ key: "other", kind: "other", tag: "Anything else", text: "Something else the check got wrong, or should know", needsOk: false, optional: true });
  return out;
}

export type PointState = "open" | "sent_back" | "waiting" | "done";
/** open: no answer yet. sent_back: Pauline wants more. waiting: answered, needs an OK. */
export function pointState(p: Point, a: PointResponse | undefined): PointState {
  if (!a) return "open";
  if (a.decision && !a.decision.ok) return "sent_back";
  return p.needsOk && !a.decision?.ok ? "waiting" : "done";
}

export interface CaseStep { key: "advice" | "notes" | "transfer" | "report"; title: string; done: boolean; detail: string }
export const CASE_STATES = ["INCOMPLETE", "WITH_PAULINE", "READY"] as const;
export type CaseState = (typeof CASE_STATES)[number];
export interface CaseProgress {
  state: CaseState;
  /** The seller's steps still to do. */
  left: number;
  steps: CaseStep[];
  /** Answers waiting for Pauline's or Guy's OK. */
  toAccept: number;
  signoff: { by: string; at: string; note: string } | null;
  /** It was confirmed, and something has changed since. */
  changed: boolean;
}

export const CASE_STATE_LABEL: Record<CaseState, string> = {
  INCOMPLETE: "INCOMPLETE: the seller still has things to do",
  WITH_PAULINE: "WITH PAULINE: waiting for her confirmation, don't submit yet",
  READY: "READY TO SUBMIT",
};
export const CASE_STATE_SHORT: Record<CaseState, string> = {
  INCOMPLETE: "Incomplete", WITH_PAULINE: "With Pauline", READY: "Ready to submit",
};
export const CASE_STATE_CHIP: Record<CaseState, string> = {
  INCOMPLETE: "bg-red-100 text-red-800",
  WITH_PAULINE: "bg-amber-100 text-amber-900",
  READY: "bg-emerald-100 text-emerald-800",
};

/** What Pauline confirmed: if any of it changes afterwards, she has to confirm again. */
export function caseStamp(r: AdviceCheckResult, notes: NotesScore | null): string {
  return [
    notes?.id ?? 0, r.transfer?.at ?? "", r.sr_check?.finished_at ?? "",
    ...Object.entries(r.responses ?? {}).map(([k, a]) => `${k}@${a.at}${a.decision ? `/${a.decision.ok}` : ""}`).sort(),
  ].join("|");
}

/**
 * Whether a case is ready. It reads what the checks and the answers saved:
 * the seller can't tick it, and only a reviewer can confirm it. Running the
 * advice check again starts the case again from the new check, as it has changed.
 */
export function caseProgress(r: AdviceCheckResult | null | undefined, notes: NotesScore | null): CaseProgress | null {
  if (!r || !summarise(r)) return null;
  const before = r.stage === "before_advice";
  const points = pointsOf(r);
  const answers = r.responses ?? {};
  const needed = points.filter((p) => !p.optional);
  const states = needed.map((p) => pointState(p, answers[p.key]));
  const back = states.filter((s) => s === "sent_back").length;
  const open = states.filter((s) => s === "open").length + back;
  const toAccept = points.filter((p) => pointState(p, answers[p.key]) === "waiting").length;
  const noRec = !r.part0.recommendation?.length;
  const sr = r.sr_check;
  const fixes = sr?.output?.fix_before_issue.length ?? 0;
  const srDone = !before && sr?.status === "done" && sr.output?.verdict === "READY_TO_ISSUE" && fixes === 0;
  const passed = notes?.score != null && notes.score >= NOTES_PASS;
  const moved = passed && r.transfer?.notes_id === notes?.id;
  const steps: CaseStep[] = [
    {
      key: "advice", title: "Advice check: every point answered", done: !before && !noRec && open === 0,
      detail: before ? "Run it again after the advice call"
        : noRec ? "No recommendation was found on the sheet"
        : open ? `${open} of ${needed.length} still to answer${back ? `, ${back} sent back` : ""}`
        : `All ${needed.length} answered`,
    },
    {
      key: "notes", title: `Concert Hub notes: ${NOTES_PASS} or more`, done: passed,
      detail: notes?.score == null ? "Not checked yet" : `Scored ${notes.score} out of 100${passed ? "" : ": improve them and check again"}`,
    },
    {
      key: "transfer", title: "Notes entered in Concert Hub, word for word", done: moved,
      detail: moved ? `Compared and matched, ${personName(r.transfer!.by)}`
        : !passed ? "After the notes have passed"
        : r.transfer ? "The notes have been checked again since: compare them again" : "Not compared yet",
    },
    {
      key: "report", title: "Suitability report: nothing left to fix", done: srDone,
      detail: srDone ? "Checked, ready to issue"
        : sr?.status === "done" ? `${fixes || "Some"} point${fixes === 1 ? "" : "s"} to fix, then check it again`
        : sr?.status === "running" ? "Being checked" : "Not checked yet",
    },
  ];
  const left = steps.filter((s) => !s.done).length;
  const signed = !!r.signoff;
  const current = signed && r.signoff!.stamp === caseStamp(r, notes);
  const state: CaseState = left > 0 ? "INCOMPLETE" : current && toAccept === 0 ? "READY" : "WITH_PAULINE";
  return {
    state, left, steps, toAccept,
    signoff: state === "READY" ? { by: r.signoff!.by, at: r.signoff!.at, note: r.signoff!.note } : null,
    changed: signed && state !== "READY",
  };
}

/** Pauline signs in as pauline or poz: one person. */
export function personName(username: string): string {
  const u = username.toLowerCase();
  return u === "poz" ? "Pauline" : u.charAt(0).toUpperCase() + u.slice(1);
}

/** A saved answer if it is one the point allows, or why not. */
export function readResponse(p: Point, how: unknown, note: unknown): { how: PointHow; note: string } | { error: string } {
  const h = HOW_FOR[p.kind].find((x) => x === how);
  if (!h) return { error: "Say how you dealt with it." };
  const n = typeof note === "string" ? note.trim() : "";
  if (n.length > 2000) return { error: "The note is too long." };
  if (noteNeeded(p.kind, h) && n.length < 3) return { error: `Add a short note: ${HOW_HINT[h].charAt(0).toLowerCase()}${HOW_HINT[h].slice(1)}.` };
  return { how: h, note: n };
}

/**
 * The seller's answers as text, for the next run, the Notes check and the
 * suitability report check, so a point already dealt with isn't raised again.
 */
export function responsesText(r: AdviceCheckResult | null | undefined): string {
  const a = r?.responses ?? {};
  return pointsOf(r).filter((p) => a[p.key]).map((p) => {
    const x = a[p.key];
    const d = x.decision ? (x.decision.ok ? ` [accepted by ${personName(x.decision.by)}]` : ` [sent back by ${personName(x.decision.by)}${x.decision.note ? `: ${x.decision.note}` : ""}]`) : "";
    return `- ${p.tag}. ${p.text}\n  Adviser: ${POINT_HOW_LABEL[x.how]}${x.note ? `. ${x.note}` : ""}${d}`;
  }).join("\n");
}

/** The answers to red lines, in the form the repeat page uses. */
export function redLineAnswers(r: AdviceCheckResult | null | undefined): { n: number; how: (typeof HOW_DEALT)[number]; answer: string }[] {
  return Object.entries(r?.responses ?? {}).flatMap(([k, a]) => {
    const n = Number(k.match(/^red-(\d+)$/)?.[1]);
    const how = HOW_DEALT.find((h) => h === a.how);
    return n && how && a.note ? [{ n, how, answer: a.note }] : [];
  });
}

/** One stretch of a compared note. */
export interface DiffPart { kind: "same" | "missing" | "extra"; text: string }
export interface NoteDiff { key: NoteKey; label: string; matches: boolean; parts: DiffPart[] }

/** Concert Hub and Word change quotes and spacing: neither counts as a difference. */
const wordsOf = (s: string) => s
  .replace(/[‘’‛]/g, "'").replace(/[“”]/g, "\"").replace(/[‐-―]/g, "-").replace(/[ ​﻿]/g, " ")
  .split(/\s+/).filter(Boolean);

/** The approved notes against what is in Concert Hub now, word for word. */
export function compareNotes(approved: Notes, entered: Notes): NoteDiff[] {
  return NOTE_KEYS.filter((k) => approved[k].trim() || entered[k].trim()).map((key) => {
    const a = wordsOf(approved[key]);
    const b = wordsOf(entered[key]);
    const w = b.length + 1;
    const lcs = new Uint16Array((a.length + 1) * w);
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
      }
    }
    const parts: DiffPart[] = [];
    const add = (kind: DiffPart["kind"], word: string) => {
      const last = parts[parts.length - 1];
      if (last?.kind === kind) last.text += ` ${word}`; else parts.push({ kind, text: word });
    };
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { add("same", a[i]); i++; j++; }
      else if (j >= b.length || (i < a.length && lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) add("missing", a[i++]);
      else add("extra", b[j++]);
    }
    return { key, label: NOTE_LABEL[key], matches: parts.every((p) => p.kind === "same"), parts };
  });
}
