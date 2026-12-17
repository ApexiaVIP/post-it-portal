/**
 * Repeats that settle (Poz, 4 Dec 2026). Hayder answered his red lines and
 * ran the check again, twice, and the red lines went from five to six: each
 * run judged the whole sheet afresh, so what he answered didn't clear and
 * points that were fine before moved. A repeat now starts from the earlier
 * check's findings:
 *
 *   - the seller answers each red line in its own box, and those answers go
 *     on the sheet under ANSWERS_HEADING;
 *   - the check is told what changed since and goes through the earlier red
 *     lines one by one, cleared or still open;
 *   - what the earlier check had as recorded stays recorded unless a change
 *     bears on it, a new red line has to come from a change, and the fit
 *     only gets worse for a reason.
 *
 * Everything here is plain functions over the results, so it can be tested
 * without the model or the database.
 */
import {
  ALWAYS_RED, ANSWERS_HEADING, GAP_ITEMS, HOW_DEALT, HOW_DEALT_LABEL, NOTES_HEADING, RED_LINE_KIND_LABEL,
  type AdviceCheckResult, type EarlierAnswer, type Fit, type GapItem, type GapStatus, type HowDealt, type RedLine, type RedLineRecord, type RepeatInfo,
} from "./shared";
import { answersText, personName, POINT_HOW_LABEL } from "./case";

/** What the model adds on a repeat (RepeatCheckOutput). */
export interface RepeatExtras {
  earlier: { n: number; cleared: boolean; why: string; no_longer_red?: boolean }[];
  reopened: { item: GapItem; because: string }[];
  fit_changed_because: string;
}

/** The result without the repeat-only fields, which aren't saved as they are. */
export function withoutExtras<T extends object>(r: T): Omit<T, keyof RepeatExtras> {
  const copy = { ...r } as T & Partial<RepeatExtras>;
  delete copy.earlier;
  delete copy.reopened;
  delete copy.fit_changed_because;
  return copy;
}

/**
 * A red line whose answer Pauline or Guy accepted stays cleared (Poz, 17 Dec
 * 2026): a person has decided it, so the rerun doesn't open it again. If
 * something new contradicts the answer, that is a new red line of its own.
 */
export function withAccepted<T extends AdviceCheckResult & RepeatExtras>(out: T, prev: AdviceCheckResult): T {
  const accepted = new Map<number, string>();
  (prev.red_lines ?? []).forEach((_, i) => {
    const a = prev.responses?.[`red-${i + 1}`];
    if (a?.decision?.ok) accepted.set(i + 1, `Accepted by ${personName(a.decision.by)}. ${POINT_HOW_LABEL[a.how]}${a.note ? `: ${a.note}` : ""}`);
  });
  if (accepted.size === 0) return out;
  return {
    ...out,
    red_lines: out.red_lines.filter((x) => !accepted.has(x.earlier ?? 0)),
    earlier: [
      ...(out.earlier ?? []).filter((e) => !accepted.has(e.n)),
      ...Array.from(accepted, ([n, why]) => ({ n, cleared: true, why })),
    ].sort((x, y) => x.n - y.n),
  };
}

const HEADER = /^(TYPED BY THE ADVISER|COMPLETED ON THE ONLINE FORM|READ FROM THE ADVISER'S PHOTOS OR SCANS.*)$/;

function sheetLines(s: string): string[] {
  return s.split("\n").map((l) => l.trim()).filter((l) => l && !HEADER.test(l));
}

/**
 * Lines added to and taken off the sheet between two checks, in order
 * (a longest common subsequence over lines; exported for tests).
 */
export function sheetChanges(before: string, after: string): { added: string[]; removed: string[] } {
  const a = sheetLines(before);
  const b = sheetLines(after);
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
  }
  const added: string[] = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; } else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) removed.push(a[i++]); else added.push(b[j++]);
  }
  while (i < n) removed.push(a[i++]);
  while (j < m) added.push(b[j++]);
  return { added, removed };
}

export interface SellerAnswer { n: number; answer: string; how?: HowDealt | null }

/** One paragraph per answer, so the blocks can be read back. */
const oneParagraph = (s: string) => s.trim().replace(/\n\s*\n+/g, "\n");

/**
 * The seller's answers to the earlier red lines, as they go on the sheet,
 * with how each was dealt with (Pauline, 9 Dec 2026). The heading names the
 * check they answer, so a later repeat reads back only its own. Empty if none.
 */
export function answersBlock(lines: RedLine[], answers: SellerAnswer[], prevId?: number): string {
  const given = answers
    .map((a) => ({ n: a.n, answer: oneParagraph(a.answer), how: a.how ?? null, line: lines[a.n - 1] }))
    .filter((a) => a.line && a.answer)
    .sort((x, y) => x.n - y.n);
  if (given.length === 0) return "";
  return [
    `${ANSWERS_HEADING} (${prevId ? `check ${prevId}, ` : ""}typed by the adviser)`,
    ...given.map((a) => `Red line ${a.n}: ${a.line.action}${a.how ? `\nHow it was dealt with: ${HOW_DEALT_LABEL[a.how]}` : ""}\nAnswer: ${a.answer}`),
  ].join("\n\n");
}

/** The seller's clarification notes, as they go on the sheet. Empty if none. */
export function notesBlock(notes: string, prevId?: number): string {
  const t = oneParagraph(notes);
  return t ? `${NOTES_HEADING} (${prevId ? `check ${prevId}, ` : ""}typed by the adviser)\n${t}` : "";
}

/** The block under a heading that answers check prevId, up to the next heading of either kind. */
function blockFor(sheet: string, heading: string, prevId: number): string | null {
  const start = sheet.lastIndexOf(`${heading} (check ${prevId}, typed by the adviser)`);
  if (start < 0) return null;
  const body = sheet.slice(sheet.indexOf("\n", start) + 1).replace(/^\n+/, "");
  const ends = [`\n\n${ANSWERS_HEADING} (`, `\n\n${NOTES_HEADING} (`].map((h) => body.indexOf(h)).filter((i) => i >= 0);
  return ends.length ? body.slice(0, Math.min(...ends)) : body;
}

/** Reads back the answers to check prevId from the sheet. */
export function readAnswers(sheet: string, prevId: number): SellerAnswer[] {
  const block = blockFor(sheet, ANSWERS_HEADING, prevId);
  if (!block) return [];
  return block.split(/\n\n(?=Red line \d+: )/).flatMap((part) => {
    const m = part.match(/^Red line (\d+): [^\n]*\n(?:How it was dealt with: ([^\n]*)\n)?Answer: ([\s\S]*)$/);
    if (!m) return [];
    const how = HOW_DEALT.find((h) => HOW_DEALT_LABEL[h] === m[2]?.trim()) ?? null;
    return [{ n: Number(m[1]), how, answer: m[3].trim() }];
  });
}

/** Reads back the clarification notes for check prevId from the sheet. */
export function readNotes(sheet: string, prevId: number): string {
  return blockFor(sheet, NOTES_HEADING, prevId)?.trim() ?? "";
}

/** Biggest change listed line by line; beyond that the sheet was read again from new photos. */
const MAX_CHANGED_LINES = 150;

/** The earlier check and what changed since, for the model. */
export function repeatText(
  prevId: number, prev: AdviceCheckResult, prevSheet: string | null, sheet: string,
  o: { stageChanged: boolean; newCalls: boolean; olderRules?: boolean; answers?: EarlierAnswer[] },
): string {
  const how = HOW_DEALT.map((h) => `"${HOW_DEALT_LABEL[h]}"`).join(", ");
  const lines = prev.red_lines.length
    ? prev.red_lines.map((x, i) => `${i + 1}. ${x.action} (${RED_LINE_KIND_LABEL[x.kind]}${x.items.length ? `; gap check: ${x.items.join(", ")}` : ""})`).join("\n")
    : "None.";
  const gaps = [...prev.gaps]
    .sort((x, y) => GAP_ITEMS.indexOf(x.item) - GAP_ITEMS.indexOf(y.item))
    .map((g) => `- ${g.item}: ${g.status}. ${g.detail}`).join("\n");
  let changes: string;
  if (prevSheet === null) {
    changes = "The earlier sheet isn't available, so compare with the earlier findings.";
  } else {
    const d = sheetChanges(prevSheet, sheet);
    if (d.added.length + d.removed.length === 0) changes = "Nothing on the sheet changed.";
    else if (d.added.length + d.removed.length > MAX_CHANGED_LINES) changes = "The sheet was read again from new photos, so most of it has changed: compare it with the earlier findings item by item.";
    else {
      changes = [
        d.added.length ? `Lines added or changed:\n${d.added.map((l) => `+ ${l}`).join("\n")}` : "",
        d.removed.length ? `Lines taken off or replaced:\n${d.removed.map((l) => `- ${l}`).join("\n")}` : "",
      ].filter(Boolean).join("\n\n");
    }
  }
  // Answered on the check itself, without keying the sheet again (Poz, 17 Dec 2026).
  const answered = answersText(o.answers ?? []);
  const answeredNote = answered ? `
- The adviser has also answered points on this case's earlier checks (THE ADVISER'S ANSWERS, below). Each counts as the sheet and as a change since, in the same way as an answer under ${ANSWERS_HEADING}, and the same limits apply. "${POINT_HOW_LABEL.CORRECTED}" means the sheet was read wrongly: their correction replaces what the sheet text says, everywhere. "${POINT_HOW_LABEL.SHEET_UPDATED}" means it is on the paper sheet now, so leave it out of from_call. "${POINT_HOW_LABEL.LEFT_OUT}" means leave it out of everything. One accepted by Pauline or Guy is settled: don't raise it again in any list, unless the sheet or a call plainly contradicts it, and then say what does. One sent back is still open.` : "";
  const told = prev.calls_review?.disclosures ?? [];
  // The recording is the same one, so what was said on it can't have changed (Tan, 17 Dec 2026).
  const sameCall = !o.newCalls && !o.stageChanged && !!prev.calls_review ? `
- The sale's recording is the same one the earlier check read, so what was said on it hasn't changed. Keep each disclosure it listed (ITS DISCLOSURES, below) as it was, in the same words, unless the notes on how to judge these points or the adviser's answer, checked against the call, show it was given: then leave it out, or narrow it to the part and the policies that are left. Don't make one wider or harsher. Add one the earlier check didn't list only where the call plainly shows it was missed.` : "";
  const alsoNew = [
    o.stageChanged ? "The recommendation has now been presented, so this check is after the advice call where the earlier one was before it." : "",
    o.newCalls ? "The sale's recorded call is new since the earlier check." : "",
  ].filter(Boolean).join(" ");
  const rules = o.olderRules
    ? `- The earlier check was run before Guy's advice summary of 3rd December 2026 applied, under stricter rules. That change bears on every item: judge each earlier red line and missing item against the summary. An earlier red line that isn't a red line under it (for example a whole of life illustration, a referral, a retirement income figure or savings left blank) is cleared with no_longer_red true and why saying so in a few words; its items stay in the gap check as smaller gaps. An item the earlier check had as missing may now be recorded. Never make anything stricter because of the change.\n`
    : "";

  return `THIS IS A REPEAT
The adviser ran this check before (check ${prevId}), put right what they could, answered the red lines and ran it again. A repeat only changes what has changed since, so the adviser can see their answers clear the red lines:
- Start from the earlier findings below. Keep every gap check item as the earlier check had it unless something that changed since bears on it. List in reopened any item the earlier check had as recorded, client declined, doesn't apply or for the advice call that a change now makes missing, with the change that does it.
- Go through the earlier red lines one by one in earlier. Under ${ANSWERS_HEADING} the adviser has answered them directly: that is the adviser's own record of what the client said, written onto the sheet, so it counts as the sheet. A red line is cleared when the answer, or a change to the sheet, settles it well enough for Openwork's compliance check. The client's reason in plain words is enough: it doesn't have to be complete or perfectly worded. A need is dealt with if it is identified, already covered, or discounted with a reason. An answer that says why something doesn't apply, or corrects a misread answer, clears it too. When one is cleared, its gap check items are no longer missing.
- Each answer may say how the adviser dealt with it (${how}). Judge whether the answer settles the red line, whatever the label says. A label or a note never clears a genuine compliance concern on its own: an answer that only says it is fine, was thought about or dealt with, or that the client understood or agreed, without what was actually said or recorded, doesn't clear it, and nor does one the sheet or the call contradicts.
  The client's answer, whether asked again or already on the call, counts as the sheet; where the call is given and contradicts it, the call stands and the red line stays. A corrected misreading, or an updated fact find answer (a Yes or No in place of N/A), counts as the sheet. Guy agreeing settles only a red line that goes to Guy (the licence, the fit, a Speak to Guy line), and records what was agreed: it never stands in for what only the client can answer, a disclosure, or the client's understanding or agreement. Doesn't apply clears it only where the reason shows it doesn't apply to this client.
- Under ${NOTES_HEADING} the adviser may clarify what the check misread or misunderstood. Treat the notes the same way: a correction, or what was already obtained, counts as the sheet; an assertion settles nothing.
- In earlier, why is read by Pauline and Guy alongside the original red line and the adviser's answer, to see why the case is fit to go on: for a cleared line, say what settled it; for one still open, only what is still needed.
- If something specific is still needed, the red line stays: carry it into red_lines with earlier set to its number, and say only what is still needed, never what has already been answered. Don't ask for more detail on a point the answer has settled.
- A gap check item the earlier check doesn't have at all (for example replacement) is new to the check, not a change to the case: judge it from the sheet and the calls.${sameCall}${answeredNote}
- A new red line (earlier 0) is only for a problem a change since raises${alsoNew ? ", or what the new stage or call raises" : ""}, with that change in new_because. Don't turn a smaller gap the earlier check left out of its red lines into one, and don't reword or split an earlier red line into new ones.
- Keep the fit as the earlier check had it unless a change bears on it, or it was DOES_NOT_FIT or CANNOT_TELL only because something wasn't recorded or explained: judge that again by the rule on what fit is about. If it is worse, give the change in fit_changed_because.
${alsoNew ? `- ${alsoNew}\n` : ""}${rules}
THE EARLIER CHECK (check ${prevId})
Fit: ${prev.part0.fit.result}. ${prev.part0.fit.explanation}
Its red lines, numbered:
${lines}
Its gap check:
${gaps}
${sameCall ? `Its disclosures:\n${told.map((d) => `- ${d.disclosure}: ${d.status}. ${d.note}`).join("\n") || "None listed."}\n` : ""}${answered ? `\nTHE ADVISER'S ANSWERS (saved on this case's earlier checks)\n${answered}\n` : ""}
WHAT CHANGED ON THE SHEET SINCE
${changes}`;
}

const SETTLED: GapStatus[] = ["RECORDED", "CLIENT_DECLINED", "NOT_APPLICABLE"];
const FIT_RANK: Record<Fit, number> = { FITS: 0, CANNOT_TELL: 1, DOES_NOT_FIT: 2 };

/**
 * Before the red lines are settled: what the earlier check had as recorded
 * stays recorded unless the check says which change reopened it, and the
 * fit only gets worse for a reason.
 */
export function carryForward<T extends AdviceCheckResult>(
  prev: AdviceCheckResult, out: T & Partial<RepeatExtras>, o: { stageChanged: boolean; olderRules?: boolean },
): { result: T; carried: GapItem[]; fitKept: boolean; reopened: Set<GapItem> } {
  const reopened = new Set((out.reopened ?? []).filter((x) => x.because?.trim()).map((x) => x.item));
  const keep: GapStatus[] = o.stageChanged ? SETTLED : [...SETTLED, "ON_ADVICE_CALL"];
  const before = new Map(prev.gaps.map((g) => [g.item, g]));
  const carried: GapItem[] = [];
  const gaps = out.gaps.map((g) => {
    const p = before.get(g.item);
    if (p && keep.includes(p.status) && (g.status === "MISSING" || g.status === "ON_ADVICE_CALL") && g.status !== p.status && !reopened.has(g.item)) {
      carried.push(g.item);
      return { ...p };
    }
    return g;
  });
  for (const p of prev.gaps) if (!gaps.some((g) => g.item === p.item)) gaps.push({ ...p });
  gaps.sort((x, y) => GAP_ITEMS.indexOf(x.item) - GAP_ITEMS.indexOf(y.item));

  // An earlier red line the check clears is answered, so its items are no
  // longer missing, unless a line still open asks about the same item. Done
  // here, before the always-red rule, so an answered need doesn't come back.
  // One let go only because the rules got looser (5 Dec 2026) wasn't
  // answered: its items stay as they are, as smaller gaps.
  const prevLines = prev.red_lines ?? [];
  const lines = out.red_lines as RedLine[];
  const cleared = (out.earlier ?? []).filter((e) => e.cleared && prevLines[e.n - 1] && !lines.some((x) => x.earlier === e.n));
  const clearedNs = new Set(cleared.map((e) => e.n));
  const asked = new Set([
    ...prevLines.filter((_, i) => !clearedNs.has(i + 1)).flatMap((p) => p.items),
    ...lines.filter((x) => !clearedNs.has(x.earlier ?? 0)).flatMap((x) => x.items),
  ]);
  for (const e of cleared) {
    if (o.olderRules && e.no_longer_red) continue;
    for (const it of prevLines[e.n - 1].items) {
      const i = gaps.findIndex((g) => g.item === it);
      if (i >= 0 && gaps[i].status === "MISSING" && !asked.has(it)) {
        gaps[i] = { ...gaps[i], status: "RECORDED", detail: `Answered: ${e.why.trim() || "see the adviser's answer"}` };
      }
    }
  }

  const worse = FIT_RANK[out.part0.fit.result] > FIT_RANK[prev.part0.fit.result];
  const fitKept = worse && !out.fit_changed_because?.trim();
  const part0 = fitKept ? { ...out.part0, fit: { ...prev.part0.fit } } : out.part0;
  return { result: { ...out, gaps, part0 }, carried, fitKept, reopened };
}

/**
 * After the red lines are settled: each earlier red line is either carried
 * on or cleared, and a new one stays only if a change raised it.
 */
export function reconcileRedLines(
  prevId: number, prev: AdviceCheckResult, r: AdviceCheckResult, earlier: RepeatExtras["earlier"],
  o: {
    stageChanged: boolean; newCalls: boolean; reopened: Set<GapItem>; carried: GapItem[]; fitKept: boolean;
    answers?: SellerAnswer[]; notes?: string;
  },
): AdviceCheckResult {
  const prevLines = prev.red_lines ?? [];
  const count = prevLines.length;
  const status = new Map(r.gaps.map((g) => [g.item, g.status]));
  const before = new Map(prev.gaps.map((g) => [g.item, g.status]));
  const valid = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= count;

  const open: RedLine[] = [];
  const fresh: RedLine[] = [];
  for (const x of r.red_lines) {
    let n = valid(x.earlier) ? x.earlier : 0;
    // A line the portal added (always red, or a need left uncovered) carries on an earlier one about the same thing.
    if (!n && x.rule) {
      const i = prevLines.findIndex((p) => p.action === x.action || x.items.some((it) => p.items.includes(it)));
      if (i >= 0) n = i + 1;
    }
    if (n) {
      if (!open.some((y) => y.earlier === n)) open.push({ ...x, earlier: n, new_because: "" });
      continue;
    }
    const because = (x.new_because ?? "").trim();
    // Newly missing: reopened by a change, or not in the earlier gap check at all.
    const raised = x.items.some((it) => o.reopened.has(it) || (status.get(it) === "MISSING" && !before.has(it)));
    if (x.rule || o.stageChanged || o.newCalls || raised || (x.items.length === 0 && because)) {
      fresh.push({ ...x, earlier: 0, new_because: because });
    }
    // Otherwise it is a smaller gap the earlier check didn't make a red line, and nothing changed it: it stays in the gap check.
  }

  const said = new Map(earlier.filter((e) => valid(e.n)).map((e) => [e.n, e]));
  const cleared: RepeatInfo["cleared"] = [];
  prevLines.forEach((p, i) => {
    const n = i + 1;
    if (open.some((y) => y.earlier === n)) return;
    const e = said.get(n);
    const missing = p.items.filter((it) => status.get(it) === "MISSING");
    // Cleared by the check, unless an always-red item is still missing (another line asks about it).
    const alwaysRed = missing.some((it) => ALWAYS_RED.includes(it) && !r.red_lines.some((x) => x.items.includes(it)));
    const stillOpen = e ? !e.cleared || alwaysRed : p.items.length === 0 || missing.length > 0;
    if (stillOpen) {
      open.push({
        action: (e && !e.cleared && e.why.trim()) || p.action, kind: p.kind,
        items: missing.length ? missing : p.items, earlier: n, new_because: "",
      });
    } else {
      cleared.push({ n, action: p.action, why: e?.why.trim() || "Now on the sheet." });
    }
  });
  open.sort((x, y) => (x.earlier ?? 0) - (y.earlier ?? 0));

  // The record Pauline and Guy read: the original issue, what the seller did, the outcome.
  const record: RedLineRecord[] = prevLines.map((p, i) => {
    const n = i + 1;
    const a = (o.answers ?? []).find((x) => x.n === n);
    const c = cleared.find((x) => x.n === n);
    return {
      n, issue: p.action, kind: p.kind, how: a?.how ?? null, answer: a?.answer ?? "",
      outcome: c ? "cleared" : "open",
      why: c ? c.why : open.find((x) => x.earlier === n)?.action ?? "",
    };
  });

  return {
    ...r,
    red_lines: [...open, ...fresh],
    repeat: {
      of: prevId, cleared, carried: o.carried, fit_kept: o.fitKept, record,
      ...(o.notes?.trim() ? { notes: o.notes.trim() } : {}),
    },
  };
}
