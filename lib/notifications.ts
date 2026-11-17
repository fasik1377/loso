import "server-only";
import { db, type Tx } from "@/lib/db";
import type { NotificationType } from "@/lib/generated/prisma";
import { effectivePermissions, type Permission } from "@/lib/domain/permissions";

/**
 * Delivery channels. In-app is always stored. External channels are pluggable: implement
 * `NotificationChannel` (e.g. an SMS gateway or SMTP) and add it to `channels` when credentials exist.
 */
export interface NotificationChannel {
  id: "email" | "sms";
  isConfigured(): boolean;
  send(to: { userId: string; phone: string; email: string | null }, n: { title: string; body?: string; link?: string }): Promise<void>;
}

const channels: NotificationChannel[] = [];

export async function notify(
  input: { userId: string; type: NotificationType; title: string; body?: string; link?: string },
  tx: Tx = db,
): Promise<void> {
  const pref = await tx.notificationPreference.findUnique({ where: { userId_type: { userId: input.userId, type: input.type } } });
  // Account and payment decisions are always delivered in-app regardless of preferences.
  const mandatory = input.type === "ACCOUNT" || input.type === "PAYMENT";
  if (mandatory || pref?.inApp !== false) {
    await tx.notification.create({ data: input });
  }
  const external = channels.filter((c) => c.isConfigured() && pref?.[c.id]);
  if (external.length) {
    const user = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, phone: true, email: true } });
    if (user) {
      for (const c of external) {
        c.send({ userId: user.id, phone: user.phone, email: user.email }, input).catch((e) =>
          console.error(`[notify:${c.id}] delivery failed`, e instanceof Error ? e.message : e),
        );
      }
    }
  }
}

export async function notifyMany(userIds: string[], n: Omit<Parameters<typeof notify>[0], "userId">, tx: Tx = db) {
  for (const userId of userIds) await notify({ ...n, userId }, tx);
}

/**
 * Tells every active staff member who holds `permission` that something needs them (new
 * registration, payment to confirm, documents to review). Never throws: a failed staff alert must
 * not break the member's own action.
 */
export async function notifyStaff(permission: Permission, n: Omit<Parameters<typeof notify>[0], "userId">): Promise<void> {
  // Automated tests run against a shared database: never alert the real staff from a test run.
  if (process.env.VITEST) return;
  try {
    const staff = await db.user.findMany({
      where: { status: "ACTIVE", roles: { some: { role: { in: ["SUPER_ADMIN", "ADMIN", "MODERATOR"] } } } },
      select: { id: true, permissionsCustomized: true, staffPermissions: true, roles: { select: { role: true } } },
    });
    const ids = staff
      .filter((s) => effectivePermissions(s.roles.map((r) => r.role), { customized: s.permissionsCustomized ?? false, list: s.staffPermissions ?? [] }).includes(permission))
      .map((s) => s.id);
    await notifyMany(ids, n);
  } catch (e) {
    console.error("[notifyStaff] failed", e instanceof Error ? e.message : e);
  }
}
