import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { anonClient } from "@/lib/backend";

// The pricing page's plans come from the database (public.pricing_plans), so they can change
// without a deploy: scripts/pricing.mjs edits them, then clears the "pricing" cache tag.
// The page is built ahead of time with the plans in it, so Amplify's CDN can serve it, and is
// rebuilt in the background at most every 5 minutes (or at once when the tag is cleared).

export const PRICING_CACHE_TAG = "pricing";

export type PricingPlan = {
  id: string;
  name: string;
  tagline: string;
  priceCents: number | null; // null: "Contact us"
  currency: string;
  priceUnit: string;
  features: string[];
  ctaLabel: string;
  ctaHref: string;
  highlighted: boolean;
};

/** The active plans, in display order. Null if they couldn't be loaded (retried in a minute). */
export async function getPricingPlans(): Promise<PricingPlan[] | null> {
  "use cache";
  cacheTag(PRICING_CACHE_TAG);
  let result;
  try {
    result = await anonClient({ uncached: true })
      .from("pricing_plans")
      .select("id, name, tagline, price_cents, currency, price_unit, features, cta_label, cta_href, highlighted")
      .order("sort_order", { ascending: true });
  } catch (e) {
    // No backend settings (a CI build): the page shows "being updated" and retries in a minute.
    result = { data: null, error: { code: "", message: e instanceof Error ? e.message : "no backend" } };
  }
  const { data, error } = result;
  if (error || !data) {
    console.error("pricing plans unavailable:", error?.code ?? "", error?.message ?? "no data");
    cacheLife("minutes");
    return null;
  }
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  return data.map((p) => ({
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    priceCents: p.price_cents,
    currency: p.currency,
    priceUnit: p.price_unit,
    features: Array.isArray(p.features) ? p.features.filter((f): f is string => typeof f === "string") : [],
    ctaLabel: p.cta_label,
    // Only our own pages, https links or email: never a script URL from the database.
    ctaHref: /^(\/(?!\/)|https:\/\/|mailto:)/.test(p.cta_href) ? p.cta_href : "/signup",
    highlighted: p.highlighted,
  }));
}

/** "$9", "$19.50", "Free", or "Custom" when there's no published price. */
export function formatPrice(plan: Pick<PricingPlan, "priceCents" | "currency">) {
  if (plan.priceCents === null) return "Custom";
  if (plan.priceCents === 0) return "Free";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: plan.currency,
    minimumFractionDigits: plan.priceCents % 100 === 0 ? 0 : 2,
  }).format(plan.priceCents / 100);
}
