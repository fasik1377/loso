"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { createSession, destroyAllSessions, destroySession, getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";
import { describeDevice } from "@/lib/domain/device";
import { homePathFor } from "@/lib/auth/guards";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { authenticate, changePassword, createPasswordReset, isPhoneRegistered, registerUser, resetPassword } from "@/lib/services/auth";
import { normalizePhone } from "@/lib/phone";
import { forgotPasswordSchema, loginSchema, passwordSchema, registerSchema, resetPasswordSchema, type RegisterInput } from "@/lib/validation/schemas";
import { invalid, safeAction } from "./safe";
import { assertUser } from "@/lib/auth/guards";
import { z } from "zod";

export async function registerAction(input: RegisterInput, next?: string): Promise<ActionResult> {
  return safeAction(async () => {
    await rateLimit(`register:${await clientIp()}`, 5, 60 * 60);
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { userId } = await registerUser(parsed.data);
    await createSession(userId);
    // Customers can start right away (back to where they were, e.g. a worker to chat with or rate);
    // job seekers and employers wait for admin verification on the status page.
    if (parsed.data.accountType === "CUSTOMER") {
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
      redirect(safeNext);
    }
    redirect("/account-status");
  });
}

/**
 * Live check on the sign-up form: is this phone number free? Each phone number can belong to only
 * one account. Rate-limited; registration itself enforces the same rule (and a unique DB index).
 */
export async function checkPhoneAction(raw: string): Promise<{ status: "invalid" | "taken" | "available" | "unknown" }> {
  const phone = normalizePhone(String(raw ?? "").slice(0, 40));
  if (!phone) return { status: "invalid" };
  try {
    await rateLimit(`phonecheck:${await clientIp()}`, 30, 10 * 60);
  } catch {
    return { status: "unknown" };
  }
  return { status: (await isPhoneRegistered(phone)) ? "taken" : "available" };
}

export async function loginAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const parsed = loginSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return invalid(parsed.error);
    const ip = await clientIp();
    await rateLimit(`login:ip:${ip}`, 20, 15 * 60);
    await rateLimit(`login:id:${parsed.data.phoneOrEmail.toLowerCase()}`, 10, 15 * 60);
    const userId = await authenticate(parsed.data.phoneOrEmail, parsed.data.password);
    const device = await createSession(userId);
    // Tell the account owner about every new sign-in, so an unexpected one is noticed quickly.
    await notify({ userId, type: "ACCOUNT", title: "New sign-in to your Looso account", body: `${describeDevice(device.userAgent)}. If this wasn't you, change your password now.`, link: "/dashboard/settings#devices" }).catch(() => undefined);
    const user = await getCurrentUser();
    const next = String(form.get("next") ?? "");
    // Only allow same-site relative redirects (prevents open redirect).
    const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : null;
    redirect(user?.status === "ACTIVE" && safeNext ? safeNext : homePathFor(user!));
  });
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/");
}

export async function forgotPasswordAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return invalid(parsed.error);
    await rateLimit(`forgot:${await clientIp()}`, 5, 60 * 60);
    const result = await createPasswordReset(parsed.data.phoneOrEmail);
    // No SMS/email provider is configured yet, so the link cannot be delivered automatically.
    // In development only, log it to the server console to allow testing the flow.
    if (result && process.env.NODE_ENV !== "production") {
      console.info(`[dev] password reset link: ${process.env.APP_URL ?? "http://localhost:3000"}/reset-password?token=${result.token}`);
    }
    // Same response whether or not the account exists.
    return {
      ok: true,
      message:
        "If an account matches, a reset link has been created. Automatic SMS/email delivery is not configured yet, so please contact Looso support to receive your link through a verified channel.",
    };
  });
}

export async function resetPasswordAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const parsed = resetPasswordSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return invalid(parsed.error);
    await rateLimit(`reset:${await clientIp()}`, 10, 60 * 60);
    await resetPassword(parsed.data.token, parsed.data.password);
    redirect("/login?reset=1");
  });
}

const changePasswordSchema = z
  .object({ current: z.string().min(1), password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

export async function changePasswordAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    const parsed = changePasswordSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return invalid(parsed.error);
    await rateLimit(`chpw:${user.id}`, 5, 15 * 60);
    await changePassword(user.id, parsed.data.current, parsed.data.password);
    // A new password signs out every other device (this one stays signed in).
    const others = await destroyAllSessions(user.id, user.sessionId);
    if (user.mustChangePassword) redirect(homePathFor({ ...user, mustChangePassword: false }));
    return { ok: true, message: others ? `Password updated. ${others} other device${others > 1 ? "s were" : " was"} signed out.` : "Password updated." };
  });
}

/** Sign out one of my other devices. */
export async function revokeSessionAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    const id = z.string().min(1).max(40).parse(form.get("id"));
    if (id === user.sessionId) return { ok: false, error: "Use “Sign out” to end this session." };
    await db.session.deleteMany({ where: { id, userId: user.id } });
    revalidatePath("/dashboard/settings");
    return { ok: true, message: "That device was signed out." };
  });
}

/** Sign out everywhere except this device. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- form-action signature
export async function revokeOtherSessionsAction(_: ActionResult | null, _form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    const n = await destroyAllSessions(user.id, user.sessionId);
    revalidatePath("/dashboard/settings");
    return { ok: true, message: n ? `${n} other device${n > 1 ? "s were" : " was"} signed out.` : "No other devices were signed in." };
  });
}
