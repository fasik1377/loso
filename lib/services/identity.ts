import "server-only";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { userCan } from "@/lib/domain/permissions";
import { idNumberProblem, needsBackSide, normalizeIdNumber, type NationalIdKind } from "@/lib/domain/national-id";
import { decryptField, encryptField, keyedHash } from "@/lib/security/field-crypto";
import { saveUpload } from "@/lib/services/files";
import type { SessionUser } from "@/lib/auth/session";

const MAX_DOCUMENTS = 10;

/** National ID is required before a member can build (edit) their profile. */
export async function hasNationalId(userId: string): Promise<boolean> {
  const p = await db.userProfile.findUnique({ where: { userId }, select: { nationalIdSubmittedAt: true } });
  return !!p?.nationalIdSubmittedAt;
}

export async function assertNationalId(userId: string): Promise<void> {
  if (!(await hasNationalId(userId))) throw new AppError("Add your National ID information first — it is required to build your profile.");
}

/**
 * Saves (or replaces) the member's National ID. The number is validated per ID type, encrypted
 * (AES-256-GCM) and fingerprinted (HMAC) so one ID can't back two accounts. Photos are private.
 * The number is never logged or written to the audit trail.
 */
export async function saveNationalId(user: SessionUser, input: { type: NationalIdKind; number: string; front: File | null; back: File | null }) {
  const normalized = normalizeIdNumber(input.number);
  const problem = idNumberProblem(input.type, normalized);
  if (problem) throw new AppError(problem);
  const hash = keyedHash(`${input.type}:${normalized}`);
  const taken = await db.userProfile.findFirst({ where: { nationalIdHash: hash, userId: { not: user.id } }, select: { id: true } });
  if (taken) throw conflict("This ID is already registered to another Looso account. If this is a mistake, contact support.");

  const existing = await db.userProfile.findUnique({ where: { userId: user.id }, select: { nationalIdType: true, nationalIdFrontFileId: true, nationalIdBackFileId: true } });
  // Photos can be kept when only re-saving the same ID type; a new ID type needs new photos.
  const sameType = existing?.nationalIdType === input.type;
  if (!input.front && !(sameType && existing?.nationalIdFrontFileId)) throw new AppError("Add a clear photo of the front of your ID.");
  if (needsBackSide(input.type) && !input.back && !(sameType && existing?.nationalIdBackFileId)) throw new AppError("Add a clear photo of the back of your ID.");

  const frontId = input.front ? await saveUpload(input.front, "ID_DOCUMENT", user.id) : existing!.nationalIdFrontFileId;
  const backId = needsBackSide(input.type) ? (input.back ? await saveUpload(input.back, "ID_DOCUMENT", user.id) : existing!.nationalIdBackFileId) : null;
  const data = {
    nationalIdType: input.type,
    nationalIdNumberEnc: encryptField(normalized),
    nationalIdLast4: normalized.slice(-4),
    nationalIdHash: hash,
    nationalIdFrontFileId: frontId,
    nationalIdBackFileId: backId,
    nationalIdSubmittedAt: new Date(),
  };
  await db.userProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  await audit({ actorId: user.id, action: "profile.national_id_saved", entityType: "User", entityId: user.id, metadata: { type: input.type } });
}

/** Full ID details for staff who verify identities. Every view is recorded in the audit log. */
export async function nationalIdForStaff(actor: SessionUser, userId: string) {
  if (!userCan(actor, "verifications.review")) throw forbidden();
  const p = await db.userProfile.findUnique({
    where: { userId },
    select: { nationalIdType: true, nationalIdNumberEnc: true, nationalIdFrontFileId: true, nationalIdBackFileId: true, nationalIdSubmittedAt: true },
  });
  if (!p?.nationalIdSubmittedAt || !p.nationalIdNumberEnc) return null;
  await audit({ actorId: actor.id, action: "user.national_id_viewed", entityType: "User", entityId: userId });
  return { type: p.nationalIdType!, number: decryptField(p.nationalIdNumberEnc), frontFileId: p.nationalIdFrontFileId, backFileId: p.nationalIdBackFileId, submittedAt: p.nationalIdSubmittedAt };
}

// ─── Profile documents (certificates, licences, letters) ────────────────────

export async function addProfileDocument(user: SessionUser, input: { kind: "CERTIFICATE" | "LICENSE" | "RECOMMENDATION" | "OTHER"; title: string; file: File }) {
  await assertNationalId(user.id);
  const count = await db.profileDocument.count({ where: { userId: user.id } });
  if (count >= MAX_DOCUMENTS) throw new AppError(`You can keep up to ${MAX_DOCUMENTS} documents. Remove one first.`);
  const fileId = await saveUpload(input.file, "CERTIFICATE", user.id);
  await db.profileDocument.create({ data: { userId: user.id, kind: input.kind, title: input.title, fileId } });
}

export async function removeProfileDocument(user: SessionUser, id: string) {
  const r = await db.profileDocument.deleteMany({ where: { id, userId: user.id } });
  if (r.count === 0) throw notFound();
}
