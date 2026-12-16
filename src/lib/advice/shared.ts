/**
 * Advice check (Guy, 22 Nov 2026): labels, types and helpers safe to use in
 * the browser. The check itself is in lib/advice/run.ts.
 *
 * Guy's instructions produce five parts: Part 0, can this advice be given
 * (matched to his scenario sheet); Part 1, the gap check; Part 2, the
 * justification of the advice; Part 3, the Concert Hub page
 * (concert-hub.ts); Part 4, every statement in Parts 2 and 3 with where it
 * came from, for the check against the recording.
 */
import { hubGaps, type HubPage } from "./concert-hub";

export const SCENARIO_ROWS = [
  "working_to_retirement", "working_past_retirement", "retired_couple", "funeral_over_50",
  "legacy", "replacing_cover", "details_missing",
] as const;
export type ScenarioRow = (typeof SCENARIO_ROWS)[number];

/** The rows of Guy's scenario sheet of 20 Nov 2026, as his instructions name them. */
export const SCENARIO_LABEL: Record<ScenarioRow, string> = {
  working_to_retirement: "Working client, cover to retirement age, lump sum for dependants",
  working_past_retirement: "Working client, cover past retirement",
  retired_couple: "Retired couple, modest lump sum for the survivor",
  funeral_over_50: "Funeral costs, client over 50",
  legacy: "Money for adult children or others who are not financially dependent",
  replacing_cover: "Replacing cover that is about to end",
  details_missing: "Partner's details not obtained, or the client declined savings or pension figures",
};

export const VERDICTS = ["CAN_ADVISE", "CAN_ADVISE_IF", "SPEAK_TO_GUY", "CANNOT_ADVISE"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const VERDICT_LABEL: Record<Verdict, string> = {
  CAN_ADVISE: "Within our licence",
  CAN_ADVISE_IF: "Within our licence, if the conditions are met",
  SPEAK_TO_GUY: "Speak to Guy first",
  CANNOT_ADVISE: "Not within our licence",
};

export const FITS = ["FITS", "DOES_NOT_FIT", "CANNOT_TELL"] as const;
export type Fit = (typeof FITS)[number];

/** The gap check items, in the order of Guy's instructions. */
export const GAP_ITEMS = [
  "joint_fact_find", "dependants", "income_outgoings", "employment_benefits", "retirement", "survivor",
  "assets", "existing_cover", "need_in_words", "needs_priorities", "budget", "sum_assured", "term",
  "lifelong_need", "trust", "cheaper_options", "declined", "vulnerability", "health",
] as const;
export type GapItem = (typeof GAP_ITEMS)[number];
export const GAP_LABEL: Record<GapItem, string> = {
  joint_fact_find: "Joint fact find where there is a partner, or the reason not",
  dependants: "Each dependant, the type of dependency and how long it lasts",
  income_outgoings: "Income and outgoings, disposable income, and where any surplus goes",
  employment_benefits: "Employment benefits: sick pay, death in service, pension scheme",
  retirement: "Retirement age, and pensions and affordability where cover runs past it",
  survivor: "The survivor's position on each death",
  assets: "Savings, investments, property value, other assets, liabilities and emergency fund",
  existing_cover: "Existing cover: what is kept, what is replaced and why",
  need_in_words: "What the money is for, who relies on it and until when, in the client's words",
  needs_priorities: "Needs and priorities, short-term needs first",
  budget: "Budget: the figure, how it was set, agreement if the premium is above it",
  sum_assured: "Sum assured: the reason, tied to the need",
  term: "Term: the reason, tied to when the need ends",
  lifelong_need: "A need with no fixed end: how the cover meets it or is a step towards it, and what is left",
  trust: "Trust for single life plans",
  cheaper_options: "Cheaper options discussed",
  declined: "Anything the client declined to share",
  vulnerability: "Signs of vulnerability and how they were handled",
  health: "Health information to check against the application answers",
};

/**
 * The red lines (Jimmy, Guy and Poz, 24 Nov 2026: pick out the absolute
 * priorities, don't list everything). The check works them out for each case,
 * from Guy's advice summary of 3 Dec 2026 (guidance.ts). These few, the need
 * and the reasons for the sum and term, are always red lines when missing, so
 * they can't be left off. The lifelong need came off on 5 Dec 2026: Guy's
 * summary allows a term plan as a step towards it. The trust outcome went on
 * on 9 Dec 2026 (Pauline): missing only after the advice call, as before it
 * the trust is for the advice call.
 */
export const ALWAYS_RED: readonly GapItem[] = ["need_in_words", "dependants", "sum_assured", "term", "trust"];
export const RED_LINE_KINDS = ["ASK_CLIENT", "FIX_SHEET", "SPEAK_TO_GUY"] as const;
export type RedLineKind = (typeof RED_LINE_KINDS)[number];
export const RED_LINE_KIND_LABEL: Record<RedLineKind, string> = {
  ASK_CLIENT: "Ask the client",
  FIX_SHEET: "Put it on the sheet",
  SPEAK_TO_GUY: "Speak to Guy",
};

/**
 * With the sale's call (Poz, 2 Dec 2026): what the call shows that the sheet
 * leaves out, or shows differently, for the seller to put on the sheet.
 */
export const FROM_CALL_KINDS = ["ADD", "CORRECT"] as const;
export type FromCallKind = (typeof FROM_CALL_KINDS)[number];
export const FROM_CALL_LABEL: Record<FromCallKind, string> = {
  ADD: "Add to the sheet",
  CORRECT: "Correct the sheet",
};

/**
 * What the calls hold (Pauline, 9 Dec 2026): how many recordings the check
 * read, whether together they hold the whole fact find and advice
 * conversations, what seems to be missing and any mandatory disclosure not
 * given in full, so everyone can see what the outcome was based on.
 */
export const CALL_COVERAGE = ["COMPLETE", "PARTLY", "NOT_ON_THE_CALLS", "NOT_YET"] as const;
export type CallCoverage = (typeof CALL_COVERAGE)[number];
export const CALL_COVERAGE_LABEL: Record<CallCoverage, string> = {
  COMPLETE: "Complete",
  PARTLY: "Partly",
  NOT_ON_THE_CALLS: "Not on the calls",
  NOT_YET: "Not yet (before the advice call)",
};
export interface CallsReview {
  fact_find: CallCoverage;
  advice: CallCoverage;
  missing: string[];
  disclosures: { disclosure: string; status: "MISSING" | "PARTIAL" | "WRONG"; note: string }[];
}

/**
 * The suitability report check (Pauline, 9 Dec 2026): before issuing it, the
 * seller drops the report from ConcertHub in and the check compares it with
 * the sheet, the recommendation, the advice call and the SAF, and lists what
 * to fix first. The report itself is never stored.
 */
export const SR_VERDICTS = ["READY_TO_ISSUE", "FIX_FIRST"] as const;
export const SR_TERMS = ["MATCHES", "DIFFERS", "CANNOT_TELL"] as const;
export const SR_REPLACEMENT = ["REPLACEMENT", "NOT_REPLACEMENT", "NOT_STATED", "UNCLEAR"] as const;
export const SR_ELEMENTS = ["CIRCUMSTANCES", "NEEDS", "REASONS", "ALTERNATIVES", "NOT_COVERED", "AFFORDABILITY", "TRUST"] as const;
export const SR_ELEMENT_STATUS = ["PRESENT", "WEAK", "MISSING", "WRONG"] as const;
export type SrElement = (typeof SR_ELEMENTS)[number];
export type SrElementStatus = (typeof SR_ELEMENT_STATUS)[number];
export const SR_ELEMENT_LABEL: Record<SrElement, string> = {
  CIRCUMSTANCES: "The client's circumstances",
  NEEDS: "Needs and priorities",
  REASONS: "Why the recommendation meets them",
  ALTERNATIVES: "Alternatives and why discounted",
  NOT_COVERED: "What isn't covered",
  AFFORDABILITY: "Affordability",
  TRUST: "Trust",
};
export const SR_ELEMENT_STATUS_LABEL: Record<SrElementStatus, string> = {
  PRESENT: "In the report", WEAK: "Needs more", MISSING: "Missing", WRONG: "Wrong",
};
export const SR_REPLACEMENT_LABEL: Record<(typeof SR_REPLACEMENT)[number], string> = {
  REPLACEMENT: "Replacement", NOT_REPLACEMENT: "Not a replacement", NOT_STATED: "Not stated", UNCLEAR: "Unclear",
};
export interface SrCheckOutput {
  verdict: (typeof SR_VERDICTS)[number];
  summary: string;
  policies: { policy: string; terms: (typeof SR_TERMS)[number]; differences: string[] }[];
  replacement: {
    report_says: (typeof SR_REPLACEMENT)[number];
    case_shows: (typeof SR_REPLACEMENT)[number];
    correct: boolean;
    note: string;
  };
  elements: { element: SrElement; status: SrElementStatus; note: string }[];
  fix_before_issue: { where: string; fix: string }[];
}
export interface SrCheck {
  status: "running" | "done" | "failed";
  kind: "docx" | "pdf";
  by: string;
  started_at: string;
  finished_at?: string;
  error?: string;
  /** How many recordings it read with the report. */
  calls?: number;
  /** How many times the report has been checked on this case. */
  runs?: number;
  output?: SrCheckOutput;
}

/** A call the check read, as saved on the result. */
export interface CheckCall {
  id: number;
  call_number: number;
  call_type: string;
  call_date: string | null;
  minutes: number;
}

/**
 * A two call case is checked before the advice call (can we advise, and the
 * red lines) and again after it, for the Concert Hub page and justification.
 * A one call case has had its advice, so it gets everything at once.
 */
export type Stage = "before_advice" | "after_advice";
export function stageOf(c: { case_type: string; presented: boolean }): Stage {
  return c.case_type === "two_call" && !c.presented ? "before_advice" : "after_advice";
}

export const GAP_STATUS = ["RECORDED", "MISSING", "CLIENT_DECLINED", "ON_ADVICE_CALL", "NOT_APPLICABLE"] as const;
export type GapStatus = (typeof GAP_STATUS)[number];
export const GAP_STATUS_LABEL: Record<GapStatus, string> = {
  RECORDED: "Recorded",
  MISSING: "Missing",
  CLIENT_DECLINED: "Client declined",
  ON_ADVICE_CALL: "For the advice call",
  NOT_APPLICABLE: "Doesn't apply",
};

/** Part 2, in Guy's order. */
export const JUSTIFICATION_KEYS = [
  "circumstances", "need", "options", "recommendation", "affordability", "needs_not_met", "replacement",
] as const;
export type JustificationKey = (typeof JUSTIFICATION_KEYS)[number];
export const JUSTIFICATION_HEADING: Record<JustificationKey, string> = {
  circumstances: "Circumstances",
  need: "Need",
  options: "Options considered",
  recommendation: "Recommendation",
  affordability: "Affordability",
  needs_not_met: "Needs not met",
  replacement: "Replacement",
};

export interface RedLine {
  action: string;
  kind: RedLineKind;
  items: GapItem[];
  uncovered?: boolean;
  /** Added by the portal rather than the check: always red when missing, or a need left uncovered. */
  rule?: "always_red" | "uncovered";
  /** On a repeat: the earlier red line this carries on (from 1), or 0 if it is new. */
  earlier?: number;
  /** On a repeat, for a new red line: the change since that raised it. */
  new_because?: string;
}

/**
 * A repeat only changes what the seller changed (Poz, 4 Dec 2026): what was
 * recorded stays recorded, the seller's answers clear the red lines they
 * settle, and a new red line has to come from a change.
 */
export interface RepeatInfo {
  /** The check this one repeats. */
  of: number;
  /** The earlier red lines that are now cleared, with what settled each. */
  cleared: { n: number; action: string; why: string }[];
  /** Gap check items kept as the earlier check had them, though this run marked them missing. */
  carried: GapItem[];
  /** The earlier fit was kept: this run judged it worse with no change to explain it. */
  fit_kept: boolean;
  /** Each earlier red line, what the seller did and the outcome (from 9 Dec 2026). */
  record?: RedLineRecord[];
  /** The seller's clarification notes for this run, if any. */
  notes?: string;
}

/** The heading the seller's answers to the red lines go under on the sheet. */
export const ANSWERS_HEADING = "ANSWERS TO THE RED LINES OF THE LAST CHECK";
/** The heading the seller's clarification notes go under (Pauline, 9 Dec 2026). */
export const NOTES_HEADING = "THE ADVISER'S CLARIFICATION NOTES FOR THE CHECK";

/**
 * How the seller dealt with a red line (Pauline, 9 Dec 2026), so everyone
 * can see the original issue, what was done and why the case can go on.
 * The check still decides whether it clears: a label or a note never
 * clears a compliance concern on its own.
 */
export const HOW_DEALT = ["ASKED_CLIENT", "ON_THE_CALL", "CORRECTED", "SHEET_UPDATED", "GUY_AGREED", "DOESNT_APPLY"] as const;
export type HowDealt = (typeof HOW_DEALT)[number];
export const HOW_DEALT_LABEL: Record<HowDealt, string> = {
  ASKED_CLIENT: "Asked the client again",
  ON_THE_CALL: "The client already said it on the call",
  CORRECTED: "The check misread the sheet",
  SHEET_UPDATED: "Updated the fact find answer",
  GUY_AGREED: "Spoke to Guy and Guy agreed",
  DOESNT_APPLY: "Doesn't apply to this client",
};

/** One earlier red line: what it was, what the seller did, and what the check made of it. */
export interface RedLineRecord {
  n: number;
  issue: string;
  kind: RedLineKind;
  how: HowDealt | null;
  answer: string;
  outcome: "cleared" | "open";
  /** What settled it, or what is still needed. */
  why: string;
}

export interface AdviceCheckResult {
  stage?: Stage;
  part0: {
    rows: ScenarioRow[];
    verdict: Verdict;
    summary: string;
    speak_to_guy: boolean;
    recommendation: { policy: string; lives: string; product: string; sum_assured: string; term: string; premium: string; other: string }[];
    fit: { result: Fit; explanation: string };
  };
  gaps: { item: GapItem; status: GapStatus; detail: string; source: string }[];
  red_lines: RedLine[];
  /** On a repeat: what happened to the earlier check's red lines (Poz, 4 Dec 2026). */
  repeat?: RepeatInfo;
  /** The rules it was run under (guidance.ts); missing on checks before 5 Dec 2026. */
  rules?: string;
  questions: string[];
  not_on_sheet: { statement: string; note: string }[];
  /** Only on a check that read the sale's call. */
  from_call?: { kind: FromCallKind; items: GapItem[]; what: string; at: string }[];
  /** The calls the check read, if any. */
  calls?: CheckCall[];
  /** What the calls hold; only on a check that read them (from 9 Dec 2026). */
  calls_review?: CallsReview;
  /** The last suitability report check on this case (from 9 Dec 2026). */
  sr_check?: SrCheck;
  documents_differ: string[];
  justification: { key: JustificationKey; text: string; cites: string }[];
  /** Part 3, after the advice call. */
  hub: HubPage;
  statements: { n: number; text: string; where: string; from_adviser: boolean }[];
}

export type CheckStatus = "draft" | "running" | "done" | "failed";

/** Guy's closing line, added to every check by the portal. */
export const CLOSING_LINE = "This is a checking and drafting aid. The adviser is responsible for the advice and the record. Standards: Guy's advice summary of 3rd December 2026, ICOB SAF (current version), ICOBS 5.2 and 5.3, the Consumer Duty, and Openwork's feedback to TopQuote of 17th to 20th November 2026. Where the retired couple row applies, speak to Guy before recommending term cover.";

export type Readiness = "doesnt_fit" | "speak_to_guy" | "no_recommendation" | "unclear" | "red_lines" | "missing" | "from_call" | "confirm" | "ready";

export interface CheckSummary {
  readiness: Readiness;
  redLines: number;
  /** Missing, but not a red line. */
  smaller: number;
  /** On the Concert Hub page, but not backed by the sheet. */
  onPage: number;
  missing: number;
  declined: number;
  notOnSheet: number;
  /** From the call, to add to or correct on the sheet. */
  fromCall: number;
  label: string;
}

/** One line for a finished check: what the seller does next. */
export function summarise(r: AdviceCheckResult | null | undefined): CheckSummary | null {
  if (!r?.part0 || !Array.isArray(r.gaps)) return null;
  const missing = r.gaps.filter((g) => g.status === "MISSING").length;
  const redLines = (r.red_lines ?? []).length;
  const covered = new Set((r.red_lines ?? []).flatMap((x) => x.items));
  const smaller = r.gaps.filter((g) => g.status === "MISSING" && !covered.has(g.item)).length;
  const declined = r.gaps.filter((g) => g.status === "CLIENT_DECLINED").length;
  const notOnSheet = (r.not_on_sheet ?? []).length;
  const fromCall = (r.from_call ?? []).length;
  const onPage = hubGaps(r.hub);
  const gaps = smaller + onPage;
  const readiness: Readiness =
    r.part0.fit?.result === "DOES_NOT_FIT" ? "doesnt_fit"
    : r.part0.speak_to_guy || r.part0.verdict === "SPEAK_TO_GUY" || r.part0.verdict === "CANNOT_ADVISE" ? "speak_to_guy"
    : r.part0.recommendation?.length === 0 ? "no_recommendation"
    : redLines > 0 ? "red_lines"
    : r.part0.fit?.result === "CANNOT_TELL" ? "unclear"
    : missing > 0 || onPage > 0 ? "missing"
    : fromCall > 0 ? "from_call"
    : notOnSheet > 0 ? "confirm"
    : "ready";
  const label =
    readiness === "doesnt_fit" ? "Recommendation doesn't fit"
    : readiness === "speak_to_guy" ? (r.part0.verdict === "CANNOT_ADVISE" ? "Not within our licence" : "Speak to Guy first")
    : readiness === "no_recommendation" ? "No recommendation on the sheet"
    : readiness === "unclear" ? "Recommendation not clear"
    : readiness === "red_lines" ? `${redLines} red line${redLines === 1 ? "" : "s"}${r.repeat?.cleared.length ? ` left, ${r.repeat.cleared.length} cleared` : ""}`
    : readiness === "missing" ? `No red lines, ${gaps} smaller gap${gaps === 1 ? "" : "s"}`
    : readiness === "from_call" ? `No red lines, ${fromCall} point${fromCall === 1 ? "" : "s"} from the call for the sheet`
    : readiness === "confirm" ? `Confirm ${notOnSheet} point${notOnSheet === 1 ? "" : "s"}`
    : r.stage === "before_advice" ? "Ready for the advice call" : "Ready";
  return { readiness, redLines, smaller, onPage, missing, declined, notOnSheet, fromCall, label };
}

/** The score Concert Hub notes need before they go in (Jimmy and Poz, 11 and 16 Dec 2026). */
export const NOTES_PASS = 80;
/** The latest finished notes check on a case. */
export interface NotesScore { id: number; score: number | null }
export interface CaseStep { key: "advice" | "notes" | "report"; title: string; done: boolean; detail: string }
export interface CaseProgress { complete: boolean; left: number; steps: CaseStep[] }

/**
 * Whether a case is ready for Pauline (Poz, 16 Dec 2026: sellers were handing
 * over printed checks with points still open). It is incomplete until the
 * advice check has no red lines, the Concert Hub notes score 80 or more, and
 * the suitability report has been checked with nothing left to fix. It reads
 * what the checks saved and nobody can tick it by hand. Running the advice
 * check again means checking the report again, as the case has changed.
 */
export function caseProgress(r: AdviceCheckResult | null | undefined, notes: NotesScore | null): CaseProgress | null {
  const sum = summarise(r);
  if (!r || !sum) return null;
  const before = r.stage === "before_advice";
  const open = ["doesnt_fit", "speak_to_guy", "no_recommendation", "unclear", "red_lines"].includes(sum.readiness);
  const sr = r.sr_check;
  const fixes = sr?.output?.fix_before_issue.length ?? 0;
  const srDone = !before && sr?.status === "done" && sr.output?.verdict === "READY_TO_ISSUE" && fixes === 0;
  const passed = notes?.score != null && notes.score >= NOTES_PASS;
  const steps: CaseStep[] = [
    {
      key: "advice", title: "Advice check: no red lines", done: !open && !before,
      detail: open ? sum.label : before ? "Run it again after the advice call" : "No red lines",
    },
    {
      key: "notes", title: `Concert Hub notes: ${NOTES_PASS} or more`, done: passed,
      detail: notes?.score == null ? "Not checked yet" : `Scored ${notes.score}${passed ? "" : ": improve them and check again"}`,
    },
    {
      key: "report", title: "Suitability report: nothing left to fix", done: srDone,
      detail: srDone ? "Checked, ready to issue"
        : sr?.status === "done" ? `${fixes || "Some"} point${fixes === 1 ? "" : "s"} to fix, then check it again`
        : sr?.status === "running" ? "Being checked" : "Not checked yet",
    },
  ];
  const left = steps.filter((s) => !s.done).length;
  return { complete: left === 0, left, steps };
}

export const READINESS_STYLE: Record<Readiness, string> = {
  doesnt_fit: "bg-red-100 text-red-800",
  speak_to_guy: "bg-red-100 text-red-800",
  no_recommendation: "bg-amber-100 text-amber-900",
  unclear: "bg-amber-100 text-amber-900",
  red_lines: "bg-red-100 text-red-800",
  missing: "bg-amber-100 text-amber-900",
  from_call: "bg-amber-100 text-amber-900",
  confirm: "bg-amber-100 text-amber-900",
  ready: "bg-emerald-100 text-emerald-800",
};

/** What the reading of the photos wasn't sure of, for the seller to type in. */
export function unreadable(sheetText: string | null): string[] {
  if (!sheetText?.startsWith("READ FROM THE ADVISER'S PHOTOS")) return [];
  const read = sheetText.split("\n\nTYPED BY THE ADVISER")[0];
  const block = read.split("\n\nNOT READ WITH CONFIDENCE\n")[1];
  return block ? block.split("\n").map((l) => l.replace(/^- /, "").trim()).filter(Boolean) : [];
}

/** Part 2 as plain text, for copying. */
export function justificationText(r: AdviceCheckResult): string {
  return [...r.justification]
    .sort((a, b) => JUSTIFICATION_KEYS.indexOf(a.key) - JUSTIFICATION_KEYS.indexOf(b.key))
    .map((j) => `${JUSTIFICATION_HEADING[j.key].toUpperCase()}\n${j.text.trim()}${j.cites ? ` (${j.cites})` : ""}`)
    .join("\n\n");
}
