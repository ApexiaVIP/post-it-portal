/**
 * People who have left TopQuote, by login name (the same as their first name
 * on the advisers table). They can't sign in, whatever a login slot or a role
 * list on Vercel still says, get no emails, and aren't offered on the advice
 * check, notes check or Call QA. Their sales, clawback cases and figures stay
 * where they are: they are still active on the advisers table, because the
 * Business Tracker only lists active advisers.
 *
 * Josh left 19 Nov 2026. Jack and Atikur had left by 16 Dec 2026 (Poz).
 */
export const LEFT_USERNAMES: readonly string[] = ["josh", "jack", "atikur"];

export function hasLeft(name: string | null | undefined): boolean {
  return !!name && LEFT_USERNAMES.includes(name.trim().toLowerCase());
}
