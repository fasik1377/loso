import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { hashPassword } from "@/lib/auth/password";
import { destroyAllSessions, type SessionUser } from "@/lib/auth/session";
import { canActivate, requiresRegistrationFee } from "@/lib/domain/account";
import { getSettings, registrationFeeFor } from "@/lib/settings";
import { STAFF_ROLES, userCan } from "@/lib/domain/permissions";
import { manualProvider } from "@/lib/payments/providers";
import { normalizePhone } from "@/lib/phone";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/domain/payment-methods";
import { activateUser, getAccountSnapshot, getActivationSnapshot, reviewVerification } from "./accounts";
import type { AccountSnapshot } from "@/lib/domain/account";
import { temporaryPassword } from "./staff";


/**
 * Loads a member an administrator wants to act on. Nobody acts on themselves, the super admin is
 * never changed here, and other staff accounts can only be changed by the super admin.
 */
/** Who may act on whom: never yourself or the super admin; staff accounts only by the super admin. */
function assertManageable(actor: SessionUser, userId: string, roles: readonly string[]) {
  if (userId === actor.id) throw forbidden("You can't do this to your own account.");
  if (roles.includes("SUPER_ADMIN")) throw forbidden("The super admin account can't be changed here.");
  if (roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r)) && !actor.roles.includes("SUPER_ADMIN")) {
    throw forbidden("Only the super admin can change admin accounts.");
  }
}

async function loadTarget(actor: SessionUser, userId: string) {
  if (userId === actor.id) throw forbidden("You can't do this to your own account.");
  const target = await db.user.findUnique({ where: { id: userId }, include: { roles: true } });
  if (!target) throw notFound("Account not found.");
  const roles = target.roles.map((r) => r.role);
  if (roles.includes("SUPER_ADMIN")) throw forbidden("The super admin account can't be changed here.");
  if (roles.some((r) => STAFF_ROLES.includes(r)) && !actor.roles.includes("SUPER_ADMIN")) {
    throw forbidden("Only the super admin can change admin accounts.");
  }
  return { target, roles };
}

// ─── Payments received in person or by transfer ──────────────────────────────

/**
 * An administrator confirms that the registration fee was received: cash in hand, or a transfer
 * they found on the statement. Works whether or not the worker pressed "I have paid" first.
 * Records a confirmed transaction with a receipt number, notifies the worker and, when asked and
 * allowed (documents already approved), activates the account in the same step.
 */
export async function recordPaymentReceived(
  actor: SessionUser,
  userId: string,
  input: { method: PaymentMethod; note?: string; activate?: boolean },
): Promise<{ receiptNumber: string; activated: boolean; activationBlockedReason?: string }> {
  if (userId === actor.id) throw forbidden("You cannot confirm your own payment.");
  let payment = await db.registrationPayment.findUnique({
    where: { userId },
    include: { transactions: { where: { status: "SUBMITTED" }, orderBy: { createdAt: "desc" } } },
  });
  if (!payment) {
    // Accounts created before their fee existed (e.g. companies registered before the company fee).
    const roles = (await db.userRole.findMany({ where: { userId }, select: { role: true } })).map((r) => r.role);
    if (!requiresRegistrationFee(roles)) throw notFound("No registration fee applies to this account.");
    const settings = await getSettings();
    payment = await db.registrationPayment.create({
      data: {
        userId,
        amountMinor: registrationFeeFor(roles, settings, (await db.company.findFirst({ where: { ownerId: userId }, select: { sizeBand: true } }))?.sizeBand),
        currency: settings.registrationFeeCurrency,
        status: "AWAITING_PAYMENT",
      },
      include: { transactions: { where: { status: "SUBMITTED" }, orderBy: { createdAt: "desc" } } },
    });
  }
  if (payment.status === "VERIFIED" || payment.status === "WAIVED") throw conflict("This payment is already confirmed.");

  const now = new Date();
  const receiptNumber = `LOOSO-R-${now.getFullYear()}-${payment.id.toUpperCase()}`;
  await db.$transaction(async (tx) => {
    const latest = payment.transactions[0];
    if (latest) {
      // The worker already said "I have paid": confirm that record (with the method actually used).
      const moved = await tx.paymentTransaction.updateMany({
        where: { id: latest.id, status: "SUBMITTED" },
        data: { status: "SUCCEEDED", method: input.method, verifiedAt: now, verifiedById: actor.id },
      });
      if (moved.count !== 1) throw conflict("This payment was just processed by someone else.");
      // Any older duplicate "I have paid" entries are closed so only one payment counts.
      await tx.paymentTransaction.updateMany({
        where: { registrationPaymentId: payment.id, status: "SUBMITTED", id: { not: latest.id } },
        data: { status: "REJECTED", failureReason: "Superseded by the confirmed payment", verifiedById: actor.id },
      });
    } else {
      await tx.paymentTransaction.create({
        data: {
          userId,
          purpose: "REGISTRATION",
          registrationPaymentId: payment.id,
          provider: manualProvider.id,
          method: input.method,
          idempotencyKey: randomUUID(),
          providerReference: `LOOSO-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
          amountMinor: payment.amountMinor,
          currency: payment.currency,
          status: "SUCCEEDED",
          verifiedAt: now,
          verifiedById: actor.id,
        },
      });
    }
    // Conditional update: two admins confirming at the same moment can't both succeed.
    const updated = await tx.registrationPayment.updateMany({
      where: { id: payment.id, status: { in: ["AWAITING_PAYMENT", "REJECTED", "UNDER_REVIEW"] } },
      data: { status: "VERIFIED", reviewedById: actor.id, reviewedAt: now, reviewNote: input.note ?? null, receiptNumber },
    });
    if (updated.count !== 1) throw conflict("This payment is already confirmed.");
    await audit(
      { actorId: actor.id, action: "payment.record_received", entityType: "RegistrationPayment", entityId: payment.id, metadata: { method: input.method, note: input.note ?? null } },
      tx,
    );
    await notify(
      {
        userId,
        type: "PAYMENT",
        title: "Registration payment confirmed",
        body: `Looso received your payment (${PAYMENT_METHOD_LABELS[input.method]}). Receipt ${receiptNumber}.`,
        link: "/account-status",
      },
      tx,
    );
  });

  if (!input.activate) return { receiptNumber, activated: false };
  if (!userCan(actor, "verifications.review")) return { receiptNumber, activated: false, activationBlockedReason: "You don't have the privilege to approve accounts." };
  const { snapshot } = await getAccountSnapshot(userId);
  if (snapshot.status !== "PENDING") return { receiptNumber, activated: false };
  const check = canActivate(snapshot);
  if (!check.ok) return { receiptNumber, activated: false, activationBlockedReason: check.reason };
  await activateUser(actor, userId, "Activated when the registration payment was confirmed");
  return { receiptNumber, activated: true };
}

// ─── Account controls ────────────────────────────────────────────────────────

/** Sets a new temporary password (shown once to the admin). The person is signed out everywhere and must choose their own at next sign-in. */
export async function adminResetPassword(actor: SessionUser, userId: string): Promise<string> {
  await loadTarget(actor, userId);
  const tempPassword = temporaryPassword();
  await db.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true, failedLogins: 0, lockedUntil: null },
  });
  await destroyAllSessions(userId);
  await db.passwordResetToken.deleteMany({ where: { userId } });
  await audit({ actorId: actor.id, action: "user.password_reset_by_admin", entityType: "User", entityId: userId });
  await notify({ userId, type: "ACCOUNT", title: "Your password was reset by Looso support", body: "Sign in with the temporary password you were given, then choose a new one.", link: "/account/password" });
  return tempPassword;
}

/** Ends every session of the member (e.g. a lost phone). */
export async function adminSignOutEverywhere(actor: SessionUser, userId: string): Promise<number> {
  await loadTarget(actor, userId);
  const { count } = await db.session.deleteMany({ where: { userId } });
  await audit({ actorId: actor.id, action: "user.sessions_revoked", entityType: "User", entityId: userId, metadata: { sessions: count } });
  return count;
}

/** Unlocks an account locked by too many wrong passwords. */
export async function adminUnlock(actor: SessionUser, userId: string) {
  await loadTarget(actor, userId);
  await db.user.update({ where: { id: userId }, data: { failedLogins: 0, lockedUntil: null } });
  await audit({ actorId: actor.id, action: "user.unlock", entityType: "User", entityId: userId });
}

/** Corrects a member's name, phone or email (phone and email stay unique). */
export async function adminUpdateDetails(actor: SessionUser, userId: string, input: { fullName: string; phone: string; email?: string }) {
  const { target } = await loadTarget(actor, userId);
  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 100) throw new AppError("Enter the full name (2–100 characters).");
  const phone = normalizePhone(input.phone);
  if (!phone) throw new AppError("Enter a valid Ethiopian phone number.");
  const email = input.email?.trim().toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError("Enter a valid email address.");
  const clash = await db.user.findFirst({
    where: { id: { not: userId }, OR: [{ phone }, ...(email ? [{ email }] : [])] },
    select: { phone: true },
  });
  if (clash) throw conflict(clash.phone === phone ? "Another account already uses this phone number." : "Another account already uses this email.");

  const changed = [fullName !== target.fullName && "name", phone !== target.phone && "phone", email !== (target.email ?? null) && "email"].filter(Boolean) as string[];
  if (changed.length === 0) throw new AppError("Nothing changed.");
  await db.user.update({ where: { id: userId }, data: { fullName, phone, email } });
  // Only which fields changed is recorded, not the personal values themselves.
  await audit({ actorId: actor.id, action: "user.details_update", entityType: "User", entityId: userId, metadata: { changed } });
  await notify({ userId, type: "ACCOUNT", title: "Your account details were updated", body: `Looso support changed your ${changed.join(", ")}.`, link: "/dashboard/settings" });
  // A new phone number is a new sign-in name: end existing sessions.
  if (changed.includes("phone")) await destroyAllSessions(userId);
}

/**
 * Permanently deletes an account and everything that belongs to it (profile, services, requests,
 * reviews, messages, payments, files…). Cannot be undone. The audit log keeps that it happened,
 * by whom and why, but not the person's data.
 */
export async function deleteUserPermanently(actor: SessionUser, userId: string, reason: string) {
  if (!reason || reason.trim().length < 5) throw new AppError("Write the reason for deleting this account (at least 5 characters).");
  const { roles } = await loadTarget(actor, userId);
  await db.$transaction(
    async (tx) => {
      // Records that point at this user without a cascade are cleared or removed first.
      await tx.user.updateMany({ where: { activatedById: userId }, data: { activatedById: null } });
      const jobs = await tx.job.findMany({ where: { postedById: userId }, select: { id: true } });
      for (const j of jobs) await tx.job.delete({ where: { id: j.id } });
      await tx.jobLead.updateMany({ where: { customerId: userId }, data: { customerId: null } });
      await tx.jobLead.deleteMany({ where: { workerId: userId } });
      await tx.conversation.deleteMany({ where: { kind: "SUPPORT", ownerId: userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
      await audit({ actorId: actor.id, action: "user.delete", entityType: "User", entityId: userId, metadata: { roles, reason: reason.trim().slice(0, 500) } }, tx);
    },
    { timeout: 60_000 },
  );
}

// ─── New members: approve or deny in one place ───────────────────────────────

/**
 * Approves a new worker or employer in one step, doing only what is still missing:
 *  1. confirms the registration fee if the admin received it (cash in hand or transfer),
 *  2. approves the identity check: submitted documents, or an ID the admin saw in person,
 *  3. activates the account.
 * Every gate is still enforced (no fee or no identity check → refused) and each step is audited.
 */
export async function approveMember(
  actor: SessionUser,
  userId: string,
  input: { paymentMethod?: PaymentMethod; idCheckedInPerson?: boolean; note?: string },
): Promise<{ paymentConfirmed: boolean; identity: IdentityOutcome }> {
  if (!userCan(actor, "verifications.review")) throw forbidden("You don't have the privilege to approve accounts.");
  // One small read (MongoDB round trips are slow): status, roles, fee and identity state.
  const { snapshot, payment, verification } = await getActivationSnapshot(userId);
  assertManageable(actor, userId, snapshot.roles);
  if (snapshot.status !== "PENDING") throw conflict("Only accounts waiting for approval can be approved.");

  // Check every requirement first, so a refused approval changes nothing.
  const feeDue = requiresRegistrationFee(snapshot.roles) && !["VERIFIED", "WAIVED"].includes(payment?.status ?? "");
  if (feeDue && !input.paymentMethod) throw new AppError("Choose how the registration fee was paid (cash or transfer) to confirm it.");
  if (feeDue && !userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to confirm payments.");
  if (verification?.status !== "APPROVED" && verification?.status !== "SUBMITTED" && !input.idCheckedInPerson) {
    throw new AppError("Check their identity first: ask them to upload their ID, or tick “I saw their ID in person”.");
  }

  // 1. Registration fee.
  let paymentConfirmed = false;
  if (feeDue && input.paymentMethod) {
    await recordPaymentReceived(actor, userId, { method: input.paymentMethod, note: input.note });
    paymentConfirmed = true;
  }

  // 2. Identity.
  const identity: IdentityOutcome =
    verification?.status === "APPROVED" ? "already" : await applyIdentityCheck(actor, userId, verification, input.idCheckedInPerson ? "in_person" : "documents", input.note);

  // 3. Activate. Steps 1 and 2 either succeeded or threw, so the new state is known without re-reading.
  const after: AccountSnapshot = {
    ...snapshot,
    payment: feeDue ? { status: "VERIFIED" } : payment ? { status: payment.status } : null,
    verification: { status: "APPROVED" },
  };
  const check = canActivate(after);
  if (!check.ok) throw conflict(check.reason);
  await activateUser(actor, userId, input.note, { alreadyChecked: true });
  return { paymentConfirmed, identity };
}

type IdentityOutcome = "documents" | "in_person" | "already";

async function applyIdentityCheck(
  actor: SessionUser,
  userId: string,
  verification: { id: string; status: string } | null,
  how: "documents" | "in_person",
  note?: string,
): Promise<IdentityOutcome> {
  if (how === "documents") {
    if (verification?.status !== "SUBMITTED") throw new AppError("They have not uploaded ID documents. Tick “I saw their ID in person” instead.");
    await reviewVerification(actor, verification.id, "approve", note);
    return "documents";
  }
  if (verification?.status === "SUBMITTED") {
    await reviewVerification(actor, verification.id, "approve", note ? `Checked in person: ${note}` : "Identity also checked in person");
  } else {
    {
      const sub = await db.verificationSubmission.create({
        data: {
          userId,
          status: "APPROVED",
          applicantNote: null,
          reviewerNote: note ? `Checked in person: ${note}` : "Identity document checked in person by a Looso administrator",
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });
      await audit({ actorId: actor.id, action: "verification.in_person", entityType: "VerificationSubmission", entityId: sub.id, metadata: { userId } });
    }
  }
  return "in_person";
}

/**
 * The "ID check" step on the New members page, on its own: approve their uploaded documents,
 * or record that an admin saw their ID in person. Does not activate the account.
 */
export async function confirmIdentity(
  actor: SessionUser,
  userId: string,
  input: { how: "documents" | "in_person"; note?: string },
): Promise<IdentityOutcome> {
  if (!userCan(actor, "verifications.review")) throw forbidden("You don't have the privilege to check identities.");
  const { snapshot, verification } = await getActivationSnapshot(userId);
  assertManageable(actor, userId, snapshot.roles);
  if (snapshot.status !== "PENDING") throw conflict("Only accounts waiting for approval can be checked here.");
  if (verification?.status === "APPROVED") throw conflict("Their identity is already approved.");
  return applyIdentityCheck(actor, userId, verification, input.how, input.note);
}

/** Admin: list (or unlist) a worker for customers, e.g. when they forgot to tick "I offer services" at sign-up. */
export async function adminSetOffersServices(actor: SessionUser, userId: string, on: boolean) {
  if (!userCan(actor, "users.manage")) throw forbidden("You don't have the privilege to change member profiles.");
  await loadTarget(actor, userId);
  const res = await db.workerProfile.updateMany({ where: { userId }, data: { offersServices: on } });
  if (!res.count) throw notFound("This member has no worker profile.");
  await Promise.all([
    audit({ actorId: actor.id, action: "worker.offers_services", entityType: "User", entityId: userId, metadata: { on } }),
    notify({
      userId,
      type: "ACCOUNT",
      title: on ? "You are now listed for customers" : "You are no longer listed for customers",
      body: on ? "A Looso admin listed your profile so customers can find and contact you. Add your services, price and areas in your profile." : "A Looso admin removed your profile from the customer listings. Contact support if this is a mistake.",
      link: "/dashboard/profile",
    }),
  ]);
}

/** Admin: grant a worker a sponsored lifetime membership (the 200 ETB fee is waived for good). */
export async function grantSponsoredMembership(actor: SessionUser, userId: string, note?: string) {
  if (!userCan(actor, "payments.review")) throw forbidden("You don't have the privilege to waive fees.");
  const { roles } = await loadTarget(actor, userId);
  // Workers: a sponsored lifetime membership. Companies: free verification for a selected launch partner
  // (the business licence is still reviewed; the fee is all that is waived).
  const employer = roles.includes("EMPLOYER");
  if (!employer && !roles.includes("WORKER")) throw new AppError("Only job seekers, workers and companies have a one-time fee to waive.");
  const payment = await db.registrationPayment.findUnique({ where: { userId } });
  if (payment && (payment.status === "VERIFIED" || payment.status === "WAIVED")) throw conflict(employer ? "This company's verification fee is already paid or waived." : "This membership is already paid or sponsored.");
  const settings = await getSettings();
  const companySize = employer ? (await db.company.findFirst({ where: { ownerId: userId }, select: { sizeBand: true } }))?.sizeBand : null;
  const label = employer ? "Free verification (launch partner)" : "Sponsored lifetime membership";
  const data = { status: "WAIVED" as const, reviewedById: actor.id, reviewedAt: new Date(), reviewNote: `${label}${note ? `: ${note}` : ""}` };
  if (payment) await db.registrationPayment.update({ where: { userId }, data });
  else await db.registrationPayment.create({ data: { userId, amountMinor: registrationFeeFor(roles, settings, companySize), currency: settings.registrationFeeCurrency, ...data } });
  await Promise.all([
    audit({ actorId: actor.id, action: "payment.sponsor", entityType: "User", entityId: userId, metadata: { note: note ?? null, kind: employer ? "company_verification" : "worker_membership" } }),
    notify(
      employer
        ? { userId, type: "PAYMENT", title: "Free company verification", body: "As a Looso launch partner, your company verification fee is waived. A Looso admin still reviews your business licence.", link: "/account-status" }
        : { userId, type: "PAYMENT", title: "Your Looso membership is sponsored", body: "Your lifetime membership is free: no payment is needed. Continue with your account steps.", link: "/account-status" },
    ),
  ]);
  return { employer };
}
