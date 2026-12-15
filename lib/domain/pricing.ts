/**
 * Looso pricing (ETB). The single source of truth for every price on the site: the pricing page,
 * payment forms, admin confirmation and the assistant all read from here.
 * Amounts are in santim (minor units): 200_00 = 200 ETB.
 *
 * The worker membership amount itself is read from Platform settings (registrationFeeMinor) so an
 * admin can adjust it; WORKER_MEMBERSHIP below is the published default. The advertisement launch
 * offer's end date is also a Platform setting (adLaunchOfferEndsOn).
 */

export const CURRENCY = "ETB";
export const INTRODUCTORY_NOTE = "Advertisement launch prices apply only during the first six months of the launch campaign; other prices may be revised later.";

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
export const VERIFICATION_RULES = [
  "Verification requires payment and administrative review.",
  "Payment alone does not guarantee a verified badge.",
  "Selected launch partners may receive free verification.",
] as const;

// ── 3. Job posting subscription ──────────────────────────────────────────────
export const SUBSCRIPTION: Record<CompanySizeKey, { MONTHLY: number; YEARLY: number; maxVacancies: number }> = {
  SMALL: { MONTHLY: 200_00, YEARLY: 2_000_00, maxVacancies: 5 },
  LARGE: { MONTHLY: 500_00, YEARLY: 5_000_00, maxVacancies: 20 },
};
export const SUBSCRIPTION_MONTHS = { MONTHLY: 1, YEARLY: 12 } as const;
export const SUBSCRIPTION_BENEFITS = ["Unlimited standard job postings within your active-vacancy limit", "Company profile management", "Applicant management", "Access to recruitment statistics"] as const;
/** A standard job posting stays live this many days from publishing; the employer can renew it. */
export const STANDARD_POST_DAYS = 30;
/** One job post without a subscription. */
export const SINGLE_JOB_POST = { amount: 100_00, days: 30 } as const;
export const JOB_POSTING_RULES = [
  `Standard job postings are valid for ${STANDARD_POST_DAYS} days.`,
  "Active-vacancy limits apply: 5 for 1–99 employees, 20 for 100+.",
  "When a subscription ends, new standard vacancies can't be published unless you buy an individual posting.",
  "Yearly subscriptions save money compared with paying monthly.",
] as const;

// ── 4. Website advertisement packages ───────────────────────────────────────
export const AD_PACKAGE_KEYS = ["SILVER", "GOLD", "PLATINUM", "DIAMOND"] as const;
export type AdPackageKey = (typeof AD_PACKAGE_KEYS)[number];
type Slot = "HOME" | "JOBS" | "SERVICES" | "WORKER_PROFILE";
export interface AdPackage {
  label: string;
  days: number;
  /** Official price. */
  amount: number;
  /** Introductory price during the launch campaign. */
  launchAmount: number;
  /** One line for small cards. */
  benefit: string;
  /** The full list of what the package includes. */
  features: readonly string[];
  slots: Slot[];
  socialPosts: number;
}
export const AD_PACKAGES: Record<AdPackageKey, AdPackage> = {
  SILVER: {
    label: "Silver",
    days: 15,
    amount: 2_500_00,
    launchAmount: 1_250_00,
    benefit: "Featured category placement",
    features: ["Featured category placement", "Business name, description and contact information", "One advertisement creative"],
    slots: ["JOBS", "SERVICES"],
    socialPosts: 0,
  },
  GOLD: {
    label: "Gold",
    days: 30,
    amount: 5_000_00,
    launchAmount: 2_500_00,
    benefit: "Homepage rotation and one social media post",
    features: ["All Silver benefits", "Homepage rotating advertisement placement", "One social media promotional post"],
    slots: ["HOME", "JOBS", "SERVICES"],
    socialPosts: 1,
  },
  PLATINUM: {
    label: "Platinum",
    days: 30,
    amount: 10_000_00,
    launchAmount: 5_000_00,
    benefit: "Premium homepage banner and up to three social media posts",
    features: ["All Gold benefits", "Premium homepage banner rotation", "Up to three social media promotional posts", "Priority advertisement placement", "Basic performance report"],
    slots: ["HOME", "JOBS", "SERVICES"],
    socialPosts: 3,
  },
  DIAMOND: {
    label: "Diamond",
    days: 30,
    amount: 20_000_00,
    launchAmount: 10_000_00,
    benefit: "Premium campaign placement, category sponsorship and up to four social media posts",
    features: [
      "All Platinum benefits",
      "Premium campaign placement",
      "Sponsorship of one selected category, subject to availability",
      "Up to four social media promotional posts",
      "Detailed advertisement performance report",
      "Premium visibility across selected advertising locations",
    ],
    slots: ["HOME", "JOBS", "SERVICES", "WORKER_PROFILE"],
    socialPosts: 4,
  },
};
export const LAUNCH_OFFER_MONTHS = 6;

/** The launch offer runs through the end of `endsOn` (a "YYYY-MM-DD" date, Ethiopian time); empty = off. */
export function launchOfferActive(endsOn: string | null | undefined, now: Date = new Date()): boolean {
  if (!endsOn || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) return false;
  return now.getTime() <= new Date(`${endsOn}T23:59:59+03:00`).getTime();
}

/** What an ad package costs today. */
export function adPrice(key: AdPackageKey, launchEndsOn: string | null | undefined, now: Date = new Date()): number {
  const p = AD_PACKAGES[key];
  return launchOfferActive(launchEndsOn, now) ? p.launchAmount : p.amount;
}

// ── 5. Featured job promotion ────────────────────────────────────────────────
export const JOB_PROMOTION_KEYS = ["FEATURED", "URGENT"] as const;
export type JobPromotionKey = (typeof JOB_PROMOTION_KEYS)[number];
export const JOB_PROMOTIONS: Record<JobPromotionKey, { label: string; days: number; amount: number; benefit: string; features: readonly string[] }> = {
  FEATURED: {
    label: "Featured Job",
    days: 7,
    amount: 200_00,
    benefit: "Higher ranking in job search results and a Featured label.",
    features: ["Higher ranking in job search results", "Featured job label", "Priority placement in the relevant job category", "Promotion lasts 7 days"],
  },
  URGENT: {
    label: "Urgent Hiring",
    days: 15,
    amount: 400_00,
    benefit: "Premium visibility, higher priority placement and an Urgent Hiring label.",
    features: ["Premium visibility", "Higher priority placement in relevant search results", "Urgent hiring label", "Promotion lasts 15 days"],
  },
};
/** Labels for promotions sold under earlier price lists, so jobs that still carry them read correctly. */
const RETIRED_PROMOTION_LABEL: Record<string, string> = { PREMIUM: "Premium Job" };
export const promotionLabel = (key: string | null | undefined) =>
  key && key in JOB_PROMOTIONS ? JOB_PROMOTIONS[key as JobPromotionKey].label : key && key in RETIRED_PROMOTION_LABEL ? RETIRED_PROMOTION_LABEL[key]! : "Featured";

// ── 6. Other paid services ───────────────────────────────────────────────────
export const PREMIUM_PROFILE = { MONTHLY: 150_00, YEARLY: 1_500_00 } as const;
export const PREMIUM_PROFILE_FEATURES = ["Enhanced business profile", "Additional business information and branding", "Premium profile visibility", "Improved presentation of products and services"] as const;
export const FEATURED_PROVIDER = { amount: 100_00, days: 7 } as const;
export const FEATURED_PROVIDER_FEATURES = ["Higher visibility in relevant service categories", "Featured service provider label", "Priority placement"] as const;
export const FEATURED_LISTING = { amount: 150_00, days: 15 } as const;
export const FEATURED_LISTING_FEATURES = ["Featured business placement", "Increased visibility in relevant business categories", "Featured business label"] as const;
export const BULK_HIRING_FEATURES = [
  "Custom quotation",
  "For organizations hiring several employees",
  "Price depends on recruitment volume, service requirements and agreed deliverables",
  "Looso administrators prepare the quotation and agreement",
] as const;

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
