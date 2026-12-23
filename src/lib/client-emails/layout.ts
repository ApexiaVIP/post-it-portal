/**
 * The look of TopQuote's client emails, from James Evans's templates
 * (23 Dec 2026): tables and inline styles, so email apps show them properly.
 * Each piece makes its HTML and its plain text together, so the two can't
 * say different things. Used by Guy's client emails and Poz's welcome email.
 */
export interface Part { html: string; text: string }

export const TEAL = "#1EBABB";
export const DARK = "#2B2B2C";
export const BODY = "#4F4F50";
const LABEL = "#173B33";
const VALUE = "#5B6B66";
const FONT = "font-family:Arial,Helvetica,sans-serif;";
const TABLE = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;
export const REGULATORY = "TopQuote is an Appointed Representative of The Openwork Partnership, which is authorised and regulated by the Financial Conduct Authority.";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/** "A", "A and B", "A, B and C". */
export function joinAnd(items: string[]): string {
  return items.length <= 1 ? items[0] ?? "" : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Your policy", then "Your second policy", as on James's templates. */
const NTH = ["", "second ", "third ", "fourth ", "fifth ", "sixth ", "seventh ", "eighth "];
export const nth = (n: number, what: string) => `Your ${NTH[n] ?? ""}${what}`;

/** Hosted on the portal (public/, outside the login) so email apps can fetch it. */
function logoUrl(): string {
  const base = (process.env.PUBLIC_DASHBOARD_URL || "https://post-it-portal.vercel.app").replace(/\/$/, "");
  return `${base}/email/topquote-logo-dark.png`;
}
export const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const phoneLink = (phone: string) => `<a href="${tel(phone)}" style="color:${TEAL};font-weight:bold;text-decoration:none;">${esc(phone)}</a>`;

/** `lead` is a bold start to the paragraph. */
export function para(text: string, style = "", lead = ""): Part {
  const bold = lead ? `<strong style="color:${DARK};">${esc(lead)}</strong> ` : "";
  return {
    html: `<p style="margin:0 0 16px;font-size:16px;line-height:25px;color:${BODY};${style}">${bold}${esc(text)}</p>`,
    text: `${lead ? `${lead} ` : ""}${text}\n`,
  };
}
export function title(html: string, text: string): Part {
  return { html: `<h1 class="h1" style="margin:36px 0 24px;font-size:30px;line-height:37px;font-weight:bold;color:${TEAL};">${html}</h1>`, text: `${text}\n` };
}
/** "Hi Alex, here are your documents from today." */
export function greeting(firstName: string, rest: string): Part {
  return title(`Hi <span style="color:${BODY};">${esc(firstName)}</span>,<br>${esc(rest)}`, `Hi ${firstName},\n\n${rest.charAt(0).toUpperCase()}${rest.slice(1)}`);
}
export function heading(text: string, top = 36): Part {
  return { html: `<h2 style="margin:${top}px 0 14px;font-size:21px;line-height:28px;font-weight:bold;color:${DARK};">${esc(text)}</h2>`, text: text.toUpperCase() };
}

const TICK = `font-family:'Segoe UI Symbol',Arial,sans-serif;font-size:22px;line-height:22px;font-weight:bold;color:${TEAL};`;
const band = (n: number) => (n % 2 ? "#FAFBFC" : "#ffffff");
const tableHead = (text: string) =>
  `<tr><td class="tc" colspan="2" bgcolor="${TEAL}" style="background-color:${TEAL};padding:14px 20px;${FONT}font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;">${esc(text)}</td></tr>`;
const boxed = (rows: string) => `<table ${TABLE} style="border-collapse:collapse;border:1px solid #DCE3E3;margin:0 0 20px;">${rows}</table>`;

/** A titled two-column table. Anything after a value is small print under it. */
export function table(head: string, rows: [label: string, value: string, ...small: string[]][]): Part {
  return {
    html: boxed(tableHead(head) + rows.map(([k, v, ...small], n) => {
      const cell = `background-color:${band(n)};padding:14px 20px;${FONT}font-size:16px;line-height:22px;text-align:left;${n < rows.length - 1 ? "border-bottom:1px solid #EEF0F3;" : ""}`;
      const value = [esc(v), ...small.map((s) => `<span style="font-size:13px;">${esc(s)}</span>`)].join("<br>");
      return `<tr><td class="tc" width="40%" valign="middle" bgcolor="${band(n)}" style="${cell}font-weight:bold;color:${LABEL};">${esc(k)}</td><td class="tc" valign="middle" bgcolor="${band(n)}" style="${cell}color:${VALUE};">${value}</td></tr>`;
    }).join("")),
    text: [head, ...rows.map(([k, ...v]) => `${k}: ${v.join(". ")}`), ""].join("\n"),
  };
}
/** A ticked list: what the client got, did or can do. `lead` is a bold start. */
export function ticks(items: { lead?: string; text: string }[]): Part {
  return {
    html: `<table ${TABLE} style="margin:0 0 20px;">${items.map((it) => {
      const cell = "padding:14px 0;border-bottom:1px solid #DDE5E5;";
      const lead = it.lead ? `<strong style="color:${DARK};">${esc(it.lead)}</strong> ` : "";
      return `<tr><td width="40" valign="middle" style="width:40px;${cell}${TICK}">&#10004;</td><td valign="top" style="${cell}${FONT}font-size:15px;line-height:24px;color:${BODY};">${lead}${esc(it.text)}</td></tr>`;
    }).join("")}</table>`,
    text: `${items.map((it) => `- ${it.lead ? `${it.lead} ` : ""}${it.text}`).join("\n")}\n`,
  };
}
/** The attached documents, in a titled table with a tick by each. */
export function documents(head: string, items: { title: string; about: string }[]): Part {
  return {
    html: boxed(tableHead(head) + items.map((d, n) => {
      const cell = `background-color:${band(n)};${n < items.length - 1 ? "border-bottom:1px solid #EEF0F3;" : ""}`;
      return `<tr><td width="40" valign="top" bgcolor="${band(n)}" style="width:40px;${cell}padding:16px 0 16px 18px;${TICK}">&#10004;</td>`
        + `<td valign="top" bgcolor="${band(n)}" style="${cell}padding:16px 18px 16px 6px;${FONT}font-size:16px;line-height:23px;text-align:left;color:${VALUE};"><strong style="color:${LABEL};">${esc(d.title)}</strong>${d.about ? `<br>${esc(d.about)}` : ""}</td></tr>`;
    }).join("")),
    text: `${items.map((d) => `- ${d.title}${d.about ? `: ${d.about}` : ""}`).join("\n")}\n`,
  };
}
export function button(href: string, label: string, bg = TEAL, colour = "#ffffff"): Part {
  return {
    html: `<table ${TABLE} style="margin:0 0 12px;"><tr><td align="center" bgcolor="${bg}" style="background-color:${bg};padding:14px 20px;"><a href="${esc(href)}" target="_blank" style="display:block;${FONT}font-size:18px;line-height:24px;font-weight:bold;color:${colour};text-decoration:none;">${esc(label)}</a></td></tr></table>`,
    text: href.startsWith("tel:") ? `${label}\n` : `${label}: ${href}\n`,
  };
}
/** The yellow box, for what the client mustn't miss. */
export function notice(lead: string, text: string): Part {
  return {
    html: `<table ${TABLE} style="margin:0 0 22px;border-collapse:collapse;"><tr><td bgcolor="#FFF7E0" style="background-color:#FFF7E0;padding:14px 18px;${FONT}font-size:16px;line-height:25px;color:${BODY};"><strong style="color:${DARK};">${esc(lead)}</strong> ${esc(text)}</td></tr></table>`,
    text: `${lead} ${text}\n`,
  };
}
export function quote(head: string, words: string): Part {
  const mark = (m: string) => `<span style="font-style:normal;font-weight:bold;font-size:34px;">${m}</span>`;
  return {
    html: `<table ${TABLE}><tr><td class="qpanel" align="center" bgcolor="#1FAFB0" style="background-color:#1FAFB0;padding:34px 32px;text-align:center;">`
      + `<p style="margin:0 0 14px;${FONT}font-size:12px;line-height:16px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:#D9F6F6;">${esc(head)}</p>`
      + `<p class="qtext" style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:27px;line-height:38px;font-style:italic;color:#ffffff;">${mark("&ldquo;")}${esc(words)}${mark("&rdquo;")}</p></td></tr></table>`,
    text: `${head.toUpperCase()}\n"${words}"\n`,
  };
}
/** Name in bold, then a line each. */
export function signature(name: string, lines: string[], phone: string): Part {
  return {
    html: `<p style="margin:0;font-size:16px;line-height:24px;font-weight:bold;color:${DARK};">${esc(name)}</p>`
      + lines.map((l) => `<p style="margin:0;font-size:16px;line-height:22px;color:${BODY};">${esc(l)}</p>`).join("")
      + `<p style="margin:0;font-size:16px;line-height:22px;">${phoneLink(phone)}</p>`,
    text: [name, ...lines, phone, ""].join("\n"),
  };
}

export interface Rendered { subject: string; html: string; text: string }

/** `inboxLine` is the grey line an inbox shows after the subject; `contact` is who the client can ring. */
export function email(subject: string, inboxLine: string, parts: Part[], contact: { name: string; phone: string }): Rendered {
  const questions = `Questions? Reply to this email or call ${contact.name} on `;
  const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title>
<style>@media screen and (max-width:600px){.outer{padding:0!important}.frame{border-width:10px!important}.cardpad{padding:28px 20px 30px!important}.h1{font-size:25px!important;line-height:31px!important;margin-top:26px!important}.tc{padding:12px 14px!important}.foot{padding:20px 20px 0!important}.qpanel{padding:26px 18px!important}.qtext{font-size:22px!important;line-height:31px!important}}</style>
</head>
<body style="margin:0;padding:0;background-color:#F7F8FD;">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(inboxLine)}</div>
<table ${TABLE} bgcolor="#F7F8FD" style="background-color:#F7F8FD;"><tr><td class="outer" align="center" style="padding:16px 8px;">
<!--[if mso]><table role="presentation" width="660" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table class="frame" ${TABLE} bgcolor="#ffffff" style="max-width:660px;background-color:#ffffff;border:14px solid #EAEDFB;"><tr><td class="cardpad" style="padding:30px 26px 34px;${FONT}">
<img src="${logoUrl()}" width="200" height="55" alt="TopQuote" style="display:block;width:200px;height:55px;border:0;font-size:22px;font-weight:bold;color:#4A4A4B;">
${parts.map((p) => p.html).join("\n")}
</td></tr></table>
<table ${TABLE} style="max-width:660px;"><tr><td class="foot" style="padding:20px 40px 0;${FONT}color:#6B7070;">
<p style="margin:0 0 12px;font-size:13px;line-height:20px;">${esc(questions)}${phoneLink(contact.phone)}.</p>
<p style="margin:0;font-size:12px;line-height:18px;">${REGULATORY}</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  return { subject, html, text: [...parts.map((p) => p.text), `${questions}${contact.phone}.`, "", REGULATORY].join("\n") };
}
