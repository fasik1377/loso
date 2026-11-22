"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { assertUser } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/rate-limit";
import { submitManualPayment, submitVerification } from "@/lib/services/accounts";
import { formFile, formFiles, saveUpload } from "@/lib/services/files";
import { formToObject, manualPaymentSchema, workerProfileSchema, workerServiceSchema } from "@/lib/validation/schemas";
import { updateWorkerProfile, upsertWorkerService } from "@/lib/services/workers";
import { db } from "@/lib/db";
import type { DocumentKind } from "@/lib/generated/prisma";
import { invalid, safeAction } from "./safe";

/** Pending users may only reach these two actions (plus logout) before activation. */
export async function submitPaymentAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    if (user.status !== "PENDING") throw new AppError("Your account is not awaiting registration.");
    await rateLimit(`payment:${user.id}`, 5, 60 * 60);
    const parsed = manualPaymentSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return invalid(parsed.error);
    await submitManualPayment(user.id, parsed.data);
    revalidatePath("/account-status");
    return { ok: true, message: "Thank you! An administrator will confirm your payment, then you can continue to the next step." };
  });
}

const docKinds = z.enum(["NATIONAL_ID", "KEBELE_ID", "PASSPORT", "DRIVING_LICENSE"]);

export async function submitVerificationAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    if (user.status !== "PENDING") throw new AppError("Your account is not awaiting verification.");
    await rateLimit(`verify:${user.id}`, 5, 60 * 60);
    const kind = docKinds.safeParse(form.get("idKind"));
    if (!kind.success) return { ok: false, error: "Choose the type of identity document.", fieldErrors: { idKind: ["Required"] } };
    const idFile = formFile(form, "idDocument");
    if (!idFile) return { ok: false, error: "Upload your identity document.", fieldErrors: { idDocument: ["Required"] } };
    const note = String(form.get("note") ?? "").trim().slice(0, 1000) || undefined;

    const documents: { fileId: string; kind: DocumentKind }[] = [{ fileId: await saveUpload(idFile, "ID_DOCUMENT", user.id), kind: kind.data }];
    const cert = formFile(form, "certificate");
    if (cert) documents.push({ fileId: await saveUpload(cert, "CERTIFICATE", user.id), kind: "CERTIFICATE" });
    await submitVerification(user.id, { documents, note });
    revalidatePath("/account-status");
    return { ok: true, message: "Documents submitted for review." };
  });
}

/** Employers submit company documents for verification (while pending, or to re-verify a company). */
export async function submitCompanyVerificationAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    if (!user.roles.includes("EMPLOYER") || !["PENDING", "ACTIVE"].includes(user.status)) throw new AppError("Only employer accounts can submit company documents.");
    await rateLimit(`cverify:${user.id}`, 5, 60 * 60);
    const company = await db.company.findFirst({ where: { ownerId: user.id } });
    if (!company) throw new AppError("Create your company profile first.");
    if (company.status === "APPROVED") throw new AppError("Your company is already verified.");
    const pending = await db.verificationSubmission.count({ where: { companyId: company.id, status: "SUBMITTED" } });
    if (pending) throw new AppError("Your documents are already waiting for review.");
    const license = formFile(form, "license");
    if (!license) return { ok: false, error: "Upload your business license or registration document.", fieldErrors: { license: ["Required"] } };
    const fileId = await saveUpload(license, "COMPANY_DOCUMENT", user.id);
    const note = String(form.get("note") ?? "").trim().slice(0, 1000) || null;
    await db.verificationSubmission.create({
      data: { userId: user.id, companyId: company.id, applicantNote: note, documents: { create: [{ fileId, kind: "BUSINESS_LICENSE" }] } },
    });
    if (company.status === "REJECTED") await db.company.update({ where: { id: company.id }, data: { status: "PENDING_REVIEW" } });
    revalidatePath("/employer/company");
    revalidatePath("/account-status");
    return { ok: true, message: "Company documents submitted for review." };
  });
}

const MAX_WORK_PHOTOS = 12;
const MAX_PER_UPLOAD = 4; // 4 × 4 MB stays under the 17 MB server-action body limit

/**
 * Optional during sign-up (Step 3): workers can add photos of their work or skills. They are saved
 * to the worker portfolio, so the reviewer sees them now and customers see them once approved.
 */
export async function addWorkPhotosAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    if (!user.roles.includes("WORKER") || !["PENDING", "ACTIVE"].includes(user.status)) throw new AppError("Only worker accounts can add work photos.");
    await rateLimit(`workphotos:${user.id}`, 20, 60 * 60);
    const files = formFiles(form, "photos");
    if (files.length === 0) return { ok: false, error: "Choose at least one photo.", fieldErrors: { photos: ["Required"] } };
    if (files.length > MAX_PER_UPLOAD) return { ok: false, error: `Choose up to ${MAX_PER_UPLOAD} photos at a time.`, fieldErrors: { photos: ["Too many"] } };
    const wp = await db.workerProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!wp) throw new AppError("Your worker profile was not found. Please contact support.");
    const existing = await db.portfolioItem.count({ where: { workerId: wp.id } });
    if (existing + files.length > MAX_WORK_PHOTOS) throw new AppError(`You can have up to ${MAX_WORK_PHOTOS} work photos (you have ${existing}).`);
    const caption = String(form.get("caption") ?? "").trim().slice(0, 100);
    for (const file of files) {
      const fileId = await saveUpload(file, "PORTFOLIO", user.id);
      await db.portfolioItem.create({ data: { workerId: wp.id, title: caption || "Work photo", fileId } });
    }
    revalidatePath("/account-status");
    revalidatePath("/dashboard/profile");
    return { ok: true, message: files.length === 1 ? "Photo added." : `${files.length} photos added.` };
  });
}

export async function removeWorkPhotoAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    const res = await db.portfolioItem.deleteMany({ where: { id: String(form.get("id") ?? ""), worker: { userId: user.id } } });
    if (!res.count) throw new AppError("That photo was not found.");
    revalidatePath("/account-status");
    revalidatePath("/dashboard/profile");
    return { ok: true, message: "Photo removed." };
  });
}

/**
 * Step 3 (sign-up): the worker's work details: what they do, price, areas and availability.
 * Reuses the profile rules (same validation as "My profile"); fields not on this form are kept.
 */
export async function saveWorkDetailsAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const user = await assertUser();
    if (!user.roles.includes("WORKER") || !["PENDING", "ACTIVE"].includes(user.status)) throw new AppError("Only worker accounts can add work details.");
    await rateLimit(`workdetails:${user.id}`, 30, 60 * 60);
    const current = await db.workerProfile.findUnique({
      where: { userId: user.id },
      select: { experienceSummary: true, qualifications: true, availabilityNote: true, skills: { select: { skillId: true } } },
    });
    if (!current) throw new AppError("Your worker profile was not found. Please contact support.");
    const raw = formToObject(form, ["areaIds"], ["seeksJobs", "offersServices"]);
    const parsed = workerProfileSchema.safeParse({
      ...raw,
      experienceSummary: current.experienceSummary ?? "",
      qualifications: current.qualifications ?? "",
      availabilityNote: current.availabilityNote ?? "",
      skillIds: current.skills.map((x) => x.skillId),
    });
    if (!parsed.success) return invalid(parsed.error);
    if (!parsed.data.seeksJobs && !parsed.data.offersServices) {
      return { ok: false, error: "Choose at least one: offering services, or looking for a job.", fieldErrors: { offersServices: ["Choose one"] } };
    }
    await updateWorkerProfile(user.id, parsed.data);

    // Optional main service, so customers find them under that category once approved.
    const categoryId = String(form.get("categoryId") ?? "");
    if (categoryId && parsed.data.offersServices) {
      const service = workerServiceSchema.safeParse({
        categoryId,
        title: String(form.get("serviceTitle") ?? "").trim() || parsed.data.headline || "My service",
        pricingMethod: parsed.data.pricingMethod,
        priceMin: raw.priceMin,
        priceMax: raw.priceMax,
      });
      if (!service.success) return invalid(service.error);
      await upsertWorkerService(user.id, service.data);
    }
    revalidatePath("/account-status");
    revalidatePath("/dashboard/profile");
    return { ok: true, message: "Work details saved. You can change them any time." };
  });
}
