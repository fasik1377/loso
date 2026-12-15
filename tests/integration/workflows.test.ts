/**
 * End-to-end business workflows against a real PostgreSQL database (DATABASE_URL).
 * Each test creates its own uniquely-numbered users, so it can run against a dev database.
 * Skipped automatically when DATABASE_URL is not set.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/auth/session";

const enabled = !!process.env.DATABASE_URL;
const run = Math.floor(Math.random() * 900000 + 100000); // unique phone block per run
let seq = 0;
const phone = () => `+25195${String(run % 1000).padStart(3, "0")}${String(seq++).padStart(4, "0")}`;

describe.skipIf(!enabled)("workflows (database)", async () => {
  const { db } = await import("@/lib/db");
  const auth = await import("@/lib/services/auth");
  const accounts = await import("@/lib/services/accounts");
  const jobs = await import("@/lib/services/jobs");
  const sr = await import("@/lib/services/service-requests");
  const messaging = await import("@/lib/services/messaging");
  const files = await import("@/lib/services/files");
  const { jobSchema } = await import("@/lib/validation/schemas");

  const created: string[] = [];

  async function sessionUser(id: string): Promise<SessionUser> {
    const u = await db.user.findUniqueOrThrow({ where: { id }, include: { roles: true } });
    const roles = u.roles.map((r) => r.role);
    const { effectivePermissions } = await import("@/lib/domain/permissions");
    return {
      id: u.id,
      fullName: u.fullName,
      phone: u.phone,
      email: u.email,
      status: u.status,
      roles,
      permissions: effectivePermissions(roles, { customized: u.permissionsCustomized ?? false, list: u.staffPermissions ?? [] }),
      mustChangePassword: u.mustChangePassword ?? false,
      sessionId: "test",
    };
  }

  async function register(accountType: "WORKER" | "CUSTOMER" | "EMPLOYER", extra: Record<string, unknown> = {}) {
    const { userId } = await auth.registerUser({
      accountType,
      fullName: `Test ${accountType} ${run}`,
      phone: phone(),
      email: undefined,
      password: "Password123",
      confirmPassword: "Password123",
      seeksJobs: true,
      offersServices: true,
      employerType: "COMPANY",
      companyName: accountType === "EMPLOYER" ? `Test Co ${run}` : undefined,
      acceptTerms: true,
      ...extra,
    } as never);
    created.push(userId);
    return userId;
  }

  /** A registered customer that an administrator has approved. */
  async function activeCustomer() {
    const id = await register("CUSTOMER");
    await db.user.update({ where: { id }, data: { status: "ACTIVE", activatedAt: new Date() } });
    return sessionUser(id);
  }

  async function staff(role: "ADMIN" | "MODERATOR" = "ADMIN") {
    const u = await db.user.create({
      data: { fullName: `Test ${role}`, phone: phone(), passwordHash: "x", status: "ACTIVE", roles: { create: [{ role }] } },
    });
    created.push(u.id);
    return sessionUser(u.id);
  }

  async function activeWorker() {
    const id = await register("WORKER");
    await db.registrationPayment.update({ where: { userId: id }, data: { status: "WAIVED" } });
    await db.verificationSubmission.create({ data: { userId: id, status: "APPROVED" } });
    await db.user.update({ where: { id }, data: { status: "ACTIVE" } });
    const cat = await db.serviceCategory.findFirst({ where: { active: true } });
    const category = cat ?? (await db.serviceCategory.create({ data: { name: `Cat ${run}`, slug: `cat-${run}` } }));
    const wp = await db.workerProfile.findUniqueOrThrow({ where: { userId: id } });
    await db.workerService.create({ data: { workerId: wp.id, categoryId: category.id, title: "Test service" } });
    return { user: await sessionUser(id), categoryId: category.id };
  }

  beforeAll(async () => {
    // Ensure a non-zero fee so the payment gate is exercised.
    await db.platformSetting.upsert({ where: { key: "registrationFeeMinor" }, create: { key: "registrationFeeMinor", value: 20000 }, update: { value: 20000 } });
  });

  afterAll(async () => {
    await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: created } }, { entityId: { in: created } }] } });
    await db.job.deleteMany({ where: { postedById: { in: created } } });
    await db.jobLead.deleteMany({ where: { OR: [{ workerId: { in: created } }, { customerId: { in: created } }] } });
    // Support chats are owned by (not linked to) their member, so remove them explicitly.
    const support = await db.conversation.findMany({ where: { kind: "SUPPORT", ownerId: { in: created } }, select: { id: true } });
    await db.message.deleteMany({ where: { conversationId: { in: support.map((c) => c.id) } } });
    await db.conversation.deleteMany({ where: { id: { in: support.map((c) => c.id) } } });
    // Per user (not one bulk delete): on MongoDB Prisma emulates cascades, and a bulk delete can
    // outlast the transaction window on a high-latency connection. A few run side by side so the
    // cleanup finishes in time; a failed delete is retried once.
    const queue = [...created];
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        await db.user.delete({ where: { id } }).catch(() => db.user.delete({ where: { id } }).catch(() => undefined));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    await db.$disconnect();
  }, 1_500_000); // cleanup of emulated cascades is slow over high-latency links

  it("worker registration: pending → payment verified → documents approved → activated", async () => {
    const admin = await staff();
    const id = await register("WORKER");
    let snap = await accounts.getAccountSnapshot(id);
    expect(snap.user.status).toBe("PENDING");
    expect(snap.stage).toBe("PENDING_PAYMENT");
    expect(snap.payment?.amountMinor).toBe(20000);

    // Cannot activate before payment & verification.
    await expect(accounts.activateUser(admin, id)).rejects.toThrow(/payment/i);

    // The worker only says how they paid; no reference or proof is needed (staff confirm the payment).
    const { reference } = await accounts.submitManualPayment(id, { method: "telebirr_transfer" });
    expect(reference).toMatch(/^LOOSO-[A-Z0-9]{10}$/);
    // Double submit while under review is rejected.
    await expect(accounts.submitManualPayment(id, { method: "bank_transfer" })).rejects.toThrow(/under review/);

    snap = await accounts.getAccountSnapshot(id);
    expect(snap.stage).toBe("PAYMENT_UNDER_REVIEW");
    await accounts.reviewRegistrationPayment(admin, snap.payment!.id, "verify");
    // Re-processing the same payment is refused (idempotency).
    await expect(accounts.reviewRegistrationPayment(admin, snap.payment!.id, "verify")).rejects.toThrow();

    snap = await accounts.getAccountSnapshot(id);
    expect(snap.payment?.status).toBe("VERIFIED");
    expect(snap.payment?.receiptNumber).toMatch(/^LOOSO-R-/);
    expect(snap.user.status).toBe("PENDING"); // payment alone does not activate
    expect(snap.stage).toBe("PENDING_DOCUMENTS");
    await expect(accounts.activateUser(admin, id)).rejects.toThrow(/verification/i);

    const doc = await db.storedFile.create({ data: { ownerId: id, storageKey: `test/${run}/id.pdf`, originalName: "id.pdf", mimeType: "application/pdf", sizeBytes: 10, purpose: "ID_DOCUMENT" } });
    await accounts.submitVerification(id, { documents: [{ fileId: doc.id, kind: "NATIONAL_ID" }] });
    const sub = await db.verificationSubmission.findFirstOrThrow({ where: { userId: id } });
    await accounts.reviewVerification(admin, sub.id, "approve");
    await accounts.activateUser(admin, id);

    const user = await db.user.findUniqueOrThrow({ where: { id } });
    expect(user.status).toBe("ACTIVE");
    expect(user.activatedById).toBe(admin.id);
    expect(await db.auditLog.count({ where: { entityId: id, action: "user.activate", actorId: admin.id } })).toBe(1);
    expect(await db.notification.count({ where: { userId: id, type: "ACCOUNT" } })).toBeGreaterThan(0);
  });

  it("rejections require a reason and staff cannot review their own records", async () => {
    const admin = await staff();
    const id = await register("WORKER");
    await accounts.submitManualPayment(id, { method: "bank_transfer" });
    const p = await db.registrationPayment.findUniqueOrThrow({ where: { userId: id } });
    await expect(accounts.reviewRegistrationPayment(admin, p.id, "reject")).rejects.toThrow(/reason/i);
    await accounts.reviewRegistrationPayment(admin, p.id, "reject", "Payment not found on the statement");
    expect((await accounts.getAccountSnapshot(id)).stage).toBe("PAYMENT_REJECTED");
    // The user can pay again and resubmit.
    await accounts.submitManualPayment(id, { method: "cash_office" });
    expect((await accounts.getAccountSnapshot(id)).stage).toBe("PAYMENT_UNDER_REVIEW");

    await expect(accounts.setAccountStatus(admin, admin.id, "suspend", "x")).rejects.toThrow(/own account/);
  });

  it("admins create, edit and delete ads; the recorded payment survives deletion", async () => {
    const ads = await import("@/lib/services/ads");
    const { staffAdvertisementSchema, staffAdvertisementUpdateSchema } = await import("@/lib/validation/schemas");
    const admin = await staff();
    const today = new Date().toLocaleDateString("en-CA");
    const nextMonth = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString("en-CA");
    const ref = `ADTEST-${run}`;
    const ad = await ads.createStaffAdvertisement(
      admin,
      staffAdvertisementSchema.parse({ businessName: `Test Biz ${run}`, title: "Grand opening sale", startsAt: today, endsAt: nextMonth, slots: ["HOME"], charge: "500", paymentMethod: "bank_transfer", paymentReference: ref }),
      null,
    );
    expect((await ads.activeAdsFor("HOME", 50)).some((a) => a.id === ad.id)).toBe(true);

    // Edit: new headline, moved from the homepage to the jobs page.
    await ads.updateStaffAdvertisement(
      admin,
      ad.id,
      staffAdvertisementUpdateSchema.parse({ businessName: `Test Biz ${run}`, title: "Grand opening — 20% off", startsAt: today, endsAt: nextMonth, slots: ["JOBS", "SERVICES"] }),
      { newFileId: null, remove: false },
    );
    const edited = await db.advertisement.findUniqueOrThrow({ where: { id: ad.id }, include: { placements: true } });
    expect(edited.title).toBe("Grand opening — 20% off");
    expect(edited.placements.map((p) => p.slot).sort()).toEqual(["JOBS", "SERVICES"]);
    expect(edited.chargeMinor).toBe(50_000); // the fee is never changed by an edit
    expect((await ads.activeAdsFor("HOME", 50)).some((a) => a.id === ad.id)).toBe(false);
    expect((await ads.activeAdsFor("JOBS", 50)).some((a) => a.id === ad.id)).toBe(true);

    await ads.deleteAdvertisement(admin, ad.id);
    expect(await db.advertisement.findUnique({ where: { id: ad.id } })).toBeNull();
    expect(await db.advertisementPlacement.count({ where: { advertisementId: ad.id } })).toBe(0);
    const payment = await db.paymentTransaction.findFirstOrThrow({ where: { providerReference: ref } });
    expect(payment.amountMinor).toBe(50_000); // kept for the accounts
    expect(await db.auditLog.count({ where: { entityId: ad.id, action: "ad.delete", actorId: admin.id } })).toBe(1);
    await db.paymentTransaction.delete({ where: { id: payment.id } }); // test cleanup
  });

  it("super admin creates admins and controls each privilege; nobody can change themselves or the super admin", async () => {
    const staffSvc = await import("@/lib/services/staff");
    const { effectivePermissions } = await import("@/lib/domain/permissions");
    const superId = (await db.user.create({ data: { fullName: "Test Super", phone: phone(), passwordHash: "x", status: "ACTIVE", roles: { create: [{ role: "SUPER_ADMIN" }] } } })).id;
    created.push(superId);
    const superAdmin = await sessionUser(superId);
    const plainAdmin = await staff("ADMIN");

    const { userId, tempPassword } = await staffSvc.createStaffAccount(superAdmin, { fullName: "New Admin", phone: phone(), role: "ADMIN", permissions: ["support.chat", "roles.manage"] });
    created.push(userId);
    expect(tempPassword.length).toBeGreaterThanOrEqual(14);
    let u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { roles: true } });
    expect(u.mustChangePassword).toBe(true);
    const perms = () => effectivePermissions(u.roles.map((r) => r.role), { customized: u.permissionsCustomized ?? false, list: u.staffPermissions });
    expect(perms()).toEqual(["admin.access", "support.chat"]); // roles.manage can never be delegated

    await staffSvc.updateStaffAccess(superAdmin, userId, "MODERATOR", ["payments.review"]);
    u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { roles: true } });
    expect(u.roles.map((r) => r.role)).toEqual(["MODERATOR"]);
    expect(perms()).toEqual(["admin.access", "payments.review"]);

    await expect(staffSvc.createStaffAccount(plainAdmin, { fullName: "X", phone: phone(), role: "ADMIN", permissions: [] })).rejects.toThrow(/super admin/);
    await expect(staffSvc.updateStaffAccess(superAdmin, superId, "ADMIN", [])).rejects.toThrow(/own access/);
    await db.session.create({ data: { tokenHash: `t-${run}-${userId}`, userId, expiresAt: new Date(Date.now() + 3_600_000) } });
    await staffSvc.removeStaff(superAdmin, userId);
    u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { roles: true } });
    expect(u.roles).toHaveLength(0);
    expect(u.status).toBe("DEACTIVATED");
    expect(await db.session.count({ where: { userId } })).toBe(0); // signed out everywhere
    expect(await db.auditLog.count({ where: { actorId: superId, action: { in: ["staff.create", "staff.access_update", "staff.remove"] } } })).toBe(3);
  });

  it("admins confirm cash or transfer payments (even without “I have paid”) and manage members: password, sign-out, details, delete", async () => {
    const ua = await import("@/lib/services/user-admin");
    const { verifyPassword } = await import("@/lib/auth/password");
    const admin = await staff("ADMIN");

    // Cash handed over in person: the worker never pressed "I have paid".
    const w1 = await register("WORKER");
    const r1 = await ua.recordPaymentReceived(admin, w1, { method: "cash_office", note: "Received at the office" });
    expect(r1.receiptNumber).toMatch(/^LOOSO-R-/);
    let snap = await accounts.getAccountSnapshot(w1);
    expect(snap.payment?.status).toBe("VERIFIED");
    expect(snap.payment?.transactions).toHaveLength(1);
    expect(snap.payment?.transactions[0]).toMatchObject({ status: "SUCCEEDED", method: "cash_office", verifiedById: admin.id });
    expect(snap.stage).toBe("PENDING_DOCUMENTS");
    await expect(ua.recordPaymentReceived(admin, w1, { method: "cash_office" })).rejects.toThrow(/already confirmed/);
    expect(await db.notification.count({ where: { userId: w1, type: "PAYMENT" } })).toBe(1);
    expect(await db.auditLog.count({ where: { actorId: admin.id, action: "payment.record_received" } })).toBe(1);

    // Transfer the worker already reported, documents already approved: confirm + approve in one step.
    const w2 = await register("WORKER");
    await accounts.submitManualPayment(w2, { method: "telebirr_transfer" });
    await db.verificationSubmission.create({ data: { userId: w2, status: "APPROVED" } });
    const r2 = await ua.recordPaymentReceived(admin, w2, { method: "bank_transfer", activate: true });
    expect(r2.activated).toBe(true);
    snap = await accounts.getAccountSnapshot(w2);
    expect(snap.user.status).toBe("ACTIVE");
    expect(snap.payment?.transactions).toHaveLength(1); // the reported one was confirmed, not duplicated
    expect(snap.payment?.transactions[0]).toMatchObject({ status: "SUCCEEDED", method: "bank_transfer" });
    await expect(ua.recordPaymentReceived(admin, admin.id, { method: "cash_office" })).rejects.toThrow(/own payment/);


    // New members page: one "Approve" confirms cash, records the in-person ID check and activates.
    const w3 = await register("WORKER");
    await expect(ua.approveMember(admin, w3, { idCheckedInPerson: true })).rejects.toThrow(/how the registration fee was paid/);
    await expect(ua.approveMember(admin, w3, { paymentMethod: "cash_office" })).rejects.toThrow(/identity/i);
    const ok = await ua.approveMember(admin, w3, { paymentMethod: "cash_office", idCheckedInPerson: true, note: "Paid 200 birr at the office" });
    expect(ok).toEqual({ paymentConfirmed: true, identity: "in_person" });
    snap = await accounts.getAccountSnapshot(w3);
    expect(snap.user.status).toBe("ACTIVE");
    expect(snap.payment?.status).toBe("VERIFIED");
    expect(snap.verification?.status).toBe("APPROVED");
    expect(await db.auditLog.count({ where: { actorId: admin.id, action: { in: ["payment.record_received", "verification.in_person", "user.activate"] }, OR: [{ entityId: w3 }, { metadata: { equals: { userId: w3 } } }, { entityId: snap.payment!.id }] } })).toBeGreaterThanOrEqual(2);
    await expect(ua.approveMember(admin, w3, {})).rejects.toThrow(/waiting for approval/);

    // Step by step on the New members page: 1. Fee, 2. ID check, 3. Approve.
    const w4 = await register("WORKER");
    await expect(ua.confirmIdentity(admin, w4, { how: "documents" })).rejects.toThrow(/not uploaded/);
    await ua.recordPaymentReceived(admin, w4, { method: "cash_office" });
    expect(await ua.confirmIdentity(admin, w4, { how: "in_person", note: "Saw the ID card" })).toBe("in_person");
    snap = await accounts.getAccountSnapshot(w4);
    expect(snap.verification?.status).toBe("APPROVED");
    expect(snap.user.status).toBe("PENDING"); // the ID step alone does not approve the account
    await expect(ua.confirmIdentity(admin, w4, { how: "in_person" })).rejects.toThrow(/already approved/);
    expect(await ua.approveMember(admin, w4, {})).toEqual({ paymentConfirmed: false, identity: "already" });
    expect((await accounts.getAccountSnapshot(w4)).user.status).toBe("ACTIVE");

    // Password reset by an admin: temporary password, must change it, signed out everywhere.
    await db.session.create({ data: { tokenHash: `ua-${run}-${w2}`, userId: w2, expiresAt: new Date(Date.now() + 3_600_000) } });
    const temp = await ua.adminResetPassword(admin, w2);
    const after = await db.user.findUniqueOrThrow({ where: { id: w2 } });
    expect(await verifyPassword(temp, after.passwordHash)).toBe(true);
    expect(after.mustChangePassword).toBe(true);
    expect(await db.session.count({ where: { userId: w2 } })).toBe(0);

    // Edit details: phone stays unique; only the changed field names are audited.
    const otherPhone = (await db.user.findUniqueOrThrow({ where: { id: w1 } })).phone;
    await expect(ua.adminUpdateDetails(admin, w2, { fullName: "Renamed Worker", phone: otherPhone })).rejects.toThrow(/already uses this phone/);
    await ua.adminUpdateDetails(admin, w2, { fullName: "Renamed Worker", phone: after.phone });
    expect((await db.user.findUniqueOrThrow({ where: { id: w2 } })).fullName).toBe("Renamed Worker");
    const log = await db.auditLog.findFirstOrThrow({ where: { actorId: admin.id, action: "user.details_update" } });
    expect(log.metadata).toEqual({ changed: ["name"] });

    // Ordinary admins can't touch other admins or the super admin; nobody acts on themselves.
    const otherAdmin = await staff("ADMIN");
    await expect(ua.adminResetPassword(admin, otherAdmin.id)).rejects.toThrow(/super admin/);
    await expect(ua.adminSignOutEverywhere(admin, admin.id)).rejects.toThrow(/own account/);

    // Permanent delete: needs a reason, removes the account and its data, keeps an audit record.
    await expect(ua.deleteUserPermanently(admin, w1, "")).rejects.toThrow(/reason/);
    await ua.deleteUserPermanently(admin, w1, "Duplicate test account");
    expect(await db.user.findUnique({ where: { id: w1 } })).toBeNull();
    expect(await db.registrationPayment.count({ where: { userId: w1 } })).toBe(0);
    expect(await db.auditLog.count({ where: { action: "user.delete", entityId: w1, actorId: admin.id } })).toBe(1);
  });

  it("National ID is encrypted, unique per person, readable only by verifying staff, and required to build a profile", async () => {
    const identity = await import("@/lib/services/identity");
    const png = () => new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], "id.png", { type: "image/png" });
    const a = await activeCustomer();
    const b = await activeCustomer();
    await expect(identity.assertNationalId(a.id)).rejects.toThrow(/National ID/);

    const number = `${run}${run}`.slice(0, 12).padEnd(12, "7");
    await identity.saveNationalId(a, { type: "FAYDA", number, front: png(), back: png() });
    const p = await db.userProfile.findUniqueOrThrow({ where: { userId: a.id } });
    expect(p.nationalIdNumberEnc).toMatch(/^v1:/);
    expect(p.nationalIdNumberEnc).not.toContain(number); // never stored in clear
    expect(p.nationalIdLast4).toBe(number.slice(-4));
    await identity.assertNationalId(a.id);

    // The same ID can't back a second account (even typed with spaces).
    await expect(identity.saveNationalId(b, { type: "FAYDA", number: `${number.slice(0, 4)} ${number.slice(4)}`, front: png(), back: png() })).rejects.toThrow(/another Looso account/);
    // Only staff who verify identities can read it, and the view is audited.
    await expect(identity.nationalIdForStaff(await staff("MODERATOR"), a.id)).resolves.toMatchObject({ number }); // moderators verify by default
    const noVerify = await staff("ADMIN");
    await db.user.update({ where: { id: noVerify.id }, data: { permissionsCustomized: true, staffPermissions: ["admin.access", "support.chat"] } });
    const { effectivePermissions } = await import("@/lib/domain/permissions");
    await expect(identity.nationalIdForStaff({ ...noVerify, permissions: effectivePermissions(noVerify.roles, { customized: true, list: ["admin.access", "support.chat"] }) }, a.id)).rejects.toThrow();
    expect(await db.auditLog.count({ where: { entityId: a.id, action: "user.national_id_viewed" } })).toBe(1);
  });

  it("location: workers share it, customers find the nearest, stopping removes it", async () => {
    const location = await import("@/lib/services/location");
    const workersSvc = await import("@/lib/services/workers");
    const leadsSvc = await import("@/lib/services/leads");
    const hawassa = { lat: 7.0621, lng: 38.4764 };
    const near = await activeWorker();
    const far = await activeWorker();
    for (const w of [near.user, far.user]) await db.userProfile.update({ where: { userId: w.id }, data: { nationalIdSubmittedAt: new Date() } });

    await expect(location.updateWorkerLocation(near.user, { lat: 51.5, lng: -0.12 })).rejects.toThrow(/outside Ethiopia/);
    await location.updateWorkerLocation(near.user, { lat: hawassa.lat + 0.005, lng: hawassa.lng }); // ≈ 0.6 km
    await location.updateWorkerLocation(far.user, { lat: hawassa.lat + 0.06, lng: hawassa.lng }); // ≈ 6.7 km

    const found = await location.nearbyWorkers(hawassa, 10, 50);
    const mine = found.filter((w) => w.userId === near.user.id || w.userId === far.user.id);
    expect(mine.map((w) => w.userId)).toEqual([near.user.id, far.user.id]); // closest first
    expect(mine[0]!.distanceKm).toBeLessThan(1);
    expect((await location.nearbyWorkers(hawassa, 2, 50)).some((w) => w.userId === far.user.id)).toBe(false); // radius

    const search = await workersSvc.searchWorkers({ near: hawassa, sort: "near", radiusKm: 10 }, 50);
    const order = search.workers.filter((w) => w.userId === near.user.id || w.userId === far.user.id).map((w) => w.userId);
    expect(order).toEqual([near.user.id, far.user.id]);
    expect(search.workers.find((w) => w.userId === near.user.id)!.distanceKm).toBeLessThan(1);

    // A caller can share their location with the worker for directions.
    const lead = await leadsSvc.createJobLead(null, { workerId: near.user.id, categoryId: near.categoryId, description: "Need help moving furniture", name: "Map Caller", phone: phone(), location: hawassa });
    const saved = await db.jobLead.findUniqueOrThrow({ where: { id: lead.leadId } });
    expect([saved.customerLat, saved.customerLng]).toEqual([hawassa.lat, hawassa.lng]);

    await location.stopSharingLocation(near.user);
    const stopped = await db.workerProfile.findUniqueOrThrow({ where: { userId: near.user.id } });
    expect([stopped.shareLocation, stopped.latitude, stopped.longitude]).toEqual([false, null, null]);
    expect((await location.nearbyWorkers(hawassa, 10, 50)).some((w) => w.userId === near.user.id)).toBe(false);
  });

  it("one phone number = one account, whatever format it is typed in", async () => {
    const id = await register("CUSTOMER");
    const { phone: e164 } = await db.user.findUniqueOrThrow({ where: { id } });
    expect(await auth.isPhoneRegistered(e164)).toBe(true);
    const local = `0${e164.slice(4)}`; // +2519XXXXXXXX → 09XXXXXXXX
    const { registerSchema } = await import("@/lib/validation/schemas");
    for (const typed of [local, e164, `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`]) {
      const data = registerSchema.parse({
        accountType: "CUSTOMER",
        fullName: "Duplicate Person",
        phone: typed,
        password: "Password123",
        confirmPassword: "Password123",
        acceptTerms: true,
      });
      expect(data.phone).toBe(e164); // normalized to the same E.164 number
      await expect(auth.registerUser(data)).rejects.toThrow(/already exists/);
    }
  });

  it("customers sign up free and are active immediately (no fee, no approval)", async () => {
    const id = await register("CUSTOMER");
    const snap = await accounts.getAccountSnapshot(id);
    expect(snap.user.status).toBe("ACTIVE");
    expect(snap.stage).toBe("ACTIVE");
    expect(snap.payment).toBeNull();
    // Workers still wait for approval.
    expect((await accounts.getAccountSnapshot(await register("WORKER"))).user.status).toBe("PENDING");
  });

  it("call for a job: visitors call without an account; signing up later links the request so they can rate", async () => {
    const leads = await import("@/lib/services/leads");
    const { user: worker, categoryId } = await activeWorker();
    await db.userProfile.update({ where: { userId: worker.id }, data: { nationalIdSubmittedAt: new Date(), phoneVisibility: "PUBLIC" } });

    // A visitor (no account) asks for a job and gets the worker's number (worker allows calls).
    const callerPhone = phone();
    const r = await leads.createJobLead(null, { workerId: worker.id, categoryId, description: "Leaking pipe under the sink", preferredTime: "Today", name: "Visitor Caller", phone: callerPhone });
    expect(r.phone).toBe(worker.phone);
    expect(r.serviceRequestId).toBeNull();
    expect(await db.notification.count({ where: { userId: worker.id, link: "/dashboard/leads" } })).toBe(1);
    // A repeat request updates the same lead instead of spamming the worker.
    await leads.createJobLead(null, { workerId: worker.id, categoryId, description: "Leaking pipe under the sink, urgent", name: "Visitor Caller", phone: callerPhone });
    expect(await leads.countNewLeads(worker.id)).toBe(1);

    // Private numbers: a call-back is requested instead.
    await db.userProfile.update({ where: { userId: worker.id }, data: { phoneVisibility: "HIDDEN" } });
    const hidden = await leads.createJobLead(null, { workerId: worker.id, categoryId, description: "Install a new kitchen tap", name: "Second Caller", phone: phone() });
    expect(hidden.phone).toBeNull();

    // The visitor signs up with the same phone: the request becomes a tracked job on their account.
    const customerId = await register("CUSTOMER", { phone: callerPhone });
    const lead = await db.jobLead.findFirstOrThrow({ where: { customerPhone: callerPhone } });
    expect(lead.customerId).toBe(customerId);
    expect(lead.serviceRequestId).toBeTruthy();

    // Worker marks them hired → the job is accepted; after completion the customer can rate.
    await leads.updateLeadStatus(worker, lead.id, "HIRED");
    const job = await db.serviceRequest.findUniqueOrThrow({ where: { id: lead.serviceRequestId! } });
    expect(job.status).toBe("ACCEPTED");
    const customer = await sessionUser(customerId);
    await sr.transitionServiceRequest(worker, job.id, "start");
    await sr.transitionServiceRequest(worker, job.id, "markFinished");
    await sr.transitionServiceRequest(customer, job.id, "confirmComplete");
    await sr.createReview(customer, { serviceRequestId: job.id, rating: 5, comment: "Fixed quickly after my call." });
    expect((await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } })).ratingCount).toBe(1);
  });

  it("service request lifecycle and one review per completed request", async () => {
    const { user: worker, categoryId } = await activeWorker();
    const customer = await activeCustomer();
    const stranger = await activeCustomer();

    const req = await sr.createServiceRequest(customer, { workerId: worker.id, categoryId, title: "Fix sink", description: "Kitchen sink is leaking badly", preferredAt: undefined, locationId: undefined, addressDetail: undefined, budget: undefined }, []);
    expect(req.status).toBe("REQUESTED");

    // Not a participant → not found; customer cannot accept; cannot review before completion.
    await expect(sr.getServiceRequestFor(stranger, req.id)).rejects.toThrow();
    await expect(sr.transitionServiceRequest(customer, req.id, "accept")).rejects.toThrow();
    await expect(sr.createReview(customer, { serviceRequestId: req.id, rating: 5, comment: undefined })).rejects.toThrow(/completed/);

    await sr.transitionServiceRequest(worker, req.id, "accept");
    await sr.transitionServiceRequest(worker, req.id, "start");
    await sr.transitionServiceRequest(worker, req.id, "markFinished");
    await expect(sr.transitionServiceRequest(worker, req.id, "confirmComplete")).rejects.toThrow();
    await sr.transitionServiceRequest(customer, req.id, "confirmComplete");

    await expect(sr.createReview(worker, { serviceRequestId: req.id, rating: 5, comment: undefined })).rejects.toThrow();
    await expect(sr.createReview(stranger, { serviceRequestId: req.id, rating: 1, comment: undefined })).rejects.toThrow();
    await sr.createReview(customer, { serviceRequestId: req.id, rating: 4, comment: "Good work" });
    await expect(sr.createReview(customer, { serviceRequestId: req.id, rating: 5, comment: undefined })).rejects.toThrow(/already/);

    const wp = await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } });
    expect(Number(wp.ratingAverage)).toBe(4);
    expect(wp.ratingCount).toBe(1);
    expect(wp.completedCount).toBe(1);

    // Hiding a review recomputes the aggregate.
    const admin = await staff("MODERATOR");
    const review = await db.review.findUniqueOrThrow({ where: { serviceRequestId: req.id } });
    await sr.moderateReview(admin, review.id, true, "Policy violation");
    const after = await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } });
    expect(after.ratingCount).toBe(0);
    expect(after.ratingAverage).toBeNull();
  });

  it("detailed reviews feed the ranking; the worker can reply; hiding recomputes", async () => {
    const { user: worker, categoryId } = await activeWorker();
    const customer = await activeCustomer();
    const before = (await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } })).rankScore ?? 0;

    const req = await sr.createServiceRequest(customer, { workerId: worker.id, categoryId, title: "Fix lights", description: "Two lights in the kitchen stopped working", preferredAt: undefined, locationId: undefined, addressDetail: undefined, budget: undefined }, []);
    for (const step of ["accept", "start", "markFinished"] as const) await sr.transitionServiceRequest(worker, req.id, step);
    await sr.transitionServiceRequest(customer, req.id, "confirmComplete");
    // The customer is invited to rate the work.
    expect(await db.notification.count({ where: { userId: customer.id, type: "REVIEW", link: `/dashboard/service-requests/${req.id}` } })).toBe(1);

    const { reviewSchema } = await import("@/lib/validation/schemas");
    await sr.createReview(
      customer,
      reviewSchema.parse({ serviceRequestId: req.id, rating: "5", comment: "Arrived on time and fixed everything quickly. Very professional.", qualityRating: "5", punctualityRating: "5", communicationRating: "4", valueRating: "", recommend: "yes" }),
    );
    const review = await db.review.findUniqueOrThrow({ where: { serviceRequestId: req.id } });
    expect([review.qualityRating, review.punctualityRating, review.communicationRating, review.valueRating, review.recommend]).toEqual([5, 5, 4, null, true]);

    const after = await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } });
    expect(after.ratingCount).toBe(1);
    expect(after.recommendCount).toBe(1);
    expect(after.rankScore ?? 0).toBeGreaterThan(before);

    // Only the reviewed worker may reply.
    await expect(sr.replyToReview(customer, { reviewId: review.id, reply: "Thanks!" })).rejects.toThrow();
    await sr.replyToReview(worker, { reviewId: review.id, reply: "Thank you, happy to help again!" });
    expect((await db.review.findUniqueOrThrow({ where: { id: review.id } })).workerReply).toBe("Thank you, happy to help again!");

    // Hiding the review removes it from the ranking.
    await sr.moderateReview(await staff("MODERATOR"), review.id, true, "Test hide");
    const hidden = await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } });
    expect(hidden.ratingCount).toBe(0);
    expect(hidden.rankScore ?? 0).toBeLessThan(after.rankScore ?? 0);
  });

  it("super admin adds workers, companies and customers; others cannot", async () => {
    const { createMemberByAdmin } = await import("@/lib/services/member-create");
    const { verifyPassword } = await import("@/lib/auth/password");
    const superUser = await db.user.create({ data: { fullName: `Test SUPER ${run}`, phone: phone(), passwordHash: "x", status: "ACTIVE", roles: { create: [{ role: "SUPER_ADMIN" }] } } });
    created.push(superUser.id);
    const sup = await sessionUser(superUser.id);
    const admin = await staff("ADMIN");
    const add = async (d: Parameters<typeof createMemberByAdmin>[1]) => {
      const r = await createMemberByAdmin(sup, d);
      created.push(r.userId);
      return r;
    };

    await expect(createMemberByAdmin(admin, { type: "CUSTOMER", fullName: "Test Nope", phone: phone() })).rejects.toThrow(/super admin/);

    // Worker who paid cash and showed their ID at the office: active right away, must change password.
    const w = await add({ type: "WORKER", fullName: `Test Added Worker ${run}`, phone: phone(), offersServices: true, seeksJobs: false, headline: "Makeup artist", fee: "cash_office", idCheckedInPerson: true });
    expect(w.active).toBe(true);
    const wu = await db.user.findUniqueOrThrow({ where: { id: w.userId }, include: { registrationPayments: true, verifications: true, workerProfile: true } });
    expect(wu).toMatchObject({ status: "ACTIVE", mustChangePassword: true, activatedById: sup.id });
    expect(wu.registrationPayments[0]?.status).toBe("VERIFIED");
    expect(wu.verifications[0]?.status).toBe("APPROVED");
    expect(wu.workerProfile).toMatchObject({ offersServices: true, headline: "Makeup artist" });
    expect(await verifyPassword(w.tempPassword, wu.passwordHash)).toBe(true);

    // Worker who will pay later: waits under New members.
    const later = await add({ type: "WORKER", fullName: `Test Later Worker ${run}`, phone: phone(), offersServices: true, seeksJobs: true, fee: "later", idCheckedInPerson: true });
    expect(later.active).toBe(false);
    expect(later.pendingReason).toMatch(/payment/i);
    expect((await db.user.findUniqueOrThrow({ where: { id: later.userId } })).status).toBe("PENDING");

    // Company that paid its 500 birr fee in cash, licence checked: verified and active.
    const { getSettings } = await import("@/lib/settings");
    const settings = await getSettings();
    const co = await add({ type: "EMPLOYER", fullName: `Test Added Employer ${run}`, phone: phone(), companyName: `Test Added Co ${run}`, fee: "cash_office", licenceChecked: true });
    expect(co.active).toBe(true);
    expect((await db.company.findFirstOrThrow({ where: { ownerId: co.userId } })).status).toBe("APPROVED");
    expect(await db.registrationPayment.findUniqueOrThrow({ where: { userId: co.userId } })).toMatchObject({ status: "VERIFIED", amountMinor: 300_00 }) // company verification, 1–99 employees;
    // Company that will pay later: waits for its fee even with the licence checked.
    const coLater = await add({ type: "EMPLOYER", fullName: `Test Later Employer ${run}`, phone: phone(), companyName: `Test Later Co ${run}`, fee: "later", licenceChecked: true });
    expect(coLater.active).toBe(false);
    expect(coLater.pendingReason).toMatch(/payment/i);

    // Customer: active; a phone number can only be used once.
    const cphone = phone();
    const c = await add({ type: "CUSTOMER", fullName: `Test Added Customer ${run}`, phone: cphone });
    expect(c.active).toBe(true);
    await expect(createMemberByAdmin(sup, { type: "CUSTOMER", fullName: "Test Dup", phone: cphone })).rejects.toThrow(/already belongs/);
    expect(await db.auditLog.count({ where: { actorId: sup.id, action: "user.create_by_admin" } })).toBe(5);

    // Let the teardown delete the super admin (accounts it activated point at it).
    await db.user.updateMany({ where: { activatedById: sup.id }, data: { activatedById: null } });
  });

  it("pricing: single job post, job promotion, vacancy limit, featured provider and sponsored membership", async () => {
    const ps = await import("@/lib/services/job-plans");
    const ua = await import("@/lib/services/user-admin");
    const admin = await staff("ADMIN");
    const employer = await sessionUser(await register("EMPLOYER"));
    const company = await db.company.findFirstOrThrow({ where: { ownerId: employer.id } });
    expect(company.sizeBand).toBe("SMALL");
    await db.company.update({ where: { id: company.id }, data: { status: "APPROVED" } });
    await db.user.update({ where: { id: employer.id }, data: { status: "ACTIVE" } });
    const emp = await sessionUser(employer.id);
    const input = jobSchema.parse({ title: "Test pricing job", description: "A job to test paid single posts and promotions.", employmentType: "FULL_TIME", experienceLevel: "ENTRY", workplaceType: "ON_SITE", salaryVisible: true, vacancies: 1, applicationMethod: "IN_APP", questions: [] });
    // Without a subscription a standard vacancy can't be published; a draft can be saved.
    await expect(jobs.createJob(emp, input, true)).rejects.toThrow(/subscription isn't active/);
    const job = await jobs.createJob(emp, input, false);
    const isPublic = async (id = job.id) => (await db.job.count({ where: { ...jobs.publicJobWhere(), id } })) === 1;
    expect(await isPublic()).toBe(false);

    // Single job post: 100 ETB / 30 days, without a subscription; then it can be published.
    const single = await ps.requestPaidService(emp, { kind: "SINGLE_JOB_POST", jobId: job.id, method: "cash_office" });
    expect(single.amountMinor).toBe(100_00);
    await ps.approveJobPlan(admin, single.id);
    await jobs.setJobStatus(emp, job.id, "PUBLISHED");
    expect(await isPublic()).toBe(true);
    const paid = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(paid.paidUntil!.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);

    // Promotion: Urgent Hiring, 400 ETB / 15 days; Featured Job 200 ETB.
    const promo = await ps.requestPaidService(emp, { kind: "JOB_PROMOTION", jobId: job.id, packageKey: "URGENT", method: "telebirr_transfer" });
    expect(promo.amountMinor).toBe(400_00);
    await ps.approveJobPlan(admin, promo.id);
    const promoted = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(promoted).toMatchObject({ isFeatured: true, promotion: "URGENT" });
    expect(promoted.featuredUntil!.getTime()).toBeGreaterThan(Date.now() + 14 * 86_400_000);
    expect(promoted.featuredUntil!.getTime()).toBeLessThan(Date.now() + 16 * 86_400_000);
    // Premium Job was removed from the price list.
    await expect(ps.requestPaidService(emp, { kind: "JOB_PROMOTION", jobId: job.id, packageKey: "PREMIUM", method: "cash_office" })).rejects.toThrow();
    expect((await ps.requestPaidService(emp, { kind: "JOB_PROMOTION", jobId: job.id, packageKey: "FEATURED", method: "cbe_birr" })).amountMinor).toBe(200_00);

    // Subscription priced by size: 200 ETB / month for 1–99 employees.
    const plan = await ps.requestPaidService(emp, { kind: "JOB_PLAN", period: "MONTHLY", method: "bank_transfer" });
    expect(plan.amountMinor).toBe(200_00);
    await ps.approveJobPlan(admin, plan.id);
    const subEmp = await sessionUser(employer.id);

    // Vacancy limit: 5 active vacancies for 1–99 employees (single paid posts don't count).
    const vacancies = [];
    for (let i = 0; i < 5; i++) {
      vacancies.push(await db.job.create({ data: { companyId: company.id, postedById: employer.id, title: `Test vacancy ${i}`, description: "x", employmentType: "FULL_TIME", status: "PUBLISHED", publishedAt: new Date() } }));
    }
    await expect(jobs.createJob(subEmp, input, true)).rejects.toThrow(/up to 5 active vacancies/);
    await jobs.createJob(subEmp, input, false); // a draft is always allowed

    // Standard postings run 30 days: an older one is hidden and frees a vacancy; renewing needs room again.
    const old = vacancies[0]!;
    await db.job.update({ where: { id: old.id }, data: { publishedAt: new Date(Date.now() - 31 * 86_400_000) } });
    expect(await isPublic(old.id)).toBe(false);
    expect(await isPublic(vacancies[1]!.id)).toBe(true);
    const fresh = await jobs.createJob(subEmp, input, true);
    await expect(jobs.renewJob(subEmp, old.id)).rejects.toThrow(/up to 5 active vacancies/);
    await jobs.setJobStatus(subEmp, fresh.id, "CLOSED");
    await jobs.renewJob(subEmp, old.id);
    expect(await isPublic(old.id)).toBe(true);

    // Other paid services: premium profile 150 / 1,500 ETB, featured listing 150 ETB / 15 days.
    expect((await ps.requestPaidService(emp, { kind: "PREMIUM_PROFILE", period: "YEARLY", method: "bank_transfer" })).amountMinor).toBe(1_500_00);
    expect((await ps.requestPaidService(emp, { kind: "FEATURED_LISTING", method: "mpesa" })).amountMinor).toBe(150_00);

    // Featured service provider: 100 ETB / 7 days.
    const { user: worker } = await activeWorker();
    const feat = await ps.requestPaidService(worker, { kind: "FEATURED_PROVIDER", method: "telebirr_transfer" });
    expect(feat.amountMinor).toBe(100_00);
    await ps.approveJobPlan(admin, feat.id);
    expect((await db.workerProfile.findUniqueOrThrow({ where: { userId: worker.id } })).featuredUntil!.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);

    // Sponsored lifetime membership for a selected job seeker: no payment needed.
    const seeker = await register("WORKER");
    await ua.grantSponsoredMembership(admin, seeker, "Community programme");
    expect((await db.registrationPayment.findUniqueOrThrow({ where: { userId: seeker } })).status).toBe("WAIVED");
    await expect(ua.grantSponsoredMembership(admin, seeker)).rejects.toThrow(/already paid or sponsored/);
  });

  it("employer must be verified to publish; applications are unique", async () => {
    const employer = await sessionUser(await register("EMPLOYER"));
    // Employers start pending: an administrator must verify them before they can use Looso.
    expect(employer.status).toBe("PENDING");
    // Companies pay a one-time registration fee (500 birr by default) before the licence check.
    const empSnap = await accounts.getAccountSnapshot(employer.id);
    expect(empSnap.stage).toBe("PENDING_PAYMENT");
    const { getSettings: settingsNow } = await import("@/lib/settings");
    expect(empSnap.payment?.amountMinor).toBe(300_00); // free registration; company verification 300 ETB for 1–99 employees
    void settingsNow;
    const ua = await import("@/lib/services/user-admin");
    await expect(ua.approveMember(await staff("ADMIN"), employer.id, { idCheckedInPerson: true })).rejects.toThrow(/how the registration fee was paid/);
    const { user: worker } = await activeWorker();
    const input = jobSchema.parse({
      title: "Test cashier",
      description: "Handle cash register and customer service at our shop.",
      employmentType: "FULL_TIME",
      experienceLevel: "ENTRY",
      workplaceType: "ON_SITE",
      salaryVisible: true,
      vacancies: 1,
      applicationMethod: "IN_APP",
      questions: [{ text: "Years of experience?" }],
    });
    await expect(jobs.createJob(employer, input, true)).rejects.toThrow(/verified/);
    const draft = await jobs.createJob(employer, input, false);
    expect(draft.status).toBe("DRAFT");
    // Applying to a draft is refused.
    await expect(jobs.applyToJob(worker, { jobId: draft.id, resumeId: undefined, coverLetter: undefined, answers: {} })).rejects.toThrow();

    await db.company.updateMany({ where: { ownerId: employer.id }, data: { status: "APPROVED" } });
    // Verified, but no job posting subscription yet: a standard vacancy can't go live.
    await expect(jobs.setJobStatus(employer, draft.id, "PUBLISHED")).rejects.toThrow(/subscription isn't active/);
    const q = await db.jobQuestion.findFirstOrThrow({ where: { jobId: draft.id } });

    // Paid job posting: hidden from workers until the company pays and an admin approves.
    const plans = await import("@/lib/services/job-plans");
    const admin = await staff("ADMIN");
    const isPublic = async () => (await db.job.count({ where: { ...jobs.publicJobWhere(), id: draft.id } })) === 1;
    expect(await isPublic()).toBe(false);
    await expect(jobs.applyToJob(worker, { jobId: draft.id, resumeId: undefined, coverLetter: undefined, answers: { [q.id]: "3" } })).rejects.toThrow();
    const first = await plans.requestJobPlan(employer, { period: "MONTHLY", method: "bank_transfer", payerReference: "FT123" });
    expect(first).toMatchObject({ status: "UNDER_REVIEW", amountMinor: 200_00 });
    await expect(plans.requestJobPlan(employer, { period: "YEARLY", method: "cash_office" })).rejects.toThrow(/already have a payment/);
    await expect(plans.approveJobPlan(worker, first.id)).rejects.toThrow(/privilege/);
    await plans.rejectJobPlan(admin, first.id, "Transfer not found on the statement");
    expect(await isPublic()).toBe(false);
    const yearly = await plans.requestJobPlan(employer, { period: "YEARLY", method: "cash_office" });
    expect(yearly.amountMinor).toBe(2_000_00); // 1–99 employees: 2,000 ETB per year
    const ok = await plans.approveJobPlan(admin, yearly.id);
    expect(ok.receiptNumber).toMatch(/^LOOSO-P-/);
    await expect(plans.approveJobPlan(admin, yearly.id)).rejects.toThrow(/already been handled/);
    expect(await isPublic()).toBe(false); // still a draft
    await jobs.setJobStatus(employer, draft.id, "PUBLISHED");
    expect(await isPublic()).toBe(true);
    // Renewing early adds the new month after the current end date.
    const company = await db.company.findFirstOrThrow({ where: { ownerId: employer.id } });
    const renewed = await plans.recordJobPlanPayment(admin, company.id, { period: "MONTHLY", method: "cash_office" });
    expect(renewed.endsAt.getTime()).toBeGreaterThan(ok.endsAt.getTime() + 27 * 86_400_000);
    expect(await db.notification.count({ where: { userId: employer.id, type: "PAYMENT" } })).toBe(3);

    const app = await jobs.applyToJob(worker, { jobId: draft.id, resumeId: undefined, coverLetter: undefined, answers: { [q.id]: "3" } });
    await expect(jobs.applyToJob(worker, { jobId: draft.id, resumeId: undefined, coverLetter: undefined, answers: { [q.id]: "3" } })).rejects.toThrow(/already applied/);

    // Another employer cannot manage this application.
    const otherEmployer = await sessionUser(await register("EMPLOYER"));
    await expect(jobs.updateApplicationStatus(otherEmployer, app.id, "SHORTLISTED", {})).rejects.toThrow();
    await jobs.updateApplicationStatus(employer, app.id, "SHORTLISTED", {});
    expect((await db.jobApplication.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("SHORTLISTED");
    expect(await db.notification.count({ where: { userId: worker.id, type: "APPLICATION" } })).toBeGreaterThan(0);
  });

  it("messages are persisted and private to participants", async () => {
    const { user: worker } = await activeWorker();
    const customer = await activeCustomer();
    const stranger = await activeCustomer();
    const convo = await messaging.startDirectConversation(customer, worker.id);
    await messaging.sendMessage(customer, convo, "Hello, are you available tomorrow?");
    expect(await messaging.unreadMessageCount(worker.id)).toBe(1);
    // Before the worker opens the chat, the customer sees "sent", not "seen".
    const sentAt = (await db.message.findFirstOrThrow({ where: { conversationId: convo } })).createdAt;
    const before = (await messaging.chatState(customer, convo)).otherReadAt;
    expect(!before || before < sentAt).toBe(true);
    const msgs = await messaging.getMessages(worker, convo);
    expect(msgs.map((m) => m.body)).toEqual(["Hello, are you available tomorrow?"]);
    expect(await messaging.unreadMessageCount(worker.id)).toBe(0);
    // Read receipt + typing indicator.
    expect((await messaging.chatState(customer, convo)).otherReadAt!.getTime()).toBeGreaterThanOrEqual(sentAt.getTime());
    await messaging.setTyping(worker, convo);
    expect((await messaging.chatState(customer, convo)).typing).toBe(true);
    expect((await messaging.chatState(worker, convo)).typing).toBe(false);
    // Strangers can neither read nor write.
    await expect(messaging.getMessages(stranger, convo)).rejects.toThrow();
    await expect(messaging.sendMessage(stranger, convo, "hi")).rejects.toThrow();
    await expect(messaging.sendMessage(customer, convo, "   ")).rejects.toThrow(/message or attach/);
  });

  it("support chat: any member (even pending) talks to staff; others cannot see it", async () => {
    const pendingId = await register("CUSTOMER"); // not approved yet
    const member = await sessionUser(pendingId);
    const moderator = await staff("MODERATOR");
    const stranger = await activeCustomer();
    const convo = await messaging.getOrCreateSupportConversation(member);
    expect(await messaging.getOrCreateSupportConversation(member)).toBe(convo); // one per member
    await messaging.sendMessage(member, convo, "When will my account be approved?");

    const inbox = await messaging.listSupportConversations("OPEN");
    const row = inbox.find((c) => c.id === convo)!;
    expect(row.unread).toBe(1);
    expect(row.owner?.id).toBe(member.id);

    await expect(messaging.getMessages(stranger, convo)).rejects.toThrow();
    const seen = await messaging.getMessages(moderator, convo); // staff reading marks it read for staff
    expect(seen).toHaveLength(1);
    expect((await messaging.listSupportConversations("OPEN")).find((c) => c.id === convo)!.unread).toBe(0);

    await messaging.sendMessage(moderator, convo, "We are reviewing it today.");
    expect(await db.notification.count({ where: { userId: member.id, type: "MESSAGE", link: "/support/chat" } })).toBe(1);
    expect((await messaging.getMessages(member, convo)).map((m) => m.body)).toEqual(["When will my account be approved?", "We are reviewing it today."]);

    await messaging.setSupportStatus(moderator, convo, "RESOLVED");
    await expect(messaging.setSupportStatus(stranger, convo, "OPEN")).rejects.toThrow();
    await messaging.sendMessage(member, convo, "One more question"); // writing again reopens it
    expect((await db.conversation.findUniqueOrThrow({ where: { id: convo } })).supportStatus).toBe("OPEN");
  });

  it("private files are not readable by other users", async () => {
    const owner = await register("WORKER");
    const stranger = await activeCustomer();
    const moderator = await staff("MODERATOR");
    const f = await db.storedFile.create({ data: { ownerId: owner, storageKey: `test/${run}/pp.pdf`, originalName: "p.pdf", mimeType: "application/pdf", sizeBytes: 1, purpose: "PAYMENT_PROOF" } });
    expect(await files.canReadFile(stranger, f.id)).toBeNull();
    expect(await files.canReadFile(null, f.id)).toBeNull();
    expect(await files.canReadFile(moderator, f.id)).toBeNull(); // moderators lack payments.review
    expect(await files.canReadFile(await sessionUser(owner), f.id)).not.toBeNull();
    expect(await files.canReadFile(await staff("ADMIN"), f.id)).not.toBeNull();
  });
});
