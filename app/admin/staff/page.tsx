import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Crown, ShieldCheck, UserPlus } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { listStaff } from "@/lib/services/staff";
import { ASSIGNABLE_PERMISSIONS } from "@/lib/domain/permissions";
import { formatPhone } from "@/lib/phone";
import { humanize, timeAgo } from "@/lib/format";
import { Badge, Card, CardBody, PageHeader, Table, cx } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { CreateStaffForm } from "@/components/admin/staff-forms";

export const metadata: Metadata = { title: "Admins & access" };

export default async function StaffPage() {
  const viewer = await requirePermissionPage("roles.manage"); // super admin only
  await connection();
  const staff = await listStaff();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Admins & access"
        description="Create admin accounts and decide exactly what each admin can do. Changes apply immediately and are recorded in the audit log."
      />

      <Card>
        <CardBody className="p-0">
          <Table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Privileges</th>
                <th>Status</th>
                <th>Last sign-in</th>
                <th className="sr-only">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {staff.map((s) => {
                const isSuper = s.roles.includes("SUPER_ADMIN");
                const you = s.id === viewer.id;
                return (
                  <tr key={s.id}>
                    <td>
                      <p className="font-medium text-ink">
                        {s.fullName} {you && <Badge tone="teal">You</Badge>}
                      </p>
                      <p className="text-xs text-muted">
                        {formatPhone(s.phone)}
                        {s.username ? ` · ${s.username}` : ""}
                      </p>
                    </td>
                    <td>
                      <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", isSuper ? "bg-gold text-on-gold" : "bg-brand-50 text-brand")}>
                        {isSuper ? <Crown className="h-3.5 w-3.5" aria-hidden="true" /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                        {s.roles.filter((r) => r === "SUPER_ADMIN" || r === "ADMIN" || r === "MODERATOR").map(humanize).join(", ")}
                      </span>
                    </td>
                    <td className="text-sm">
                      {isSuper ? "Everything" : `${s.permissions.length} of ${ASSIGNABLE_PERMISSIONS.length}`}
                      {s.mustChangePassword && <p className="text-xs text-gold-600">Temporary password not changed yet</p>}
                    </td>
                    <td><StatusBadge status={s.status} /></td>
                    <td className="whitespace-nowrap text-sm text-muted">{s.lastLoginAt ? timeAgo(s.lastLoginAt) : "Never"}</td>
                    <td>
                      {!isSuper && !you && (
                        <Link href={`/admin/staff/${s.id}`} className="text-sm font-semibold text-brand hover:underline">
                          Manage
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
            <UserPlus className="h-5 w-5 text-gold-600" aria-hidden="true" /> Create an admin account
          </h2>
          <p className="mb-5 mt-1 text-sm text-muted">
            The new admin gets a temporary password (shown once below) and must choose their own at first sign-in. Admin sessions end after 2 hours without activity.
          </p>
          <CreateStaffForm />
        </CardBody>
      </Card>
    </div>
  );
}
