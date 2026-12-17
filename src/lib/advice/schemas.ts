/**
 * Output shapes for the advice check (Guy, 22 Nov 2026). The model records
 * each step through a single tool and the result is validated before it is
 * saved, as for the Call QA checks.
 */
import { z } from "zod";
import {
  SCENARIO_ROWS, VERDICTS, FITS, FIT_ABOUT, GAP_ITEMS, GAP_STATUS, RED_LINE_KINDS, JUSTIFICATION_KEYS, FROM_CALL_KINDS, CALL_COVERAGE,
  SR_VERDICTS, SR_TERMS, SR_REPLACEMENT, SR_ELEMENTS, SR_ELEMENT_STATUS,
} from "./shared";
import { HUB_NEEDS, HUB_NOTE_HOLDS, NEED_OUTCOMES, PROVIDER_REASONS, REPLACE_LOSSES, REPLACE_REASONS } from "./concert-hub";

/** Step 1: the uploaded pages of the Fact Find sheet, written out. */
export const SheetOutput = z.object({
  text: z.string().describe("Everything filled in on the sheet, section by section in the sheet's order, each answer with its question or field."),
  unclear: z.array(z.string()).describe("Anything that couldn't be read with confidence, one line each, saying where on the sheet it is. Empty if none."),
});

const RedLine = z.object({
  action: z.string().describe("The one thing to do, plain and specific to this client. 25 words at most, no section numbers"),
  kind: z.enum(RED_LINE_KINDS),
  items: z.array(z.enum(GAP_ITEMS)).describe("The gap check items it settles. Empty for a licence or fit problem, a disclosure under CALL CHECKS, or unused budget"),
  uncovered: z.boolean().describe("True if it is about an identified need the recommendation leaves uncovered, or unused budget"),
});

/** Step 2: Parts 0 to 4 of Guy's instructions. */
export const AdviceCheckOutput = z.object({
  part0: z.object({
    rows: z.array(z.enum(SCENARIO_ROWS)).describe("The scenario sheet rows this case matches, the main one first. Empty if it fits none."),
    verdict: z.enum(VERDICTS).describe("CAN_ADVISE: within licence. CAN_ADVISE_IF: within licence if the row's conditions are met (say which in summary). SPEAK_TO_GUY: the retired couple row, a need past retirement with no end date over £15,000, a case that fits no row, or anything else the instructions send to Guy. CANNOT_ADVISE: outside the licence, for example a legacy need for term cover."),
    summary: z.string().describe("One or two lines: which row this is and what it means for this case"),
    speak_to_guy: z.boolean().describe("True whenever the adviser must speak to Guy before presenting, including every time the retired couple row applies, or a need past retirement with no end date is over £15,000"),
    recommendation: z.array(z.object({
      policy: z.string().describe("Which policy on the sheet, e.g. Policy 1"),
      lives: z.string().describe("First name(s) of who it covers"),
      product: z.string().describe("e.g. Life cover, decreasing; Critical illness, level; Whole of life"),
      sum_assured: z.string().describe("As written, with the £ sign. Not given if blank"),
      term: z.string().describe("As written, e.g. 24 years. Not given if blank"),
      premium: z.string().describe("As written, with the £ sign. Not given if blank"),
      other: z.string().describe("Guaranteed or reviewable, extras, joint or single life, trust, as given. Empty if none"),
    })).describe("What the adviser recommends, one line for each policy and life, from the policy pages and the recommendation and reasons field. Empty if no recommendation is given"),
    fit: z.object({
      result: z.enum(FITS),
      explanation: z.string().describe("One or two short sentences: whether the recommendation fits the framework, the licence and the scenario sheet, and if not, why not in a few words"),
      about: z.enum(FIT_ABOUT).describe("NONE when it fits. ADVICE when the recommendation itself is wrong (outside the licence, the wrong product for the need, or it can't meet the need within the budget). RECORD when the advice looks right and something about it just isn't recorded or explained"),
    }),
  }),
  gaps: z.array(z.object({
    item: z.enum(GAP_ITEMS),
    status: z.enum(GAP_STATUS),
    detail: z.string().describe("What the sheet shows, or what to ask. One short line, 20 words at most."),
    source: z.string().describe("The standard the item answers, e.g. SAF 4.1; Openwork 20 Nov"),
  })).describe("Every gap check item exactly once, in the order given"),
  red_lines: z.array(RedLine).describe("Only the absolute red lines, most serious first, normally five or fewer. Empty if there are none"),
  questions: z.array(z.string()).describe("Other questions worth asking on the same call that are not red lines, one short line each, most useful first. Empty if none."),
  not_on_sheet: z.array(z.object({
    statement: z.string().describe("The fact about the client the adviser gave that isn't on the sheet"),
    note: z.string().describe("What the adviser should do: confirm it was said on the recorded call, add it to the sheet and run the check again"),
  })),
  from_call: z.array(z.object({
    kind: z.enum(FROM_CALL_KINDS).describe("ADD: the call shows it and the sheet leaves it out. CORRECT: the sheet records it differently from the call, or couldn't be read and the call settles it"),
    items: z.array(z.enum(GAP_ITEMS)).describe("The gap check items it bears on. Empty if none"),
    what: z.string().describe("What to write on the sheet, in the client's words where they matter. For CORRECT, what the sheet has and what the call shows. 30 words at most"),
    at: z.string().describe("Where on the call, e.g. Call 1 at 00:12:34"),
  })).describe("Only when the sale's call transcripts are given: what the adviser has to add to or correct on the sheet from the call, most important first. Empty when no transcripts are given."),
  calls_review: z.object({
    fact_find: z.enum(CALL_COVERAGE).describe("Do the calls together hold the whole fact find conversation? COMPLETE, PARTLY (some of it missing), NOT_ON_THE_CALLS. NOT_ON_THE_CALLS when no transcripts are given"),
    advice: z.enum(CALL_COVERAGE).describe("Do the calls together hold the whole advice and recommendation conversation? COMPLETE, PARTLY, NOT_ON_THE_CALLS, or NOT_YET before the advice call. NOT_ON_THE_CALLS when no transcripts are given"),
    missing: z.array(z.string()).describe("Essential parts of either conversation that appear to be missing from the calls, most important first, one plain line each, at most eight. Empty if none or no transcripts"),
    disclosures: z.array(z.object({
      disclosure: z.string().describe("The mandatory disclosure, named as the call guide names it"),
      status: z.enum(["MISSING", "PARTIAL", "WRONG"]),
      note: z.string().describe("What was left out or wrong, in a few words, and where on the call if it was partly given"),
    })).describe("Each mandatory disclosure the call guide requires for this stage that was not given in full on the calls. Empty if all were given, or no transcripts"),
  }).describe("Only meaningful when the sale's call transcripts are given: what the calls hold, for the check's record"),
  documents_differ: z.array(z.string()).describe("Where the documents differ, or Openwork's stated expectation goes beyond the written framework, as it bears on this case. Empty if none."),
  justification: z.array(z.object({
    key: z.enum(JUSTIFICATION_KEYS),
    text: z.string().describe("One short paragraph in the first person, as the adviser, 60 words at most"),
    cites: z.string().describe("The framework section or Openwork expectation the paragraph answers"),
  })).describe("Part 2. Empty before the advice call, when the case isn't ready and the adviser hasn't asked for the complete parts, or the recommendation doesn't fit."),
  hub: z.object({
    needs: z.array(z.object({
      client: z.string().describe("First name"),
      need: z.enum(HUB_NEEDS),
      outcome: z.enum(NEED_OUTCOMES).describe("MET: identified, and a recommended policy covers this client for it. NOT_MET: identified, and nothing recommended does. COVERED: existing cover or benefits already meet it. NOT_IDENTIFIED: considered and discounted. NOT_ON_SHEET: the sheet doesn't say."),
      met_by: z.string().describe("MET: the policy or policies, as named in policies, e.g. Policy 1. Otherwise empty"),
      pick: z.string().describe("NOT_MET: the Reason Not Addressed option that says the client's reason. Empty if none does, or for any other outcome"),
      why: z.string().describe("What the sheet says, 20 words at most. NOT_MET: the reason this client's need isn't covered. COVERED: what covers it. NOT_IDENTIFIED: the reason. MET: empty, unless only part of the need is met, then what is left. Empty if the sheet doesn't say"),
    })).describe("All seven need areas for each client on the fact find"),
    deferred: z.array(z.object({
      client: z.string().describe("First name"),
      period: z.string().describe("The Deferred Period option for the one the sheet records. Empty if it doesn't record one"),
      why: z.string().describe("What the sheet shows about sick pay, 15 words at most. Empty if nothing"),
    })).describe("One line for each client whose income_sickness need is MET or NOT_MET. Empty if none"),
    policies: z.array(z.object({
      policy: z.string().describe("Policy 1, Policy 2 and so on, as on the sheet"),
      client: z.string().describe("First name of the life covered. Both first names joined with and for a joint life plan"),
      product: z.string().describe("e.g. Life cover, level"),
      amount_pick: z.string().describe("The Benefit Amount option the sheet backs. Empty if it doesn't give the size of the need"),
      amount_why: z.string().describe("Why this sum assured, as the sheet gives it, 25 words at most. Empty if it doesn't"),
      term_pick: z.string().describe("The Product Term option the sheet backs. Empty if it doesn't give when the need ends"),
      term_why: z.string().describe("Why this term, as the sheet gives it, 25 words at most. Empty if it doesn't"),
      trust: z.string().describe("Yes, or No with the reason, as the sheet gives it. 'No, joint life' for a joint life plan. Empty if the sheet doesn't say"),
      extras: z.string().describe("Additional benefits agreed with the client. None where the sheet says there are none. Empty if it doesn't say"),
      provider: z.string().describe("The provider, if the sheet names it. Otherwise empty"),
      provider_reasons: z.array(z.enum(PROVIDER_REASONS)).describe("The provider reasons to switch to Yes. Only those the sheet gives. Empty if it gives none"),
      provider_why: z.string().describe("Anything the sheet adds about why this provider, 20 words at most. Otherwise empty"),
    })).describe("One line for each recommended policy and life"),
    replacements: z.array(z.object({
      policy: z.string().describe("The existing policy being replaced: whose, provider, type, sum assured and remaining term. No policy number"),
      still_suitable: z.enum(["YES", "NO", "NOT_ON_SHEET"]).describe("Does the existing plan remain suitable to meet the identified need?"),
      reasons: z.array(z.enum(REPLACE_REASONS)).describe("Why it is suitable to replace. Only those the sheet shows"),
      facilitate: z.enum(["YES", "NO", "NOT_ON_SHEET"]).describe("Does the existing plan have any features that could be used to make the change instead?"),
      losses: z.array(z.enum(REPLACE_LOSSES)).describe("Consequences of replacing it. none only where the sheet says nothing is lost. Empty if the sheet doesn't say"),
      outweigh: z.string().describe("Why the benefits outweigh the disadvantages, first person, two sentences at most, ready to paste. Empty if the sheet doesn't show it"),
    })).describe("One line for each existing policy being replaced. Empty if none"),
    notes: z.object({
      needs: z.string().describe(`80 words at most, so leave things out. ${HUB_NOTE_HOLDS.needs}`),
      outgoings: z.string().describe(`60 words at most, so leave things out. ${HUB_NOTE_HOLDS.outgoings}`),
      recommendation: z.string().describe(`180 words at most, plus 40 for each policy after the second, so leave things out. ${HUB_NOTE_HOLDS.recommendation}`),
    }).describe("The three notes, first person, short plain factual sentences, ready to paste"),
    budget: z.object({
      agreed: z.string().describe("The monthly budget the client gave, with the £ sign. Empty if the sheet doesn't say"),
      premiums: z.string().describe("The monthly premiums recommended, added up, with the £ sign"),
      unused_why: z.string().describe("If the premiums come to less than the budget: why the rest wasn't used, as the sheet shows it. It has to account for every need that is NOT_MET. Empty if the sheet doesn't say, or nothing is left"),
      cut_why: z.string().describe("If a policy was cut back to fit the budget and the premiums still come to less than it: the words on the sheet that say why the full amount or term wasn't taken with what is left, copied exactly, with nothing added. That it was cut to fit the budget, or why other cover was left out, is not a reason. Empty if the sheet doesn't say, or nothing was cut back or left"),
    }),
  }).describe("Part 3, the Concert Hub page. Every list empty in the same cases as Part 2."),
  statements: z.array(z.object({
    n: z.number().int(),
    text: z.string().describe("One factual statement from Parts 2 and 3"),
    where: z.string().describe("Where on the sheet it comes from (section and field), or \"recommendation field\""),
    from_adviser: z.boolean().describe("True if it came only from the recommendation and reasons field rather than the sheet"),
  })).describe("Part 4: every factual statement in Parts 2 and 3, numbered from 1. Empty when Parts 2 and 3 are."),
});

/**
 * A repeat after the seller has answered the red lines (Poz, 4 Dec 2026):
 * the same parts, plus what happened to each earlier red line, so a repeat
 * only changes what the seller changed.
 */
/** The suitability report check (Pauline, 9 Dec 2026). */
export const SrCheckSchema = z.object({
  verdict: z.enum(SR_VERDICTS).describe("READY_TO_ISSUE only when nothing in fix_before_issue would leave the report wrong, unsupported or short of the SAF"),
  summary: z.string().describe("Two or three plain sentences for the adviser: whether the report can go, and the main things to fix. 60 words at most"),
  policies: z.array(z.object({
    policy: z.string().describe("The policy as the report sets it out, e.g. Level term, joint life, with critical illness"),
    terms: z.enum(SR_TERMS).describe("Do the report's terms for this policy match what was recommended and agreed on the sheet and the call? CANNOT_TELL where neither shows them"),
    differences: z.array(z.string()).describe("Each term that differs: what the report has and what the sheet or call shows. Empty if it matches"),
  })).describe("Each policy in the report: provider, product, lives, sum assured, term, premium, indexation, critical illness, waiver and trust"),
  replacement: z.object({
    report_says: z.enum(SR_REPLACEMENT).describe("Whether the report treats the sale as replacing existing cover"),
    case_shows: z.enum(SR_REPLACEMENT).describe("Whether the sheet and call show existing cover being replaced. UNCLEAR if they don't settle it"),
    correct: z.boolean().describe("The report identifies replacement or non replacement correctly, and where it is a replacement, gives the reasons and what the client loses as the call shows"),
    note: z.string().describe("What is wrong or missing, or empty"),
  }),
  elements: z.array(z.object({
    element: z.enum(SR_ELEMENTS),
    status: z.enum(SR_ELEMENT_STATUS).describe("PRESENT: in the report and supported by the sheet or call. WEAK: there but generic or thinner than the case needs. MISSING: not there. WRONG: the sheet or call says otherwise"),
    note: z.string().describe("For anything but PRESENT, what to add or correct, in a sentence. Empty for PRESENT"),
  })).describe("One entry for each element, in the order given"),
  fix_before_issue: z.array(z.object({
    where: z.string().describe("The report's section or heading"),
    fix: z.string().describe("What to change, plainly. 40 words at most"),
  })).describe("Everything the adviser must change before issuing the report, most important first. Empty if it can go as it is"),
});

export const RepeatCheckOutput = AdviceCheckOutput.extend({
  red_lines: z.array(RedLine.extend({
    earlier: z.number().int().describe("The number of the earlier check's red line this one carries on, or 0 for a new one"),
    new_because: z.string().describe("For a new red line (earlier 0): the change since the earlier check that raises it, in a few words. Otherwise empty"),
  })).describe("The red lines still open, then any new ones, most serious first. Empty if there are none"),
  earlier: z.array(z.object({
    n: z.number().int().describe("The earlier red line's number"),
    cleared: z.boolean().describe("True if what the adviser changed or answered settles it well enough for Openwork's compliance check"),
    why: z.string().describe("If cleared, what settled it, in a few words. If not, only what is still needed, as one thing the adviser can act on, 25 words at most"),
    no_longer_red: z.boolean().describe("True only when told the earlier check ran under the earlier rules, and it is cleared because it isn't a red line under Guy's summary of 3rd December 2026, not because it was answered. Otherwise false"),
  })).describe("One entry for each of the earlier check's red lines, in order"),
  reopened: z.array(z.object({
    item: z.enum(GAP_ITEMS),
    because: z.string().describe("The change since the earlier check that makes it missing now"),
  })).describe("Gap check items the earlier check had as recorded, client declined, doesn't apply or for the advice call that a change since now makes missing. Empty if none"),
  fit_changed_because: z.string().describe("If fit is worse than the earlier check's, the change since that makes it so. Otherwise empty"),
});
