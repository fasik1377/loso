"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { assertActive, assertPermission } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/rate-limit";
import { PAYMENT_METHODS } from "@/lib/domain/payment-methods";
import { JOB_PLAN_PERIODS } from "@/lib/domain/job-plans";
import { formatDate } from "@/lib/format";
import { approveJobPlan, recordJobPlanPayment, rejectJobPlan, requestPaidService } from "@/lib/services/job-plans";
import { safeAction } from "./safe";

// Services on sale (premium profiles and featured listings/providers are no longer offered).
const KINDS = ["JOB_PLAN", "SINGLE_JOB_POST", "JOB_PROMOTION"] as const;
const period = (form: FormData) => z.enum(JOB_PLAN_PERIODS, { message: "Choose monthly or yearly" }).parse(form.get("period"));
const method = (form: FormData) => z.enum(PAYMENT_METHODS, { message: "Choose how you paid" }).parse(form.get("method"));
const text = (form: FormData, name: string, max: number) => String(form.get(name) ?? "").trim().slice(0, max) || undefined;
const id = (form: FormData) => z.string().min(1).max(40).parse(form.get("id"));

function refresh() {
  revalidatePath("/employer/plan");
  revalidatePath("/employer/jobs");
  revalidatePath("/employer/dashboard");
  revalidatePath("/dashboard");
  revalidatePath("/admin/job-plans");
  revalidatePath("/jobs");
  revalidatePath("/services");
  revalidatePath("/");
}

/** Company or worker: "I have paid" for a subscription, single job post, promotion or featured listing. */
export async function requestPaidServiceAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertActive();
    await rateLimit(`paidservice:${user.id}`, 10, 60 * 60);
    const kind = z.enum(KINDS, { message: "Choose what you are paying for" }).parse(form.get("kind"));
    await requestPaidService(user, {
      kind,
      period: kind === "JOB_PLAN" ? period(form) : undefined,
      packageKey: text(form, "packageKey", 20),
      jobId: text(form, "jobId", 40),
      method: method(form),
      payerReference: text(form, "reference", 100),
      note: text(form, "note", 500),
    });
    refresh();
    return { ok: true, message: "Thank you! A Looso admin will confirm your payment, then it starts right away. We'll notify you." };
  });
}

/** Old name kept for the job posting subscription form. */
export const requestJobPlanAction = requestPaidServiceAction;

/** Admin: confirm a payment the buyer reported. */
export async function approveJobPlanAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("payments.review");
    const raw = String(form.get("method") ?? "");
    const r = await approveJobPlan(actor, id(form), { method: raw ? method(form) : undefined, note: text(form, "note", 500) });
    refresh();
    return { ok: true, message: `Confirmed. It runs until ${formatDate(r.endsAt)}. Receipt ${r.receiptNumber}.` };
  });
}

/** Admin: a company paid its subscription in cash at the office. */
export async function recordJobPlanAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("payments.review");
    const r = await recordJobPlanPayment(actor, id(form), { period: period(form), method: method(form), note: text(form, "note", 500) });
    refresh();
    return { ok: true, message: `Payment recorded. Their jobs are visible until ${formatDate(r.endsAt)}. Receipt ${r.receiptNumber}.` };
  });
}

export async function rejectJobPlanAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("payments.review");
    const reason = text(form, "reason", 1000) ?? "";
    if (reason.length < 3) throw new AppError("Write a short reason so they know why.");
    await rejectJobPlan(actor, id(form), reason);
    refresh();
    return { ok: true, message: "Payment not confirmed. They were told why." };
  });
}
