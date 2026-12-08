/**
 * Looso pricing (introductory prices, ETB). The single source of truth for every price on the
 * site: the pricing page, payment forms, admin confirmation and the assistant all read from here.
 * Amounts are in santim (minor units): 200_00 = 200 ETB.
 *
 * The worker membership amount itself is read from Platform settings (registrationFeeMinor) so an
 * admin can adjust it; WORKER_MEMBERSHIP below is the published default.
 */

export const CURRENCY = "ETB";
export const INTRODUCTORY_NOTE = "These are introductory prices and may be revised later.";

// ── 1. Job seekers & skilled workers ─────────────────────────────────────────
export const WORKER_MEMBERSHIP = 200_00; // one-time, lifetime: never renewed
export const WORKER_FREE = [
  "Profile creation (after membership)",
  "CV upload",
  "Job searching and applications",
  "Registering skills and services",
  "CV improvement service",
] as const;

// ── 2. Employers & companies ─────────────────────────────────────────────────
export const COMPANY_SIZES = ["SMALL", "LARGE"] as const;
export type CompanySizeKey = (typeof COMPANY_SIZES)[number];
export const COMPANY_SIZE_LABEL: Record<CompanySizeKey, string> = { SMALL: "1–99 employees", LARGE: "100+ employees" };
export const sizeOf = (s: string | null | undefined): CompanySizeKey => (s === "LARGE" ? "LARGE" : "SMALL");

/** Basic employer registration is free; company verification is a one-time fee by size. */
export const COMPANY_VERIFICATION: Record<CompanySizeKey, number> = { SMALL: 300_00, LARGE: 500_00 };

// ── 3. Job posting subscription ──────────────────────────────────────────────
export const SUBSCRIPTION: Record<CompanySizeKey, { MONTHLY: number; YEARLY: number; maxVacancies: number }> = {
  SMALL: { MONTHLY: 200_00, YEARLY: 2_000_00, maxVacancies: 5 },
  LARGE: { MONTHLY: 500_00, YEARLY: 5_000_00, maxVacancies: 20 },
};
export const SUBSCRIPTION_MONTHS = { MONTHLY: 1, YEARLY: 12 } as const;
/** One job post without a subscription. */
export const SINGLE_JOB_POST = { amount: 100_00, days: 30 } as const;

// ── 4. Website advertisement packages ───────────────────────────────────────
export const AD_PACKAGE_KEYS = ["SILVER", "GOLD", "PLATINUM", "DIAMOND"] as const;
export type AdPackageKey = (typeof AD_PACKAGE_KEYS)[number];
type Slot = "HOME" | "JOBS" | "SERVICES" | "WORKER_PROFILE";
export const AD_PACKAGES: Record<AdPackageKey, { label: string; days: number; amount: number; benefit: string; slots: Slot[]; socialPosts: number }> = {
  SILVER: { label: "Silver", days: 15, amount: 2_500_00, benefit: "Featured category placement", slots: ["JOBS", "SERVICES"], socialPosts: 0 },
  GOLD: { label: "Gold", days: 30, amount: 5_000_00, benefit: "Homepage rotation and one social media promotion", slots: ["HOME", "JOBS", "SERVICES"], socialPosts: 1 },
  PLATINUM: { label: "Platinum", days: 30, amount: 10_000_00, benefit: "Premium homepage banner and up to three social media promotions", slots: ["HOME", "JOBS", "SERVICES"], socialPosts: 3 },
  DIAMOND: {
    label: "Diamond",
    days: 30,
    amount: 20_000_00,
    benefit: "Premium campaign placement, category sponsorship (subject to availability) and up to four social media promotions",
    slots: ["HOME", "JOBS", "SERVICES", "WORKER_PROFILE"],
    socialPosts: 4,
  },
};

// ── 5. Featured job promotion ────────────────────────────────────────────────
export const JOB_PROMOTION_KEYS = ["FEATURED", "URGENT"] as const;
export type JobPromotionKey = (typeof JOB_PROMOTION_KEYS)[number];
export const JOB_PROMOTIONS: Record<JobPromotionKey, { label: string; days: number; amount: number; benefit: string }> = {
  FEATURED: { label: "Featured Job", days: 7, amount: 1_500_00, benefit: "Higher ranking in job search results and a Featured label." },
  URGENT: { label: "Urgent Hiring", days: 15, amount: 3_000_00, benefit: "Premium visibility, priority placement and an Urgent Hiring label." },
};
/** Labels for promotions sold under earlier price lists, so jobs that still carry them read correctly. */
const RETIRED_PROMOTION_LABEL: Record<string, string> = { PREMIUM: "Premium Job" };
export const promotionLabel = (key: string | null | undefined) =>
  key && key in JOB_PROMOTIONS ? JOB_PROMOTIONS[key as JobPromotionKey].label : key && key in RETIRED_PROMOTION_LABEL ? RETIRED_PROMOTION_LABEL[key]! : "Featured";

// ── Retired services ─────────────────────────────────────────────────────────
// Premium business profile, featured service provider and featured business listing are no longer
// sold (removed from the price list). Kept only so purchases made earlier still run until they end.
export const PREMIUM_PROFILE = { MONTHLY: 150_00, YEARLY: 1_500_00 } as const;
export const FEATURED_PROVIDER = { amount: 100_00, days: 7 } as const;
export const FEATURED_LISTING = { amount: 150_00, days: 15 } as const;
export const RETIRED_SERVICES = ["PREMIUM_PROFILE", "FEATURED_LISTING", "FEATURED_PROVIDER"] as const;

// ── Helpers ──────────────────────────────────────────────────────────────────
export function birr(minor: number): string {
  return `${(minor / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} ETB`;
}

export function addDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

/** A new period starts now, or when the current one ends (renewing early never loses days). */
export function extendFrom(current: Date | null | undefined, now: Date = new Date()): Date {
  return current && current > now ? current : now;
}
