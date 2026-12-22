/**
 * Guy's two client emails (22 Dec 2026): the one after the Fact Find call
 * that confirms the next call and carries the terms of business documents,
 * and the one on the day of the sale. Wording and layout are Guy's.
 *
 * Framework-free, so the page, the API route and a test script share it.
 */
import { formatLongDate, providerDisplayName, TOPQUOTE_PHONE } from "@/lib/reci/welcome-email";

export const DEFAULT_PHONE = TOPQUOTE_PHONE;

export interface Adviser { name: string; jobTitle: string; phone: string }

export interface PreCallInput {
  firstName: string;
  whoFor: string;
  callDate: string;     // yyyy-mm-dd
  callTime: string;     // HH:MM, 24 hour
  clientPhone: string;
}

export interface SoldPolicy {
  cover: string;
  insurer: string;
  amount: string;
  /** Left blank, the row uses whoFor from the top of the form. */
  whoFor: string;
  term: string;
  premium: string;
  /** Blank until the insurer has accepted the application. */
  firstPayment: string; // yyyy-mm-dd or ""
  startDate: string;    // yyyy-mm-dd or ""
  trust: boolean;
}

export interface PostSaleInput {
  firstName: string;
  whoFor: string;
  reason: string;
  policies: SoldPolicy[];
  beneficiary: string;
  trustForm: "attached" | "sent";
}

export const EMPTY_POLICY: SoldPolicy = {
  cover: "", insurer: "", amount: "", whoFor: "", term: "", premium: "", firstPayment: "", startDate: "", trust: false,
};

/** The five documents Guy's scripts promise on the Fact Find call. */
export const TOB_DOCUMENTS: { title: string; about: string }[] = [
  { title: "Our Insurance Proposition", about: "Sets out who we are and how we work: TopQuote is an Appointed Representative of The Openwork Partnership, which is authorised and regulated by the Financial Conduct Authority; we advise on protection insurance only, from a specific panel of insurers; you pay us no fee, the insurer pays us commission; and it explains how to complain and the Financial Services Compensation Scheme." },
  { title: "Insurance Proposition Summary", about: "The list of insurers we can recommend from." },
  { title: "TopQuote Privacy Policy", about: "" },
  { title: "Openwork Processing of Personal Data notice", about: "Explains how your information is used." },
  { title: "Support for When You Need It Most", about: "Describes the extra help we can give if your circumstances make any of this harder to deal with. If anything in it applies to you, now or later, just tell me." },
];

const REGULATORY = "TopQuote is an Appointed Representative of The Openwork Partnership, which is authorised and regulated by the Financial Conduct Authority.";
const CALENDAR = "https://topquote-calendar.vercel.app/add";
const CALL_MINUTES = 30;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s: string) => ISO_DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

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
export function missingPreCall(i: PreCallInput, a: Adviser): string[] {
  const m: string[] = [];
  if (!i.firstName.trim()) m.push("first name");
  if (!i.whoFor.trim()) m.push("who it is for");
  if (!isDate(i.callDate)) m.push("next call date");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(i.callTime)) m.push("next call time");
  if (!i.clientPhone.trim()) m.push("client phone");
  return [...m, ...missingAdviser(a)];
}
export function missingPostSale(i: PostSaleInput, a: Adviser): string[] {
  const m: string[] = [];
  if (!i.firstName.trim()) m.push("first name");
  if (!i.whoFor.trim()) m.push("who it is for");
  if (!i.reason.trim()) m.push("their reason, in their own words");
  if (i.policies.length === 0) m.push("a policy");
  i.policies.forEach((p, n) => {
    const of = i.policies.length > 1 ? ` (policy ${n + 1})` : "";
    if (!p.cover.trim()) m.push(`cover type${of}`);
    if (!p.insurer.trim()) m.push(`insurer${of}`);
    if (!p.amount.trim()) m.push(`amount${of}`);
    if (!p.term.trim()) m.push(`term${of}`);
    if (!p.premium.trim()) m.push(`premium${of}`);
    if (p.firstPayment && !isDate(p.firstPayment)) m.push(`first payment date${of}`);
    if (p.startDate && !isDate(p.startDate)) m.push(`start date${of}`);
  });
  if (i.policies.some((p) => p.trust) && !i.beneficiary.trim()) m.push("trust beneficiary");
  return [...m, ...missingAdviser(a)];
}
function missingAdviser(a: Adviser): string[] {
  const m: string[] = [];
  if (!a.name.trim()) m.push("adviser");
  if (!a.jobTitle.trim()) m.push("job title");
  if (!a.phone.trim()) m.push("adviser phone");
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

/** Hosted on the portal (public/, outside the login) so email clients can fetch it. */
function logoUrl(): string {
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  return `${base}/email/topquote-logo-dark.png`;
}
const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
const p = (html: string, style = "") => `<p style="margin:0 0 16px;line-height:25px;color:${BODY};${style}">${html}</p>`;
const h2 = (text: string) => `<h2 style="margin:34px 0 14px;font-size:21px;line-height:28px;color:${DARK};">${esc(text)}</h2>`;
const heading = (firstName: string, rest: string) =>
  `<h1 style="margin:36px 0 22px;font-size:28px;line-height:36px;color:${TEAL};">Hi <span style="color:${BODY};">${esc(firstName)}</span>,<br>${esc(rest)}</h1>`;

/** A titled two-column table: label, then value (already HTML). */
function table(title: string, rows: [string, string][]): string {
  const body = rows.map(([k, v], n) => {
    const cell = `padding:14px 18px;background:${n % 2 ? "#FAFBFC" : "#ffffff"};line-height:22px;${n < rows.length - 1 ? "border-bottom:1px solid #EEF0F3;" : ""}`;
    return `<tr><td width="38%" valign="top" style="${cell}color:#173B33;font-weight:bold;">${esc(k)}</td><td valign="top" style="${cell}color:#5B6B66;">${v}</td></tr>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #DCE3E3;margin:0 0 20px;"><tr><td colspan="2" style="background:${TEAL};color:#ffffff;font-weight:bold;padding:14px 18px;line-height:20px;">${esc(title)}</td></tr>${body}</table>`;
}
function ticks(items: string[], boxed: boolean): string {
  const rows = items.map((html, n) => {
    const line = n < items.length - 1 || !boxed ? "border-bottom:1px solid #E3E9E9;" : "";
    const bg = boxed ? `background:${n % 2 ? "#FAFBFC" : "#ffffff"};` : "";
    return `<tr><td width="40" valign="top" style="${bg}${line}padding:14px 0 14px ${boxed ? 18 : 0}px;font-size:22px;line-height:24px;color:${TEAL};font-family:'Segoe UI Symbol',Arial,sans-serif;">&#10004;</td><td valign="top" style="${bg}${line}padding:14px ${boxed ? 18 : 0}px 14px 0;line-height:23px;color:#5B6B66;">${html}</td></tr>`;
  }).join("");
  const head = boxed ? `<tr><td colspan="2" style="background:${TEAL};color:#ffffff;font-weight:bold;padding:14px 18px;line-height:20px;">Attached to this email</td></tr>` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${boxed ? "border:1px solid #DCE3E3;" : ""}margin:0 0 22px;">${head}${rows}</table>`;
}
const button = (href: string, label: string, bg: string, colour: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;"><tr><td align="center" style="background:${bg};padding:15px 20px;"><a href="${esc(href)}" style="display:block;font-size:18px;line-height:22px;font-weight:bold;color:${colour};text-decoration:none;">${esc(label)}</a></td></tr></table>`;

function signature(a: Adviser): string {
  return `<p style="margin:0;line-height:24px;color:${DARK};font-weight:bold;">${esc(a.name)}</p>`
    + `<p style="margin:0;line-height:22px;color:${BODY};">${esc(a.jobTitle)}, TopQuote</p>`
    + `<p style="margin:0;line-height:22px;"><a href="${tel(a.phone)}" style="color:${TEAL};font-weight:bold;text-decoration:none;">${esc(a.phone)}</a></p>`;
}
function page(subject: string, inner: string, a: Adviser): string {
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F7F8FD;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FD;"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="660" cellpadding="0" cellspacing="0" style="width:100%;max-width:660px;background:#ffffff;border:8px solid #EAEDFB;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${BODY};">
<tr><td style="padding:30px 26px 34px;">
<img src="${logoUrl()}" width="200" height="55" alt="TopQuote" style="display:block;width:200px;height:55px;border:0;font-size:24px;font-weight:bold;color:${BODY};">
${inner}
</td></tr></table>
<table role="presentation" width="660" cellpadding="0" cellspacing="0" style="width:100%;max-width:660px;font-family:Arial,Helvetica,sans-serif;color:#6B7070;">
<tr><td style="padding:20px 34px 8px;">
<p style="margin:0 0 12px;font-size:13px;line-height:20px;">Questions? Reply to this email or call ${esc(a.name)} on <a href="${tel(a.phone)}" style="color:${TEAL};font-weight:bold;text-decoration:none;">${esc(a.phone)}</a>.</p>
<p style="margin:0;font-size:12px;line-height:18px;">${REGULATORY}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
}
const footerText = (a: Adviser) => [a.name, `${a.jobTitle}, TopQuote`, a.phone, "", `Questions? Reply to this email or call ${a.name} on ${a.phone}.`, "", REGULATORY];

export interface Rendered { subject: string; html: string; text: string }

export function renderPreCall(i: PreCallInput, a: Adviser): Rendered {
  const day = dayAndDate(i.callDate);
  const time = clockTime(i.callTime);
  const who = i.whoFor.trim();
  const calendar = `${CALENDAR}?start=${i.callDate}T${i.callTime}&mins=${CALL_MINUTES}&adviser=${encodeURIComponent(a.name)}`;
  const subject = `Your next call with TopQuote: ${day} at ${time}`;
  const ready = "I'll have the options and the prices ready, and by the end of the call you'll know exactly what they would have and what it would cost. It's the call that puts the cover in place.";
  const rearrange = "If the time no longer suits, please don't just miss it. Reply to this email or call me and I'll rearrange it. We've done most of the work today; this call is the last step.";
  const promised = "Thanks for your time today. As promised, the documents I mentioned are attached:";

  const html = page(subject, [
    heading(i.firstName.trim(), `our next call is ${day} at ${time}.`),
    p(`Today you told me this is about <strong style="color:${DARK};">${esc(who)}</strong>. On <strong>${day}</strong> ${esc(ready)}`),
    p("Please put it in your diary:", "margin-bottom:20px;"),
    table("Your next call", [
      ["Call", `<strong>${day}</strong> at <strong>${time}</strong>`],
      ["I'll ring you on", `<strong>${esc(i.clientPhone.trim())}</strong>`],
    ]),
    button(calendar, "Add to calendar", TEAL, "#ffffff"),
    button(tel(a.phone), `Need to rearrange? Call ${a.phone}`, "#EEF2F2", BODY),
    p(esc(rearrange), "font-size:14px;line-height:22px;color:#6B7070;margin-top:18px;"),
    h2("Your documents"),
    p(esc(promised)),
    ticks(TOB_DOCUMENTS.map((d) => `<strong style="color:#173B33;">${esc(d.title)}</strong>${d.about ? `<br>${esc(d.about)}` : ""}`), true),
    p("Please have a look at the Proposition before we speak again.", `font-weight:bold;color:${DARK};margin-top:26px;`),
    p("Any questions in the meantime, call or email me.", "margin-bottom:26px;"),
    p("Kind regards,", "margin-bottom:4px;"),
    signature(a),
  ].join("\n"), a);

  const text = [
    `Hi ${i.firstName.trim()},`, "", `Our next call is ${day} at ${time}.`, "",
    `Today you told me this is about ${who}. On ${day} ${ready}`, "",
    "Please put it in your diary:", `Call: ${day} at ${time}`, `I'll ring you on: ${i.clientPhone.trim()}`, `Add to calendar: ${calendar}`, "",
    `Need to rearrange? Call ${a.phone}. ${rearrange}`, "",
    "YOUR DOCUMENTS", promised, "",
    ...TOB_DOCUMENTS.map((d) => `- ${d.title}${d.about ? `: ${d.about}` : ""}`), "",
    "Please have a look at the Proposition before we speak again.", "",
    "Any questions in the meantime, call or email me.", "", "Kind regards,", ...footerText(a),
  ].join("\n");
  return { subject, html, text };
}

export function renderPostSale(i: PostSaleInput, a: Adviser): Rendered {
  const many = i.policies.length > 1;
  const who = i.whoFor.trim();
  const reason = i.reason.trim().replace(/^["\u201c\u2018']+|["\u201d\u2019']+$/g, "");
  const list = i.policies.map((x) => ({ ...x, insurer: providerDisplayName(x.insurer).name, cover: x.cover.trim(), whoFor: x.whoFor.trim() || who }));
  const insurers = Array.from(new Set(list.map((x) => x.insurer)));
  const inTrust = list.filter((x) => x.trust);
  const subject = "What you've put in place with TopQuote, and what happens next";

  const opening = `You made sure that if the worst happens, ${who} won't have to face it with nothing. That's a bigger thing than it felt like on the phone.`;
  const steps = [
    `${joinAnd(insurers)} may ask for more information about your health, or write to your GP. If they do, we'll tell you and chase it for you. It's normal and it doesn't mean anything is wrong.`,
    "Your Suitability Report, illustration and Key Features document follow in a separate email. They set out what we discussed and why I recommended this.",
  ];
  // Until the insurer accepts there may be no dates, so say so rather than leave a gap.
  const first = (x: SoldPolicy) => x.firstPayment ? formatLongDate(x.firstPayment) : `to be confirmed by ${x.insurer}`;
  const starts = (x: SoldPolicy) => x.startDate ? formatLongDate(x.startDate) : `Once ${x.insurer} accepts your application`;
  const trustWhat = inTrust.length === list.length ? (many ? "these policies" : "this policy")
    : joinAnd(inTrust.map((x) => `your ${x.insurer} policy (${x.cover.charAt(0).toLowerCase()}${x.cover.slice(1)})`));
  const form = i.trustForm === "attached" ? "is attached" : "has been sent";
  const trustA = `We agreed to put ${trustWhat} in trust, so that if you die the money goes straight to`;
  const trustB = "without waiting for probate, and usually without inheritance tax. The trust form";
  const trustC = "Until it's signed, the money would go to your estate instead, so please do it this week and send it back to me.";
  const thoughts = "It happens. A letter from the insurer, a bill, a conversation at home. If the price is worrying you, or you're not sure it's right, I'd much rather hear it now and sort it out than find out later you'd cancelled. My direct line is";
  // Guy's draft counted the 30 days from the policy start; his call scripts
  // (every version) count them from the day the policy documents arrive.
  const cancel = `You also have 30 days from when you receive your policy documents to cancel ${many ? "a policy" : "it"} and get any premium back in full. Nobody will make that hard for you.`;
  const thanks = "Thank you for trusting me with this. It matters, and you've done it.";

  const html = page(subject, [
    heading(i.firstName.trim(), "today you did something most people put off for years."),
    p(esc(opening), "margin-bottom:28px;"),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#1FAFB0;padding:32px 30px;"><p style="margin:0 0 14px;font-size:12px;line-height:16px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:#D9F6F6;">Why you did it, in your own words</p><p style="margin:0;font-family:Georgia,serif;font-size:26px;line-height:37px;font-style:italic;color:#ffffff;">&ldquo;${esc(reason)}&rdquo;</p></td></tr></table>`,
    h2("What you've put in place"),
    ...list.map((x, n) => table(many ? `Policy ${n + 1} of ${list.length}` : "Your policy", [
      ["Cover", `<strong>${esc(x.cover)}</strong> with <strong>${esc(x.insurer)}</strong>`],
      ["Amount", `<strong>${esc(amount(x.amount))}</strong>`],
      ["Who it's for", `<strong>${esc(x.whoFor)}</strong>`],
      ["How long it runs", `<strong>${esc(x.term.trim())}</strong>`],
      ["What it costs", `<strong>${esc(money(x.premium))}</strong> a month<br><span style="font-size:13px;">First payment <strong>${esc(first(x))}</strong></span>`],
      ["Starts", `<strong>${esc(starts(x))}</strong>`],
    ])),
    h2("What happens next"),
    ticks(steps.map(esc), false),
    ...(inTrust.length ? [`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;"><tr><td align="center" style="border:2px solid ${TEAL};background:#F2FAFA;padding:28px 30px;"><p style="margin:0 0 10px;font-size:21px;line-height:27px;font-weight:bold;color:${DARK};">One thing to do: the trust</p><p style="margin:0;line-height:24px;color:${BODY};">${esc(trustA)} <strong>${esc(i.beneficiary.trim())}</strong> ${esc(trustB)} <strong>${form}</strong>. It takes five minutes. <strong style="color:${DARK};">${esc(trustC)}</strong></p></td></tr></table>`] : []),
    p("If you have second thoughts, ring me before you do anything else.", `font-size:18px;line-height:24px;font-weight:bold;color:${DARK};margin-bottom:8px;`),
    p(`${esc(thoughts)} <a href="${tel(a.phone)}" style="color:${TEAL};font-weight:bold;text-decoration:none;">${esc(a.phone)}</a>.`),
    p(esc(cancel), "margin-bottom:28px;"),
    p(esc(thanks), "margin-bottom:20px;"),
    signature(a),
  ].join("\n"), a);

  const text = [
    `Hi ${i.firstName.trim()},`, "", "Today you did something most people put off for years.", "", opening, "",
    "WHY YOU DID IT, IN YOUR OWN WORDS", `"${reason}"`, "", "WHAT YOU'VE PUT IN PLACE",
    ...list.flatMap((x, n) => [
      ...(many ? [`Policy ${n + 1} of ${list.length}`] : []),
      `Cover: ${x.cover} with ${x.insurer}`, `Amount: ${amount(x.amount)}`, `Who it's for: ${x.whoFor}`, `How long it runs: ${x.term.trim()}`,
      `What it costs: ${money(x.premium)} a month. First payment ${first(x)}`, `Starts: ${starts(x)}`, "",
    ]),
    "WHAT HAPPENS NEXT", ...steps.map((s) => `- ${s}`), "",
    ...(inTrust.length ? ["ONE THING TO DO: THE TRUST", `${trustA} ${i.beneficiary.trim()} ${trustB} ${form}. It takes five minutes. ${trustC}`, ""] : []),
    "IF YOU HAVE SECOND THOUGHTS, RING ME BEFORE YOU DO ANYTHING ELSE", `${thoughts} ${a.phone}.`, "", cancel, "", thanks, "", ...footerText(a),
  ].join("\n");
  return { subject, html, text };
}
