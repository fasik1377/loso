import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Crown, Eye, ShieldCheck, UserPlus, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { listStaff } from "@/lib/services/staff";
import { ASSIGNABLE_PERMISSIONS, STAFF_ROLE_INFO, isManagedStaffRole, type ManagedStaffRole } from "@/lib/domain/permissions";
import { formatPhone } from "@/lib/phone";
import { str } from "@/lib/search-params";
import { timeAgo } from "@/lib/format";
import { Badge, Card, CardBody, PageHeader, Table, buttonClass, cx } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { CreateStaffForm } from "@/components/admin/staff-forms";

export const metadata: Metadata = { title: "Admins, agents & access" };

type StaffRow = Awaited<ReturnType<typeof listStaff>>[number];

const ROLE_STYLE: Record<ManagedStaffRole | "SUPER_ADMIN", { icon: ReactNode; className: string; label: string }> = {
  SUPER_ADMIN: { icon: <Crown className="h-3.5 w-3.5" aria-hidden="true" />, className: "bg-gold text-on-gold", label: "Super admin" },
  ADMIN: { icon: <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />, className: "bg-brand-50 text-brand", label: STAFF_ROLE_INFO.ADMIN.label },
  MODERATOR: { icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />, className: "bg-brand-50 text-brand", label: STAFF_ROLE_INFO.MODERATOR.label },
  AGENT: { icon: <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />, className: "bg-gold-50 text-gold-600 ring-1 ring-gold/40", label: STAFF_ROLE_INFO.AGENT.label },
};

function mainRole(s: StaffRow): ManagedStaffRole | "SUPER_ADMIN" {
  return s.roles.includes("SUPER_ADMIN") ? "SUPER_ADMIN" : (s.roles.find(isManagedStaffRole) ?? "MODERATOR");
}

function StaffTable({ rows, viewerId, agents }: { rows: StaffRow[]; viewerId: string; agents?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Role</th>
          {agents ? <th className="text-right">Members registered</th> : <th>Privileges</th>}
          <th>Status</th>
          <th>Last sign-in</th>
          <th className="sr-only">Actions</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((s) => {
          const role = mainRole(s);
          const style = ROLE_STYLE[role];
          const you = s.id === viewerId;
          const registered = s._count.registeredUsers;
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
                {s.mustChangePassword && <p className="text-xs text-gold-600">Temporary password not changed yet</p>}
              </td>
              <td>
                <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", style.className)}>
                  {style.icon} {style.label}
                </span>
              </td>
              {agents ? (
                <td className="text-right">
                  {registered > 0 ? (
                    <Link href={`/admin/members?by=${s.id}#registrations`} className="font-semibold tabular-nums text-brand hover:underline">
                      {registered}
                    </Link>
                  ) : (
                    <span className="tabular-nums text-muted">0</span>
                  )}
                </td>
              ) : (
                <td className="text-sm">
                  {role === "SUPER_ADMIN" ? "Everything" : `${s.permissions.length} of ${ASSIGNABLE_PERMISSIONS.length}`}
                  {registered > 0 && (
                    <Link href={`/admin/members?by=${s.id}#registrations`} className="block text-xs text-brand hover:underline">
                      {registered} member{registered === 1 ? "" : "s"} registered
                    </Link>
                  )}
                </td>
              )}
              <td><StatusBadge status={s.status} /></td>
              <td className="whitespace-nowrap text-sm text-muted">{s.lastLoginAt ? timeAgo(s.lastLoginAt) : "Never"}</td>
              <td>
                {role !== "SUPER_ADMIN" && !you && (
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
  );
}

export default async function StaffPage({ searchParams }: PageProps<"/admin/staff">) {
  const viewer = await requirePermissionPage("roles.manage"); // super admin only
  await connection();
  const sp = await searchParams;
  const staff = await listStaff();
  const agents = staff.filter((s) => mainRole(s) === "AGENT");
  const admins = staff.filter((s) => mainRole(s) !== "AGENT");
  const agentRegistrations = agents.reduce((n, a) => n + a._count.registeredUsers, 0);
  const newRole: ManagedStaffRole = str(sp, "new") === "agent" ? "AGENT" : "ADMIN";

  const stats = [
    { label: "Admins & moderators", value: admins.length, icon: <ShieldCheck className="h-5 w-5" />, tone: "bg-brand-50 text-brand" },
    { label: "Agents", value: agents.length, icon: <UserPlus className="h-5 w-5" />, tone: "bg-gold-50 text-gold-600" },
    { label: "Members registered by agents", value: agentRegistrations, icon: <UsersRound className="h-5 w-5" />, tone: "bg-teal-50 text-teal-700", href: "/admin/members#registrations" },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Admins, agents & access"
        description="Create admin and agent accounts and decide exactly what each one can do. Changes apply immediately and are recorded in the audit log."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/staff?new=agent#create" className={buttonClass("gold", "md")}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> New agent
            </Link>
            <Link href="/admin/staff#create" className={buttonClass("outline", "md")}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> New admin
            </Link>
          </div>
        }
      />

      <section aria-label="Summary" className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => {
          const body = (
            <CardBody className="flex items-center gap-3 p-4">
              <span className={cx("rounded-xl p-2.5", s.tone)} aria-hidden="true">{s.icon}</span>
              <span>
                <span className="block text-2xl font-bold tabular-nums text-ink">{s.value}</span>
                <span className="block text-xs text-muted">{s.label}</span>
              </span>
            </CardBody>
          );
          return (
            <Card key={s.label} className={cx(s.href && "transition-colors hover:border-brand/40")}>
              {s.href ? <Link href={s.href}>{body}</Link> : body}
            </Card>
          );
        })}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-ink">Admins & moderators</h2>
        <StaffTable rows={admins} viewerId={viewer.id} />
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">Agents</h2>
            <p className="text-sm text-muted">Agents register members in the field. Choose the number to see who they registered.</p>
          </div>
          {agents.length > 0 && (
            <Link href="/admin/members" className="text-sm font-semibold text-brand hover:underline">Registrations by agent →</Link>
          )}
        </div>
        {agents.length === 0 ? (
          <Card>
            <CardBody className="text-sm text-muted">
              No agents yet. <Link href="/admin/staff?new=agent#create" className="font-semibold text-brand underline">Create the first agent</Link>.
            </CardBody>
          </Card>
        ) : (
          <StaffTable rows={agents} viewerId={viewer.id} agents />
        )}
      </section>

      <Card id="create" className="scroll-mt-24">
        <CardBody>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
            <UserPlus className="h-5 w-5 text-gold-600" aria-hidden="true" /> Create an admin or agent account
          </h2>
          <p className="mb-5 mt-1 text-sm text-muted">
            They get a temporary password (shown once below) and must choose their own at first sign-in. Staff sessions end after 2 hours without activity.
          </p>
          {/* Keyed so the "New agent" / "New admin" buttons reset the role picker. */}
          <CreateStaffForm key={newRole} initialRole={newRole} />
        </CardBody>
      </Card>
    </div>
  );
}
