import "server-only";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { notify, notifyStaff } from "@/lib/notifications";
import type { SessionUser } from "@/lib/auth/session";
import { userCan } from "@/lib/domain/permissions";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/domain/payment-methods";
import { JOB_PLANS, JOB_PLAN_CURRENCY, planWindow, type JobPlanPeriodKey } from "@/lib/domain/job-plans";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { getEmployerCompany } from "./jobs";

/** The employer's company, its visibility and its plan history (newest first). */
export async function employerPlanState(userId: string) {
  const company = await getEmployerCompany(userId);
  if (!company) return null;
  const plans = await db.jobPostingPlan.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 12 });
  const now = new Date();
  return {
    company,
    plans,
    pending: plans.find((p) => p.status === "UNDER_REVIEW") ?? null,
    activeUntil: company.isDemo ? null : company.jobsVisibleUntil && company.jobsVisibleUntil > now ? company.jobsVisibleUntil : null,
  };
}

/** Employer: "We paid" for a monthly or yearly plan. An admin confirms it before jobs are shown. */
export async function requestJobPlan(
  user: SessionUser,
  input: { period: JobPlanPeriodKey; method: PaymentMethod; payerReference?: string; note?: string },
) {
  const company = await getEmployerCompany(user.id);
  if (!company) throw new AppError("Create your company profile first.");
  if (company.status !== "APPROVED") throw new AppError("Your company must be verified by Looso before you can buy a job posting plan.");
  const waiting = await db.jobPostingPlan.count({ where: { companyId: company.id, status: "UNDER_REVIEW" } });
  if (waiting) throw conflict("You already have a payment waiting for confirmation.");
  const plan = JOB_PLANS[input.period];
  const created = await db.jobPostingPlan.create({
    data: {
      companyId: company.id,
      requestedById: user.id,
      period: input.period,
      amountMinor: plan.amountMinor,
      currency: JOB_PLAN_CURRENCY,
      method: input.method,
      payerReference: input.payerReference || null,
      note: input.note || null,
    },
  });
  await audit({ actorId: user.id, action: "job_plan.request", entityType: "JobPostingPlan", entityId: created.id, metadata: { companyId: company.id, period: input.period } });
  await notifyStaff("payments.review", {
    type: "PAYMENT",
    title: `${company.name} paid for job posting`,
    body: `${plan.label} plan, ${formatMoney(plan.amountMinor, JOB_PLAN_CURRENCY)} by ${PAYMENT_METHOD_LABELS[input.method]}. Please confirm.`,
    link: "/admin/job-plans",
  });
  return created;
}

async function activate(actor: SessionUser, planId: string, input: { method?: PaymentMethod; note?: string }) {
  const plan = await db.jobPostingPlan.findUnique({ where: { id: planId }, include: { company: true } });
  if (!plan) throw notFound("Plan not found.");
  if (plan.status !== "UNDER_REVIEW") throw conflict("This payment has already been handled.");
  const { startsAt, endsAt } = planWindow(plan.period, plan.company.jobsVisibleUntil);
  const now = new Date();
  const receiptNumber = `LOOSO-J-${now.getFullYear()}-${plan.id.toUpperCase()}`;
  // Claim the plan first, so two admins pressing "Confirm" at once cannot both extend it.
  const claimed = await db.jobPostingPlan.updateMany({
    where: { id: plan.id, status: "UNDER_REVIEW" },
    data: { status: "ACTIVE", startsAt, endsAt, receiptNumber, method: input.method ?? plan.method, reviewedById: actor.id, reviewedAt: now, reviewNote: input.note || null },
  });
  if (!claimed.count) throw conflict("This payment has already been handled.");
  await db.company.update({ where: { id: plan.companyId }, data: { jobsVisibleUntil: endsAt } });
  await audit({ actorId: actor.id, action: "job_plan.approve", entityType: "JobPostingPlan", entityId: plan.id, metadata: { companyId: plan.companyId, period: plan.period, endsAt: endsAt.toISOString() } });
  await notify({
    userId: plan.company.ownerId,
    type: "PAYMENT",
    title: "Job posting plan approved",
    body: `Your ${JOB_PLANS[plan.period].label.toLowerCase()} plan is active until ${formatDate(endsAt)}. Your published jobs are now visible to workers. Receipt ${receiptNumber}.`,
    link: "/employer/plan",
  });
  return { receiptNumber, endsAt };
}

/** Admin: the money was received, so start the plan and show the company's jobs. */
export async function approveJobPlan(actor: SessionUser, planId: string, input: { method?: PaymentMethod; note?: string } = {}) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to confirm payments.");
  return activate(actor, planId, input);
}

/** Admin: cash handed over in person (the employer never pressed "We paid"). */
export async function recordJobPlanPayment(actor: SessionUser, companyId: string, input: { period: JobPlanPeriodKey; method: PaymentMethod; note?: string }) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to confirm payments.");
  const company = await db.company.findUnique({ where: { id: companyId } });
  if (!company) throw notFound("Company not found.");
  if (company.status !== "APPROVED") throw new AppError("Only verified companies can have a job posting plan.");
  if (company.ownerId === actor.id) throw forbidden("You cannot confirm a payment for your own company.");
  const waiting = await db.jobPostingPlan.findFirst({ where: { companyId, status: "UNDER_REVIEW" } });
  // If they already reported a payment, confirm that one instead of creating a duplicate.
  const plan =
    waiting ??
    (await db.jobPostingPlan.create({
      data: { companyId, period: input.period, amountMinor: JOB_PLANS[input.period].amountMinor, currency: JOB_PLAN_CURRENCY, method: input.method, note: "Recorded by a Looso admin" },
    }));
  if (waiting && waiting.period !== input.period) {
    await db.jobPostingPlan.update({ where: { id: waiting.id }, data: { period: input.period, amountMinor: JOB_PLANS[input.period].amountMinor } });
  }
  return activate(actor, plan.id, { method: input.method, note: input.note });
}

/** Admin: the payment could not be found. The employer sees the reason and can try again. */
export async function rejectJobPlan(actor: SessionUser, planId: string, reason: string) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to review payments.");
  if (reason.trim().length < 3) throw new AppError("Write a short reason so the company knows why.");
  const plan = await db.jobPostingPlan.findUnique({ where: { id: planId }, include: { company: { select: { ownerId: true } } } });
  if (!plan) throw notFound("Plan not found.");
  const res = await db.jobPostingPlan.updateMany({
    where: { id: planId, status: "UNDER_REVIEW" },
    data: { status: "REJECTED", reviewedById: actor.id, reviewedAt: new Date(), reviewNote: reason.trim() },
  });
  if (!res.count) throw conflict("This payment has already been handled.");
  await audit({ actorId: actor.id, action: "job_plan.reject", entityType: "JobPostingPlan", entityId: planId, metadata: { companyId: plan.companyId } });
  await notify({ userId: plan.company.ownerId, type: "PAYMENT", title: "Job posting payment not confirmed", body: reason.trim(), link: "/employer/plan" });
}
