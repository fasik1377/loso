import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { KeyRound, Laptop, ShieldCheck } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { humanize, timeAgo } from "@/lib/format";
import { Badge, Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { PasswordForm } from "@/app/dashboard/settings/forms";

export const metadata: Metadata = { title: "My password & security" };

/** The signed-in admin's own account: change password and see where they are signed in. */
export default async function AdminAccountPage() {
  const me = await requirePermissionPage("admin.access");
  await connection();
  const [sessions, lastChange] = await Promise.all([
    db.session.count({ where: { userId: me.id, expiresAt: { gt: new Date() } } }),
    db.auditLog.findFirst({ where: { actorId: me.id, action: "user.password_change" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="My password & security" description="Your own admin account. Keep this password private; it protects the whole of Looso." />

      <Card>
        <CardBody className="flex flex-wrap items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand" aria-hidden="true">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{me.fullName}</p>
            <p className="text-sm text-muted">
              {formatPhone(me.phone)} · {me.roles.map((r) => humanize(r)).join(", ")}
            </p>
          </div>
          {me.roles.includes("SUPER_ADMIN") && <Badge tone="gold">Super admin</Badge>}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <KeyRound className="h-5 w-5 text-brand" aria-hidden="true" /> Change my password
          </h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            At least 8 characters, with both letters and numbers. {lastChange ? `Last changed ${timeAgo(lastChange.createdAt)}.` : ""}
          </p>
          <PasswordForm />
          <p className="mt-3 text-xs text-muted">
            Changing your password signs you out on every other device. Forgot your current password? Sign out and use{" "}
            <Link href="/forgot-password" className="text-brand underline">Forgot password</Link>.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-wrap items-center gap-4">
          <Laptop className="h-6 w-6 text-brand" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">Signed-in devices</p>
            <p className="text-sm text-muted">
              You are signed in on {sessions} {sessions === 1 ? "device" : "devices"}. Admin sessions end after 2 hours without activity.
            </p>
          </div>
          <Link href="/dashboard/settings#devices" className="text-sm font-semibold text-brand hover:underline">
            See or sign out devices
          </Link>
        </CardBody>
      </Card>
    </div>
  );
}
