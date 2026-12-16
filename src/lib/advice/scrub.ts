/**
 * A safety net after a Fact Find is read from photos (30 Nov 2026). The
 * reader is told to leave out surnames, full dates of birth, addresses,
 * contact details and policy numbers, but on the first real handwritten
 * sheet it kept a surname and a date of birth. This takes out what can be
 * spotted in the text itself before it is saved or checked.
 */

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MONTH_NO: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const TITLES = new Set(["mr", "mrs", "ms", "miss", "mx", "dr"]);
const JOINERS = new Set(["and", "or", "&", "+"]);
/** A "name" field for a firm, not a person: "Provider name: Royal London". */
const ORGS = /\b(provider|insurer|company|employer|scheme|plan|policy|product|bank|lender|society|surgery|practice|business|firm|fund)'?s?\s*$/i;
/**
 * What the reader says about a name it can't make out ("Name: appears to read
 * Anita, surname unclear"). These were taken for surnames and then taken out
 * of the whole sheet, so "unclear", "read", "or" and "the" came out as
 * "[left out]" everywhere (found 16 Dec 2026). Never a surname in small
 * letters; NEVER_NAMES isn't one with a capital either.
 */
const COMMENT_WORDS = new Set(("a an and are as at be been being below above but by can cannot could difficult entirely field first for from handwriting "
  + "handwritten has have hard illegible in into is it its last left legible letter letters like likely looks make mark marks may maybe middle might name names no not of "
  + "on one only or other out part partly perhaps possible possibly probably read reading reads second seems shown similar something spelling "
  + "spelt starts starting surname than that the then there this to two unclear uncertain unknown unreadable very was which with word words "
  + "written age aged years old blank none also same see page box line life client partner child children son daughter wife husband appears appear").split(" "));
const NEVER_NAMES = new Set(["unclear", "unreadable", "illegible", "surname", "handwriting", "appears", "possibly", "name", "blank"]);
/** A name written down, rather than something said about one. */
const NAME_ONLY_WORDS = 4;
/** Older than this at the call, a full date is taken to be a date of birth or close to one. */
const BIRTH_YEARS = 16;

function yearsBefore(day: number, month: number, year: number, call: Date): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let n = call.getUTCFullYear() - year;
  if (call.getUTCMonth() + 1 < month || (call.getUTCMonth() + 1 === month && call.getUTCDate() < day)) n -= 1;
  return n;
}

function fullYear(y: string, call: Date): number {
  if (y.length === 4) return Number(y);
  const yy = Number(y);
  return yy <= call.getUTCFullYear() % 100 ? 2000 + yy : 1900 + yy;
}

/** A full date this long before the call, written as an age or a number of years instead. */
function dateOut(line: string, n: number | null, whole: string): string {
  if (n === null || n < BIRTH_YEARS) return whole;
  return /birth|\bd\.?o\.?b\b|\bborn\b/i.test(line) ? `[left out, age ${n}]` : `[date left out, ${n} years before the call]`;
}

/**
 * Each "Name:" line cut back to the first name, and the words taken off it,
 * which are taken to be surnames.
 */
function namesOut(text: string): { text: string; surnames: string[] } {
  const surnames = new Set<string>();
  const firsts = new Set<string>();
  const lines = text.split("\n").map((line) => line.replace(/\bname\s*:\s*([^|]*)/gi, (whole, value: string, at: number) => {
    if (ORGS.test(line.slice(0, at))) return whole;
    let first = false;
    let cut = false;
    const nameOnly = value.trim().split(/\s+/).length <= NAME_ONLY_WORDS;
    const kept = value.split(/(\s+)/).filter((w) => {
      if (/^\s*$/.test(w) || /^[\[(]/.test(w) || /[\])]$/.test(w)) return !(cut && /^\[unclear\]$/i.test(w));
      const bare = w.replace(/[^A-Za-z'\-]/g, "");
      if (!bare || TITLES.has(bare.toLowerCase())) return true;
      if (JOINERS.has(w.toLowerCase())) { first = false; cut = false; return true; }
      if (COMMENT_WORDS.has(bare) || NEVER_NAMES.has(bare.toLowerCase())) return true;
      if (!first) { first = true; cut = false; firsts.add(bare.toLowerCase()); return true; }
      if (bare.length >= 2 && (nameOnly || /^[^a-z]*[A-Z]/.test(bare))) surnames.add(bare);
      cut = true;
      return false;
    }).join("").replace(/\s{2,}/g, " ").trimEnd();
    return whole.slice(0, whole.length - value.length) + kept + (kept === value.trimEnd() ? (value.match(/\s*$/)?.[0] ?? "") : " [left out]");
  }));
  return { text: lines.join("\n"), surnames: [...surnames].filter((x) => !firsts.has(x.toLowerCase())) };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Takes out surnames (anything after the first name on a "Name:" line, and
 * the same word anywhere else, unless the blank sheet itself uses it), full
 * dates from BIRTH_YEARS or more before the call, postcodes, email
 * addresses, phone numbers and long account or policy numbers.
 */
export function scrubSheet(text: string, callDate: string, blankSheet: string | null = null): string {
  const call = new Date(`${callDate.slice(0, 10)}T12:00:00Z`);
  const sheetWords = new Set((blankSheet ?? "").toLowerCase().match(/[a-z'\-]+/g) ?? []);
  const named = namesOut(text);
  let out = named.text;

  for (const s of named.surnames) {
    if (sheetWords.has(s.toLowerCase())) continue;
    out = out.replace(new RegExp(`(?<![A-Za-z'\\-])${escape(s)}(?![A-Za-z'\\-])`, "g"), "[left out]");
  }
  // "[left out] [unclear]" after a surname is noise: the surname is gone either way.
  out = out.replace(/\[left out\](\s*\[unclear\])+/g, "[left out]");

  if (!Number.isNaN(call.getTime())) {
    out = out.split("\n").map((line) => line
      .replace(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})\b/g, (whole, d, m, y) =>
        dateOut(line, yearsBefore(Number(d), Number(m), fullYear(y, call), call), whole))
      .replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS})\\.?,?\\s+(\\d{4})\\b`, "gi"), (whole, d, m, y) =>
        dateOut(line, yearsBefore(Number(d), MONTH_NO[m.slice(0, 3).toLowerCase()], Number(y), call), whole)),
    ).join("\n");
  }

  return out
    .replace(/[\w.+\-]+@[\w\-]+(\.[\w\-]+)+/g, "[left out]")
    .replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "[left out]")
    .replace(/(?:\+44\s?\(?0?\)?\s?\d|\b0\d)(?:[\s\-]?\d){8,9}\b/g, "[left out]")
    .replace(/\b\d{8,}\b/g, "[left out]");
}
