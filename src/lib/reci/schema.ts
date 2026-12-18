/**
 * RECI domain schema — TypeScript side.
 * Keep in sync with db/migrations/0001_reci_init.sql + 0002_cancellations.sql.
 */

export const DEAL_STATUSES = [
  "not_yet_submitted",
  "in_processing",
  "on_risk_nyp",
  "paid",
  "cancelled",
  "clawback",
] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

export const STATUS_LABELS: Record<DealStatus, string> = {
  not_yet_submitted: "Not Yet Submitted",
  in_processing:     "In Processing",
  on_risk_nyp:       "On Risk NYP",
  paid:              "Paid",
  cancelled:         "Cancelled",
  clawback:          "Clawback",
};

// Commission column mapping — which spreadsheet "COMMS £" column the deal's
// commission goes into, given its current status. Clawback maps to the same
// "cxl" bucket as Cancelled for now so the Business Tracker totals stay
// consistent with Pauline's existing report; we can split it out later.
export const STATUS_TO_COMMS_COLUMN: Record<DealStatus, "paid"|"on_risk_nyp"|"in_processing"|"nys"|"cxl"> = {
  paid:              "paid",
  on_risk_nyp:       "on_risk_nyp",
  in_processing:     "in_processing",
  not_yet_submitted: "nys",
  cancelled:         "cxl",
  clawback:          "cxl",
};

// --- NYS pre-submit check ---------------------------------------------------
// Pauline marks an NYS deal as 'checked' if she's reviewed it and isn't happy
// (e.g. the call needs revisiting). The seller gets an email with her notes.
// Cleared automatically when the deal moves to In Processing or On Risk NYP.
export const NYS_CHECK_STATUSES = ["checked"] as const;
export type NysCheckStatus = (typeof NYS_CHECK_STATUSES)[number];

export const NYS_CHECK_STATUS_LABELS: Record<NysCheckStatus, string> = {
  checked: "Checked",
};

// --- In-processing sub-stage ------------------------------------------------
// Only meaningful when status = 'in_processing'. Lets the team track which
// step of processing a deal is at (e.g. waiting for GPR, awaiting RFI, etc.).
export const IN_PROCESSING_STAGES = ["checked", "gpr", "misc", "ns", "rfi", "sot"] as const;
export type InProcessingStage = (typeof IN_PROCESSING_STAGES)[number];

export const IN_PROCESSING_STAGE_LABELS: Record<InProcessingStage, string> = {
  checked: "Checked",
  gpr:     "GPR",
  misc:    "Misc",
  ns:      "NS",
  rfi:     "RFI",
  sot:     "SOT",
};

// --- Cancellation reasons ---------------------------------------------------
export const CANCELLATION_REASONS = ["npw", "postponed", "declined", "other"] as const;
export type CancellationReason = (typeof CANCELLATION_REASONS)[number];

export const CANCELLATION_REASON_LABELS: Record<CancellationReason, string> = {
  npw:       "NPW",
  postponed: "Postponed",
  declined:  "Declined",
  other:     "Other",
};

export const CANCELLATION_REASON_SHORT: Record<CancellationReason, string> = {
  npw:       "NPW",
  postponed: "Postponed",
  declined:  "Declined",
  other:     "Other",
};

export interface Adviser {
  id: number;
  slug: string;
  name: string;
  sort_order: number;
  active: boolean;
  email?: string | null;
  full_name?: string | null;     // client-facing name, e.g. on the welcome email
}

export interface Deal {
  id: number;
  adviser_id: number;
  year: number;
  week: number;
  position: number;
  client: string;
  postcode: string | null;
  no_of_deals: number;
  provider: string | null;
  premium: number | null;
  confirmed_date: string | null;
  poz_listened: string | null;
  miscellaneous: string | null;
  submitted: string | null;
  acc_ref: string | null;
  status: DealStatus;
  in_processing_stage: InProcessingStage | null;
  commission: number;
  notes: string | null;
  gl_sp: string | null;
  gl_txt: string | null;
  trust_done: string | null;
  trust_sent: string | null;
  cancellation_reason: CancellationReason | null;
  cancellation_notes: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  nys_check_status: NysCheckStatus | null;
  nys_check_notes: string | null;
  nys_checked_at: string | null;
  nys_checked_by: string | null;
  // Sale from a call recording, shown in the Call recordings column until
  // Poz drags it into Not Yet Submitted (28 Oct 2026). Status stays NYS.
  in_call_recordings: boolean;
  // Confirmation Planner fields (Poz, 2 Sep 2026).
  booked_date: string | null;   // when the seller booked it; defaults to entry day
  policy_type: string | null;   // SLL / JDL / SDL ...
  resell_cb: number;            // clawback attached to a resell; net = commission - resell_cb
  // Welcome email fields (Poz, 28 Sep 2026).
  client_email: string | null;
  client_email_2: string | null;   // second policyholder on a joint policy
  policy_number: string | null;
  policy_start_date: string | null;
  first_dd_date: string | null;
  welcome_sent_at: string | null;
  welcome_sent_to: string | null;
  welcome_sent_by: string | null;
  // Final Sales Check (Poz, 18 Dec 2026): Poz's last sign-off on the sale.
  final_check_at: string | null;
  final_check_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DealHistory {
  id: number;
  deal_id: number;
  changed_at: string;
  changed_by: string;
  old_status: DealStatus | null;
  new_status: DealStatus | null;
  old_commission: number | null;
  new_commission: number | null;
  note: string | null;
}

// ---------------------------------------------------------------------------
// Adviser cases workspace (Poz, 6 Aug 2026)
// ---------------------------------------------------------------------------

/**
 * Call-log outcome options shown in the dropdown. The API accepts any
 * short string (rows store free text), so adding an option here is all
 * it takes to extend the list — no migration, and old rows keep their
 * original wording.
 */
export const CALL_OUTCOMES = [
  "Message left",
  "Discussed call back",
  "Spoke to client",
  "No answer",
  "Number unavailable",
  "Other",
] as const;

export const RESOLD_OUTCOMES = ["resold", "pm"] as const;
export type ResoldOutcome = (typeof RESOLD_OUTCOMES)[number];
export const RESOLD_OUTCOME_LABELS: Record<ResoldOutcome, string> = {
  resold: "Resold",
  pm:     "P&M (pitch and miss)",
};

// ---------------------------------------------------------------------------
// Final Sales Check (Poz, 18 Dec 2026)
// ---------------------------------------------------------------------------

/**
 * What Poz confirms before she ticks a sale's Final Sales Check, in her
 * words. The tick is only saved once every point is ticked.
 */
export const FINAL_CHECK_POINTS = [
  { key: "submitted",  label: "Application submitted" },
  { key: "call",       label: "Call transcribed and fully checked" },
  { key: "checker",    label: "Checker outcome received with no outstanding red flags" },
  { key: "notes",      label: "Concert Hub notes updated and verified against the checker's recommendations" },
  { key: "sr",         label: "SR checked and consistent with the advice given" },
  { key: "documents",  label: "All relevant client documentation issued, including the SR and TOB" },
  { key: "checklist",  label: "Internal sales checklist completed" },
] as const;
export type FinalCheckPoint = (typeof FINAL_CHECK_POINTS)[number]["key"];

/** The application is in, so the sale can have its final check. */
export const FINAL_CHECK_STATUSES: readonly DealStatus[] = ["in_processing", "on_risk_nyp", "paid"];

/**
 * The Business Tracker counts final checks from this week on (the week
 * the tick started). Earlier sales were signed off on paper, so they only
 * count if Poz ticks one.
 */
export const FINAL_CHECK_FROM = { year: 2026, week: 51 } as const;

export function finalCheckDue(d: Pick<Deal, "status" | "year" | "week" | "final_check_at">): boolean {
  if (!FINAL_CHECK_STATUSES.includes(d.status)) return false;
  if (d.final_check_at) return true;
  return d.year > FINAL_CHECK_FROM.year || (d.year === FINAL_CHECK_FROM.year && d.week >= FINAL_CHECK_FROM.week);
}
