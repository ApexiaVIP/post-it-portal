/** The post-sale form, started from what the advice check already holds. */
import type { AdviceCheckResult } from "@/lib/advice/shared";
import { providerDisplayName } from "@/lib/reci/welcome-email";
import { EMPTY_POLICY, type SoldPolicy } from "./templates";

const norm = (s: string) => s.trim().toLowerCase();

export function policiesFromCheck(r: AdviceCheckResult | null | undefined): SoldPolicy[] {
  const hub = r?.hub?.policies ?? [];
  return (r?.part0?.recommendation ?? []).map((x) => {
    // Matched on the policy's own label only: a wrong insurer is worse than a blank one.
    const h = hub.find((y) => norm(y.policy) === norm(x.policy));
    return {
      ...EMPTY_POLICY,
      cover: x.product.trim(),
      insurer: h ? providerDisplayName(h.provider).name : "",
      amount: x.sum_assured.trim(),
      term: x.term.trim() || (/whole of life/i.test(x.product) ? "Whole of life" : ""),
      premium: x.premium.trim(),
      trust: /^yes\b/i.test(h?.trust ?? ""),
    };
  });
}
