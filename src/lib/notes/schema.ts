/**
 * What the Concert Hub notes check records (Jimmy and Poz, 11 Dec 2026). The
 * model records it through a single tool, validated before it is saved.
 */
import { z } from "zod";
import { CRITERIA, CRITERION_KEYS, CRITERION_STATUS, NOTE_KEYS, RISK_LEVELS } from "./shared";

export const NotesCheckSchema = z.object({
  summary: z.string().describe("Two or three plain sentences for the adviser: would Openwork accept these notes, and the main things to change. 60 words at most"),
  criteria: z.array(z.object({
    criterion: z.enum(CRITERION_KEYS),
    status: z.enum(CRITERION_STATUS).describe("MET: the notes show it clearly. PARTLY: there, but thin, vague or for only some of the policies or clients. MISSING: not in the notes. NOT_NEEDED: genuinely doesn't apply to this case, as the criterion says"),
    note: z.string().describe("For anything but MET, what is missing or weak, in one short sentence the adviser can act on. Empty for MET"),
  })).describe(`One entry for each criterion, in this order: ${CRITERIA.map((c) => c.key).join(", ")}`),
  risks: z.array(z.object({
    level: z.enum(RISK_LEVELS).describe("REJECT: an Openwork reviewer would fail the case on this. QUERY: it would be queried or marked down, but wouldn't fail the case on its own"),
    note: z.enum([...NOTE_KEYS, "all"]).describe("The note it is in, or all"),
    issue: z.string().describe("What a reviewer would pick up, plainly. 25 words at most"),
    fix: z.string().describe("What to change in the notes, or what to ask the client first. 25 words at most"),
  })).describe("Everything a reviewer could fail or query, most serious first. Empty if nothing"),
  suggested: z.object({
    needs: z.string().describe("The Needs note as it should be entered. 80 words at most"),
    outgoings: z.string().describe("The Outgoings note as it should be entered. 60 words at most"),
    recommendation: z.string().describe("The Recommendation note as it should be entered. 180 words at most, plus 40 for each policy after the second"),
    other: z.string().describe("Anything the adviser wrote under other notes that doesn't belong in Needs, Outgoings or Recommendation, improved, with its Note Type first. Empty if there is none, or if it all fits under the three Note Types"),
  }).describe("What the notes should look like. Only facts from the adviser's notes and the Fact Find sheet; anything missing goes in square brackets starting ADD, e.g. [ADD: what the client said the money is for]"),
  changes: z.array(z.string()).describe("The main changes in the suggested notes and why, one short line each, 25 words at most, six at most"),
});
