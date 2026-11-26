import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import type { SessionUser } from "@/lib/auth/session";
import { connection } from "next/server";
import Link from "next/link";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Briefcase,
  Building2,
  CheckCircle2,
  CreditCard,
  Flag,
  FileCheck2,
  Headphones,
  Megaphone,
  PlusCircle,
  Receipt,
  ScrollText,
  Settings,
  Star,
  Tags,
  Wrench,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { userCan, type Permission } from "@/lib/domain/permissions";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { humanize, timeAgo } from "@/lib/format";
import { Badge, Card, CardBody, cx } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { supportWaitingCount } from "@/lib/services/messaging";
import { AnimatedBackdrop } from "@/components/ui/animated-backdrop";
import { Donut, StackedMonthBars } from "@/components/admin/charts";

export const metadata: Metadata = { title: "Admin overview" };

const SERVICE_STATUSES = ["REQUESTED", "ACCEPTED", "IN_PROGRESS", "COMPLETED", "DECLINED", "CANCELLED"] as const;
const MEMBER_ROLES = [
  { role: "WORKER", label: "Workers / job seekers" },
  { role: "CUSTOMER", label: "Customers" },
  { role: "EMPLOYER", label: "Employers" },
] as const;
const DAY_MS = 86_400_000;
const CHART_DAYS = 14;
const TZ = process.env.LOSO_TIMEZONE ?? "Africa/Addis_Ababa";

export default async function AdminOverviewPage() {
  const viewer = await requirePermissionPage("admin.access");
  await connection(); // live data: render per request
  const can = (p: Permission) => userCan(viewer, p);

  const now = new Date();

  // Only what the to-do tiles need: shown first. Statistics and charts stream in below.
  const [pendingPayments, pendingUserVerifications, pendingCompanyVerifications, openReports, pendingJobs, pendingAds, pendingUsers, supportWaiting, pendingJobPlans] = await Promise.all([
    can("payments.review") ? db.registrationPayment.count({ where: { status: "UNDER_REVIEW" } }) : Promise.resolve(0),
    can("verifications.review") ? db.verificationSubmission.count({ where: { status: "SUBMITTED", companyId: null } }) : Promise.resolve(0),
    can("verifications.review") ? db.verificationSubmission.count({ where: { status: "SUBMITTED", companyId: { not: null } } }) : Promise.resolve(0),
    can("reports.handle") ? db.report.count({ where: { status: { in: ["OPEN", "IN_REVIEW"] } } }) : Promise.resolve(0),
    can("content.moderate") ? db.job.count({ where: { status: "PENDING_REVIEW" } }) : Promise.resolve(0),
    can("ads.manage") ? db.advertisement.count({ where: { status: "PENDING" } }) : Promise.resolve(0),
    can("verifications.review")
      ? db.user.findMany({
          where: { status: "PENDING" },
          select: {
            id: true,
            fullName: true,
            phone: true,
            createdAt: true,
            roles: { select: { role: true } },
            registrationPayments: { select: { status: true } },
            verifications: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
          },
          orderBy: { createdAt: "asc" },
          take: 200,
        })
      : Promise.resolve([]),
    can("support.chat") ? supportWaitingCount() : Promise.resolve(0),
    can("payments.review") ? db.jobPostingPlan.count({ where: { status: "UNDER_REVIEW" } }) : Promise.resolve(0),
  ]);

  const queues: { href: string; label: string; count: number; perm: Permission; icon: ReactNode }[] = [
    { href: "/admin/support", label: "Support chats waiting", count: supportWaiting, perm: "support.chat", icon: <Headphones className="h-5 w-5" /> },
    { href: "/admin/approvals", label: "New members waiting", count: pendingUsers.length, perm: "verifications.review", icon: <UserCheck className="h-5 w-5" /> },
    { href: "/admin/payments", label: "Payment reviews", count: pendingPayments, perm: "payments.review", icon: <CreditCard className="h-5 w-5" /> },
    { href: "/admin/job-plans", label: "Company job plan payments", count: pendingJobPlans, perm: "payments.review", icon: <Briefcase className="h-5 w-5" /> },
    { href: "/admin/verifications?type=user", label: "Identity verifications", count: pendingUserVerifications, perm: "verifications.review", icon: <FileCheck2 className="h-5 w-5" /> },
    { href: "/admin/verifications?type=company", label: "Company verifications", count: pendingCompanyVerifications, perm: "verifications.review", icon: <Building2 className="h-5 w-5" /> },
    { href: "/admin/jobs?status=PENDING_REVIEW", label: "Jobs awaiting review", count: pendingJobs, perm: "content.moderate", icon: <Briefcase className="h-5 w-5" /> },
    { href: "/admin/reports", label: "Open reports", count: openReports, perm: "reports.handle", icon: <Flag className="h-5 w-5" /> },
    { href: "/admin/advertisements?status=PENDING", label: "Pending ads", count: pendingAds, perm: "ads.manage", icon: <Megaphone className="h-5 w-5" /> },
  ];
  const visibleQueues = queues.filter((q) => can(q.perm));
  const attention = visibleQueues.reduce((n, q) => n + q.count, 0);

  type Tile = { href: string; title: string; description: string; count: number; perm: Permission; icon: ReactNode; doneText: string };
  const approveTiles = (
    [
      { href: "/admin/approvals", title: "New members", description: "Approve or deny new workers and employers.", count: pendingUsers.length, perm: "verifications.review", icon: <UserCheck className="h-5 w-5" />, doneText: "Nobody waiting" },
      { href: "/admin/payments", title: "Registration fees", description: "Confirm workers' (200 birr) and companies' (500 birr) fees, cash or transfer.", count: pendingPayments, perm: "payments.review", icon: <CreditCard className="h-5 w-5" />, doneText: "No fees to confirm" },
      { href: "/admin/job-plans", title: "Company job plans", description: "Confirm company payments so their jobs go live.", count: pendingJobPlans, perm: "payments.review", icon: <Receipt className="h-5 w-5" />, doneText: "No payments waiting" },
      { href: "/admin/verifications", title: "ID & company documents", description: "Check uploaded IDs and business licences.", count: pendingUserVerifications + pendingCompanyVerifications, perm: "verifications.review", icon: <FileCheck2 className="h-5 w-5" />, doneText: "No documents waiting" },
    ] satisfies Tile[]
  ).filter((t) => can(t.perm));
  const helpTiles = (
    [
      { href: "/admin/support", title: "Support chats", description: "Members waiting for an answer.", count: supportWaiting, perm: "support.chat", icon: <Headphones className="h-5 w-5" />, doneText: "Nobody waiting" },
      { href: "/admin/reports", title: "Reports", description: "Problems members reported about people or content.", count: openReports, perm: "reports.handle", icon: <Flag className="h-5 w-5" />, doneText: "No open reports" },
    ] satisfies Tile[]
  ).filter((t) => can(t.perm));
  const manageLinks = (
    [
      { href: "/admin/users", label: "All users", description: "Find or add members; ban, change password, list for customers.", perm: "users.view", icon: <Users className="h-5 w-5" /> },
      { href: "/admin/jobs", label: "Jobs & companies", description: "Review, hide or remove job posts and companies.", perm: "content.moderate", icon: <Briefcase className="h-5 w-5" />, count: pendingJobs },
      { href: "/admin/jobs/new", label: "Post a job", description: "Publish a vacancy for an employer.", perm: "jobs.post", icon: <PlusCircle className="h-5 w-5" /> },
      { href: "/admin/services", label: "Services", description: "Service providers and service requests.", perm: "content.moderate", icon: <Wrench className="h-5 w-5" /> },
      { href: "/admin/reviews", label: "Reviews", description: "Hide unfair or abusive reviews.", perm: "content.moderate", icon: <Star className="h-5 w-5" /> },
      { href: "/admin/advertisements", label: "Advertisements", description: "Create and approve paid placements.", perm: "ads.manage", icon: <Megaphone className="h-5 w-5" />, count: pendingAds },
      { href: "/admin/categories", label: "Categories & locations", description: "Service types, job categories and Hawassa areas.", perm: "taxonomy.manage", icon: <Tags className="h-5 w-5" /> },
      { href: "/admin/settings", label: "Platform settings", description: "Fees, payment instructions and site options.", perm: "settings.manage", icon: <Settings className="h-5 w-5" /> },
      { href: "/admin/staff", label: "Admins & access", description: "Add admins and choose what each one can do.", perm: "roles.manage", icon: <ShieldCheck className="h-5 w-5" /> },
      { href: "/admin/audit-logs", label: "Audit log", description: "Who did what, and when.", perm: "audit.view", icon: <ScrollText className="h-5 w-5" /> },
    ] as { href: string; label: string; description: string; perm: Permission; icon: ReactNode; count?: number }[]
  ).filter((m) => can(m.perm));

  const quickActions = [
    { href: "/admin/approvals", label: "New members", perm: "verifications.review" as Permission, icon: <UserCheck className="h-4 w-4" /> },
    { href: "/admin/users?add=1#add-member", label: "Add a member", perm: "roles.manage" as Permission, icon: <UserPlus className="h-4 w-4" /> },
    { href: "/admin/jobs/new", label: "Post a job", perm: "jobs.post" as Permission, icon: <PlusCircle className="h-4 w-4" /> },
    { href: "/admin/advertisements", label: "Create an ad", perm: "ads.manage" as Permission, icon: <Megaphone className="h-4 w-4" /> },
    { href: "/admin/settings", label: "Settings", perm: "settings.manage" as Permission, icon: <ShieldCheck className="h-4 w-4" /> },
  ].filter((a) => can(a.perm));

  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = viewer.fullName.split(" ")[0] ?? viewer.fullName;
  const today = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);

  return (
    <div className="space-y-8">
      {/* Welcome banner */}
      <section className="relative overflow-hidden rounded-3xl bg-brand-deep px-6 py-7 text-white shadow-xl shadow-brand/10 sm:px-8">
        <AnimatedBackdrop />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="animate-fade-up">
            <p className="text-sm text-white/60">{today}</p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
              {greeting}, {firstName}
            </h1>
            <p className="mt-2 flex items-center gap-2 text-white/80">
              {attention > 0 ? (
                <>
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gold" />
                  </span>
                  <span>
                    <strong className="text-gold">{attention}</strong> {attention === 1 ? "item needs" : "items need"} your attention.
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 text-teal" aria-hidden="true" /> All queues are clear. Nice work!
                </>
              )}
            </p>
          </div>
          {quickActions.length > 0 && (
            <div className="flex animate-fade-up flex-wrap gap-2 [animation-delay:120ms]">
              {quickActions.map((a, i) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all hover:-translate-y-0.5",
                    i === 0 ? "bg-gold text-on-gold hover:bg-gold/90" : "bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20",
                  )}
                >
                  {a.icon} {a.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 1. Approve & confirm: everything that needs an admin decision, always in the same place. */}
      {approveTiles.length > 0 && (
        <section aria-labelledby="approve-title">
          <SectionHead n={1} id="approve-title" title="Approve & confirm" description="People and payments waiting for your decision. Tap a card to open it." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {approveTiles.map((t, i) => (
              <TaskTile key={t.href} {...t} delay={i * 60} />
            ))}
          </div>
          {can("verifications.review") && pendingUsers.length > 0 && (
            <div className="mt-3 rounded-2xl border border-line bg-card p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Newest people waiting</p>
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {[...pendingUsers].reverse().slice(0, 4).map((u) => {
                  const pay = u.registrationPayments[0]?.status;
                  const paid = !u.roles.some((r) => r.role === "WORKER") || !pay || pay === "VERIFIED" || pay === "WAIVED";
                  const idOk = u.verifications[0]?.status === "APPROVED";
                  return (
                    <li key={u.id}>
                      <Link href={`/admin/approvals?q=${encodeURIComponent(u.phone)}`} className="flex items-center gap-3 rounded-xl border border-line p-2.5 transition-all hover:border-brand hover:shadow-sm">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand" aria-hidden="true">
                          {u.fullName.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-ink">{u.fullName}</span>
                          <span className="block truncate text-xs text-muted">
                            {u.roles.map((r) => humanize(r.role)).join(", ")} · {timeAgo(u.createdAt, now)}
                          </span>
                          <span className="mt-1 flex gap-1">
                            <Badge tone={paid ? "success" : "warning"}>{paid ? "Fee ✓" : "Fee"}</Badge>
                            <Badge tone={idOk ? "success" : "warning"}>{idOk ? "ID ✓" : "ID"}</Badge>
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 2. Help members */}
      {helpTiles.length > 0 && (
        <section aria-labelledby="help-title">
          <SectionHead n={2} id="help-title" title="Help members" description="Questions and problems from members." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {helpTiles.map((t, i) => (
              <TaskTile key={t.href} {...t} delay={i * 60} />
            ))}
          </div>
        </section>
      )}

      {/* 3. Manage: everyday management, separate from approvals */}
      {manageLinks.length > 0 && (
        <section aria-labelledby="manage-title">
          <SectionHead n={3} id="manage-title" title="Manage Looso" description="Find a member, change content and set up the site." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {manageLinks.map((m) => (
              <Link key={m.href} href={m.href} className="group flex items-start gap-3 rounded-2xl border border-line bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md">
                <span className="rounded-xl bg-brand-50 p-2.5 text-brand transition-colors group-hover:bg-brand group-hover:text-on-brand" aria-hidden="true">
                  {m.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    {m.label}
                    {m.count ? <Badge tone="warning">{m.count}</Badge> : null}
                  </span>
                  <span className="block text-sm text-muted">{m.description}</span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-1 group-hover:text-brand" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <h2 className="border-t border-line pt-6 text-lg font-bold text-ink">How Looso is doing</h2>
      <Suspense fallback={<AnalyticsSkeleton />}>
        <Analytics viewer={viewer} />
      </Suspense>
    </div>
  );
}

/* ───────────── Small presentational pieces ───────────── */

/** Statistics and charts: loaded after the to-do tiles, so the page is usable straight away. */
async function Analytics({ viewer }: { viewer: SessionUser }) {
  const can = (p: Permission) => userCan(viewer, p);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const twoWeeksAgo = new Date(now.getTime() - 14 * DAY_MS);
  const chartStart = new Date(now.getTime() - (CHART_DAYS - 1) * DAY_MS);
  chartStart.setUTCHours(0, 0, 0, 0);
  // One round of parallel reads. If the database link drops, show a short note instead of breaking the page.
  const MONTHS = 6;
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS - 1), 1));
  const seeMoney = can("payments.review");
  const data = await Promise.all([
    db.user.groupBy({ by: ["status"], _count: true }),
    db.userRole.groupBy({ by: ["role"], _count: true }),
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: weekAgo } } }),
    db.user.count({ where: { createdAt: { gte: twoWeeksAgo, lt: weekAgo } } }),
    db.user.findMany({ where: { createdAt: { gte: chartStart } }, select: { createdAt: true }, take: 10_000 }),
    db.job.count({ where: { status: "PUBLISHED" } }),
    db.job.count({ where: { status: "PUBLISHED", publishedAt: { gte: weekAgo } } }),
    db.serviceRequest.groupBy({ by: ["status"], _count: true }),
    db.paymentTransaction.aggregate({ where: { status: "SUCCEEDED", purpose: "REGISTRATION" }, _sum: { amountMinor: true } }),
    db.company.count({ where: { status: "APPROVED" } }),
    db.user.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, fullName: true, status: true, createdAt: true, roles: { select: { role: true } } } }),
    can("audit.view")
      ? db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, select: { id: true, action: true, entityType: true, createdAt: true, actor: { select: { fullName: true } } } })
      : Promise.resolve([]),
    seeMoney ? db.registrationPayment.groupBy({ by: ["status"], _count: true }) : Promise.resolve([]),
    seeMoney
      ? db.paymentTransaction.findMany({ where: { status: "SUCCEEDED", purpose: "REGISTRATION", createdAt: { gte: monthStart } }, select: { amountMinor: true, verifiedAt: true, createdAt: true }, take: 10_000 })
      : Promise.resolve([]),
    seeMoney ? db.jobPostingPlan.findMany({ where: { status: "ACTIVE", reviewedAt: { gte: monthStart } }, select: { amountMinor: true, reviewedAt: true }, take: 10_000 }) : Promise.resolve([]),
    db.job.groupBy({ by: ["status"], _count: true }),
  ]).catch((e: unknown) => {
    console.error("[admin] statistics could not load:", e instanceof Error ? e.message.slice(0, 200) : e);
    return null;
  });
  if (!data) {
    return (
      <p className="rounded-2xl border border-gold/50 bg-gold-50 px-4 py-3 text-sm text-ink">
        The statistics could not load right now (the connection to the database dropped). Your to-do list above is up to date.{" "}
        <a href="/admin" className="font-semibold text-brand underline">Try again</a>
      </p>
    );
  }
  const [usersByStatus, roleCounts, totalUsers, newThisWeek, newLastWeek, recentSignups, publishedJobs, jobsThisWeek, requestsByStatus, revenue, approvedCompanies, latestUsers, activity, feeByStatus, feeTxns, planRows, jobsByStatus] = data;

  // Charts: fees by status, money received per month (last 6 months), job posts by status.
  const monthKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
  const monthLabel = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, month: "short", year: "2-digit" });
  const fee = (st: string[]) => feeByStatus.filter((r) => st.includes(r.status)).reduce((n, r) => n + r._count, 0);
  const jobsIn = (st: string[]) => jobsByStatus.filter((r) => st.includes(r.status)).reduce((n, r) => n + r._count, 0);
  const monthList = Array.from({ length: MONTHS }, (_, i) => new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + i, 15)));
  const moneyByMonth = new Map(monthList.map((d) => [monthKey.format(d), [0, 0]]));
  const addMoney = (when: Date, series: 0 | 1, amount: number) => {
    const bucket = moneyByMonth.get(monthKey.format(when));
    if (bucket) bucket[series] += amount;
  };
  for (const t of feeTxns) addMoney(t.verifiedAt ?? t.createdAt, 0, t.amountMinor);
  for (const pl of planRows) if (pl.reviewedAt) addMoney(pl.reviewedAt, 1, pl.amountMinor);
  const moneyMonths = monthList.map((d) => ({ label: monthLabel.format(d), values: moneyByMonth.get(monthKey.format(d)) ?? [0, 0] }));
  const moneyTotal = moneyMonths.reduce((n, m) => n + m.values[0]! + m.values[1]!, 0);

  const byStatus = (st: string) => usersByStatus.find((r) => r.status === st)?._count ?? 0;
  const byRole = (r: string) => roleCounts.find((x) => x.role === r)?._count ?? 0;
  const requests = (st: string) => requestsByStatus.find((r) => r.status === st)?._count ?? 0;

  // Sign-ups per day (market time zone) for the last two weeks.
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const dayLabel = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short" });
  const counts = new Map<string, number>();
  for (const u of recentSignups) counts.set(dayKey.format(u.createdAt), (counts.get(dayKey.format(u.createdAt)) ?? 0) + 1);
  const days = Array.from({ length: CHART_DAYS }, (_, i) => {
    const d = new Date(now.getTime() - (CHART_DAYS - 1 - i) * DAY_MS);
    return { key: dayKey.format(d), label: dayLabel.format(d), value: counts.get(dayKey.format(d)) ?? 0 };
  });

  const memberTotal = MEMBER_ROLES.reduce((n, r) => n + byRole(r.role), 0);
  const requestTotal = SERVICE_STATUSES.reduce((n, st) => n + requests(st), 0);
  return (
    <>

      {/* Key numbers */}
      <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={<Users className="h-5 w-5" />}
          label="Total accounts"
          value={totalUsers.toLocaleString()}
          detail={<Trend current={newThisWeek} previous={newLastWeek} suffix="new this week" />}
          delay={0}
        />
        <Kpi
          icon={<BadgeCheck className="h-5 w-5" />}
          label="Active accounts"
          value={byStatus("ACTIVE").toLocaleString()}
          detail={<span>{byStatus("PENDING")} pending · {byStatus("SUSPENDED")} suspended</span>}
          delay={80}
        />
        <Kpi
          icon={<Briefcase className="h-5 w-5" />}
          label="Published jobs"
          value={publishedJobs.toLocaleString()}
          detail={<span>+{jobsThisWeek} this week · {approvedCompanies} verified companies</span>}
          delay={160}
        />
        <Kpi
          icon={<Banknote className="h-5 w-5" />}
          label="Verified registration fees"
          value={formatMoney(revenue._sum.amountMinor ?? 0, "ETB")}
          detail={<span>{requests("COMPLETED")} services completed</span>}
          delay={240}
        />
      </section>

      {/* Charts */}
      <section className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardBody>
            <ChartHeader title="New sign-ups" subtitle={`Accounts created per day · last ${CHART_DAYS} days`} total={days.reduce((n, d) => n + d.value, 0)} />
            <DailyBars days={days} />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <ChartHeader title="Members by role" subtitle="An account can hold more than one role" total={memberTotal} />
            <Donut centerLabel="members" rows={MEMBER_ROLES.map((r) => ({ label: r.label, value: byRole(r.role) }))} />
          </CardBody>
        </Card>
      </section>

      {/* Money + pie charts */}
      <section className={cx("grid gap-4", seeMoney ? "lg:grid-cols-[1.6fr_1fr]" : "")}>
        {seeMoney && (
          <Card>
            <CardBody>
              <ChartHeader title="Money received" subtitle={`Confirmed payments per month · last ${MONTHS} months (birr)`} total={Math.round(moneyTotal / 100)} />
              <StackedMonthBars series={["Registration fees", "Company job plans"]} months={moneyMonths} currency="ETB" />
            </CardBody>
          </Card>
        )}
        {seeMoney && (
          <Card>
            <CardBody>
              <ChartHeader title="Registration fees" subtitle="Workers' and companies' one-time fee, by state" total={fee(["VERIFIED", "UNDER_REVIEW", "AWAITING_PAYMENT", "REJECTED", "WAIVED"])} />
              <Donut
                centerLabel="members"
                rows={[
                  { label: "Confirmed", value: fee(["VERIFIED"]) },
                  { label: "Waiting for you", value: fee(["UNDER_REVIEW"]) },
                  { label: "Not paid yet", value: fee(["AWAITING_PAYMENT", "REJECTED"]) },
                  { label: "Waived", value: fee(["WAIVED"]) },
                ]}
              />
            </CardBody>
          </Card>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardBody>
            <ChartHeader title="Account status" subtitle="Every account, by its current state" total={totalUsers} />
            <Donut
              centerLabel="accounts"
              rows={[
                { label: "Active", value: byStatus("ACTIVE") },
                { label: "Waiting for approval", value: byStatus("PENDING") },
                { label: "Banned", value: byStatus("SUSPENDED") },
                { label: "Denied or closed", value: byStatus("REJECTED") + byStatus("DEACTIVATED") },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <ChartHeader title="Job posts" subtitle="All job posts, by state" total={jobsByStatus.reduce((n, r) => n + r._count, 0)} />
            <Donut
              centerLabel="job posts"
              rows={[
                { label: "Published", value: jobsIn(["PUBLISHED"]) },
                { label: "Waiting for review", value: jobsIn(["PENDING_REVIEW"]) },
                { label: "Draft or paused", value: jobsIn(["DRAFT", "PAUSED"]) },
                { label: "Closed or removed", value: jobsIn(["CLOSED", "REJECTED", "REMOVED"]) },
              ]}
            />
          </CardBody>
        </Card>
      </section>

      {/* Marketplace + people + activity */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardBody>
            <ChartHeader title="Service requests" subtitle="By current status" total={requestTotal} />
            <HBars rows={SERVICE_STATUSES.map((s) => ({ label: humanize(s), value: requests(s) }))} />
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <PanelTitle icon={<UserPlus className="h-4 w-4" />} title="Latest registrations" href={can("users.view") ? "/admin/users" : undefined} />
            {latestUsers.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No accounts yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {latestUsers.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 py-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand" aria-hidden="true">
                      {u.fullName.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      {can("users.view") ? (
                        <Link href={`/admin/users/${u.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand">{u.fullName}</Link>
                      ) : (
                        <p className="truncate text-sm font-medium text-ink">{u.fullName}</p>
                      )}
                      <p className="truncate text-xs text-muted">
                        {u.roles.map((r) => humanize(r.role)).join(", ")} · {timeAgo(u.createdAt, now)}
                      </p>
                    </div>
                    <StatusBadge status={u.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <PanelTitle icon={<Activity className="h-4 w-4" />} title="Recent staff & system activity" href={can("audit.view") ? "/admin/audit-logs" : undefined} />
            {!can("audit.view") ? (
              <p className="mt-4 text-sm text-muted">Your role does not include the audit log.</p>
            ) : activity.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No activity recorded yet.</p>
            ) : (
              <ol className="relative mt-4 space-y-4 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-line">
                {activity.map((e) => (
                  <li key={e.id} className="relative flex gap-3 pl-5">
                    <span className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-card bg-brand" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm text-ink">
                        <span className="font-medium">{e.actor?.fullName ?? "System"}</span> · {humanize(e.action.replace(/\./g, "_"))}
                      </p>
                      <p className="text-xs text-muted">
                        {e.entityType} · {timeAgo(e.createdAt, now)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </section>
    </>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading statistics">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-line/60" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="h-72 animate-pulse rounded-2xl bg-line/60" />
        <div className="h-72 animate-pulse rounded-2xl bg-line/60" />
      </div>
    </div>
  );
}

function SectionHead({ n, id, title, description }: { n: number; id: string; title: string; description: string }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-brand" aria-hidden="true">
        {n}
      </span>
      <div>
        <h2 id={id} className="text-lg font-bold text-ink">
          {title}
        </h2>
        <p className="text-sm text-muted">{description}</p>
      </div>
    </div>
  );
}

function TaskTile({ href, title, description, count, icon, doneText, delay }: { href: string; title: string; description: string; count: number; icon: ReactNode; doneText: string; delay: number }) {
  const busy = count > 0;
  return (
    <Link
      href={href}
      style={{ animationDelay: `${delay}ms` }}
      className={cx(
        "group relative flex animate-fade-up flex-col overflow-hidden rounded-2xl border bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md",
        busy ? "border-gold/60" : "border-line",
      )}
    >
      {busy && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gold" />}
      <span className="flex items-center justify-between">
        <span className={cx("inline-flex rounded-xl p-2.5", busy ? "bg-gold-50 text-gold-600" : "bg-success/10 text-success")} aria-hidden="true">
          {icon}
        </span>
        {busy ? <span className="text-3xl font-bold text-ink">{count}</span> : <CheckCircle2 className="h-6 w-6 text-success" aria-label="Nothing waiting" />}
      </span>
      <span className="mt-3 font-semibold text-ink">{title}</span>
      <span className="text-sm text-muted">{description}</span>
      <span className={cx("mt-3 inline-flex items-center gap-1 text-xs font-semibold", busy ? "text-brand" : "text-success")}>
        {busy ? `${count} waiting: open` : doneText}
        {busy && <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />}
      </span>
    </Link>
  );
}

function Kpi({ icon, label, value, detail, delay }: { icon: ReactNode; label: string; value: string; detail: ReactNode; delay: number }) {
  return (
    <div style={{ animationDelay: `${delay}ms` }} className="group relative animate-fade-up overflow-hidden rounded-2xl border border-line bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
      <div aria-hidden="true" className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-brand-50 transition-transform duration-500 group-hover:scale-125" />
      <div className="relative flex items-center gap-3">
        <span className="rounded-xl bg-brand-deep p-2.5 text-gold" aria-hidden="true">{icon}</span>
        <p className="text-sm font-medium text-muted">{label}</p>
      </div>
      <p className="relative mt-4 text-3xl font-bold tracking-tight text-ink">{value}</p>
      <div className="relative mt-1 text-xs text-muted">{detail}</div>
    </div>
  );
}

function Trend({ current, previous, suffix }: { current: number; previous: number; suffix: string }) {
  const up = current >= previous;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const pct = previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className={cx("h-3.5 w-3.5", up ? "text-success" : "text-danger")} aria-hidden="true" />
      <strong className="text-ink">+{current}</strong> {suffix}
      {pct !== null && <span>({pct >= 0 ? "+" : ""}{pct}% vs last week)</span>}
    </span>
  );
}

function PanelTitle({ icon, title, href }: { icon: ReactNode; title: string; href?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold text-ink">
        <span className="text-gold-600" aria-hidden="true">{icon}</span> {title}
      </h2>
      {href && (
        <Link href={href} className="text-xs font-semibold text-brand hover:underline">
          View all
        </Link>
      )}
    </div>
  );
}

function ChartHeader({ title, subtitle, total }: { title: string; subtitle: string; total: number }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold text-ink">{title}</h2>
        <p className="text-xs text-muted">{subtitle}</p>
      </div>
      <p className="text-right">
        <span className="block text-2xl font-bold text-ink">{total.toLocaleString()}</span>
        <span className="text-xs text-muted">total</span>
      </p>
    </div>
  );
}

function DailyBars({ days }: { days: { key: string; label: string; value: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const peak = days.reduce((best, d) => (d.value > best.value ? d : best), days[0]!);
  return (
    <div className="mt-5">
      <div className="relative flex h-44 items-end gap-1.5 border-b border-line sm:gap-2">
        {/* Recessive guide lines */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-line" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-line" />
        <span aria-hidden="true" className="absolute -top-2 right-0 bg-card pl-1 text-[10px] text-muted">{max}</span>
        {days.map((d, i) => (
          <div key={d.key} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center outline-none" aria-label={`${d.label}: ${d.value} sign-ups`}>
            <div
              className={cx(
                "w-full max-w-7 origin-bottom rounded-t transition-colors",
                d.value === 0 ? "bg-line" : "bg-brand/70 group-hover:bg-brand group-focus-visible:bg-brand",
              )}
              style={{ height: d.value === 0 ? 2 : `${(d.value / max) * 100}%`, animation: `bar-grow-y 0.7s cubic-bezier(0.2,0.8,0.2,1) ${i * 35}ms both` }}
            />
            {d.key === peak.key && d.value > 0 && (
              <span aria-hidden="true" className="absolute text-[10px] font-semibold text-ink" style={{ bottom: `calc(${(d.value / max) * 100}% + 4px)` }}>
                {d.value}
              </span>
            )}
            <span
              role="tooltip"
              className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-brand-deep px-2 py-1 text-xs text-white shadow-lg group-hover:block group-focus-visible:block"
            >
              {d.label}: <strong>{d.value}</strong>
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-[10px] text-muted">
        <span>{days[0]?.label}</span>
        <span>{days[Math.floor(days.length / 2)]?.label}</span>
        <span>Today</span>
      </div>
      <table className="sr-only">
        <caption>New sign-ups per day</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.label}</th>
              <td>{d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Single-hue horizontal bars with direct value labels. */
function HBars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="mt-5 space-y-3">
      {rows.map((r, i) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-ink">{r.label}</span>
            <span className="font-semibold text-ink">{r.value.toLocaleString()}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full origin-left rounded-full bg-brand/80"
              style={{ width: r.value === 0 ? 0 : `${Math.max(3, (r.value / max) * 100)}%`, animation: `bar-grow-x 0.8s cubic-bezier(0.2,0.8,0.2,1) ${i * 70}ms both` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
