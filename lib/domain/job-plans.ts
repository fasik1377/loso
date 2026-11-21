/**
 * Paid job posting for companies: a company's jobs are shown to workers only while it has an
 * approved plan. Paid in cash or by transfer and confirmed by a Looso admin.
 */
export const JOB_PLAN_PERIODS = ["MONTHLY", "YEARLY"] as const;
export type JobPlanPeriodKey = (typeof JOB_PLAN_PERIODS)[number];

export const JOB_PLANS: Record<JobPlanPeriodKey, { label: string; amountMinor: number; months: number; blurb: string }> = {
  MONTHLY: { label: "Monthly", amountMinor: 200_00, months: 1, blurb: "200 birr for 1 month" },
  YEARLY: { label: "Yearly", amountMinor: 1_000_00, months: 12, blurb: "1,000 birr for 12 months (save 1,400 birr)" },
};

export const JOB_PLAN_CURRENCY = "ETB";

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

/** A new plan starts now, or when the current one ends (so renewing early never loses days). */
export function planWindow(period: JobPlanPeriodKey, currentUntil: Date | null | undefined, now: Date = new Date()) {
  const startsAt = currentUntil && currentUntil > now ? currentUntil : now;
  return { startsAt, endsAt: addMonths(startsAt, JOB_PLANS[period].months) };
}

export function jobsVisible(company: { isDemo: boolean; jobsVisibleUntil: Date | null }, now: Date = new Date()) {
  return company.isDemo || (!!company.jobsVisibleUntil && company.jobsVisibleUntil > now);
}
