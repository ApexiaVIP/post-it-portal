/**
 * The reminders James Evans asked for (23 Dec 2026), worked out from the
 * client emails that have been sent:
 *   4B  the seller chases the insurer every week until it decides
 *   5B  the seller is told a few days before the insurer's offer ends
 *   5D  Customer Services are told when the postponement is up
 *
 * Framework-free, so the daily job, the page and a test script share it.
 */
import { providerDisplayName } from "@/lib/reci/welcome-email";
import { POSTPONED_FOR, stageOf, type Kind } from "./lists";
import type { SoldPolicy } from "./templates";

export const CHASE_EVERY_DAYS = 7;
export const OFFER_WARNING_DAYS = 3;

export interface SentEmail {
  id: number; kind: Kind; adviser_id: number; first_name: string; client_email: string; status: string;
  policies: Pick<SoldPolicy, "insurer">[];
  /** Days, UK time, yyyy-mm-dd. */
  sent_on: string; offer_ends: string | null; reminded_on: string | null;
  postponed_for: string | null; reminders_off: boolean;
}
export interface Reminder { to: "seller" | "customer_services"; on: string; insurers: string[]; about: string }

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The same day of the month, or the last one if that month is shorter. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
const insurersIn = (e: SentEmail) => Array.from(new Set(e.policies.map((p) => providerDisplayName(p.insurer).name).filter(Boolean)));

/** The next reminder for a sent email and the day it's due, or null if there isn't one. */
export function nextReminder(e: SentEmail, all: SentEmail[]): Reminder | null {
  if (e.status !== "sent" || e.reminders_off) return null;
  // A 4B can cover two insurers, and each one's decision is its own email. A later decision ends the reminder for that insurer.
  const decided = new Set(all.filter((x) => x.id > e.id && x.status === "sent" && x.adviser_id === e.adviser_id
    && x.client_email.toLowerCase() === e.client_email.toLowerCase() && stageOf(x.kind) === "When the insurer decides").flatMap(insurersIn));
  const insurers = insurersIn(e).filter((n) => !decided.has(n));
  if (insurers.length === 0) return null;
  if (e.kind === "sale_referred") {
    return { to: "seller", on: addDays(e.reminded_on ?? e.sent_on, CHASE_EVERY_DAYS), insurers, about: "still waiting for a decision" };
  }
  if (e.reminded_on) return null;
  if (e.kind === "decision_new_price" && e.offer_ends) {
    return { to: "seller", on: addDays(e.offer_ends, -OFFER_WARNING_DAYS), insurers, about: "the offer is about to end" };
  }
  if (e.kind === "decision_postponed" && e.postponed_for && POSTPONED_FOR[e.postponed_for]) {
    return { to: "customer_services", on: addMonths(e.sent_on, POSTPONED_FOR[e.postponed_for]), insurers, about: "the postponement is up" };
  }
  return null;
}
