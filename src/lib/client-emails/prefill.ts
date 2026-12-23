/** The after-sale form, started from what the advice check already holds. */
import type { AdviceCheckResult } from "@/lib/advice/shared";
import { providerDisplayName } from "@/lib/reci/welcome-email";
import { EMPTY_POLICY, type EmailInput } from "./templates";

const norm = (s: string) => s.trim().toLowerCase();

export function fromAdviceCheck(r: AdviceCheckResult | null | undefined): Pick<EmailInput, "coverType" | "policies" | "metlife"> {
  const hub = r?.hub?.policies ?? [];
  const all = (r?.part0?.recommendation ?? []).map((x) => {
    // Matched on the policy's own label only: a wrong insurer is worse than a blank one.
    const h = hub.find((y) => norm(y.policy) === norm(x.policy));
    const insurer = h ? providerDisplayName(h.provider).name : "";
    const metlife = insurer === "MetLife" || /met\s?life/i.test(x.product);
    const wholeOfLife = /whole of life/i.test(`${x.product} ${x.term}`);
    return {
      metlife, wholeOfLife,
      policy: {
        ...EMPTY_POLICY,
        cover: x.product.trim(),
        insurer,
        // MetLife plans are recorded in units, which mean nothing to a client.
        amount: /unit/i.test(x.sum_assured) ? "" : x.sum_assured.trim(),
        term: wholeOfLife ? "For the rest of your life" : x.term.trim(),
        premium: x.premium.match(/\d[\d,]*(\.\d+)?/)?.[0] ?? "",
      },
    };
  });
  const others = all.filter((x) => !x.metlife);
  const metlife = all.find((x) => x.metlife);
  return {
    coverType: others.some((x) => x.wholeOfLife) ? "whole_of_life" : metlife && others.length === 0 ? "metlife" : "term",
    policies: others.length ? others.map((x) => x.policy) : [EMPTY_POLICY],
    metlife: metlife?.policy ?? EMPTY_POLICY,
  };
}
