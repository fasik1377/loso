/**
 * Job posting for companies: a job is shown to workers while the company has an active
 * subscription (monthly or yearly, priced by company size), or while that one job has a paid
 * single post (100 ETB / 30 days). Prices and limits live in lib/domain/pricing.ts.
 */
import { STANDARD_POST_DAYS, SUBSCRIPTION, SUBSCRIPTION_MONTHS, addDays, sizeOf } from "./pricing";

export const JOB_PLAN_PERIODS = ["MONTHLY", "YEARLY"] as const;
export type JobPlanPeriodKey = (typeof JOB_PLAN_PERIODS)[number];
export const JOB_PLAN_CURRENCY = "ETB";
export const PERIOD_LABEL: Record<JobPlanPeriodKey, string> = { MONTHLY: "Monthly", YEARLY: "Yearly" };

/** Subscription price for a company of this size. */
export function subscriptionPrice(size: string | null | undefined, period: JobPlanPeriodKey): number {
  return SUBSCRIPTION[sizeOf(size)][period];
}

/** How many vacancies a company of this size may have published at once. */
export function vacancyLimit(size: string | null | undefined): number {
  return SUBSCRIPTION[sizeOf(size)].maxVacancies;
}

/** Adds whole months, clamping to the last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

/** A new period starts now, or when the current one ends (so renewing early never loses days). */
export function planWindow(period: JobPlanPeriodKey, currentUntil: Date | null | undefined, now: Date = new Date()) {
  const startsAt = currentUntil && currentUntil > now ? currentUntil : now;
  return { startsAt, endsAt: addMonths(startsAt, SUBSCRIPTION_MONTHS[period]) };
}

/** Company-wide: an active subscription (demo companies are always shown). */
export function jobsVisible(company: { isDemo: boolean; jobsVisibleUntil: Date | null }, now: Date = new Date()) {
  return company.isDemo || (!!company.jobsVisibleUntil && company.jobsVisibleUntil > now);
}

/** Standard postings published before this moment have run their 30 days. */
export function postingCutoff(now: Date = new Date()): Date {
  return addDays(now, -STANDARD_POST_DAYS);
}

/** When a standard posting stops being shown (it can be renewed). */
export function postingEndsAt(job: { publishedAt?: Date | null }): Date | null {
  return job.publishedAt ? addDays(job.publishedAt, STANDARD_POST_DAYS) : null;
}

/** A standard (subscription) posting is live for 30 days from publishing. */
export function postingLive(job: { publishedAt?: Date | null }, now: Date = new Date()): boolean {
  return !!job.publishedAt && job.publishedAt >= postingCutoff(now);
}

/**
 * One job: shown under the company's subscription while its posting is within 30 days,
 * or on its own paid single post. Demo listings are always shown.
 */
export function jobVisible(job: { paidUntil?: Date | null; publishedAt?: Date | null }, company: { isDemo: boolean; jobsVisibleUntil: Date | null }, now: Date = new Date()) {
  if (company.isDemo) return true;
  if (job.paidUntil && job.paidUntil > now) return true;
  return jobsVisible(company, now) && postingLive(job, now);
}
