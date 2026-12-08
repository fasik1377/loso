import "server-only";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { notify, notifyStaff } from "@/lib/notifications";
import type { SessionUser } from "@/lib/auth/session";
import { userCan } from "@/lib/domain/permissions";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/domain/payment-methods";
import { JOB_PLAN_CURRENCY, PERIOD_LABEL, planWindow, subscriptionPrice, type JobPlanPeriodKey } from "@/lib/domain/job-plans";
import {
  FEATURED_LISTING,
  FEATURED_PROVIDER,
  JOB_PROMOTIONS,
  promotionLabel,
  PREMIUM_PROFILE,
  RETIRED_SERVICES,
  SINGLE_JOB_POST,
  addDays,
  birr,
  extendFrom,
  type JobPromotionKey,
} from "@/lib/domain/pricing";
import { addMonths } from "@/lib/domain/job-plans";
import { formatDate } from "@/lib/format";
import type { PaidServiceKind } from "@/lib/generated/prisma";
import { getEmployerCompany } from "./jobs";

/**
 * Paid services: everything a company or worker can buy besides the one-time membership /
 * verification fee. Paid in cash or by transfer; the buyer presses "I have paid" and an admin
 * confirms it, which starts the service. Prices come from lib/domain/pricing.ts.
 */
export const PAID_SERVICE_LABEL: Record<PaidServiceKind, string> = {
  JOB_PLAN: "Job posting subscription",
  SINGLE_JOB_POST: "Single job post (30 days)",
  JOB_PROMOTION: "Featured job promotion",
  PREMIUM_PROFILE: "Premium business profile",
  FEATURED_LISTING: "Featured business listing (15 days)",
  FEATURED_PROVIDER: "Featured service provider (7 days)",
};

/** "Job posting subscription · Monthly", "Featured job promotion · Urgent Hiring · Cashier" … */
export function describePaidService(p: { kind: PaidServiceKind; period: string | null; packageKey: string | null }, jobTitle?: string | null): string {
  const parts: string[] = [PAID_SERVICE_LABEL[p.kind]];
  if (p.period && (p.kind === "JOB_PLAN" || p.kind === "PREMIUM_PROFILE")) parts.push(PERIOD_LABEL[p.period as JobPlanPeriodKey]);
  if (p.kind === "JOB_PROMOTION" && p.packageKey) parts.push(promotionLabel(p.packageKey));
  if (jobTitle) parts.push(`“${jobTitle}”`);
  return parts.join(" · ");
}

/** The employer's company and everything it has bought (newest first). */
export async function employerPlanState(userId: string) {
  const company = await getEmployerCompany(userId);
  if (!company) return null;
  const [plans, jobs] = await Promise.all([
    db.paidService.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.job.findMany({
      where: { companyId: company.id, status: { in: ["PUBLISHED", "DRAFT", "PAUSED", "PENDING_REVIEW"] } },
      select: { id: true, title: true, status: true, paidUntil: true, featuredUntil: true, promotion: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
  ]);
  const now = new Date();
  return {
    company,
    plans,
    jobs,
    pending: plans.filter((p) => p.status === "UNDER_REVIEW"),
    activeUntil: company.isDemo ? null : company.jobsVisibleUntil && company.jobsVisibleUntil > now ? company.jobsVisibleUntil : null,
  };
}

export interface PaidServiceRequest {
  kind: PaidServiceKind;
  period?: JobPlanPeriodKey;
  packageKey?: string;
  jobId?: string;
  method: PaymentMethod;
  payerReference?: string;
  note?: string;
}

/** Works out what is being bought, for whom, and the price (never trusted from the browser). */
async function priceRequest(user: SessionUser, r: PaidServiceRequest) {
  if ((RETIRED_SERVICES as readonly string[]).includes(r.kind)) throw new AppError("This service is no longer offered. See the Pricing page for current options.");
  if (r.kind === "FEATURED_PROVIDER") {
    if (!user.roles.includes("WORKER")) throw forbidden("Only workers can be featured as service providers.");
    return { companyId: null, jobId: null, userId: user.id, amountMinor: FEATURED_PROVIDER.amount, period: null, packageKey: null, ownerId: user.id, title: null };
  }
  const company = await getEmployerCompany(user.id);
  if (!company) throw new AppError("Create your company profile first.");
  if (company.status !== "APPROVED") throw new AppError("Your company must be verified by Looso before you can buy this.");
  const base = { companyId: company.id, userId: null, ownerId: company.ownerId };
  const needJob = async () => {
    if (!r.jobId) throw new AppError("Choose a job.");
    const job = await db.job.findFirst({ where: { id: r.jobId, companyId: company.id }, select: { id: true, title: true, status: true } });
    if (!job) throw notFound("Job not found.");
    if (["CLOSED", "REJECTED", "REMOVED"].includes(job.status)) throw new AppError("This job is closed. Choose an open job.");
    return job;
  };
  switch (r.kind) {
    case "JOB_PLAN": {
      if (!r.period) throw new AppError("Choose monthly or yearly.");
      return { ...base, jobId: null, amountMinor: subscriptionPrice(company.sizeBand, r.period), period: r.period, packageKey: company.sizeBand ?? "SMALL", title: null };
    }
    case "SINGLE_JOB_POST": {
      const job = await needJob();
      return { ...base, jobId: job.id, amountMinor: SINGLE_JOB_POST.amount, period: null, packageKey: null, title: job.title };
    }
    case "JOB_PROMOTION": {
      const job = await needJob();
      if (!r.packageKey || !(r.packageKey in JOB_PROMOTIONS)) throw new AppError("Choose a promotion package.");
      return { ...base, jobId: job.id, amountMinor: JOB_PROMOTIONS[r.packageKey as JobPromotionKey].amount, period: null, packageKey: r.packageKey, title: job.title };
    }
    case "PREMIUM_PROFILE": {
      if (!r.period) throw new AppError("Choose monthly or yearly.");
      return { ...base, jobId: null, amountMinor: PREMIUM_PROFILE[r.period], period: r.period, packageKey: null, title: null };
    }
    case "FEATURED_LISTING":
      return { ...base, jobId: null, amountMinor: FEATURED_LISTING.amount, period: null, packageKey: null, title: null };
  }
}

/** Buyer: "I have paid". An admin confirms it before the service starts. */
export async function requestPaidService(user: SessionUser, r: PaidServiceRequest) {
  const priced = await priceRequest(user, r);
  const waiting = await db.paidService.count({
    where: { status: "UNDER_REVIEW", kind: r.kind, ...(priced.jobId ? { jobId: priced.jobId } : priced.companyId ? { companyId: priced.companyId } : { userId: priced.userId }) },
  });
  if (waiting) throw conflict("You already have a payment for this waiting for confirmation.");
  const created = await db.paidService.create({
    data: {
      kind: r.kind,
      packageKey: priced.packageKey,
      period: priced.period,
      companyId: priced.companyId,
      jobId: priced.jobId,
      userId: priced.userId,
      requestedById: user.id,
      amountMinor: priced.amountMinor,
      currency: JOB_PLAN_CURRENCY,
      method: r.method,
      payerReference: r.payerReference || null,
      note: r.note || null,
    },
  });
  await audit({ actorId: user.id, action: "paid_service.request", entityType: "PaidService", entityId: created.id, metadata: { kind: r.kind, amountMinor: priced.amountMinor } });
  await notifyStaff("payments.review", {
    type: "PAYMENT",
    title: `New payment to confirm: ${PAID_SERVICE_LABEL[r.kind]}`,
    body: `${birr(priced.amountMinor)} by ${PAYMENT_METHOD_LABELS[r.method]}. ${describePaidService(created, priced.title)}`,
    link: "/admin/job-plans",
  });
  return created;
}

/** Starts the service: sets the dates on the company, job or worker. */
async function activate(actor: SessionUser, planId: string, input: { method?: PaymentMethod; note?: string }) {
  const plan = await db.paidService.findUnique({ where: { id: planId }, include: { company: true } });
  if (!plan) throw notFound("Payment not found.");
  if (plan.status !== "UNDER_REVIEW") throw conflict("This payment has already been handled.");
  const now = new Date();
  let startsAt = now;
  let endsAt = now;
  let notifyUserId: string | null = plan.company?.ownerId ?? plan.userId;
  let what = "";

  switch (plan.kind) {
    case "JOB_PLAN": {
      if (!plan.company || !plan.period) throw conflict("This subscription has no company or period.");
      ({ startsAt, endsAt } = planWindow(plan.period as JobPlanPeriodKey, plan.company.jobsVisibleUntil, now));
      what = `Your ${PERIOD_LABEL[plan.period as JobPlanPeriodKey].toLowerCase()} job posting subscription is active until ${formatDate(endsAt)}. Your published jobs are now visible to workers.`;
      break;
    }
    case "PREMIUM_PROFILE": {
      if (!plan.company || !plan.period) throw conflict("This premium profile has no company or period.");
      startsAt = extendFrom(plan.company.premiumUntil, now);
      endsAt = addMonths(startsAt, plan.period === "YEARLY" ? 12 : 1);
      what = `Your premium business profile is active until ${formatDate(endsAt)}.`;
      break;
    }
    case "FEATURED_LISTING": {
      if (!plan.company) throw conflict("This listing has no company.");
      startsAt = extendFrom(plan.company.featuredUntil, now);
      endsAt = addDays(startsAt, FEATURED_LISTING.days);
      what = `Your company is a featured business listing until ${formatDate(endsAt)}.`;
      break;
    }
    case "SINGLE_JOB_POST":
    case "JOB_PROMOTION": {
      const job = plan.jobId ? await db.job.findUnique({ where: { id: plan.jobId }, select: { id: true, title: true, paidUntil: true, featuredUntil: true } }) : null;
      if (!job) throw conflict("The job for this payment no longer exists.");
      if (plan.kind === "SINGLE_JOB_POST") {
        startsAt = extendFrom(job.paidUntil, now);
        endsAt = addDays(startsAt, SINGLE_JOB_POST.days);
        what = `“${job.title}” is visible to workers until ${formatDate(endsAt)}.`;
      } else {
        // A "Premium Job" bought before it was retired still gets the 15 days it was sold with.
        const pkg = plan.packageKey === "PREMIUM" ? { label: promotionLabel("PREMIUM"), days: 15 } : JOB_PROMOTIONS[(plan.packageKey ?? "FEATURED") as JobPromotionKey] ?? JOB_PROMOTIONS.FEATURED;
        startsAt = extendFrom(job.featuredUntil, now);
        endsAt = addDays(startsAt, pkg.days);
        what = `“${job.title}” is promoted as ${pkg.label} until ${formatDate(endsAt)}.`;
      }
      break;
    }
    case "FEATURED_PROVIDER": {
      const wp = plan.userId ? await db.workerProfile.findUnique({ where: { userId: plan.userId }, select: { featuredUntil: true } }) : null;
      if (!wp) throw conflict("This worker profile no longer exists.");
      startsAt = extendFrom(wp.featuredUntil, now);
      endsAt = addDays(startsAt, FEATURED_PROVIDER.days);
      notifyUserId = plan.userId;
      what = `You are a featured service provider until ${formatDate(endsAt)}: customers see you first.`;
      break;
    }
  }

  const receiptNumber = `LOOSO-P-${now.getFullYear()}-${plan.id.toUpperCase()}`;
  // Claim the payment first, so two admins confirming at once cannot both extend it.
  const claimed = await db.paidService.updateMany({
    where: { id: plan.id, status: "UNDER_REVIEW" },
    data: { status: "ACTIVE", startsAt, endsAt, receiptNumber, method: input.method ?? plan.method, reviewedById: actor.id, reviewedAt: now, reviewNote: input.note || null },
  });
  if (!claimed.count) throw conflict("This payment has already been handled.");

  if (plan.kind === "JOB_PLAN") await db.company.update({ where: { id: plan.companyId! }, data: { jobsVisibleUntil: endsAt } });
  if (plan.kind === "PREMIUM_PROFILE") await db.company.update({ where: { id: plan.companyId! }, data: { premiumUntil: endsAt } });
  if (plan.kind === "FEATURED_LISTING") await db.company.update({ where: { id: plan.companyId! }, data: { featuredUntil: endsAt } });
  if (plan.kind === "SINGLE_JOB_POST") await db.job.update({ where: { id: plan.jobId! }, data: { paidUntil: endsAt } });
  if (plan.kind === "JOB_PROMOTION") await db.job.update({ where: { id: plan.jobId! }, data: { isFeatured: true, featuredUntil: endsAt, promotion: plan.packageKey ?? "FEATURED" } });
  if (plan.kind === "FEATURED_PROVIDER") await db.workerProfile.update({ where: { userId: plan.userId! }, data: { featuredUntil: endsAt } });

  await audit({ actorId: actor.id, action: "paid_service.approve", entityType: "PaidService", entityId: plan.id, metadata: { kind: plan.kind, endsAt: endsAt.toISOString() } });
  if (notifyUserId) {
    await notify({ userId: notifyUserId, type: "PAYMENT", title: `Payment confirmed: ${PAID_SERVICE_LABEL[plan.kind]}`, body: `${what} Receipt ${receiptNumber}.`, link: plan.kind === "FEATURED_PROVIDER" ? "/dashboard" : "/employer/plan" });
  }
  return { receiptNumber, endsAt };
}

/** Admin: the money was received, so start the service. */
export async function approveJobPlan(actor: SessionUser, planId: string, input: { method?: PaymentMethod; note?: string } = {}) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to confirm payments.");
  return activate(actor, planId, input);
}

/** Admin: a company paid its subscription in cash at the office (it never pressed "I have paid"). */
export async function recordJobPlanPayment(actor: SessionUser, companyId: string, input: { period: JobPlanPeriodKey; method: PaymentMethod; note?: string }) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to confirm payments.");
  const company = await db.company.findUnique({ where: { id: companyId } });
  if (!company) throw notFound("Company not found.");
  if (company.status !== "APPROVED") throw new AppError("Only verified companies can have a job posting subscription.");
  if (company.ownerId === actor.id) throw forbidden("You cannot confirm a payment for your own company.");
  const amount = subscriptionPrice(company.sizeBand, input.period);
  const waiting = await db.paidService.findFirst({ where: { companyId, kind: "JOB_PLAN", status: "UNDER_REVIEW" } });
  const plan = waiting
    ? await db.paidService.update({ where: { id: waiting.id }, data: { period: input.period, amountMinor: amount } })
    : await db.paidService.create({
        data: { kind: "JOB_PLAN", companyId, period: input.period, packageKey: company.sizeBand ?? "SMALL", amountMinor: amount, currency: JOB_PLAN_CURRENCY, method: input.method, note: "Recorded by a Looso admin" },
      });
  return activate(actor, plan.id, { method: input.method, note: input.note });
}

/** Admin: the payment could not be found. The buyer sees the reason and can try again. */
export async function rejectJobPlan(actor: SessionUser, planId: string, reason: string) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to review payments.");
  if (reason.trim().length < 3) throw new AppError("Write a short reason so they know why.");
  const plan = await db.paidService.findUnique({ where: { id: planId }, include: { company: { select: { ownerId: true } } } });
  if (!plan) throw notFound("Payment not found.");
  const res = await db.paidService.updateMany({
    where: { id: planId, status: "UNDER_REVIEW" },
    data: { status: "REJECTED", reviewedById: actor.id, reviewedAt: new Date(), reviewNote: reason.trim() },
  });
  if (!res.count) throw conflict("This payment has already been handled.");
  await audit({ actorId: actor.id, action: "paid_service.reject", entityType: "PaidService", entityId: planId, metadata: { kind: plan.kind } });
  const to = plan.company?.ownerId ?? plan.userId;
  if (to) await notify({ userId: to, type: "PAYMENT", title: `Payment not confirmed: ${PAID_SERVICE_LABEL[plan.kind]}`, body: reason.trim(), link: plan.kind === "FEATURED_PROVIDER" ? "/dashboard" : "/employer/plan" });
}

/** Old name kept for callers: a company job posting subscription. */
export async function requestJobPlan(user: SessionUser, input: { period: JobPlanPeriodKey; method: PaymentMethod; payerReference?: string; note?: string }) {
  return requestPaidService(user, { kind: "JOB_PLAN", ...input });
}
