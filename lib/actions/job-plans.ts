"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { assertPermission, assertRole } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/rate-limit";
import { PAYMENT_METHODS } from "@/lib/domain/payment-methods";
import { JOB_PLAN_PERIODS } from "@/lib/domain/job-plans";
import { formatDate } from "@/lib/format";
import { approveJobPlan, recordJobPlanPayment, rejectJobPlan, requestJobPlan } from "@/lib/services/job-plans";
import { safeAction } from "./safe";

const period = (form: FormData) => z.enum(JOB_PLAN_PERIODS, { message: "Choose monthly or yearly" }).parse(form.get("period"));
const method = (form: FormData) => z.enum(PAYMENT_METHODS, { message: "Choose how you paid" }).parse(form.get("method"));
const text = (form: FormData, name: string, max: number) => String(form.get(name) ?? "").trim().slice(0, max) || undefined;
const id = (form: FormData) => z.string().min(1).max(40).parse(form.get("id"));

function refresh() {
  revalidatePath("/employer/plan");
  revalidatePath("/employer/jobs");
  revalidatePath("/employer/dashboard");
  revalidatePath("/admin/job-plans");
  revalidatePath("/jobs");
  revalidatePath("/");
}

/** Employer: "We paid" for a job posting plan. */
export async function requestJobPlanAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertRole("EMPLOYER");
    await rateLimit(`jobplan:${user.id}`, 5, 60 * 60);
    await requestJobPlan(user, { period: period(form), method: method(form), payerReference: text(form, "reference", 100), note: text(form, "note", 500) });
    refresh();
    return { ok: true, message: "Thank you! A Looso admin will confirm your payment. Your jobs become visible to workers as soon as it is approved." };
  });
}

/** Admin: confirm a payment the company reported. */
export async function approveJobPlanAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("payments.review");
    const raw = String(form.get("method") ?? "");
    const r = await approveJobPlan(actor, id(form), { method: raw ? method(form) : undefined, note: text(form, "note", 500) });
    refresh();
    return { ok: true, message: `Approved. Their jobs are visible until ${formatDate(r.endsAt)}. Receipt ${r.receiptNumber}.` };
  });
}

/** Admin: cash handed over in person, without the company pressing "We paid". */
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
    if (reason.length < 3) throw new AppError("Write a short reason so the company knows why.");
    await rejectJobPlan(actor, id(form), reason);
    refresh();
    return { ok: true, message: "Payment not confirmed. The company was told why." };
  });
}
