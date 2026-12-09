/**
 * Guy's advice summary of 3rd December 2026 ("Advice according to the SAF &
 * FCA"), sent to the advisers. Jimmy, 5 Dec 2026: this is the standard the
 * advice check holds a case to. What it asks for are the red lines; the rest
 * of Guy's instructions, the scenario sheet and Openwork's November
 * expectations stay important but are smaller gaps, not red lines.
 *
 * It sits after Guy's instructions in the check, and where they ask for more
 * it decides what is a red line. RULES_VERSION goes on every result, so a
 * repeat of a check run under the earlier, stricter rules can let go of red
 * lines that aren't red lines any more.
 */

/** The rules a check was run under; on every result from 5 Dec 2026. */
export const RULES_VERSION = "2026-12-03";

export const GUY_SUMMARY_TITLE = "Advice according to the SAF and FCA, Guy's summary for the advisers (3 Dec 2026)";

/** Guy's summary, word for word. */
export const GUY_SUMMARY = `Summary

Advice according to the SAF & FCA

The adviser must establish the need, recommend what meets it within the client's budget, record the alternatives and why they were discounted, say what the recommendation doesn't cover, and be satisfied it stays affordable. If the full need can't be met, recommend a step towards it rather than nothing. The framework adds the product rules above; neither it nor the FCA says a need with no end date can't be met in part by a term plan.

The Detail
FCA
- ICOBS 5.2: before advising, establish the customer's demands and needs and give them a statement of them.
- ICOBS 5.3.1R: take reasonable care to ensure the recommendation is suitable for those demands and needs.
- ICOBS 5.3.2G: suitability takes account of the level of cover and the cost; a policy may meet part of the need, and the customer must be told what it doesn't cover.
- Consumer Duty, PRIN 2A: act in good faith, avoid foreseeable harm, and enable the customer to pursue their financial objectives; the price and value outcome asks whether what they pay is reasonable for what they get. Leaving a client who wants and can afford cover with none is a foreseeable harm; so is cover whose premiums outrun its value.
- Nothing in ICOBS lists the data to collect for a protection sale or requires a retirement income figure. The test is reasonable care, proportionate to the product.

ICOB Suitable Advice Framework v55
- 5.1: "provide for dependents in the event of death" is a need in its own right. Where the client can't afford the full cover, recommend a step towards it and record it in the advice notes.
- 5.2: identify and record the dependency (financial, non-financial, residential), whether it's temporary or enduring, and for an enduring dependency life expectancy from the ONS tables may be a consideration when calculating the term.
- 6.1.6: a couple financially dependent on one another can be covered by a level or increasing term plan or family income benefit. No age limit stated.
- 4.3.3: record income and outgoings and be satisfied the plan is reasonably affordable, "including where the need extends beyond the customer's anticipated retirement age".
- 6.1.9: funeral need is whole of life only, single life, £15,000 maximum, in trust.
- 6.1.5: single client, no dependants: term cover only with a documented need; legacy is whole of life through a COB adviser, never term.
- 4.3.11: refer to an IFA where no suitable product exists or the client rejects the recommendation; Openwork Market Solutions is not currently taking referrals.`;

export const GUIDANCE_NOTE = `GUY'S ADVICE SUMMARY OF 3RD DECEMBER 2026: THIS COMES FIRST
Guy sent this to TopQuote's advisers on 3rd December 2026. It is the standard this check holds the advice to. It is newer than the instructions above, the scenario sheet and Openwork's November 2026 expectations, and wherever they ask for more, or say something different, this decides.

<guy_summary>
${GUY_SUMMARY}
</guy_summary>

HOW IT APPLIES IN THIS CHECK
- The red lines are the tests in Guy's summary, and only these:
  1. The need is established: what the money is for, who relies on it and until when, and whether the dependency is temporary or enduring.
  2. The recommendation meets the need within the client's budget or, where the full need can't be met, is a step towards it rather than nothing.
  3. The alternatives considered are recorded, with why each was discounted.
  4. What the recommendation doesn't cover is recorded, and the client was told.
  5. It is affordable, and where the cover runs past retirement the adviser is satisfied it stays affordable.
  6. The licence and the product rules: funeral need is whole of life only, single life, up to £15,000, in trust; a single client with no dependants has term only with a documented need; a legacy is never term.
  7. The Consumer Duty: a client who wants and can afford cover is not left with none, and the premiums don't outrun the cover's value. Only where the sheet shows it plainly.
  8. The trust outcome (Pauline, 9th December 2026): after the advice call, for each single life plan, the sheet or the call shows clearly whether a trust is being arranged on the advice call and keyed into the application, or that the client declined it. Where there is no clear outcome, it is a red line. Before the advice call it is for the advice call.
  Before the advice call, tests 2 to 4 can only be partly met: hold the sheet to what the fact find should already show.
- Everything else the instructions, the scenario sheet and Openwork's November 2026 expectations ask for is still checked and still goes in the gap check and questions, but as a smaller gap, never a red line on its own. For example: a retirement income or pension figure, the survivor's pension, savings, investments or property value left blank, employment benefits, the emergency fund, how the budget was set, a saved whole of life illustration, the partner's details, vulnerability notes. Such a point becomes a red line only where, without it, one of the tests above can't be shown at all: for example cover running past retirement with nothing on the sheet about affordability in retirement. A rough figure, or the client confirming they expect to keep paying and why, is enough for that.
- What is recorded, even briefly or in the adviser's own words, is RECORDED. Don't mark an item MISSING because it could be fuller or worded better.
- "N/A" is not an answer where the question needs a definite answer (Pauline, 9th December 2026). Where the sheet has N/A, or a similar non-answer, for a question that needs a Yes or a No (for example whether there are dependants, existing cover, savings, a trust or a replacement), treat it as not answered and ask for a clear Yes or No with the detail in the client's own words. Say in the gap check detail that N/A isn't enough here. It is a smaller gap unless the item is one of the tests above. Leave N/A alone where the question genuinely doesn't apply to this client.
- A need with no fixed end date can be met in part by a term plan: neither the framework nor the FCA rules it out. Where the client can't have or afford cover for life, a term plan is a step towards the need. The term needs a reason tied to the need: life expectancy from the ONS tables may be one, and so is what the budget allows as a step towards the need. The sheet should say the need goes on past the term and that the client knows. Check lifelong_need on that: how the cover meets the need or is a step towards it, and what is left. A whole of life illustration, the client's decision on it and a referral are good practice, a smaller gap if missing, not a red line.
- Openwork Market Solutions is not taking referrals, so a referral not discussed is never a red line. Where a need can't be met within the licence, the client being told it isn't covered here is enough.
- The stop for older clients stays (Guy and Jimmy, 5th December 2026). Where the retired couple row applies, or a client's need runs past retirement with no end date and is over £15,000, the adviser speaks to Guy before recommending term cover: verdict SPEAK_TO_GUY and speak_to_guy true, every time, as the instructions and the scenario sheet say. Record everything the row asks for, and present £15,000 whole of life where it meets the need and fits the budget. Guy decides the term question. The funeral, legacy and single client rules still apply in full.
- After the advice call, a case with red lines is not ready to submit. Smaller gaps don't hold up the notes: write Parts 2 to 4 with "[to complete after speaking to the client]" wherever a missing item is needed, and say in the questions what to ask. Where there are red lines, write the notes only if the adviser asked for them, in the same way.`;
