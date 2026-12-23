/**
 * Guy's four client emails, as approved and sent over by James Evans on
 * 23 Dec 2026: three that carry the terms of business documents after the
 * first call (one call, two calls, no call booked) and one on the day of
 * the sale. The wording and layout are theirs.
 *
 * Framework-free, so the page, the API route and a test script share it.
 */
import { formatLongDate, providerDisplayName } from "@/lib/reci/welcome-email";
import { allowedReasons, CALL_TIMES, isCallDay, WHO_FOR, type Kind } from "./lists";

export interface Adviser { name: string; jobTitle: string; phone: string }

export interface SoldPolicy {
  cover: string;
  insurer: string;
  amount: string;
  whoFor: string;
  term: string;
  premium: string;
  /** Blank until the insurer has accepted the application. */
  firstPayment: string; // yyyy-mm-dd or ""
  startDate: string;    // yyyy-mm-dd or ""
}

/** One form for all four emails, so what's typed for one carries to the next. */
export interface EmailInput {
  firstName: string;
  reasons: string[];
  callDate: string;     // yyyy-mm-dd
  callTime: string;     // HH:MM, 24 hour
  clientPhone: string;
  /** Post-sale: what the client actually said, word for word. */
  ownWords: string;
  policies: SoldPolicy[];
}

export const EMPTY_POLICY: SoldPolicy = {
  cover: "", insurer: "", amount: "", whoFor: "", term: "", premium: "", firstPayment: "", startDate: "",
};
export const EMPTY_INPUT: EmailInput = {
  firstName: "", reasons: [], callDate: "", callTime: "", clientPhone: "", ownWords: "", policies: [EMPTY_POLICY],
};

/** Attached to emails 1, 2 and 3. The files are in assets/client-emails, named as here. */
export const TOB_DOCUMENTS: { title: string; about: string }[] = [
  { title: "Our Insurance Proposition", about: "Sets out who we are and how we work: TopQuote is an Appointed Representative of The Openwork Partnership, which is authorised and regulated by the Financial Conduct Authority; we advise on protection insurance only, from a specific panel of insurers; you pay us no fee, the insurer pays us commission; and it explains how to complain and the Financial Services Compensation Scheme." },
  { title: "Insurance Proposition Summary", about: "The list of insurers we can recommend from." },
  { title: "TopQuote Privacy Policy", about: "" },
  { title: "Openwork Processing of Personal Data notice", about: "Explains how your information is used." },
  { title: "Support for When You Need It Most", about: "Describes the extra help we can give if your circumstances make any of this harder to deal with. If anything in it applies to you, now or later, just tell me." },
];
export const documentsFor = (kind: Kind): string[] => (kind === "post_sale" ? [] : TOB_DOCUMENTS.map((d) => d.title));

const REGULATORY = "TopQuote is an Appointed Representative of The Openwork Partnership, which is authorised and regulated by the Financial Conduct Authority.";
/** James's own page. It stores nothing and only gets the date, time and adviser's name. */
const CALENDAR = "https://topquote-calendar.vercel.app/add";
const CALL_MINUTES = 30;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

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
/** "£100,000" from "100000"; anything with words ("1 unit") is left as it is. */
function amount(raw: string): string {
  const n = Number(raw.replace(/[£,\s]/g, ""));
  return raw.trim() && Number.isFinite(n) ? `£${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })}` : raw.trim();
}

/** What still has to be filled in, in the words on the form. */
export function missingFrom(kind: Kind, i: EmailInput, a: Adviser | null, today: string): string[] {
  const m: string[] = [];
  if (!i.firstName.trim()) m.push("first name");
  if ((kind === "two_calls" || kind === "post_sale") && allowedReasons(kind, i.reasons).length === 0) m.push("reason");
  if (kind === "two_calls") {
    if (!i.callDate) m.push("next call date");
    else if (!isCallDay(i.callDate, today)) m.push("a next call date that isn't in the past, a weekend or a bank holiday");
    if (!CALL_TIMES.includes(i.callTime)) m.push("next call time");
    if (!i.clientPhone.trim()) m.push("client phone");
  }
  if (kind === "post_sale") {
    if (!i.ownWords.trim()) m.push("what the client said");
    if (i.policies.length === 0) m.push("a policy");
    i.policies.forEach((p, n) => {
      const of = i.policies.length > 1 ? ` (policy ${n + 1})` : "";
      if (!p.cover.trim()) m.push(`cover type${of}`);
      if (!p.insurer.trim()) m.push(`insurer${of}`);
      if (!p.amount.trim()) m.push(`amount${of}`);
      if (!WHO_FOR.includes(p.whoFor)) m.push(`who it's for${of}`);
      if (!p.term.trim()) m.push(`term${of}`);
      if (!p.premium.trim()) m.push(`premium${of}`);
      if (p.firstPayment && !isDate(p.firstPayment)) m.push(`first payment date${of}`);
      if (p.startDate && !isDate(p.startDate)) m.push(`start date${of}`);
    });
  }
  if (!a) m.push("adviser");
  return m;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/** "A", "A and B", "A, B and C". */
function joinAnd(items: string[]): string {
  return items.length <= 1 ? items[0] ?? "" : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// ---- Layout: tables and inline styles, for email clients. ----
const TEAL = "#1EBABB";
const DARK = "#2B2B2C";
const BODY = "#4F4F50";
const FONT = "font-family:Arial,Helvetica,sans-serif;";
const TABLE = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;

/** Hosted on the portal (public/, outside the login) so email clients can fetch it. */
function logoUrl(): string {
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  return `${base}/email/topquote-logo-dark.png`;
}
const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
const phoneLink = (phone: string) => `<a href="${tel(phone)}" style="color:${TEAL};font-weight:bold;text-decoration:none;">${esc(phone)}</a>`;
const p = (html: string, style = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:25px;color:${BODY};${style}">${html}</p>`;
const h2 = (text: string, top = 36) => `<h2 style="margin:${top}px 0 14px;font-size:21px;line-height:28px;font-weight:bold;color:${DARK};">${esc(text)}</h2>`;
const heading = (firstName: string, rest: string) =>
  `<h1 class="h1" style="margin:36px 0 24px;font-size:30px;line-height:37px;font-weight:bold;color:${TEAL};">Hi <span style="color:${BODY};">${esc(firstName)}</span>,<br>${esc(rest)}</h1>`;
const band = (n: number) => (n % 2 ? "#FAFBFC" : "#ffffff");
const tableHead = (title: string) =>
  `<tr><td class="tc" colspan="2" bgcolor="${TEAL}" style="background-color:${TEAL};padding:14px 20px;${FONT}font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;">${esc(title)}</td></tr>`;
const boxed = (rows: string) => `<table ${TABLE} style="border-collapse:collapse;border:1px solid #DCE3E3;margin:0 0 20px;">${rows}</table>`;

/** A titled two-column table: label, then value (already HTML). */
function table(title: string, rows: [string, string][]): string {
  return boxed(tableHead(title) + rows.map(([k, v], n) => {
    const cell = `background-color:${band(n)};padding:14px 20px;${FONT}font-size:16px;line-height:22px;text-align:left;${n < rows.length - 1 ? "border-bottom:1px solid #EEF0F3;" : ""}`;
    return `<tr><td class="tc" width="40%" valign="top" bgcolor="${band(n)}" style="${cell}font-weight:bold;color:#173B33;">${esc(k)}</td><td class="tc" valign="top" bgcolor="${band(n)}" style="${cell}color:#5B6B66;">${v}</td></tr>`;
  }).join(""));
}
function ticks(items: string[], title?: string): string {
  return boxed((title ? tableHead(title) : "") + items.map((html, n) => {
    const line = n < items.length - 1 ? "border-bottom:1px solid #EEF0F3;" : "";
    return `<tr><td width="40" valign="top" bgcolor="${band(n)}" style="width:40px;background-color:${band(n)};${line}padding:16px 0 16px 18px;font-family:'Segoe UI Symbol',Arial,sans-serif;font-size:22px;line-height:22px;font-weight:bold;color:${TEAL};">&#10004;</td>`
      + `<td valign="top" bgcolor="${band(n)}" style="background-color:${band(n)};${line}padding:16px 18px 16px 6px;${FONT}font-size:16px;line-height:24px;text-align:left;color:#5B6B66;">${html}</td></tr>`;
  }).join(""));
}
const button = (href: string, label: string, bg: string, colour: string) =>
  `<table ${TABLE} style="margin:0 0 12px;"><tr><td align="center" bgcolor="${bg}" style="background-color:${bg};padding:14px 20px;"><a href="${esc(href)}" target="_blank" style="display:block;${FONT}font-size:18px;line-height:24px;font-weight:bold;color:${colour};text-decoration:none;">${esc(label)}</a></td></tr></table>`;
const quote = (words: string) =>
  `<table ${TABLE}><tr><td class="qpanel" align="center" bgcolor="#1FAFB0" style="background-color:#1FAFB0;background-image:linear-gradient(135deg,#1FBDBE,#179697);padding:34px 32px;text-align:center;">`
  + `<p style="margin:0 0 14px;${FONT}font-size:13px;line-height:17px;font-weight:bold;letter-spacing:0.5px;color:#ffffff;">Why you did it, in your own words</p>`
  + `<p class="qtext" style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:27px;line-height:38px;font-style:italic;color:#ffffff;">&ldquo;${esc(words)}&rdquo;</p></td></tr></table>`;

function signature(a: Adviser): string {
  return `<p style="margin:0;font-size:16px;line-height:24px;font-weight:bold;color:${DARK};">${esc(a.name)}</p>`
    + `<p style="margin:0;font-size:16px;line-height:22px;color:${BODY};">${esc(a.jobTitle)}, TopQuote</p>`
    + `<p style="margin:0;font-size:16px;line-height:22px;">${phoneLink(a.phone)}</p>`;
}

/** `inboxLine` is the grey line an inbox shows after the subject. */
function page(subject: string, inboxLine: string, inner: string[], a: Adviser): string {
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title>
<style>@media screen and (max-width:600px){.outer{padding:0!important}.frame{border-width:10px!important}.cardpad{padding:28px 20px 30px!important}.h1{font-size:25px!important;line-height:31px!important;margin-top:26px!important}.tc{padding:12px 14px!important}.foot{padding:20px 20px 0!important}.qpanel{padding:26px 18px!important}.qtext{font-size:22px!important;line-height:31px!important}}</style>
</head>
<body style="margin:0;padding:0;background-color:#F7F8FD;">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(inboxLine)}</div>
<table ${TABLE} bgcolor="#F7F8FD" style="background-color:#F7F8FD;"><tr><td class="outer" align="center" style="padding:16px 8px;">
<!--[if mso]><table role="presentation" width="660" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table class="frame" ${TABLE} bgcolor="#ffffff" style="max-width:660px;background-color:#ffffff;border:14px solid #EAEDFB;"><tr><td class="cardpad" style="padding:30px 26px 34px;${FONT}">
<img src="${logoUrl()}" width="200" height="55" alt="TopQuote" style="display:block;width:200px;height:55px;border:0;font-size:22px;font-weight:bold;color:#4A4A4B;">
${inner.join("\n")}
</td></tr></table>
<table ${TABLE} style="max-width:660px;"><tr><td class="foot" style="padding:20px 40px 0;${FONT}color:#6B7070;">
<p style="margin:0 0 12px;font-size:13px;line-height:20px;">Questions? Reply to this email or call ${esc(a.name)} on ${phoneLink(a.phone)}.</p>
<p style="margin:0;font-size:12px;line-height:18px;">${REGULATORY}</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
}
const footerText = (a: Adviser) => [a.name, `${a.jobTitle}, TopQuote`, a.phone, "", `Questions? Reply to this email or call ${a.name} on ${a.phone}.`, "", REGULATORY];

export interface Rendered { subject: string; html: string; text: string }

/** Only call this once missingFrom() is empty. */
export function renderEmail(kind: Kind, i: EmailInput, a: Adviser): Rendered {
  return kind === "post_sale" ? postSale(i, a) : afterFirstCall(kind, i, a);
}

function afterFirstCall(kind: "one_call" | "two_calls" | "no_call", i: EmailInput, a: Adviser): Rendered {
  const name = i.firstName.trim();
  const promised = "Thanks for your time today. As promised, the documents I mentioned are attached:";
  const questions = "Any questions in the meantime, call or email me.";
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

  const html = page(subject, inboxLine, [
    heading(name, title),
    ...(call?.html ?? []),
    h2("Your documents", call ? 34 : 0),
    p(esc(promised), "margin-bottom:18px;"),
    ticks(TOB_DOCUMENTS.map((d) => `<strong style="color:#173B33;">${esc(d.title)}</strong>${d.about ? `<br>${esc(d.about)}` : ""}`), "Attached to this email"),
    p(esc(closing), `margin-top:26px;${call ? `font-weight:bold;color:${DARK};` : ""}`),
    p(questions, "margin-bottom:28px;"),
    p("Kind regards,", "margin-bottom:4px;"),
    signature(a),
  ], a);
  const text = [
    `Hi ${name},`, "", `${title.charAt(0).toUpperCase()}${title.slice(1)}`, "",
    ...(call?.text ?? []),
    "YOUR DOCUMENTS", promised, "", ...TOB_DOCUMENTS.map((d) => `- ${d.title}${d.about ? `: ${d.about}` : ""}`), "",
    closing, "", questions, "", "Kind regards,", ...footerText(a),
  ].join("\n");
  return { subject, html, text };
}

/** Email 2 only: the booked call, and the parts of the email that depend on it. */
function nextCall(i: EmailInput, a: Adviser) {
  const day = dayAndDate(i.callDate);
  const time = clockTime(i.callTime);
  const phone = i.clientPhone.trim();
  const reason = allowedReasons("two_calls", i.reasons).join(" and ");
  const calendar = `${CALENDAR}?start=${i.callDate}T${i.callTime}&mins=${CALL_MINUTES}&adviser=${encodeURIComponent(a.name)}`;
  const ready = `On ${day} I'll have the options and the prices ready, and by the end of the call you'll know exactly what the cover would be and what it would cost. It's the call that puts the cover in place.`;
  const diary = "Please put it in your diary now:";
  const rearrange = "If the time no longer suits, please don't just miss it. Reply to this email or call me and I'll rearrange it. We've done most of the work today; this call is the last step.";
  return {
    subject: `Your next call with TopQuote: ${day} at ${time}`,
    inboxLine: `Our next call is ${day} at ${time}. Your documents are attached.`,
    title: `our next call is ${day} at ${time}.`,
    closing: "Please have a look at the Proposition before we speak again.",
    html: [
      p(`Today you told me this is about <strong style="color:${DARK};">${esc(reason)}</strong>. ${esc(ready)}`),
      p(diary, "margin-bottom:22px;"),
      table("Your next call", [["Call", `<strong>${day} at ${time}</strong>`], ["I'll ring you on", `<strong>${esc(phone)}</strong>`]]),
      button(calendar, "Add to calendar", TEAL, "#ffffff"),
      button(tel(a.phone), `Need to rearrange? Call ${a.phone}`, "#EEF2F2", BODY),
      p(esc(rearrange), "font-size:14px;line-height:22px;color:#6B7070;margin-top:18px;"),
    ],
    text: [
      `Today you told me this is about ${reason}. ${ready}`, "", diary, `Call: ${day} at ${time}`, `I'll ring you on: ${phone}`, `Add to calendar: ${calendar}`, "",
      `Need to rearrange? Call ${a.phone}. ${rearrange}`, "",
    ],
  };
}

function postSale(i: EmailInput, a: Adviser): Rendered {
  const many = i.policies.length > 1;
  const words = i.ownWords.trim().replace(/^["\u201c\u2018']+|["\u201d\u2019']+$/g, "");
  const list = i.policies.map((x) => ({ ...x, insurer: providerDisplayName(x.insurer).name, cover: x.cover.trim() }));
  const insurers = Array.from(new Set(list.map((x) => x.insurer)));
  const subject = "What you've put in place with TopQuote, and what happens next";
  const title = "today you did something most people put off for years.";
  const opening = `You told me this was about ${allowedReasons("post_sale", i.reasons).join(" and ")}, and today you put that in place. That's a big thing to have sorted.`;
  const steps = [
    `${joinAnd(insurers)} may ask for more information about your health, or write to your GP. If they do, we'll tell you and chase it for you. It's normal and it doesn't mean anything is wrong.`,
    "Your Suitability Report, illustration and Key Features document follow in a separate email. They set out what we discussed and why I recommended this.",
  ];
  const thanks = "Thank you for trusting me with this. It matters, and you've done it.";
  // Until the insurer accepts there may be no dates, so say so rather than leave a gap.
  const first = (x: SoldPolicy) => (x.firstPayment ? formatLongDate(x.firstPayment) : `to be confirmed by ${x.insurer}`);
  const starts = (x: SoldPolicy) => (x.startDate ? formatLongDate(x.startDate) : `Once ${x.insurer} accepts your application`);
  const policyTitle = (n: number) => (many ? `Policy ${n + 1} of ${list.length}` : "Your policy");
  const strong = (s: string) => `<strong>${esc(s)}</strong>`;

  const html = page(subject, "A summary of the cover you put in place today, and what happens next.", [
    heading(i.firstName.trim(), title),
    p(esc(opening), "margin-bottom:28px;"),
    quote(words),
    h2("What you've put in place"),
    ...list.map((x, n) => table(policyTitle(n), [
      ["Cover", strong(`${x.cover} with ${x.insurer}`)],
      ["Amount", strong(amount(x.amount))],
      ["Who it's for", strong(x.whoFor)],
      ["How long it runs", strong(x.term.trim())],
      ["What it costs", `${strong(`${money(x.premium)} a month`)}<br><span style="font-size:14px;">First payment ${esc(first(x))}</span>`],
      ["Starts", strong(starts(x))],
    ])),
    h2("What happens next"),
    ticks(steps.map(esc)),
    p(esc(thanks), "margin:30px 0 18px;"),
    signature(a),
  ], a);
  const text = [
    `Hi ${i.firstName.trim()},`, "", `${title.charAt(0).toUpperCase()}${title.slice(1)}`, "", opening, "",
    "WHY YOU DID IT, IN YOUR OWN WORDS", `"${words}"`, "", "WHAT YOU'VE PUT IN PLACE",
    ...list.flatMap((x, n) => [
      policyTitle(n), `Cover: ${x.cover} with ${x.insurer}`, `Amount: ${amount(x.amount)}`, `Who it's for: ${x.whoFor}`, `How long it runs: ${x.term.trim()}`,
      `What it costs: ${money(x.premium)} a month. First payment ${first(x)}`, `Starts: ${starts(x)}`, "",
    ]),
    "WHAT HAPPENS NEXT", ...steps.map((s) => `- ${s}`), "", thanks, "", ...footerText(a),
  ].join("\n");
  return { subject, html, text };
}
