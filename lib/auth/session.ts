import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { effectivePermissions, isStaff, type Permission } from "@/lib/domain/permissions";
import { generateToken, hashToken } from "./tokens";
import { SESSION_COOKIE } from "./cookie";
import type { AccountStatus, Role } from "@/lib/generated/prisma";

export { SESSION_COOKIE };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Session lifetimes. Staff sessions are short and end after inactivity, because a stolen admin
 * session is far more dangerous than a member one.
 *  - idle:     signed out after this long without any request
 *  - absolute: signed out this long after signing in, however active
 */
export const SESSION_POLICY = {
  member: { idle: 30 * DAY, absolute: 90 * DAY },
  staff: { idle: 2 * HOUR, absolute: 12 * HOUR },
} as const;
const TOUCH_EVERY_MS = 5 * 60 * 1000; // don't write lastSeenAt on every request

export interface SessionUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: AccountStatus;
  roles: Role[];
  /** Effective staff privileges (customized by the super admin, or role defaults). Empty for members. */
  permissions: Permission[];
  /** Account created with a temporary password that must be replaced. */
  mustChangePassword: boolean;
  sessionId: string;
}

async function requestInfo() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;
  return { userAgent: h.get("user-agent")?.slice(0, 255) ?? null, ipAddress: ip };
}

/** Starts a new session (a fresh random token every time: no session fixation). */
export async function createSession(userId: string): Promise<{ userAgent: string | null; ipAddress: string | null }> {
  const roles = (await db.userRole.findMany({ where: { userId }, select: { role: true } })).map((r) => r.role);
  const policy = isStaff(roles) ? SESSION_POLICY.staff : SESSION_POLICY.member;
  const token = generateToken();
  const now = Date.now();
  const expiresAt = new Date(now + Math.min(policy.idle, policy.absolute));
  const info = await requestInfo();
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt, ...info } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Staff cookies don't outlive the browser session; members stay signed in.
    ...(isStaff(roles) ? {} : { expires: new Date(now + policy.absolute) }),
  });
  return info;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

export async function destroyAllSessions(userId: string, exceptSessionId?: string): Promise<number> {
  const r = await db.session.deleteMany({ where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) } });
  return r.count;
}

/** The user's signed-in devices, newest activity first. */
export async function listSessions(userId: string) {
  return db.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true },
    orderBy: { lastSeenAt: "desc" },
  });
}

/**
 * Resolve the current user from the session cookie. Cached per request.
 * Enforces idle and absolute timeouts, and re-reads roles, status and privileges from the
 * database on every request, so suspensions and privilege changes apply immediately.
 * Returns users in any status; use guards in ./guards.ts to enforce access.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { roles: { select: { role: true } } } } },
  });
  if (!session) return null;
  const u = session.user;
  const roles = u.roles.map((r) => r.role);
  const policy = isStaff(roles) ? SESSION_POLICY.staff : SESSION_POLICY.member;
  const now = Date.now();
  const expired =
    session.expiresAt.getTime() < now || now - session.lastSeenAt.getTime() > policy.idle || now - session.createdAt.getTime() > policy.absolute;
  if (expired) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (now - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    const expiresAt = new Date(Math.min(now + policy.idle, session.createdAt.getTime() + policy.absolute));
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now), expiresAt } }).catch(() => undefined);
  }
  return {
    id: u.id,
    fullName: u.fullName,
    phone: u.phone,
    email: u.email,
    status: u.status,
    roles,
    permissions: effectivePermissions(roles, { customized: u.permissionsCustomized ?? false, list: u.staffPermissions ?? [] }),
    mustChangePassword: u.mustChangePassword ?? false,
    sessionId: session.id,
  };
});
