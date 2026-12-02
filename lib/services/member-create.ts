import "server-only";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import type { SessionUser } from "@/lib/auth/session";
import { canActivate } from "@/lib/domain/account";
import type { PaymentMethod } from "@/lib/domain/payment-methods";
import { normalizePhone } from "@/lib/phone";
import { slugify } from "@/lib/format";
import { getSettings, registrationFeeFor } from "@/lib/settings";
import { activateUser, getActivationSnapshot } from "./accounts";
import { recordPaymentReceived } from "./user-admin";
import { temporaryPassword } from "./staff";

export type MemberType = "WORKER" | "CUSTOMER" | "EMPLOYER";
export type FeeChoice = PaymentMethod | "waived" | "later";

export interface NewMemberInput {
  type: MemberType;
  fullName: string;
  phone: string;
  email?: string;
  // Worker
  offersServices?: boolean;
  seeksJobs?: boolean;
  headline?: string;
  fee?: FeeChoice;
  idCheckedInPerson?: boolean;
  // Employer
  companyName?: string;
  companySize?: "SMALL" | "LARGE";
  employerType?: "COMPANY" | "INDIVIDUAL";
  licenceChecked?: boolean;
}

/**
 * Super admin adds a worker, customer or company/employer on their behalf (e.g. someone who came
 * to the office). Same records as a normal sign-up; the account is approved right away when the
 * admin confirms what was checked (fee + ID for workers, fee + business licence for employers),
 * otherwise it waits under "New members" like any sign-up. Returns a one-time temporary password.
 */
export async function createMemberByAdmin(actor: SessionUser, d: NewMemberInput): Promise<{ userId: string; tempPassword: string; active: boolean; pendingReason?: string }> {
  if (!actor.roles.includes("SUPER_ADMIN")) throw forbidden("Only the super admin can add members.");
  const phone = normalizePhone(d.phone);
  if (!phone) throw new AppError("Enter a valid Ethiopian phone number, e.g. 0911 234 567.");
  const email = d.email?.trim().toLowerCase() || null;
  const fullName = d.fullName.trim();
  if (fullName.length < 2) throw new AppError("Enter the full name.");
  if (d.type === "EMPLOYER" && !(d.companyName?.trim().length ?? 0)) throw new AppError("Enter the company or business name.");
  if (d.type === "WORKER" && !d.offersServices && !d.seeksJobs) throw new AppError("Choose at least one: offers services, or looking for a job.");
  const clash = await db.user.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] }, select: { phone: true } });
  if (clash) throw conflict(clash.phone === phone ? "This phone number already belongs to an account." : "This email is already in use.");

  const tempPassword = temporaryPassword();
  const isCustomer = d.type === "CUSTOMER";
  const user = await db.user.create({
    data: {
      fullName,
      phone,
      email,
      passwordHash: await hashPassword(tempPassword),
      mustChangePassword: true,
      status: isCustomer ? "ACTIVE" : "PENDING",
      activatedAt: isCustomer ? new Date() : null,
      activatedById: isCustomer ? actor.id : null,
      roles: { create: [{ role: d.type }] },
      profile: { create: {} },
    },
  });
  await audit({ actorId: actor.id, action: "user.create_by_admin", entityType: "User", entityId: user.id, metadata: { type: d.type } });

  // Registration fee: workers and companies/employers (each with its own amount).
  if (d.type === "WORKER" || d.type === "EMPLOYER") {
    const settings = await getSettings();
    const amount = registrationFeeFor([d.type], settings, d.companySize);
    const noFee = amount === 0;
    await db.registrationPayment.create({
      data: {
        userId: user.id,
        amountMinor: amount,
        currency: settings.registrationFeeCurrency,
        status: noFee || d.fee === "waived" ? "WAIVED" : "AWAITING_PAYMENT",
        ...(d.fee === "waived" && !noFee ? { reviewedById: actor.id, reviewedAt: new Date(), reviewNote: "Fee waived by the super admin when adding this member" } : {}),
      },
    });
    if (!noFee && d.fee && d.fee !== "waived" && d.fee !== "later") {
      await recordPaymentReceived(actor, user.id, { method: d.fee, note: "Received when the super admin added this member" });
    }
  }

  if (d.type === "WORKER") {
    await db.workerProfile.create({
      data: { userId: user.id, offersServices: !!d.offersServices, seeksJobs: !!d.seeksJobs, headline: d.headline?.trim() || null },
    });
    if (d.idCheckedInPerson) {
      const sub = await db.verificationSubmission.create({
        data: { userId: user.id, status: "APPROVED", reviewerNote: "Identity document checked in person by the super admin when adding this member", reviewedById: actor.id, reviewedAt: new Date() },
      });
      await audit({ actorId: actor.id, action: "verification.in_person", entityType: "VerificationSubmission", entityId: sub.id, metadata: { userId: user.id } });
    }
  }

  if (d.type === "EMPLOYER") {
    await db.employerProfile.create({ data: { userId: user.id, employerType: d.employerType ?? "COMPANY" } });
    const name = d.companyName!.trim();
    const company = await db.company.create({
      data: {
        ownerId: user.id,
        name,
        slug: `${slugify(name) || "company"}-${user.id.slice(-6)}`,
        sizeBand: d.companySize ?? "SMALL",
        status: d.licenceChecked ? "APPROVED" : "PENDING_REVIEW",
        ...(d.licenceChecked ? { verifiedAt: new Date(), verifiedById: actor.id } : {}),
      },
    });
    await db.companyMember.create({ data: { companyId: company.id, userId: user.id, role: "OWNER" } });
    if (d.licenceChecked) {
      const sub = await db.verificationSubmission.create({
        data: { userId: user.id, companyId: company.id, status: "APPROVED", reviewerNote: "Business documents checked by the super admin when adding this member", reviewedById: actor.id, reviewedAt: new Date() },
      });
      await audit({ actorId: actor.id, action: "verification.in_person", entityType: "VerificationSubmission", entityId: sub.id, metadata: { userId: user.id, companyId: company.id } });
    }
  }

  if (isCustomer) return { userId: user.id, tempPassword, active: true };
  // Activate now if everything needed was confirmed; otherwise it waits under "New members".
  const check = canActivate((await getActivationSnapshot(user.id)).snapshot);
  if (!check.ok) return { userId: user.id, tempPassword, active: false, pendingReason: check.reason };
  await activateUser(actor, user.id, "Added and approved by the super admin");
  return { userId: user.id, tempPassword, active: true };
}
