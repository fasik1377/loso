import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, Clock, UserPlus, Users, UsersRound } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma";
import { userCan } from "@/lib/domain/permissions";
import { STAGE_INFO, deriveAccountStage } from "@/lib/domain/account";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDate, humanize, timeAgo } from "@/lib/format";
import { buildQuery, int, str } from "@/lib/search-params";
import { Badge, Card, CardBody, EmptyState, PageHeader, Pagination, Table, buttonClass, cx } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { FilterField, adminInput } from "@/components/admin/action-forms";
import { AddMemberForm } from "@/components/admin/add-member-form";

export const metadata: Metadata = { title: "Register members" };

const PAGE_SIZE = 25;
const STAGE_TONE = { neutral: "neutral", warning: "warning", success: "success", danger: "danger" } as const;
const MEMBER_TYPES = ["WORKER", "EMPLOYER", "CUSTOMER"] as const;

/**
 * Staff with "members.create" register members here. An agent sees only the members they
 * registered; the super admin (who manages staff) also sees every staff member's registrations.
 */
export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  const viewer = await requirePermissionPage("members.create");
  await connection();
  const sp = await searchParams;
  const overseer = userCan(viewer, "roles.manage");
  const canOpenUser = userCan(viewer, "users.view");
  const page = int(sp, "page") ?? 1;
  const byParam = str(sp, "by");

  // Agents: always their own. Super admin: everyone, or one staff member via ?by=.
  const registeredBy = overseer ? byParam || undefined : viewer.id;
  const where: Prisma.UserWhereInput = registeredBy ? { registeredById: registeredBy } : { registeredById: { isSet: true, not: null } };
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [settings, total, active, pending, thisMonth, users, perStaff] = await Promise.all([
    getSettings(),
    db.user.count({ where }),
    db.user.count({ where: { ...where, status: "ACTIVE" } }),
    db.user.count({ where: { ...where, status: "PENDING" } }),
    db.user.count({ where: { ...where, createdAt: { gte: monthStart } } }),
    db.user.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        phone: true,
        status: true,
        createdAt: true,
        roles: { select: { role: true } },
        registeredBy: { select: { id: true, fullName: true } },
        registrationPayments: { select: { status: true } },
        verifications: { where: { companyId: null }, orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
        ownedCompanies: { select: { name: true }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    overseer
      ? db.user.groupBy({ by: ["registeredById", "status"], where: { registeredById: { isSet: true, not: null } }, _count: { _all: true } })
      : Promise.resolve([]),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Per-staff summary for the super admin.
  const summary = new Map<string, { total: number; active: number; pending: number }>();
  for (const g of perStaff) {
    if (!g.registeredById) continue;
    const s = summary.get(g.registeredById) ?? { total: 0, active: 0, pending: 0 };
    s.total += g._count._all;
    if (g.status === "ACTIVE") s.active += g._count._all;
    if (g.status === "PENDING") s.pending += g._count._all;
    summary.set(g.registeredById, s);
  }
  const staffRows = summary.size
    ? (
        await db.user.findMany({
          where: { id: { in: [...summary.keys()] } },
          select: { id: true, fullName: true, phone: true, status: true, roles: { select: { role: true } }, registeredUsers: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 } },
        })
      )
        .map((s) => ({ ...s, ...summary.get(s.id)!, last: s.registeredUsers[0]?.createdAt ?? null }))
        .sort((a, b) => b.total - a.total)
    : [];
  const filteredName = registeredBy && overseer ? staffRows.find((s) => s.id === registeredBy)?.fullName : undefined;

  const stats = [
    { label: "Registered", value: total, icon: <UsersRound className="h-5 w-5" />, tone: "bg-brand-50 text-brand" },
    { label: "Active", value: active, icon: <CheckCircle2 className="h-5 w-5" />, tone: "bg-teal-50 text-teal-700" },
    { label: "Waiting for approval", value: pending, icon: <Clock className="h-5 w-5" />, tone: "bg-gold-50 text-gold-600" },
    { label: "This month", value: thisMonth, icon: <UserPlus className="h-5 w-5" />, tone: "bg-brand-50 text-brand" },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={overseer ? "Registrations & agents" : "Register members"}
        description={
          overseer
            ? "Register members yourself and see exactly who each agent or admin registered."
            : "Register workers, companies and customers. Everyone you register is listed below with their approval status."
        }
      />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardBody className="flex items-center gap-3 p-4">
              <span className={cx("rounded-xl p-2.5", s.tone)} aria-hidden="true">{s.icon}</span>
              <span>
                <span className="block text-2xl font-bold tabular-nums text-ink">{s.value}</span>
                <span className="block text-xs text-muted">{s.label}{filteredName ? ` · ${filteredName}` : ""}</span>
              </span>
            </CardBody>
          </Card>
        ))}
      </section>

      <details id="add-member" className="group rounded-2xl border border-gold/50 bg-card" open={!overseer || str(sp, "add") === "1"}>
        <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
          <span className="rounded-xl bg-gold p-2 text-on-gold" aria-hidden="true"><UserPlus className="h-5 w-5" /></span>
          <span className="flex-1">
            <span className="block font-semibold text-ink">Register a member</span>
            <span className="block text-sm text-muted">Create a worker, company or customer account for someone. They get a temporary password to sign in.</span>
          </span>
          <span className="text-sm font-semibold text-brand group-open:hidden">Open</span>
          <span className="hidden text-sm font-semibold text-muted group-open:inline">Close</span>
        </summary>
        <div className="border-t border-line p-4">
          <AddMemberForm
            feeText={formatMoney(settings.registrationFeeMinor, settings.registrationFeeCurrency)}
            canTakeFee={userCan(viewer, "payments.review")}
            canVerify={userCan(viewer, "verifications.review")}
            showStaffLink={overseer}
          />
        </div>
      </details>

      {overseer && (
        <section>
          <h2 className="mb-1 text-lg font-semibold text-ink">Registrations by agent</h2>
          <p className="mb-3 text-sm text-muted">Everyone who has registered members. Choose a name to see only their members.</p>
          {staffRows.length === 0 ? (
            <Card><CardBody className="text-sm text-muted">No member has been registered by staff yet. Create an agent under <Link href="/admin/staff" className="font-semibold text-brand underline">Admins, agents &amp; access</Link>.</CardBody></Card>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Registered by</th>
                  <th>Role</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Active</th>
                  <th className="text-right">Waiting</th>
                  <th>Last registration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {staffRows.map((s) => {
                  const roles = s.roles.map((r) => r.role).filter((r) => r === "SUPER_ADMIN" || r === "ADMIN" || r === "MODERATOR" || r === "AGENT");
                  return (
                    <tr key={s.id} className={cx(registeredBy === s.id && "bg-gold-50/60")}>
                      <td>
                        <Link href={`/admin/members${buildQuery({}, { by: s.id })}#registrations`} className="font-medium text-brand hover:underline">{s.fullName}</Link>
                        {s.id === viewer.id && <Badge tone="teal" className="ml-2">You</Badge>}
                        <p className="text-xs text-muted">{formatPhone(s.phone)}</p>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {roles.length ? roles.map((r) => <Badge key={r} tone={r === "AGENT" ? "warning" : "brand"}>{humanize(r)}</Badge>) : <Badge tone="neutral">No staff role</Badge>}
                          {s.status !== "ACTIVE" && <StatusBadge status={s.status} />}
                        </div>
                      </td>
                      <td className="text-right font-semibold tabular-nums">{s.total}</td>
                      <td className="text-right tabular-nums text-teal-700">{s.active}</td>
                      <td className="text-right tabular-nums text-gold-600">{s.pending}</td>
                      <td className="whitespace-nowrap text-sm text-muted">{s.last ? timeAgo(s.last) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </section>
      )}

      <section id="registrations">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              {overseer ? (filteredName ? `Members registered by ${filteredName}` : "All members registered by staff") : "Members you registered"}
            </h2>
            <p className="text-sm text-muted">{total} {total === 1 ? "member" : "members"}</p>
          </div>
          {overseer && staffRows.length > 0 && (
            <form method="get" action="/admin/members#registrations" className="flex items-end gap-2" aria-label="Filter by staff member">
              <FilterField label="Registered by">
                <select name="by" defaultValue={registeredBy ?? ""} className={adminInput}>
                  <option value="">Everyone</option>
                  {staffRows.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                </select>
              </FilterField>
              <button className={buttonClass("primary", "md")}>Show</button>
              {registeredBy && <Link href="/admin/members#registrations" className={buttonClass("outline", "md")}>Reset</Link>}
            </form>
          )}
        </div>

        {users.length === 0 ? (
          <EmptyState icon={<Users className="h-8 w-8" />} title="No members yet" description={overseer ? "Nobody matches this filter." : "Members you register will appear here."} />
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Type</th>
                <th>Status</th>
                <th>Stage</th>
                {overseer && !registeredBy && <th>Registered by</th>}
                <th>Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => {
                const roles = u.roles.map((r) => r.role);
                const stage = STAGE_INFO[deriveAccountStage({ status: u.status, roles, payment: u.registrationPayments[0] ?? null, verification: u.verifications[0] ?? null })];
                const types = MEMBER_TYPES.filter((t) => roles.includes(t));
                return (
                  <tr key={u.id}>
                    <td>
                      {canOpenUser ? (
                        <Link href={`/admin/users/${u.id}`} className="font-medium text-brand hover:underline">{u.fullName}</Link>
                      ) : (
                        <span className="font-medium text-ink">{u.fullName}</span>
                      )}
                      <p className="text-xs text-muted">
                        {formatPhone(u.phone)}
                        {u.ownedCompanies[0] ? ` · ${u.ownedCompanies[0].name}` : ""}
                      </p>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">{types.map((t) => <Badge key={t} tone="neutral">{t === "EMPLOYER" ? "Company" : humanize(t)}</Badge>)}</div>
                    </td>
                    <td><StatusBadge status={u.status} /></td>
                    <td><Badge tone={STAGE_TONE[stage.tone]}>{stage.label}</Badge></td>
                    {overseer && !registeredBy && (
                      <td className="text-sm">
                        {u.registeredBy ? (
                          <Link href={`/admin/members${buildQuery({}, { by: u.registeredBy.id })}#registrations`} className="text-brand hover:underline">{u.registeredBy.fullName}</Link>
                        ) : "—"}
                      </td>
                    )}
                    <td className="whitespace-nowrap text-sm">{formatDate(u.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pages={pages} hrefFor={(p) => `/admin/members${buildQuery(sp, { page: p })}#registrations`} />
      </section>
    </div>
  );
}
