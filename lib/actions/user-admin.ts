"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { assertPermission } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/rate-limit";
import { confirmPassword } from "@/lib/services/auth";
import { PAYMENT_METHODS } from "@/lib/domain/payment-methods";
import { formatPhone } from "@/lib/phone";
import {
  adminResetPassword,
  adminSetOffersServices,
  adminSignOutEverywhere,
  adminUnlock,
  adminUpdateDetails,
  approveMember,
  grantSponsoredMembership,
  confirmIdentity,
  deleteUserPermanently,
  recordPaymentReceived,
} from "@/lib/services/user-admin";
import { setAccountStatus } from "@/lib/services/accounts";
import { createMemberByAdmin } from "@/lib/services/member-create";
import type { StaffActionResult } from "./staff";
import { safeAction } from "./safe";

const userId = (form: FormData) => z.string().min(1).max(40).parse(form.get("id"));

function refresh(id: string) {
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${id}`);
  revalidatePath("/admin/payments");
}

/** Cash handed to an admin, or a transfer found on the statement: confirm the fee (and optionally approve the account). */
export async function recordPaymentAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("payments.review");
    const id = userId(form);
    const method = z.enum(PAYMENT_METHODS, { message: "Choose how the money was received" }).parse(form.get("method"));
    const note = String(form.get("note") ?? "").trim().slice(0, 500) || undefined;
    const r = await recordPaymentReceived(actor, id, { method, note, activate: form.get("activate") === "1" });
    refresh(id);
    revalidatePath("/admin/verifications");
    const tail = r.activated ? " The account is now active." : r.activationBlockedReason ? ` Not activated yet: ${r.activationBlockedReason}` : "";
    return { ok: true, message: `Payment confirmed. Receipt ${r.receiptNumber}. The worker was notified.${tail}` };
  });
}

export async function signOutEverywhereAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("users.manage");
    const count = await adminSignOutEverywhere(actor, userId(form));
    return { ok: true, message: count ? `Signed out of ${count} device(s).` : "They were not signed in anywhere." };
  });
}

export async function unlockUserAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("users.manage");
    await adminUnlock(actor, userId(form));
    revalidatePath(`/admin/users/${userId(form)}`);
    return { ok: true, message: "Account unlocked. They can sign in again." };
  });
}

// ─── Sensitive changes: confirmed with the admin's own password ───────────────

async function sensitive(form: FormData, permission: "users.manage" | "users.delete") {
  const actor = await assertPermission(permission);
  await rateLimit(`useradmin:${actor.id}`, 30, 60 * 60);
  await confirmPassword(actor.id, String(form.get("confirmPassword") ?? ""));
  return actor;
}

async function run(fn: () => Promise<StaffActionResult>): Promise<StaffActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Please check the form." };
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function adminResetPasswordAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await sensitive(form, "users.manage");
    const id = userId(form);
    const tempPassword = await adminResetPassword(actor, id);
    return {
      ok: true,
      message: "Password changed. They were signed out everywhere and must choose their own password at next sign-in.",
      credentials: { name: String(form.get("name") ?? ""), phone: formatPhone(String(form.get("phone") ?? "")), username: null, tempPassword },
    };
  });
}

const detailsSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the full name").max(100),
  phone: z.string().trim().min(9, "Enter a phone number").max(20),
  email: z.string().trim().max(200).optional(),
});

export async function adminUpdateDetailsAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await sensitive(form, "users.manage");
    const id = userId(form);
    await adminUpdateDetails(actor, id, detailsSchema.parse({ fullName: form.get("fullName"), phone: form.get("phone"), email: form.get("email") ?? undefined }));
    refresh(id);
    return { ok: true, message: "Details saved. The member was notified." };
  });
}

export async function deleteUserAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  const result = await run(async () => {
    const actor = await sensitive(form, "users.delete");
    const id = userId(form);
    if (String(form.get("typed") ?? "").trim().toUpperCase() !== "DELETE") throw new AppError("Type DELETE to confirm.");
    await deleteUserPermanently(actor, id, String(form.get("reason") ?? ""));
    revalidatePath("/admin/users");
    return { ok: true };
  });
  if (result.ok) redirect("/admin/users?deleted=1");
  return result;
}

/** "Approve" on the New members page: confirm the fee (if needed), the identity check, then activate. */
export async function approveMemberAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await safeAction(async () => {
    const actor = await assertPermission("verifications.review");
    const id = userId(form);
    const raw = String(form.get("method") ?? "");
    const paymentMethod = raw ? z.enum(PAYMENT_METHODS, { message: "Choose how the money was received" }).parse(raw) : undefined;
    const note = String(form.get("note") ?? "").trim().slice(0, 500) || undefined;
    const r = await approveMember(actor, id, { paymentMethod, idCheckedInPerson: form.get("idInPerson") === "1", note });
    refresh(id);
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    revalidatePath("/admin/verifications");
    const parts = [r.paymentConfirmed && "payment confirmed", r.identity === "in_person" && "ID checked in person", r.identity === "documents" && "documents approved"].filter(Boolean);
    return { ok: true, message: `Approved! ${parts.length ? `(${parts.join(", ")}) ` : ""}They can now use Looso and were notified.` };
  });
  // The card leaves the waiting list once approved, so show the result at the top of the page.
  if (result.ok) redirect(`/admin/approvals?approved=${encodeURIComponent(userId(form))}`);
  return result;
}

/** "Deny" on the New members page: rejects the registration with a reason the person can read. */
export async function denyMemberAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await safeAction(async () => {
    const actor = await assertPermission("verifications.review");
    const id = userId(form);
    const reason = String(form.get("note") ?? "").trim().slice(0, 1000);
    if (reason.length < 3) throw new AppError("Write a short reason so the person knows why.");
    await setAccountStatus(actor, id, "reject", reason);
    refresh(id);
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    return { ok: true, message: "Registration denied. The person was notified with your reason." };
  });
  if (result.ok) redirect(`/admin/approvals?denied=${encodeURIComponent(userId(form))}`);
  return result;
}

/** "ID check" step on the New members page: approve uploaded documents or record an in-person check. */
export async function confirmIdentityAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("verifications.review");
    const id = userId(form);
    const how = z.enum(["documents", "in_person"], { message: "Choose how you checked their ID" }).parse(form.get("how"));
    const note = String(form.get("note") ?? "").trim().slice(0, 500) || undefined;
    await confirmIdentity(actor, id, { how, note });
    refresh(id);
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    revalidatePath("/admin/verifications");
    return { ok: true, message: how === "documents" ? "ID documents approved." : "ID check recorded." };
  });
}

/** Admin user page: switch "offers services" on/off so the worker is (not) shown to customers. */
export async function setOffersServicesAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("users.manage");
    const id = userId(form);
    const on = form.get("on") === "1";
    await adminSetOffersServices(actor, id, on);
    refresh(id);
    revalidatePath("/services");
    revalidatePath(`/workers/${id}`);
    return { ok: true, message: on ? "Listed for customers. The worker was notified." : "Removed from customer listings. The worker was notified." };
  });
}

// ─── Super admin: add a worker, customer or company on someone's behalf ───────

const newMemberSchema = z.object({
  type: z.enum(["WORKER", "CUSTOMER", "EMPLOYER"], { message: "Choose what kind of member to add" }),
  fullName: z.string().trim().min(2, "Enter the full name").max(100),
  phone: z.string().trim().min(9, "Enter a phone number").max(20),
  email: z.union([z.literal(""), z.email("Enter a valid email")]).optional(),
  headline: z.string().trim().max(120).optional(),
  fee: z.enum([...PAYMENT_METHODS, "waived", "later"]).optional(),
  companyName: z.string().trim().max(120).optional(),
  employerType: z.enum(["COMPANY", "INDIVIDUAL"]).optional(),
  companySize: z.enum(["SMALL", "LARGE"]).optional(),
});

export async function createMemberAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await assertPermission("members.create");
    await rateLimit(`addmember:${actor.id}`, 60, 60 * 60);
    await confirmPassword(actor.id, String(form.get("confirmPassword") ?? ""));
    const d = newMemberSchema.parse({
      type: form.get("type"),
      fullName: form.get("fullName"),
      phone: form.get("phone"),
      email: form.get("email") ?? "",
      headline: form.get("headline") ?? undefined,
      fee: form.get("fee") || undefined,
      companyName: form.get("companyName") ?? undefined,
      employerType: form.get("employerType") || undefined,
      companySize: form.get("companySize") || undefined,
    });
    const r = await createMemberByAdmin(actor, {
      ...d,
      email: d.email || undefined,
      offersServices: form.get("offersServices") === "on",
      seeksJobs: form.get("seeksJobs") === "on",
      idCheckedInPerson: form.get("idChecked") === "on",
      licenceChecked: form.get("licenceChecked") === "on",
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/members");
    revalidatePath("/admin/approvals");
    revalidatePath("/admin");
    const kind = d.type === "EMPLOYER" ? "company account" : d.type === "WORKER" ? "worker account" : "customer account";
    return {
      ok: true,
      message: r.active
        ? `${d.fullName}'s ${kind} is ready and active. Share these sign-in details privately; they must choose a new password at first sign-in.`
        : `${d.fullName}'s ${kind} was created and is waiting under New members (${r.pendingReason}). Share these sign-in details privately.`,
      credentials: { name: d.fullName, phone: formatPhone(d.phone), username: null, tempPassword: r.tempPassword },
    };
  });
}

/** New members: grant a sponsored (free) lifetime membership instead of collecting the fee. */
export async function sponsorMembershipAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const actor = await assertPermission("payments.review");
    const id = userId(form);
    const { employer } = await grantSponsoredMembership(actor, id, String(form.get("note") ?? "").trim().slice(0, 300) || undefined);
    refresh(id);
    revalidatePath("/admin/approvals");
    return { ok: true, message: employer ? "Verification fee waived for this launch partner. They were notified." : "Sponsored lifetime membership granted. They were notified." };
  });
}
