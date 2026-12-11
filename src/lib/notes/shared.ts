/**
 * Concert Hub notes check (Jimmy and Poz, 11 Dec 2026): what the pages and the
 * check share. Safe to use in the browser.
 *
 * The adviser types the notes they are about to put on Openwork's Concert Hub.
 * Openwork's reviewers read those notes without hearing the calls and have
 * been failing cases on them, so the check scores the notes, lists what could
 * get the case failed, and writes what the notes should look like.
 *
 * The score is worked out here from the model's verdict on each point, not
 * taken from the model, so the same notes score the same way every time and
 * an adviser can see exactly where the points went.
 */
import { HUB_NOTE_HOLDS } from "@/lib/advice/concert-hub";

/** The notes, under Concert Hub's Note Types. "other" is anything else they'd enter. */
export const NOTE_KEYS = ["needs", "outgoings", "recommendation", "other"] as const;
export type NoteKey = (typeof NOTE_KEYS)[number];
export type Notes = Record<NoteKey, string>;
export const EMPTY_NOTES: Notes = { needs: "", outgoings: "", recommendation: "", other: "" };

export const NOTE_LABEL: Record<NoteKey, string> = {
  needs: "Needs",
  outgoings: "Outgoings",
  recommendation: "Recommendation",
  other: "Other notes",
};
export const NOTE_HINT: Record<NoteKey, string> = {
  ...HUB_NOTE_HOLDS,
  other: "anything you'd enter under another Note Type. If you haven't split your notes up, paste them all here and the check will sort them",
};
/** A guide to length for the suggested notes; nothing stops an adviser writing more. */
export const NOTE_WORDS: Record<NoteKey, number | null> = { needs: 80, outgoings: 60, recommendation: 180, other: null };

export const NOTE_MAX_CHARS = 6000;

/** What a good set of notes shows, and how much each point is worth (100 in all). */
export const CRITERIA = [
  { key: "need_in_words", weight: 14, label: "The need, in the client's own words",
    test: "What the money is for, in the client's own words where the adviser has them, and whether the need is temporary or enduring." },
  { key: "who_and_until", weight: 10, label: "Who relies on the client, and until when",
    test: "Who depends on the client and for how long (children until a stated age, a partner, a mortgage to a date)." },
  { key: "priorities", weight: 8, label: "The client's priorities",
    test: "What mattered most to the client and how that shaped what was recommended." },
  { key: "existing_cover", weight: 6, label: "Existing cover",
    test: "Cover the client already has and what happens to it. Where cover is replaced: why, and what the client loses. NOT_NEEDED only where the notes or sheet show the client has none." },
  { key: "budget", weight: 10, label: "Budget and affordability",
    test: "The budget, how it was set, and that the premiums are affordable now and, where the cover runs past retirement, afterwards." },
  { key: "why_this_cover", weight: 16, label: "Why each policy meets the need",
    test: "For each policy, why it meets the need: why this sum assured, this term and this type of cover, and the trust outcome for a single life plan." },
  { key: "alternatives", weight: 12, label: "Other options, and why not",
    test: "The other options considered, with the premiums quoted where the adviser has them, and why each was not chosen." },
  { key: "needs_not_met", weight: 10, label: "Needs not covered, and the client told",
    test: "Each need left uncovered or only partly covered, the client's reason, and that the client was told. NOT_NEEDED only where every need identified is fully covered." },
  { key: "client_decision", weight: 6, label: "The client's decision",
    test: "What the client decided and that they understood it." },
  { key: "specific", weight: 4, label: "About this client, not template wording",
    test: "Written about this client and this case. Wording that would fit any client, or a list of headings with nothing under them, does not count." },
  { key: "consistent", weight: 4, label: "Matches the Fact Find",
    test: "Nothing in the notes disagrees with the Fact Find sheet or with itself, and nothing is claimed that the sheet can't back up. Without a sheet, judge the notes against themselves." },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];
export const CRITERION_KEYS = CRITERIA.map((c) => c.key) as unknown as readonly [CriterionKey, ...CriterionKey[]];

export const CRITERION_STATUS = ["MET", "PARTLY", "MISSING", "NOT_NEEDED"] as const;
export type CriterionStatus = (typeof CRITERION_STATUS)[number];
export const CRITERION_STATUS_LABEL: Record<CriterionStatus, string> = {
  MET: "Shown", PARTLY: "Partly", MISSING: "Missing", NOT_NEEDED: "Not needed here",
};
export const CRITERION_STATUS_STYLE: Record<CriterionStatus, string> = {
  MET: "bg-emerald-100 text-emerald-800",
  PARTLY: "bg-amber-100 text-amber-900",
  MISSING: "bg-red-100 text-red-800",
  NOT_NEEDED: "bg-slate-100 text-slate-600",
};

export const RISK_LEVELS = ["REJECT", "QUERY"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_LABEL: Record<RiskLevel, string> = {
  REJECT: "Could get the case failed",
  QUERY: "Likely to be queried",
};

/** What the model records. */
export interface NotesCheckOutput {
  summary: string;
  criteria: { criterion: CriterionKey; status: CriterionStatus; note: string }[];
  risks: { level: RiskLevel; note: NoteKey | "all"; issue: string; fix: string }[];
  suggested: Notes;
  changes: string[];
}

export const BANDS = ["READY", "IMPROVE", "AT_RISK"] as const;
export type Band = (typeof BANDS)[number];
export const BAND_LABEL: Record<Band, string> = {
  READY: "Ready for Concert Hub",
  IMPROVE: "Improve before entering",
  AT_RISK: "Likely to be failed",
};
export const BAND_STYLE: Record<Band, string> = {
  READY: "bg-emerald-100 text-emerald-800 border-emerald-300",
  IMPROVE: "bg-amber-100 text-amber-900 border-amber-300",
  AT_RISK: "bg-red-100 text-red-800 border-red-300",
};

/** A reason the case could be failed caps the score here. */
export const REJECT_CAP = 59;

export interface NotesScore {
  score: number;
  /** Before the cap. */
  points: number;
  capped: boolean;
  band: Band;
}

export function scoreNotes(out: Pick<NotesCheckOutput, "criteria" | "risks">): NotesScore {
  let earned = 0;
  let possible = 0;
  for (const c of CRITERIA) {
    const status = out.criteria.find((x) => x.criterion === c.key)?.status ?? "MISSING";
    if (status === "NOT_NEEDED") continue;
    possible += c.weight;
    earned += status === "MET" ? c.weight : status === "PARTLY" ? c.weight / 2 : 0;
  }
  const points = possible ? Math.round((100 * earned) / possible) : 0;
  const rejects = out.risks.some((r) => r.level === "REJECT");
  const score = rejects ? Math.min(points, REJECT_CAP) : points;
  const band: Band = rejects || score < 60 ? "AT_RISK" : score < 80 ? "IMPROVE" : "READY";
  return { score, points, capped: rejects && points > REJECT_CAP, band };
}

export interface NotesCheckResult {
  output: NotesCheckOutput;
  score: NotesScore;
  /** Whether a Fact Find sheet was there to hold the notes to. */
  had_sheet: boolean;
}

export type NotesCheckStatus = "running" | "done" | "failed";

export interface NotesCheckRow {
  id: number;
  created_by: string;
  adviser_id: number | null;
  adviser_name: string | null;
  client_label: string;
  advice_check_id: number | null;
  previous_id: number | null;
  notes: Notes;
  status: NotesCheckStatus;
  score: number | null;
  result: NotesCheckResult | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export function cleanNotes(n: Partial<Record<string, unknown>> | null | undefined): Notes {
  const out = { ...EMPTY_NOTES };
  for (const k of NOTE_KEYS) {
    const v = n?.[k];
    out[k] = typeof v === "string" ? v.replace(/\r\n/g, "\n").slice(0, NOTE_MAX_CHARS) : "";
  }
  return out;
}

export function notesText(n: Notes): string {
  return NOTE_KEYS.filter((k) => n[k].trim())
    .map((k) => `NOTE: ${NOTE_LABEL[k].toUpperCase()}\n${n[k].trim()}`)
    .join("\n\n");
}

export function wordCount(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}
