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
  ALWAYS_RED, ANSWERS_HEADING, GAP_ITEMS, RED_LINE_KIND_LABEL,
  type AdviceCheckResult, type Fit, type GapItem, type GapStatus, type RedLine, type RepeatInfo,
} from "./shared";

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

/** The seller's answers to the earlier red lines, as they go on the sheet. Empty if none. */
export function answersBlock(lines: RedLine[], answers: { n: number; answer: string }[]): string {
  const given = answers
    .map((a) => ({ n: a.n, answer: a.answer.trim(), line: lines[a.n - 1] }))
    .filter((a) => a.line && a.answer)
    .sort((x, y) => x.n - y.n);
  if (given.length === 0) return "";
  return [
    `${ANSWERS_HEADING} (typed by the adviser)`,
    ...given.map((a) => `Red line ${a.n}: ${a.line.action}\nAnswer: ${a.answer}`),
  ].join("\n\n");
}

/** Biggest change listed line by line; beyond that the sheet was read again from new photos. */
const MAX_CHANGED_LINES = 150;

/** The earlier check and what changed since, for the model. */
export function repeatText(
  prevId: number, prev: AdviceCheckResult, prevSheet: string | null, sheet: string,
  o: { stageChanged: boolean; newCalls: boolean; olderRules?: boolean },
): string {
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
- If something specific is still needed, the red line stays: carry it into red_lines with earlier set to its number, and say only what is still needed, never what has already been answered. Don't ask for more detail on a point the answer has settled.
- A new red line (earlier 0) is only for a problem a change since raises${alsoNew ? ", or what the new stage or call raises" : ""}, with that change in new_because. Don't turn a smaller gap the earlier check left out of its red lines into one, and don't reword or split an earlier red line into new ones.
- Keep the fit as the earlier check had it unless a change bears on it. If it is worse, give the change in fit_changed_because.
${alsoNew ? `- ${alsoNew}\n` : ""}${rules}
THE EARLIER CHECK (check ${prevId})
Fit: ${prev.part0.fit.result}. ${prev.part0.fit.explanation}
Its red lines, numbered:
${lines}
Its gap check:
${gaps}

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
  o: { stageChanged: boolean; newCalls: boolean; reopened: Set<GapItem>; carried: GapItem[]; fitKept: boolean },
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

  return {
    ...r,
    red_lines: [...open, ...fresh],
    repeat: { of: prevId, cleared, carried: o.carried, fit_kept: o.fitKept },
  };
}
