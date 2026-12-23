# TopQuote requests: how we handle them

Requests come by email from Poz (pauline@topquote.uk.com) and Guy (guycodling@topquote.uk.com or guy@clearvolt.co.uk). Poz and Pauline are the same person: call her Poz.

Live site: https://post-it-portal.vercel.app (Vercel project in the ApexiaVIP team, deploys from `main`).
Database: Neon Postgres in London. Scripts read `POSTGRES_URL`:

    node --env-file=.env.local scripts/<script>.mjs     # local
    node scripts/<script>.mjs                           # when POSTGRES_URL is already in the environment

Back up before any write that touches more than a handful of rows: `node scripts/backup-now.mjs`.

## House rules

- Client data never leaves the UK. Do not paste transcripts, recordings or client details into any outside service.
- No client names in emails or notes. Use counts, case numbers and links, e.g. `https://post-it-portal.vercel.app/reci/clawback?q=<policy number>`.
- Every change is one small commit with a plain message saying what changed and why.
- Never change AWS (billing, IAM, org policy), Vercel production env vars, or logins without Jimmy.
- Never delete data. Mark inactive instead.

## Clawback RECI (/reci/clawback)

Each EBAH row is routed to an adviser by L&G seller code (`advisers.seller_codes`) first, then by agent name (`clawback_agent_map`). A seller with no code on file lands in **Xstaff**, and the auto-notify email goes to Tan and Hayder instead of the seller.

**"A seller's case is missing / landed in Xstaff"**
1. Find the case (`clawback_cases`, by policy number or the newest upload) and read its `agent_no` and `ebah_agent_name`.
2. Add the code to that adviser's `seller_codes`, and map the name string in `clawback_agent_map`.
3. Move the open case(s) to the adviser (`adviser_id`, `agent_bucket = 'adviser'`), or run `scripts/backfill-seller-code-routing.mjs`.
4. Reply with the case link(s).

**New OW**: master codes in env `NEW_OW_MASTER_CODES` (default `5930268`, Vercel production, write-only). A new master code needs Jimmy to add it in Vercel. Tag cases with `scripts/backfill-new-ow-source.mjs` after.
Open question (19 Nov 2026): is master `7781115` New OW? Covers Tan's case 1989 and Ben's 2004.

**A new seller joins**
1. Add them to `advisers` (name, `username`, `slug`, seller code) and to `ADVISERS` in `src/lib/schema.ts`.
2. Give them a RECI role in `src/lib/auth.ts`: same as Gurdaht (sees every clawback case, changes only their own, own RECI board) unless Poz says otherwise.
3. Login: Jimmy adds `ADMINn_USERNAME` and `ADMINn_PASSWORD_HASH` on Vercel (production) and redeploys. Only Jimmy sets the password and sends it.

**A seller has left**
1. Add their login username to `LEFT_USERNAMES` in `src/lib/leavers.ts`. Their login is refused, they get no emails (management, Tan and Hayder get them instead) and they come off the advice check, notes check and Call QA lists.
2. If they have sales this year, leave `advisers.active` as it is: the Business Tracker only lists active advisers. Leave them in `ADVISERS` in `src/lib/schema.ts` too, or the team totals for past weeks drop.
3. If they have no sales or figures, set `advisers.active = false` and take them out of `ADVISERS`.
4. Move any open clawback cases to whoever Poz names.

Advisers (Nov 2026): Tan, Hayder, Gurdaht, Atikur, Ben (id 7, seller code 9305459). Josh (id 8) left 19 Nov 2026; Jack (id 5) and Atikur had left by 16 Dec 2026.
3CX extensions: Tan 1009, Hayder 1004, Gurdaht 1011, Atikur 1019, Ben 1002.

## Call QA (/qa)

Flow: the seller drops the sale recording(s) on their own RECI board, with the client surname and call type. Poz listens in /reci/recordings and presses Transcribe. Amazon Transcribe (London) runs, then the checks run on Bedrock in London (model pinned in `src/lib/qa/uk.ts`; newer models are blocked on TopQuote's AWS account). A "report ready" email goes to Poz.

Since 24 Nov 2026 the case page opens on the red lines: once a call check finishes, a short extra step (Gate 5, `src/lib/qa/red-lines*.ts`) reads its results (not the calls) and picks out the few points that decide whether the sale passes. The callback list and the seller's email are only those, with up to three points for next time; everything else is folded away. A failed mandatory standard is always put back if it was left off. Older cases have a "Pick out the red lines" link. The report ready email now goes after this step.

**New script or Fact Find sheet from Guy**
1. Download the attachment(s). Export them to text with `scripts/qa-docx-text.py`.
2. Add a `VERSIONS` line in `scripts/seed-qa-rulesets.mjs`, dated with the day Guy issued it. A script applies from its issue date: the call date picks the version.
3. Run the seed. Commit.
4. Reply to confirm which documents and dates are now live.

Only the scripts and the sheet are checked. The 6 Oct call guides are retired from checking.

## Advice check (/advice-check)

Guy's pre-advice check (22 Nov 2026), run by the sellers (Tan, Hayder, Ben, Gurdaht; `ADVICE_CHECK_USERNAMES`) before they present advice. They upload photos of the completed Fact Find sheet (or type it); the recommendation is read from its policy pages, 7 to 9, and can be typed as well. It reads the sheet in London (surnames, dates of birth, addresses, contact, policy and bank details left out; photos deleted once read; since 30 Nov 2026 `src/lib/advice/scrub.ts` also takes out any that get through, and a tick only counts when it is clearly in its box), then runs Guy's instructions with his reference documents: can this advice be given, the gap check, the justification, the Concert Hub notes, and every statement. Sellers see their own checks; Call QA users see all.

Since 24 Nov 2026 (call with Guy and Poz): a two call case is checked before the advice call for the licence and the red lines only, and run again after it, with "already presented" ticked, for the Concert Hub page and justification. The check works out the red lines itself; the need, dependants, lifelong need, sum assured and term (`ALWAYS_RED` in `src/lib/advice/shared.ts`) are always red lines when missing. The full gap check is folded away.

The Fact Find can be completed online (/advice-check/form, 24 Nov 2026), so nothing depends on reading handwriting. Uploading or pasting a sheet stays as the fallback. First names and ages only; surnames, dates of birth, addresses and postcodes stay out. Open to the sellers on the advice check since 24 Nov 2026. Forms are kept for good (Guy, 27 Nov 2026, as with the paper sheets). `FACT_FIND_KEEP_DAYS` on Vercel sets a number of days to clear them after instead, and 0 closes the form to the sellers again.

**New Fact Find sheet from Guy (the online form)**
1. Copy the latest `src/lib/factfind/sheet-*.ts` to a file named for the new issue date, make Guy's changes, and add it to the end of `SHEETS` in `src/lib/factfind/index.ts`. Forms already started keep their own version, so never edit an issued one.
2. Keep the keys of questions that haven't changed.
3. Match the paper question for question, in its order. Sellers fill the paper on the call and type it in at the end, and Openwork needn't approve the online form as long as it is the same as the paper (Guy, 26 Nov 2026). Anything the paper has no box for goes in "Not on the paper sheet" near the end, or at the foot of a policy card.

Sheet of 17 Dec 2026 (sent by James Evans with Poz's changes for the advice check): smoker is Yes or No with the year they stopped, and Policy 1 has the comparison tick, the provider and the reason why this provider, once, so only the first policy card shows them above the extra boxes (`comparison` on the policies block); later cards keep the provider in the extra boxes. Guy asked to check any changes that follow his script amends of 17 Dec; Poz confirmed this sheet has none (the sheet still goes with the 20 Nov call guide).

After the advice call the seller gets the Concert Hub page (24 Nov 2026, from Guy's screenshots): the needs, the reasons for amount, term and provider, replacements, the reason for each need not covered, and three notes (Needs, Outgoings, Recommendation), in the order of Concert Hub's screens. It takes the place of the seven headings in Part 3 of Guy's instructions. Concert Hub writes the suitability report from those choices, so nothing is suggested that the sheet doesn't back: it shows "Not on your sheet" instead, and a need left uncovered with no reason is a red line. So is cover cut back to fit a budget that wasn't all used, unless the sheet's own words say why (25 Nov 2026). Words the form records once for a couple are never put down to one of them by name. The full justification and the statements are folded away under "For the file".

**Red, amber, green** (Poz, 16 and 17 Dec 2026): every case shows where it is at the top of its check, on the printed copy and in the list. Red, INCOMPLETE: the seller has something to do. Amber, WITH PAULINE: the seller's steps are done and she has answers to accept or the case to confirm. Green, READY TO SUBMIT: she has confirmed it, with her name and the time. The seller's steps are: every point on the advice check answered (after the advice call), Concert Hub notes at 80 or more on the Notes check with this client picked, the notes in Concert Hub matching the ones that passed, and the suitability report checked with nothing left to fix. If an answer, the notes or the report change after she confirms, it goes back to amber or red. Running the advice check again starts the case again. The rules are in `src/lib/advice/case.ts`.

**Answer boxes** (Poz, 17 Dec 2026): each red line, disclosure, point from the call and smaller gap has its own box: how it was dealt with and a short note, saved straight away with who and when, without running the check again. Red lines, disclosures and a problem with the fit also need Pauline or Guy (the Call QA users) to accept the answer or send it back; the rest settle on the seller's answer. Smaller gaps are optional. Answers are saved in the check's `result` (`responses`, with every change in `history`), go to the Notes check, the suitability report check and any rerun, and a red line whose answer was accepted stays cleared. "Run it again with my answers" reruns on the same sheet with nothing to key.

**Less time on a case** (Poz, 17 Dec 2026): her printout of one check was 11 pages. "Print" (and the browser's own print) now gives the short version: where the case is, the recommendation, what's still to answer, then what's been answered. "Print the full file" opens every section out, for when a file is pulled. On screen, the Concert Hub page, the notes compare and the report check stay folded until every point is answered, and "Also not found on the calls" leaves out anything already asked for as a disclosure or a red line. Points from the call have a one-click "It's on my sheet now", and the ones that only need adding can be ticked together. Corrections, vulnerability and anything the insurer asks about are always ticked one at a time (`tickTogether` in `src/lib/advice/case.ts`).

**Notes compared word for word** (Guy and Poz, 17 Dec 2026): the seller copies the notes back out of Concert Hub and pastes them on the check. They are compared with the notes that passed. What is pasted isn't kept, only that it matched.

**Points that keep coming up** (17 Dec 2026, from the first live case): `LIVE_CASE_NOTE` in `src/lib/advice/guidance.ts`. An option not marked on the sheet is never guessed. "Doesn't fit" is for the advice itself, not for something left off the record. It also has what is enough for replacing cover, cheaper options, the premium disclosure and MetLife MultiProtect (from its 2026 summary of benefits). Replacing cover is always a red line when nothing shows what the client gives up. Guy's own rules for MetLife are still to come: add them there.

**Concert Hub's drop-down lists** are in `HUB_DROPDOWNS`, `src/lib/advice/concert-hub.ts`, as its screens showed them on 24 Nov 2026 (James Evans). If Openwork changes them, change them there. A need already covered goes down as identified with "Existing Arrangements to Meet the Need". The screenshots show a real case: keep them out of the repo and the portal.

On a Call QA case, Poz links the seller's check to the sale. Then its statements are tested against the calls (Gate 4), and the ones the call doesn't back up join the callback list. The draft suitability report is written from the calls and the sheet together.

**New version of one of Guy's advice check documents** (his instructions, the scenario sheet, Openwork's expectations, the framework, the aide memoire): same as a new script. Add a `VERSIONS` line with `applies: "advice_check"` and the issue date, run the seed and commit. Instructions always use the latest version; the rest go by the date of the fact find call. The framework is confidential to the Openwork network: keep its text out of the repo (it lives with the other exports in `~/topquote-call-qa/brief/text/versions`).

**Re-running a case**
A rerun emails Poz automatically. Never rerun a case Poz is reviewing unless she asks. Run-to-run variance is real (temperature 0 since 18 Nov 2026), so compare against her verdicts, not the previous run.
Benchmark case: case 8, run 317. Poz is reviewing it.

**Cost**: about $1.80 per hour-long call, plus about $1.50 an hour for Transcribe.

## Sales Booked Reconciliation (/reci/reconciliation)

Poz's request of 10 Dec 2026. Guy is told sales are booked before they reach Poz for confirmation, sometimes a day or more before. This page puts the two side by side, a line per seller per day:
- **Booked**: the deals on the POST IT for that day, UCF + CF and nothing else (Tan, 15 Dec 2026; it read Closes until then), unless Tan or Hayder type a figure in.
- **Came through**: sales (one per client) whose RECI deal record was created that day in London. Sales in the Call recordings column are left out of every figure on the page, including its Business Tracker deals column (Poz, 11 Dec 2026); one that was in that column comes through on the day it was moved out (from `deal_history`). The Business Tracker page itself still counts them.
- **Deals**: the Business Tracker count for those sales (extra apps at 0, cancelled left out).
- **Not coming through**: typed by Tan or Hayder.
- **Waiting**: booked sales carried forward until they come through. It starts on `SALES_RECON_START` (default 14 Dec 2026).

The Confirmation Planner (/reci/confirmations) has a "Booked this week" table under its week totals (Poz, 11 Dec 2026): Monday to Friday, booked per seller and the running total, for the planner's week, so her nightly print for Guy shows it. Same booked figure as the reconciliation.

Tan fills it in each day and Hayder can too (`SALES_RECON_EDIT_USERNAMES`). Guy views it (`SALES_RECON_VIEW_USERNAMES`). Admins have everything. The Business Tracker prints the reconciliation for its weeks at the end, so Poz's daily print includes it. It only reads the sales figures and never changes them. The tables are in migration 0039, and every change is kept in `sales_recon_history`.

## Final Sales Check (RECI boards and Business Tracker)

Poz's request of 18 Dec 2026. Her last sign-off on a sale, after every other check. Once a sale is In Processing, On Risk NYP or Paid, its card on the adviser's RECI board shows "Final sales check". She ticks the seven points she has confirmed (application submitted; call transcribed and fully checked; checker outcome with no outstanding red flags; Concert Hub notes verified against the checker; SR checked against the advice; client documents issued, including the SR and TOB; internal sales checklist done) and it only saves once all seven are ticked. The card then shows who ticked it and when. Undo is allowed for a mistake. Ticks and undos both go in `deal_history`.
- Admins only (Jimmy, Poz). The points are `FINAL_CHECK_POINTS` in `src/lib/reci/schema.ts`.
- The Business Tracker's Files column shows "Final check X of Y" on every adviser, week, quarter and total row, so Poz's daily print for Guy carries it. Y is submitted sales from week 51 2026 (`FINAL_CHECK_FROM`), when the tick started; earlier sales were signed off on paper and only count if ticked.
- Columns `final_check_at` and `final_check_by` on `deals`, migration 0041.

## Concert Hub notes check (/notes-check, menu "Notes check")

Jimmy and Poz, 11 Dec 2026. Openwork's reviewers read the notes on Concert Hub without hearing the calls and have been failing cases on them. The seller types or pastes the notes they're about to enter (Needs, Outgoings, Recommendation, Other), and can pick their advice check for the client so the notes are held to the Fact Find sheet. The check runs in London on the advice check's model, documents and Guy's 3 Dec summary.
- **Score out of 100**, worked out in code from the verdict on 11 points a reviewer looks for (weights in `src/lib/notes/shared.ts`, `CRITERIA`). Points that don't apply are left out and the rest scaled. Anything that could get the case failed holds the score at 59. Bands: 80+ ready, 60 to 79 improve, below 60 likely to be failed.
- **What a reviewer would pick up**: "could get the case failed" and "likely to be queried", each with a fix.
- **What the notes should look like**: rewritten notes using only facts from the notes and sheet; anything missing is an [ADD: ...] prompt in yellow.
- **Check again**: each recheck points at the one before (`previous_id`), so the page shows the scores improving.
- Dates of birth, postcodes, phone numbers, emails and long numbers are taken out before the notes are saved.

Every active seller has it (`NOTES_CHECK_USERNAMES`, default tan, hayder; Ben and Gurdaht are always on) and sees only their own; Call QA users (Jimmy, Poz, Guy) see everyone's. The table is in migration 0040 (`notes_checks`); until it is run the page says the check isn't switched on.

## Client emails (/client-emails, menu "Client emails")

Guy, 22 Dec 2026; approved wording, pick lists and documents from James Evans, 23 Dec 2026 (his final set, 16:24). Ten emails:

- **Before the sale:** 1 one call, 2 two calls or 3 no call booked, each with the five terms of business PDFs.
- **After the sale:** 4A accepted straight away, 4B referred, or M for a MetLife accident plan.
- **When the insurer decides on a referred case:** 5A accepted, 5B new price, 5C declined, 5D postponed. The seller rings the client before sending 5B, 5C or 5D.

How it's put together:

- **Wording** is in `src/lib/client-emails/templates.ts`. Approved word for word, so don't change it without Guy's or James's say-so. The only wording that isn't his is for policies that start on different days, where 4A and 5A point at the dates in the tables. The look is in `layout.ts`, shared with Poz's welcome email.
- **The cover ticked at the top** decides which reasons and emails fit. MetLife clients get 1, 2 or 3 like everyone else, then M for that plan. Its two accident reasons are only in M. Inheritance tax and leaving a legacy aren't reasons because they aren't permitted.
- **Reminders** are in `src/lib/client-emails/reminders.ts` and go with the 11am weekday job, once client sending is on. After 4B the seller is told every week to chase the insurer, until a 5A to 5D goes to that client for that insurer. After 5B the seller is told 3 days before the offer ends. After 5D Poz and Jimmy are told when the postponement is up. "Stop reminders" is in the sent list. They name clients, so they use the UK mailbox too.
- **Pick lists, call days and sellers' phone numbers** are in `src/lib/client-emails/lists.ts`. Bank holidays run to the end of 2027 and need 2028 adding before then.
- **The PDFs** are in `assets/client-emails`. To replace one, swap the file and keep its name.
- **Policies** come from an advice check or are typed in. Sale records don't hold the amount, the term or the dates. 5A to 5D can also start from the 4B that was sent. "Checking existing cover" is only on email 2 because the later emails say "today you took out cover to help with that".
- **In test**, an email goes to whoever is signed in and nothing is saved. Guy, Poz and Jimmy see every seller's; `CLIENT_EMAILS_USERNAMES` opens it to the sellers, who each see and send only their own.

To send to clients, all of these, in this order:

1. Openwork has signed off the wording and James has confirmed it to us. Not confirmed as of 23 Dec 2026.
2. Run migration `0042_client_emails.sql`. Every client email is recorded there before it goes: who, when, to which address, the wording and the documents.
3. Set `CLIENT_SMTP_HOST`, `CLIENT_SMTP_USER`, `CLIENT_SMTP_PASSWORD` and `CLIENT_SMTP_FROM` to a mail service in the UK. The portal's own mailbox is hosted in the US and client details have to stay in the UK, so sending to clients can't use it.
4. Set `CLIENT_EMAILS_USERNAMES=tan,hayder,gurdaht,ben`, then `CLIENT_EMAILS_LIVE=true`.

The welcome email (RECI, On Risk NYP) is separate: Customer Services send it when the cover starts, and a referred client gets both 5A and this. It has James's wording (email W) since 23 Dec 2026. Poz types the first name and the cover, and picks what happened to any old policy, because sale records don't hold them. It can't go before the start date, and policies that start on different days each need their own. MetLife is left out of the trust paragraph.

## Writing the reply

- Short and plain. Say what was done, link to it, and say what's still open.
- Answer by email. Don't suggest calls or meetings.
- No em dashes. Sign off `KR / Jimmy`.
