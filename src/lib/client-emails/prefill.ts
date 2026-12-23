/** The after-sale form, started from what the advice check already holds. */
import type { AdviceCheckResult } from "@/lib/advice/shared";
import { providerDisplayName } from "@/lib/reci/welcome-email";
import type { Product } from "./lists";
import { EMPTY_POLICY, type EmailInput } from "./templates";

const norm = (s: string) => s.trim().toLowerCase();

/** What a policy is, from how the Fact Find sheet names it. One policy can be two: life cover with critical illness. */
function productsIn(name: string): Product[] {
  const is = (re: RegExp) => re.test(name);
  if (is(/met\s?life|multi\s?protect/i)) return ["metlife"];
  const fib = is(/family income|\bfib\b/i), wol = is(/whole of life|whole life/i), ip = is(/income protection/i), ci = is(/critical|\bcic?\b/i);
  const term = !fib && !wol && !ip && is(/term|mortgage|decreasing|life/i);
  return ([["term", term], ["fib", fib], ["ci", ci], ["ip", ip], ["wol", wol]] as [Product, boolean][]).filter(([, on]) => on).map(([p]) => p);
}

export function fromAdviceCheck(r: AdviceCheckResult | null | undefined): Pick<EmailInput, "products" | "joint" | "policies" | "metlife"> {
  const hub = r?.hub?.policies ?? [];
  const all = (r?.part0?.recommendation ?? []).map((x) => {
    // Matched on the policy's own label only: a wrong insurer is worse than a blank one.
    const h = hub.find((y) => norm(y.policy) === norm(x.policy));
    const insurer = h ? providerDisplayName(h.provider).name : "";
    const products: Product[] = insurer === "MetLife" ? ["metlife"] : productsIn(`${x.product} ${/whole of life/i.test(x.term) ? x.term : ""}`);
    return {
      products,
      metlife: products.includes("metlife"),
      joint: /joint/i.test(`${x.lives} ${x.product}`),
      policy: {
        ...EMPTY_POLICY,
        cover: x.product.trim(),
        insurer,
        amount: x.sum_assured.trim(),
        units: x.sum_assured.match(/(\d+(?:\.\d+)?)\s*units?/i)?.[1] ?? "",
        term: products.includes("wol") ? "For the rest of your life" : x.term.trim(),
        premium: x.premium.match(/\d[\d,]*(\.\d+)?/)?.[0] ?? "",
      },
    };
  });
  const others = all.filter((x) => !x.metlife);
  return {
    products: Array.from(new Set(all.flatMap((x) => x.products))),
    joint: others.some((x) => x.joint),
    policies: others.length ? others.map((x) => x.policy) : [EMPTY_POLICY],
    metlife: all.find((x) => x.metlife)?.policy ?? EMPTY_POLICY,
  };
}
