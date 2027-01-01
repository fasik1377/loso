"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertPermission } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/rate-limit";
import { confirmPassword } from "@/lib/services/auth";
import { createStaffAccount, removeStaff, resetStaffPassword, setStaffSuspended, updateStaffAccess } from "@/lib/services/staff";
import { formatPhone } from "@/lib/phone";
import { MANAGED_STAFF_ROLES } from "@/lib/domain/permissions";

export interface StaffActionResult {
  ok: boolean;
  message?: string;
  error?: string;
  /** Shown once, right after creating an admin or resetting their password. */
  credentials?: { name: string; phone: string; username: string | null; tempPassword: string };
}

const roleSchema = z.enum(MANAGED_STAFF_ROLES);
const newStaffSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the full name").max(100),
  phone: z.string().trim().min(9, "Enter a phone number").max(20),
  email: z.union([z.literal(""), z.email("Enter a valid email")]).optional(),
  username: z.string().trim().max(30).optional(),
  role: roleSchema,
});

/**
 * Every staff-management action: super admin only ("roles.manage" can't be delegated),
 * re-confirms the super admin's password (step-up authentication) and is rate-limited.
 */
async function authorize(form: FormData) {
  const actor = await assertPermission("roles.manage");
  await rateLimit(`staffadmin:${actor.id}`, 30, 60 * 60);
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

export async function createStaffAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await authorize(form);
    const d = newStaffSchema.parse(Object.fromEntries(form));
    const { tempPassword } = await createStaffAccount(actor, { ...d, email: d.email || undefined, username: d.username || undefined, permissions: form.getAll("permissions").map(String) });
    revalidatePath("/admin/staff");
    return {
      ok: true,
      message: `${d.fullName} can now sign in. Share these details privately; they must choose a new password at first sign-in.`,
      credentials: { name: d.fullName, phone: formatPhone(d.phone), username: d.username?.toLowerCase() || null, tempPassword },
    };
  });
}

export async function updateStaffAccessAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await authorize(form);
    const id = z.string().min(1).max(40).parse(form.get("id"));
    await updateStaffAccess(actor, id, roleSchema.parse(form.get("role")), form.getAll("permissions").map(String));
    revalidatePath("/admin/staff");
    revalidatePath(`/admin/staff/${id}`);
    return { ok: true, message: "Access updated. It applies immediately." };
  });
}

export async function resetStaffPasswordAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await authorize(form);
    const id = z.string().min(1).max(40).parse(form.get("id"));
    const tempPassword = await resetStaffPassword(actor, id);
    return {
      ok: true,
      message: "Password reset. They were signed out everywhere and must choose a new password at next sign-in.",
      credentials: { name: String(form.get("name") ?? ""), phone: String(form.get("phone") ?? ""), username: null, tempPassword },
    };
  });
}

export async function setStaffSuspendedAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await authorize(form);
    const id = z.string().min(1).max(40).parse(form.get("id"));
    const suspend = form.get("suspend") === "1";
    await setStaffSuspended(actor, id, suspend);
    revalidatePath("/admin/staff");
    revalidatePath(`/admin/staff/${id}`);
    return { ok: true, message: suspend ? "Suspended and signed out everywhere." : "Reactivated." };
  });
}

export async function removeStaffAction(_: StaffActionResult | null, form: FormData): Promise<StaffActionResult> {
  return run(async () => {
    const actor = await authorize(form);
    const id = z.string().min(1).max(40).parse(form.get("id"));
    await removeStaff(actor, id);
    revalidatePath("/admin/staff");
    return { ok: true, message: "Admin access removed and all their sessions ended." };
  });
}
