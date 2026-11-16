import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChevronLeft, ShieldAlert } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { listStaff } from "@/lib/services/staff";
import { listSessions } from "@/lib/auth/session";
import { describeDevice } from "@/lib/domain/device";
import { formatPhone } from "@/lib/phone";
import { formatDate, timeAgo } from "@/lib/format";
import { removeStaffAction, resetStaffPasswordAction, setStaffSuspendedAction, updateStaffAccessAction } from "@/lib/actions/staff";
import { Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { RoleAndPermissions, StaffActionForm } from "@/components/admin/staff-forms";

export const metadata: Metadata = { title: "Manage admin" };

export default async function ManageStaffPage({ params }: PageProps<"/admin/staff/[id]">) {
  const viewer = await requirePermissionPage("roles.manage");
  await connection();
  const { id } = await params;
  const staff = (await listStaff()).find((s) => s.id === id);
  // The super admin (and yourself) can't be managed here.
  if (!staff || id === viewer.id || staff.roles.includes("SUPER_ADMIN")) notFound();
  const sessions = await listSessions(id);
  const role = staff.roles.includes("ADMIN") ? "ADMIN" : "MODERATOR";
  const suspended = staff.status === "SUSPENDED";

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted hover:text-brand">
        <ChevronLeft className="h-4 w-4" /> Admins & access
      </Link>
      <PageHeader
        title={staff.fullName}
        description={`${formatPhone(staff.phone)}${staff.email ? ` · ${staff.email}` : ""} · admin since ${formatDate(staff.createdAt)} · last sign-in ${staff.lastLoginAt ? timeAgo(staff.lastLoginAt) : "never"}`}
        actions={<StatusBadge status={staff.status} />}
      />

      <Card>
        <CardBody>
          <h2 className="mb-4 font-semibold text-ink">Role & privileges</h2>
          <StaffActionForm action={updateStaffAccessAction} submitLabel="Save access" hidden={{ id }}>
            <RoleAndPermissions initialRole={role} initialPermissions={staff.permissions} />
          </StaffActionForm>
        </CardBody>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardBody>
            <h2 className="font-semibold text-ink">Reset password</h2>
            <p className="mb-4 text-sm text-muted">Creates a new temporary password, signs them out everywhere, and makes them choose a new password.</p>
            <StaffActionForm action={resetStaffPasswordAction} submitLabel="Reset password" variant="outline" hidden={{ id, name: staff.fullName, phone: formatPhone(staff.phone) }} />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h2 className="font-semibold text-ink">{suspended ? "Reactivate" : "Suspend"}</h2>
            <p className="mb-4 text-sm text-muted">{suspended ? "Allow this admin to sign in again." : "Blocks sign-in immediately and ends all their sessions."}</p>
            <StaffActionForm
              action={setStaffSuspendedAction}
              submitLabel={suspended ? "Reactivate admin" : "Suspend admin"}
              variant={suspended ? "primary" : "outline"}
              hidden={{ id, suspend: suspended ? "0" : "1" }}
              confirmText={suspended ? undefined : `Suspend ${staff.fullName}?`}
            />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody>
          <h2 className="font-semibold text-ink">Signed-in devices</h2>
          {sessions.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Not signed in anywhere.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line text-sm">
              {sessions.map((s) => (
                <li key={s.id} className="flex justify-between gap-3 py-2">
                  <span className="text-ink">{describeDevice(s.userAgent)}</span>
                  <span className="text-muted">active {timeAgo(s.lastSeenAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card className="border-danger/40">
        <CardBody>
          <h2 className="flex items-center gap-2 font-semibold text-danger">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" /> Remove admin access
          </h2>
          <p className="mb-4 text-sm text-muted">They lose all admin privileges and are signed out. If they have no member account, the account is deactivated.</p>
          <StaffActionForm action={removeStaffAction} submitLabel="Remove admin access" variant="danger" hidden={{ id }} confirmText={`Remove all admin access from ${staff.fullName}?`} />
        </CardBody>
      </Card>
    </div>
  );
}
