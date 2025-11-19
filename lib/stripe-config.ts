export const STRIPE_PRICE_IDS = {
  standard: {
    monthly: "price_1SSnWNA3yZ7PrHDo3Q80w2Ih",
    includedTokens: 50000,
    price: 40,
    currency: "NZD",
  },
  premium: {
    monthly: "price_1STto1A3yZ7PrHDouy4INbkS",
    includedTokens: 120000,
    price: 100,
    currency: "NZD",
  },
  metered: {
    priceId: process.env.STRIPE_METERED_PRICE_ID || "",
    per1000Tokens: 0.68,
    currency: "NZD",
    meterName: "token_requests",
  },
} as const;

export type PlanTier = "standard" | "premium";

export function getPlanByPriceId(priceId: string): PlanTier | null {
  if (priceId === STRIPE_PRICE_IDS.standard.monthly) return "standard";
  if (priceId === STRIPE_PRICE_IDS.premium.monthly) return "premium";
  return null;
}

export function getIncludedTokens(plan: PlanTier | null | undefined): number {
  if (plan === "premium") return STRIPE_PRICE_IDS.premium.includedTokens;
  if (plan === "standard") return STRIPE_PRICE_IDS.standard.includedTokens;
  return 50000;
}
