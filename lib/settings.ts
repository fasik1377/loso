import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { COMPANY_VERIFICATION, sizeOf } from "@/lib/domain/pricing";

/**
 * Typed platform settings stored in the PlatformSetting table. Defaults apply until an admin
 * changes a value. The registration fee lives here — never hardcode it elsewhere.
 */
/** Looso's official social media profiles (shown in the footer and given to search engines). */
export const SOCIAL_NETWORKS = [
  { key: "facebook", label: "Facebook" },
  { key: "telegram", label: "Telegram" },
  { key: "tiktok", label: "TikTok" },
  { key: "instagram", label: "Instagram" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "youtube", label: "YouTube" },
  { key: "x", label: "X (Twitter)" },
] as const;
export type SocialKey = (typeof SOCIAL_NETWORKS)[number]["key"];
const socialUrl = z.union([z.literal(""), z.string().max(300).url("Enter the full link, starting with https://").refine((u) => u.startsWith("https://"), "Use an https:// link")]);

export const settingsSchema = z.object({
  registrationFeeMinor: z.number().int().min(0).max(100_000_00),
  registrationFeeCurrency: z.string().length(3),
  manualPaymentInstructions: z.string().max(2000),
  requireCompanyApprovalToPublish: z.boolean(),
  requireJobReview: z.boolean(),
  maxActiveServiceRequestsPerCustomer: z.number().int().min(1).max(100),
  supportPhone: z.string().max(30),
  supportEmail: z.string().max(120),
  /** Last day of the advertisement launch offer ("YYYY-MM-DD"); empty = official prices. */
  socialLinks: z.object(Object.fromEntries(SOCIAL_NETWORKS.map((n) => [n.key, socialUrl])) as Record<SocialKey, typeof socialUrl>),
  adLaunchOfferEndsOn: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use a date, or leave it empty"),
  /** Looso's Google Business Profile (Maps) page: listed with the social profiles for search engines. */
  googleBusinessUrl: socialUrl,
  /** Google "write a review" link: shown as "Rate Looso on Google" in the footer and on Support. */
  googleReviewUrl: socialUrl,
});

export type PlatformSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: PlatformSettings = {
  // Placeholder until the operator sets the real fee in /admin/settings.
  registrationFeeMinor: 0,
  registrationFeeCurrency: "ETB",
  manualPaymentInstructions:
    "Payment instructions have not been configured yet. Please wait for an administrator to publish the official payment details before paying.",
  requireCompanyApprovalToPublish: true,
  requireJobReview: false,
  maxActiveServiceRequestsPerCustomer: 10,
  supportPhone: "+251979508156",
  supportEmail: "",
  // The launch campaign's first six months; an admin can move or clear it in Platform settings.
  adLaunchOfferEndsOn: "2027-06-10",
  socialLinks: { facebook: "", telegram: "", tiktok: "", instagram: "", linkedin: "", youtube: "", x: "" },
  googleBusinessUrl: "",
  googleReviewUrl: "",
};

/** The social profile links that are filled in. */
export function socialProfiles(settings: PlatformSettings): { key: SocialKey; label: string; url: string }[] {
  return SOCIAL_NETWORKS.map((n) => ({ key: n.key, label: n.label, url: settings.socialLinks?.[n.key] ?? "" })).filter((n) => n.url);
}

/** Every official Looso profile URL, for Organization "sameAs" (social pages + Google Business Profile). */
export function officialProfileUrls(settings: PlatformSettings): string[] {
  return [...socialProfiles(settings).map((p) => p.url), ...(settings.googleBusinessUrl ? [settings.googleBusinessUrl] : [])];
}

export async function getSettings(): Promise<PlatformSettings> {
  const rows = await db.platformSetting.findMany();
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) if (row.key in DEFAULT_SETTINGS) merged[row.key] = row.value;
  const parsed = settingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

/**
 * The one-time fee for an account: workers pay the lifetime membership (Platform settings, 200 ETB);
 * companies pay the company verification fee by size (300 ETB for 1–99 employees, 500 ETB for 100+).
 * Basic employer registration itself is free.
 */
export function registrationFeeFor(roles: readonly string[], settings: PlatformSettings, companySize?: string | null): number {
  if (roles.includes("EMPLOYER")) return COMPANY_VERIFICATION[sizeOf(companySize)];
  if (roles.includes("WORKER")) return settings.registrationFeeMinor;
  return 0;
}

export async function feeIsConfigured(settings: PlatformSettings): Promise<boolean> {
  return settings.registrationFeeMinor > 0 && !settings.manualPaymentInstructions.startsWith("Payment instructions have not been configured");
}
