import { afterEach, describe, expect, it, vi } from "vitest";
import { AD_PACKAGES, AD_PACKAGE_KEYS, JOB_PROMOTIONS, adPrice, launchOfferActive } from "@/lib/domain/pricing";
import { jobVisible, postingLive } from "@/lib/domain/job-plans";
import { PAYMENT_METHODS } from "@/lib/domain/payment-methods";

describe("pricing", () => {
  it("advertisement launch offer is half the official price until the end of its last day", () => {
    for (const k of AD_PACKAGE_KEYS) expect(AD_PACKAGES[k].launchAmount * 2).toBe(AD_PACKAGES[k].amount);
    const ends = "2027-06-10";
    expect(launchOfferActive(ends, new Date("2027-06-10T20:00:00Z"))).toBe(true); // 23:00 in Hawassa
    expect(launchOfferActive(ends, new Date("2027-06-11T00:00:00Z"))).toBe(false);
    expect(launchOfferActive("", new Date())).toBe(false);
    expect(adPrice("SILVER", ends, new Date("2027-01-01"))).toBe(1_250_00);
    expect(adPrice("DIAMOND", ends, new Date("2027-07-01"))).toBe(20_000_00);
  });

  it("job promotions and payment methods follow the price list", () => {
    expect(JOB_PROMOTIONS.FEATURED).toMatchObject({ days: 7, amount: 200_00 });
    expect(JOB_PROMOTIONS.URGENT).toMatchObject({ days: 15, amount: 400_00 });
    expect([...PAYMENT_METHODS]).toEqual(expect.arrayContaining(["telebirr_transfer", "cbe_birr", "bank_transfer", "mpesa"]));
  });
});

describe("standard job postings run 30 days", () => {
  afterEach(() => vi.useRealTimers());
  const now = new Date("2027-01-31T12:00:00Z");
  const company = { isDemo: false, jobsVisibleUntil: new Date("2027-12-31") };
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  it("shows a subscription posting for 30 days, then hides it", () => {
    expect(postingLive({ publishedAt: daysAgo(29) }, now)).toBe(true);
    expect(postingLive({ publishedAt: daysAgo(31) }, now)).toBe(false);
    expect(jobVisible({ publishedAt: daysAgo(10), paidUntil: null }, company, now)).toBe(true);
    expect(jobVisible({ publishedAt: daysAgo(31), paidUntil: null }, company, now)).toBe(false);
  });

  it("a paid single post or a demo company is shown regardless", () => {
    expect(jobVisible({ publishedAt: daysAgo(31), paidUntil: daysAgo(-5) }, { isDemo: false, jobsVisibleUntil: null }, now)).toBe(true);
    expect(jobVisible({ publishedAt: daysAgo(90), paidUntil: null }, { isDemo: true, jobsVisibleUntil: null }, now)).toBe(true);
    expect(jobVisible({ publishedAt: daysAgo(1), paidUntil: null }, { isDemo: false, jobsVisibleUntil: daysAgo(1) }, now)).toBe(false);
  });
});
