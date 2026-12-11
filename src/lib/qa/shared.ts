/**
 * Call QA types and helpers safe to use in the browser.
 */
export type CaseType = "one_call" | "two_call";
export type CallType = "fact_find" | "advice" | "one_call" | "other";
export type CallStatus = "uploading" | "transcribing" | "ready" | "failed";

export const CALL_TYPE_LABELS: Record<CallType, string> = {
  fact_find: "Fact Find call",
  advice: "Advice call",
  one_call: "One call (fact find + advice)",
  other: "Other call",
};

export interface Utterance {
  /** Speaker label from the transcription, e.g. "S0". */
  s: string;
  start: number;
  end: number;
  text: string;
}

export interface QaCase {
  id: number;
  client_name: string;
  adviser_id: number | null;
  adviser_name: string | null;
  case_type: CaseType;
  notes: string | null;
  created_by: string;
  created_at: string;
  deal_id: number | null;
  deal_label: string | null;
  /** The linked sale's RECI status and Checked flag. */
  deal_status?: string | null;
  deal_check_status?: string | null;
  /** When the callback list went to the seller (19 Nov 2026). */
  callback_sent_at?: string | null;
  callback_sent_by?: string | null;
  client_phone: string | null;
  outcome: CaseOutcome | null;
  outcome_notes: string | null;
  outcome_by: string | null;
  outcome_at: string | null;
}

export type CaseOutcome = "approved" | "approved_with_actions" | "returned";
export const OUTCOME_LABELS: Record<CaseOutcome, string> = {
  approved: "Approved",
  approved_with_actions: "Approved with actions",
  returned: "Returned to adviser",
};

export interface QaCall {
  id: number;
  case_id: number;
  call_number: number;
  call_type: CallType;
  call_date: string | null;
  filename: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  status: CallStatus;
  error: string | null;
  duration_seconds: number | null;
  adviser_speaker: string | null;
  utterances: Utterance[] | null;
}

export interface QaRun {
  id: number;
  case_id: number;
  /** 1: the calls, 2: the suitability report, 3: the draft suitability report, 4: the seller's advice check against the calls. */
  gate: 1 | 2 | 3 | 4;
  status: "running" | "done" | "failed";
  model: string | null;
  result: unknown;
  error: string | null;
  started_by: string | null;
  started_at: string;
  finished_at: string | null;
}

export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** AWS refusing the model for the whole account (not a problem with this sale). */
export const ACCOUNT_BLOCKED = /not available for this account/i;

/** AWS turning a request away because the account's per-minute limit was reached. */
export const SERVICE_BUSY = /\b429\b|throttl|too many/i;

/** AWS turning everything away until the account's daily allowance resets (24 Nov 2026). */
export const DAILY_LIMIT = /tokens per day/i;

/** One plain sentence for an AI check failure, instead of four copies of the raw error. */
export function plainReason(error: string | null): string {
  if (!error) return "Unknown.";
  if (ACCOUNT_BLOCKED.test(error)) return "The AI service isn't switched on for TopQuote's AWS account yet.";
  if (DAILY_LIMIT.test(error)) return "TopQuote's daily allowance on the AI service has been used up. Please try again later today or tomorrow.";
  if (SERVICE_BUSY.test(error)) return "The AI service was busy. Please run it again in a few minutes.";
  const parts = Array.from(new Set(error.split(" | ").map((x) => x.replace(/^[a-z]+: /, "").trim())));
  return parts[0].slice(0, 300);
}

/**
 * The client's duty not to misrepresent (Pauline, 11 Dec 2026, after Hayder's
 * 9 Dec call). The script has our own paragraph before the provider's medical
 * disclosure warning; reading the provider's warning in full is enough.
 */
export const PROVIDER_WARNING_RULE = `The client's duty to take reasonable care not to misrepresent (observation form 3.4*), as TopQuote decided on 11th December 2026: where the adviser reads the provider's medical disclosure warning in full, that is enough for 3.4* and for the disclosure, even without the script's own paragraph before it ("You also have a duty to take reasonable care not to misrepresent anything"). Don't list that paragraph as missing or partly given, and don't mark 3.4* down for it. It is still a missed or partial disclosure where neither was given, or the provider's warning was cut short.`;
