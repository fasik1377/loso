import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { hashPassword } from "@/lib/auth/password";
import { destroyAllSessions, type SessionUser } from "@/lib/auth/session";
import { ASSIGNABLE_PERMISSIONS, MANAGED_STAFF_ROLES, STAFF_ROLES, effectivePermissions, isManagedStaffRole, type ManagedStaffRole, type Permission } from "@/lib/domain/permissions";
import { normalizePhone } from "@/lib/phone";

export type StaffRole = ManagedStaffRole;
const USERNAME_RE = /^[a-z][a-z0-9._]{2,29}$/;

/** Readable temporary password (no look-alike characters) that satisfies the password policy. */
export function temporaryPassword(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = letters + digits;
  let p = "";
  while (!(/[A-Za-z]/.test(p) && /\d/.test(p)) || p.length < 14) {
    p = Array.from({ length: 14 }, () => all[randomInt(all.length)]).join("");
  }
  return p;
}

function assertSuperAdmin(actor: SessionUser) {
  if (!actor.roles.includes("SUPER_ADMIN")) throw forbidden("Only the super admin can manage admin accounts.");
}

/** Only real privileges, never "roles.manage"; "admin.access" is always included for staff. */
function cleanPermissions(list: readonly string[]): Permission[] {
  const set = new Set(ASSIGNABLE_PERMISSIONS.filter((p) => list.includes(p)));
  set.add("admin.access");
  return ASSIGNABLE_PERMISSIONS.filter((p) => set.has(p));
}

async function loadStaffTarget(actor: SessionUser, targetId: string) {
  assertSuperAdmin(actor);
  if (targetId === actor.id) throw forbidden("You can't change your own access.");
  const target = await db.user.findUnique({ where: { id: targetId }, include: { roles: true } });
  if (!target) throw notFound("Account not found.");
  const roles = target.roles.map((r) => r.role);
  if (roles.includes("SUPER_ADMIN")) throw forbidden("The super admin account can't be changed here.");
  return { target, roles };
}

export async function listStaff() {
  const users = await db.user.findMany({
    where: { roles: { some: { role: { in: [...STAFF_ROLES] } } } },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      username: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      mustChangePassword: true,
      staffPermissions: true,
      permissionsCustomized: true,
      roles: { select: { role: true } },
      _count: { select: { sessions: true, registeredUsers: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return users.map((u) => {
    const roles = u.roles.map((r) => r.role);
    return { ...u, roles, permissions: effectivePermissions(roles, { customized: u.permissionsCustomized ?? false, list: u.staffPermissions ?? [] }) };
  });
}

export interface NewStaffInput {
  fullName: string;
  phone: string;
  email?: string;
  username?: string;
  role: StaffRole;
  permissions: string[];
}

/** Creates an admin/moderator with chosen privileges. Returns a one-time temporary password. */
export async function createStaffAccount(actor: SessionUser, d: NewStaffInput): Promise<{ userId: string; tempPassword: string }> {
  assertSuperAdmin(actor);
  const phone = normalizePhone(d.phone);
  if (!phone) throw new AppError("Enter a valid Ethiopian phone number.");
  const email = d.email?.trim().toLowerCase() || null;
  const username = d.username?.trim().toLowerCase() || null;
  if (username && !USERNAME_RE.test(username)) throw new AppError("Username: 3–30 characters, a letter first, then letters, digits, “.” or “_”.");
  const clash = await db.user.findFirst({
    where: { OR: [{ phone }, ...(email ? [{ email }] : []), ...(username ? [{ username }] : [])] },
    select: { phone: true, email: true },
  });
  if (clash) throw conflict(clash.phone === phone ? "This phone number already belongs to an account." : "This email or username is already in use.");

  const tempPassword = temporaryPassword();
  const permissions = cleanPermissions(d.permissions);
  const user = await db.user.create({
    data: {
      fullName: d.fullName.trim(),
      phone,
      email,
      username,
      passwordHash: await hashPassword(tempPassword),
      status: "ACTIVE",
      activatedAt: new Date(),
      activatedById: actor.id,
      mustChangePassword: true,
      permissionsCustomized: true,
      staffPermissions: permissions,
      roles: { create: [{ role: d.role }] },
      profile: { create: { phoneVisibility: "HIDDEN" } },
    },
  });
  await audit({ actorId: actor.id, action: "staff.create", entityType: "User", entityId: user.id, metadata: { role: d.role, permissions } });
  return { userId: user.id, tempPassword };
}

/** Changes a staff member's role and exact privileges. Takes effect on their next request. */
export async function updateStaffAccess(actor: SessionUser, targetId: string, role: StaffRole, requested: string[]) {
  const { target, roles } = await loadStaffTarget(actor, targetId);
  if (!roles.some(isManagedStaffRole)) throw conflict("This account is not an admin. Create a new admin account instead.");
  const before = effectivePermissions(roles, { customized: target.permissionsCustomized ?? false, list: target.staffPermissions ?? [] });
  const permissions = cleanPermissions(requested);
  await db.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId: targetId, role: { in: [...MANAGED_STAFF_ROLES] } } });
    await tx.userRole.create({ data: { userId: targetId, role } });
    await tx.user.update({ where: { id: targetId }, data: { staffPermissions: permissions, permissionsCustomized: true } });
    await audit(
      {
        actorId: actor.id,
        action: "staff.access_update",
        entityType: "User",
        entityId: targetId,
        metadata: { role, granted: permissions.filter((p) => !before.includes(p)), revoked: before.filter((p) => !permissions.includes(p)) },
      },
      tx,
    );
    await notify({ userId: targetId, type: "ACCOUNT", title: "Your admin access was updated", body: "The super admin changed what you can do on Looso.", link: "/admin" }, tx);
  });
}

/** New temporary password; all their sessions end and they must choose a new password. */
export async function resetStaffPassword(actor: SessionUser, targetId: string): Promise<string> {
  await loadStaffTarget(actor, targetId);
  const tempPassword = temporaryPassword();
  await db.user.update({ where: { id: targetId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true, failedLogins: 0, lockedUntil: null } });
  await destroyAllSessions(targetId);
  await audit({ actorId: actor.id, action: "staff.password_reset", entityType: "User", entityId: targetId });
  return tempPassword;
}

/** Removes admin access. Accounts with no member role left are deactivated. All sessions end. */
export async function removeStaff(actor: SessionUser, targetId: string) {
  const { roles } = await loadStaffTarget(actor, targetId);
  const memberRolesLeft = roles.filter((r) => !STAFF_ROLES.includes(r));
  await db.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId: targetId, role: { in: [...MANAGED_STAFF_ROLES] } } });
    await tx.user.update({
      where: { id: targetId },
      data: { staffPermissions: [], permissionsCustomized: false, ...(memberRolesLeft.length === 0 ? { status: "DEACTIVATED", statusReason: "Admin access removed" } : {}) },
    });
    await audit({ actorId: actor.id, action: "staff.remove", entityType: "User", entityId: targetId, metadata: { deactivated: memberRolesLeft.length === 0 } }, tx);
  });
  await destroyAllSessions(targetId);
}

/** Suspend or reactivate an admin (super admin only); suspension ends all their sessions. */
export async function setStaffSuspended(actor: SessionUser, targetId: string, suspended: boolean) {
  const { target } = await loadStaffTarget(actor, targetId);
  if (suspended && target.status === "SUSPENDED") throw conflict("Already suspended.");
  if (!suspended && target.status !== "SUSPENDED") throw conflict("This admin is not suspended.");
  await db.user.update({ where: { id: targetId }, data: { status: suspended ? "SUSPENDED" : "ACTIVE", statusReason: suspended ? "Suspended by the super admin" : null } });
  await audit({ actorId: actor.id, action: suspended ? "staff.suspend" : "staff.reactivate", entityType: "User", entityId: targetId });
  if (suspended) await destroyAllSessions(targetId);
}
