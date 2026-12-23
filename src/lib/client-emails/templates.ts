/**
 * TopQuote's nine client emails, as approved and sent over by James Evans on
 * 23 Dec 2026: three that carry the terms of business documents after the
 * first call, one on the day of the sale (4A, 4B, or M for MetLife), and one
 * when an insurer decides on a referred application (5A, 5B or 5C). The
 * wording is theirs.
 *
 * Framework-free, so the page, the API route and a test script share it.
 */
import { formatLongDate, providerDisplayName } from "@/lib/reci/welcome-email";
import { BODY, button, DARK, documents, email, greeting, heading, joinAnd, notice, para, quote, signature, table, tel, ticks, type Part, type Rendered } from "./layout";
import { allowedReasons, CALL_TIMES, isCallDay, kindFits, stageOf, usesReason, WHO_FOR, type CoverType, type Kind } from "./lists";

export type { Rendered };
export interface Adviser { name: string; jobTitle: string; phone: string }

export interface SoldPolicy {
  cover: string;
  insurer: string;
  amount: string;
  whoFor: string;
  term: string;
  /** What was applied for. On 5B the insurer's own price is newPremium. */
  premium: string;
  firstPayment: string; // yyyy-mm-dd or ""
  startDate: string;    // yyyy-mm-dd or ""
  newPremium: string;
  changes: string;
}

/** One form for all nine emails, so what's typed for one carries to the next. */
export interface EmailInput {
  coverType: CoverType;
  firstName: string;
  reasons: string[];
  callDate: string;     // yyyy-mm-dd
  callTime: string;     // HH:MM, 24 hour
  clientPhone: string;
  /** What the client actually said, word for word. Blank leaves the quote box out. */
  ownWords: string;
  policies: SoldPolicy[];
  /** Kept apart from the rest: a MetLife plan is always one policy, in its own email. */
  metlife: SoldPolicy;
  /** 5C only. */
  decision: "" | "declined" | "postponed";
  postponedFor: string;
}

export const EMPTY_POLICY: SoldPolicy = {
  cover: "", insurer: "", amount: "", whoFor: "", term: "", premium: "", firstPayment: "", startDate: "", newPremium: "", changes: "",
};
export const EMPTY_INPUT: EmailInput = {
  coverType: "term", firstName: "", reasons: [], callDate: "", callTime: "", clientPhone: "", ownWords: "",
  policies: [EMPTY_POLICY], metlife: EMPTY_POLICY, decision: "", postponedFor: "",
};

/** What each email needs to know about a policy, in the order the form asks for it. */
const SOLD: (keyof SoldPolicy)[] = ["cover", "insurer", "amount", "whoFor", "term", "premium", "firstPayment", "startDate"];
export const POLICY_FIELDS: Record<Kind, (keyof SoldPolicy)[]> = {
  one_call: [], two_calls: [], no_call: [],
  sale_accepted: SOLD,
  sale_referred: SOLD.filter((f) => f !== "startDate"),
  metlife: ["amount", "whoFor", "premium", "firstPayment", "startDate"],
  decision_accepted: SOLD,
  decision_new_price: ["cover", "insurer", "premium", "newPremium", "changes"],
  decision_declined: ["insurer"],
};
const FIELD_NAMES: Record<keyof SoldPolicy, string> = {
  cover: "cover type", insurer: "insurer", amount: "amount", whoFor: "who it's for", term: "term", premium: "premium",
  firstPayment: "first payment date", startDate: "start date", newPremium: "new price", changes: "changes to the cover",
};
export const policiesFor = (kind: Kind, i: EmailInput) => (kind === "metlife" ? [i.metlife] : i.policies);

/** Attached to emails 1, 2 and 3. The files are in assets/client-emails, named as here. */
export const TOB_DOCUMENTS: { title: string; about: string }[] = [
  { title: "Our Insurance Proposition", about: "Sets out who we are and how we work: TopQuote is an Appointed Representative of The Openwork Partnership, which is authorised and regulated by the Financial Conduct Authority; we advise on protection insurance only, from a specific panel of insurers; you pay us no fee, the insurer pays us commission; and it explains how to complain and the Financial Services Compensation Scheme." },
  { title: "Insurance Proposition Summary", about: "The list of insurers we can recommend from." },
  { title: "TopQuote Privacy Policy", about: "" },
  { title: "Openwork Processing of Personal Data notice", about: "Explains how your information is used." },
  { title: "Support for When You Need It Most", about: "Describes the extra help we can give if your circumstances make any of this harder to deal with. If anything in it applies to you, now or later, just tell me." },
];
export const documentsFor = (kind: Kind): string[] => (stageOf(kind) === "Before the sale" ? TOB_DOCUMENTS.map((d) => d.title) : []);

/** James's own page. It stores nothing and only gets the date, time and adviser's name. */
const CALENDAR = "https://topquote-calendar.vercel.app/add";
const CALL_MINUTES = 30;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const insurerName = (p: SoldPolicy) => providerDisplayName(p.insurer).name;
const insurersOf = (list: SoldPolicy[]) => Array.from(new Set(list.map(insurerName).filter(Boolean)));

/** "Monday 21st December" */
export function dayAndDate(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  return `${day} ${formatLongDate(iso).replace(/ \d{4}$/, "")}`;
}

/** "10am", "2:30pm" */
export function clockTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

/** "£20.32" however it was typed; words are left as they are. */
function money(raw: string): string {
  const n = Number(raw.replace(/[£,\s]/g, ""));
  return raw.trim() && Number.isFinite(n) ? `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : raw.trim();
}
/** "£100,000" from "100000"; anything with words is left as it is. */
function amount(raw: string): string {
  const n = Number(raw.replace(/[£,\s]/g, ""));
  return raw.trim() && Number.isFinite(n) ? `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}` : raw.trim();
}

const isPrice = (s: string) => Number(s.replace(/[£,\s]/g, "")) > 0;

/** What still has to be filled in, in the words on the form. */
export function missingFrom(kind: Kind, i: EmailInput, a: Adviser | null, today: string): string[] {
  if (!kindFits(kind, i.coverType)) return [kind === "metlife" ? "MetLife picked as the cover" : "cover other than MetLife, which has its own email"];
  const m: string[] = [];
  if (!i.firstName.trim()) m.push("first name");
  if (usesReason(kind) && allowedReasons(kind, i.coverType, i.reasons).length === 0) m.push("reason");
  if (kind === "two_calls") {
    if (!i.callDate) m.push("next call date");
    else if (!isCallDay(i.callDate, today)) m.push("a next call date that isn't in the past, a weekend or a bank holiday");
    if (!CALL_TIMES.includes(i.callTime)) m.push("next call time");
    if (!i.clientPhone.trim()) m.push("client phone");
  }

  const fields = POLICY_FIELDS[kind];
  const list = policiesFor(kind, i);
  if (fields.length > 0) {
    if (list.length === 0) m.push("a policy");
    list.forEach((p, n) => {
      const of = list.length > 1 ? ` (policy ${n + 1})` : "";
      for (const f of fields) {
        const v = p[f].trim();
        const isDay = f === "firstPayment" || f === "startDate";
        const name = kind === "decision_new_price" && f === "premium" ? "price we applied for" : FIELD_NAMES[f];
        // A referred application may not have a first payment date yet, so 4B leaves that line out.
        if (!v && f === "firstPayment" && kind === "sale_referred") continue;
        if (!v || (isDay && !isDate(v)) || (f === "whoFor" && !WHO_FOR.includes(v))) m.push(`${name}${of}`);
        else if ((f === "premium" || f === "newPremium") && !isPrice(v)) m.push(`${name} as a number${of}`);
      }
    });
    if (kind !== "metlife" && insurersOf(list).includes("MetLife")) m.push("MetLife taken off this email, as it has its own");
    if (stageOf(kind) === "When the insurer decides" && insurersOf(list).length > 1) m.push("one insurer only, as each insurer's decision needs its own email");
  }
  if (kind === "decision_declined") {
    if (!i.decision) m.push("declined or postponed");
    if (i.decision === "postponed" && !i.postponedFor.trim()) m.push("how long it's postponed for");
  }
  if (!a) m.push("adviser");
  return m;
}

/** Only call this once missingFrom() is empty. */
export function renderEmail(kind: Kind, i: EmailInput, a: Adviser): Rendered {
  switch (kind) {
    case "one_call": case "two_calls": case "no_call": return afterFirstCall(kind, i, a);
    case "sale_accepted": case "metlife": return saleAccepted(kind, i, a);
    case "sale_referred": return saleReferred(i, a);
    case "decision_accepted": return decisionAccepted(i, a);
    case "decision_new_price": return decisionNewPrice(i, a);
    case "decision_declined": return decisionDeclined(i, a);
  }
}

const signed = (a: Adviser) => signature(a.name, [`${a.jobTitle}, TopQuote`], a.phone);
const THANKS_DONE = "Thank you for trusting me with this. It matters, and you've done it.";
const THANKS = "Thank you for trusting me with this.";
const thanks = (text: string) => para(text, "margin:30px 0 18px;");

// ---- Emails 1, 2 and 3 ----

function afterFirstCall(kind: "one_call" | "two_calls" | "no_call", i: EmailInput, a: Adviser): Rendered {
  const call = kind === "two_calls" ? nextCall(i, a) : null;
  const { subject, inboxLine, title, closing } = call ?? (kind === "one_call" ? {
    subject: "Your documents from TopQuote",
    inboxLine: "Your documents from today are attached. Your Suitability Report, illustrations and Key Features follow separately.",
    title: "here are your documents from today.",
    closing: "Your Suitability Report, the illustrations and the Key Features documents for the policies we agreed today will follow separately.",
  } : {
    subject: "Your documents from TopQuote",
    inboxLine: "Your documents from today are attached, for you to keep.",
    title: "here are your documents to keep.",
    closing: "We didn't fix a time to speak again, so these are for you to keep. If you'd like me to put some options together at any point, or anything changes with your cover, call or email me and I'll pick it up from where we left off.",
  });
  return email(subject, inboxLine, [
    greeting(i.firstName.trim(), title),
    ...(call?.parts ?? []),
    heading("Your documents", call ? 34 : 0),
    para("Thanks for your time today. As promised, the documents I mentioned are attached:", "margin-bottom:18px;"),
    documents("Attached to this email", TOB_DOCUMENTS),
    para(closing, `margin-top:26px;${call ? `font-weight:bold;color:${DARK};` : ""}`),
    para("Any questions in the meantime, call or email me.", "margin-bottom:28px;"),
    para("Kind regards,", "margin-bottom:4px;"),
    signed(a),
  ], a);
}

/** Email 2 only: the booked call, and the parts of the email that depend on it. */
function nextCall(i: EmailInput, a: Adviser) {
  const day = dayAndDate(i.callDate);
  const time = clockTime(i.callTime);
  const reason = allowedReasons("two_calls", i.coverType, i.reasons).join(" and ");
  const about = para(`Today you told me this is about ${reason}. On ${day} I'll have the options and the prices ready, and by the end of the call you'll know exactly what the cover would be and what it would cost. It's the call that puts the cover in place.`);
  const parts: Part[] = [
    // The reasons are our own list, so they're safe to pick out in bold.
    { ...about, html: about.html.replace(reason, `<strong style="color:${DARK};">${reason}</strong>`) },
    para("Please put it in your diary now:", "margin-bottom:22px;"),
    table("Your next call", [["Call", `${day} at ${time}`], ["I'll ring you on", i.clientPhone.trim()]]),
    button(`${CALENDAR}?start=${i.callDate}T${i.callTime}&mins=${CALL_MINUTES}&adviser=${encodeURIComponent(a.name)}`, "Add to calendar"),
    button(tel(a.phone), `Need to rearrange? Call ${a.phone}`, "#EEF2F2", BODY),
    para("If the time no longer suits, please don't just miss it. Reply to this email or call me and I'll rearrange it. We've done most of the work today; this call is the last step.", "font-size:14px;line-height:22px;color:#6B7070;margin-top:18px;"),
  ];
  return {
    subject: `Your next call with TopQuote: ${day} at ${time}`,
    inboxLine: `Our next call is ${day} at ${time}. Your documents are attached.`,
    title: `our next call is ${day} at ${time}.`,
    closing: "Please have a look at the Proposition before we speak again.",
    parts,
  };
}

// ---- After the sale, and when an insurer decides ----

const REPORT_FOLLOWS = "Your Suitability Report, illustration and Key Features document follow in a separate email. They set out what we discussed and why I recommended this.";
const documentsFrom = (insurer: string) => `${insurer} will send you your policy documents. Please keep them somewhere safe.`;
const reasonFor = (kind: Kind, i: EmailInput) => allowedReasons(kind, i.coverType, i.reasons).join(" and ");

/** The client's own words, if the seller typed any. */
function ownWords(i: EmailInput): Part[] {
  const words = i.ownWords.trim().replace(/^["\u201c\u2018']+|["\u201d\u2019']+$/g, "");
  return words ? [quote("Why you did it, in your own words", words)] : [];
}
/** "Your policy", then "Your second policy", as on James's templates. */
const NTH = ["", "second ", "third ", "fourth ", "fifth ", "sixth ", "seventh ", "eighth "];
const nth = (n: number, what: string) => `Your ${NTH[n] ?? ""}${what}`;
const coverLine = (p: SoldPolicy): [string, string] => ["Cover", `${p.cover.trim()} with ${insurerName(p)}`];

function policyTable(head: string, p: SoldPolicy, metlife = false): Part {
  return table(head, [
    metlife ? ["Cover", "Accident cover with MetLife"] : coverLine(p),
    ["Amount", amount(p.amount)],
    ["Who it's for", p.whoFor],
    metlife ? ["How long it runs", "Full cover until you're 70", "From 70 to 75, the benefits are halved"] : ["How long it runs", p.term.trim()],
    ["What it costs", `${money(p.premium)} a month`, `First payment ${formatLongDate(p.firstPayment)}`],
    ["Starts", formatLongDate(p.startDate)],
  ]);
}

/** 4A, and M for MetLife: the cover is in place. */
function saleAccepted(kind: "sale_accepted" | "metlife", i: EmailInput, a: Adviser): Rendered {
  const metlife = kind === "metlife";
  return email("What you've put in place with TopQuote, and what happens next", "A summary of the cover you put in place today, and what happens next.", [
    greeting(i.firstName.trim(), "today you did something most people put off for years."),
    para(`You told me this was about ${reasonFor(kind, i)}, and today you put that in place. That's a big thing to have sorted.`, "margin-bottom:28px;"),
    ...ownWords(i),
    heading("What you've put in place"),
    ...policiesFor(kind, i).map((p, n) => policyTable(nth(n, "policy"), p, metlife)),
    heading("What happens next"),
    ticks(metlife
      ? [{ text: documentsFrom("MetLife") }, { text: "Your Suitability Report and Key Features document follow in a separate email. They set out what we discussed and why I recommended this." }]
      : [{ text: REPORT_FOLLOWS }]),
    thanks(THANKS_DONE),
    signed(a),
  ], a);
}

/** 4B: applied for, but not in place. Nothing in it may suggest that it is. */
function saleReferred(i: EmailInput, a: Adviser): Rendered {
  const insurers = insurersOf(i.policies);
  const who = joinAnd(insurers);
  const [needs, has] = insurers.length > 1 ? ["need", "have"] : ["needs", "has"];
  return email("What you've applied for with TopQuote, and what happens next", "A summary of the cover you applied for today, and what happens next.", [
    greeting(i.firstName.trim(), "today you took the step most people put off for years."),
    para(`You told me this was about ${reasonFor("sale_referred", i)}, and today you applied for cover to do that. ${who} now ${needs} to check a few things before they can confirm it.`, "margin-bottom:28px;"),
    notice("Your cover is not in place yet.", `${who} still ${has} to confirm it. They may accept it as it is, offer it at a different price, or decide they can't offer it. I'll tell you as soon as I hear, and talk you through it.`),
    ...ownWords(i),
    heading("What you've applied for"),
    ...i.policies.map((p, n) => table(nth(n, "application"), [
      coverLine(p),
      ["Amount", amount(p.amount)],
      ["Who it's for", p.whoFor],
      ["How long it runs", p.term.trim()],
      ["What it costs", `${money(p.premium)} a month`, `If ${insurerName(p)} accepts it at this price`, ...(p.firstPayment ? [`First payment ${formatLongDate(p.firstPayment)}`] : [])],
      ["Starts", `Once ${insurerName(p)} confirms`],
    ])),
    heading("What happens next"),
    ticks([
      { text: `${who} may ask for more information about your health, or write to your GP. If they do, we'll tell you and chase it for you. It's normal and it doesn't mean anything is wrong.` },
      { text: `Once ${who} ${has} decided, I'll email you with the final terms.` },
      { text: REPORT_FOLLOWS },
    ]),
    thanks(THANKS),
    signed(a),
  ], a);
}

/** 5A */
function decisionAccepted(i: EmailInput, a: Adviser): Rendered {
  const insurer = insurerName(i.policies[0]);
  return email("Your cover is now in place", "Good news: your cover is now in place.", [
    greeting(i.firstName.trim(), "good news, your cover is now in place."),
    para(`${insurer} has finished checking your application and has accepted it at the price we applied for. You told me this was about ${reasonFor("decision_accepted", i)}, and that's now in place.`),
    heading("Your cover"),
    ...i.policies.map((p, n) => policyTable(nth(n, "policy"), p)),
    heading("What happens next"),
    ticks([
      { text: documentsFrom(insurer) },
      { text: i.policies.length > 1
        ? "Your first payments are due on or around the dates above."
        : `Your first payment of ${money(i.policies[0].premium)} is due on or around ${formatLongDate(i.policies[0].firstPayment)}.` },
    ]),
    thanks(THANKS_DONE),
    signed(a),
  ], a);
}

const askWhy = (insurer: string) => para(`If you'd like to know why ${insurer} made this decision, they can explain it to you or your GP.`, "margin:18px 0;");
const callMe = (a: Adviser) => button(tel(a.phone), `Call me on ${a.phone}`);

/** 5B */
function decisionNewPrice(i: EmailInput, a: Adviser): Rendered {
  const insurer = insurerName(i.policies[0]);
  return email(`${insurer}'s decision on your application`, `${insurer} has come back with their decision on your application.`, [
    greeting(i.firstName.trim(), `${insurer} has come back with their decision.`),
    para(`${insurer} has finished checking your application. They can offer you cover, but not on the terms we applied for. I'll talk this through with you on the phone, and I wanted you to have it in writing too.`, "margin-bottom:18px;"),
    ...i.policies.map((p) => table("What has changed", [
      coverLine(p),
      ["Price we applied for", `${money(p.premium)} a month`],
      [`New price from ${insurer}`, `${money(p.newPremium)} a month`],
      ["Changes to the cover", p.changes.trim()],
    ])),
    askWhy(insurer),
    notice("Your cover is not in place yet.", "Nothing changes until you tell me whether you want to go ahead on the new terms."),
    heading("Your choices", 30),
    ticks([
      { lead: "Go ahead on the new terms.", text: `Tell me and I'll let ${insurer} know, and your cover starts.` },
      { lead: "Look at other options.", text: "I can check whether another insurer on our panel would offer you better terms." },
      { lead: "Decide not to go ahead.", text: "That's fine too. Nothing will be taken from your account for this application." },
    ]),
    para("Call me or reply to this email and we'll decide together. There's no rush, but your cover won't start until we do.", "margin:22px 0 14px;"),
    callMe(a),
    thanks(THANKS),
    signed(a),
  ], a);
}

/** 5C */
function decisionDeclined(i: EmailInput, a: Adviser): Rendered {
  const insurer = insurerName(i.policies[0]);
  return email("An update on your application", `An update on your application with ${insurer}.`, [
    greeting(i.firstName.trim(), "an update on your application."),
    para(`${insurer} has finished checking your application, and I'm sorry to say they've decided they can't offer you cover at the moment. I know that's disappointing, especially after the time you've put in.`, "margin-bottom:18px;"),
    notice("Nothing will be taken from your account", "for this application."),
    askWhy(insurer),
    ...(i.decision === "postponed" ? [para(`${insurer} has said they may look at this again in ${i.postponedFor.trim()}. I'll make a note to come back to you then.`)] : []),
    heading("What we can do next", 30),
    ticks([{ text: "Other insurers look at things differently. I can check whether another insurer on our panel would offer you cover." }]),
    para("Call me or reply to this email and we'll work out the next step together.", "margin:22px 0 14px;"),
    callMe(a),
    thanks(`${THANKS.slice(0, -1)}, and I'm sorry it isn't better news.`),
    signed(a),
  ], a);
}
