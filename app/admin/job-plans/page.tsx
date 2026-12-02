import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Building2, CalendarCheck, CheckCircle2, Clock, Receipt, Search, User, XCircle } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { JOB_PLAN_PERIODS, PERIOD_LABEL, subscriptionPrice } from "@/lib/domain/job-plans";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, paymentMethodLabel } from "@/lib/domain/payment-methods";
import { COMPANY_SIZE_LABEL, birr, sizeOf } from "@/lib/domain/pricing";
import { formatDate, timeAgo } from "@/lib/format";
import { str } from "@/lib/search-params";
import { describePaidService } from "@/lib/services/job-plans";
import { approveJobPlanAction, recordJobPlanAction, rejectJobPlanAction } from "@/lib/actions/job-plans";
import { ActionForm, SubmitButton, inputClass } from "@/components/ui/form";
import { Badge, Card, CardBody, EmptyState } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Paid services" };

/** Every paid service waiting for an admin: subscriptions, single job posts, promotions, premium and featured listings. */
export default async function PaidServicesPage({ searchParams }: PageProps<"/admin/job-plans">) {
  await requirePermissionPage("payments.review");
  await connection(); // live queue
  const sp = await searchParams;
  const q = str(sp, "q")?.trim();
  const now = new Date();

  const [waiting, unpaid, active] = await Promise.all([
    db.paidService.findMany({
      where: { status: "UNDER_REVIEW" },
      include: { company: { select: { id: true, name: true, ownerId: true, sizeBand: true } } },
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
    db.company.findMany({
      where: {
        status: "APPROVED",
        isDemo: false,
        OR: [{ jobsVisibleUntil: null }, { jobsVisibleUntil: { isSet: false } }, { jobsVisibleUntil: { lte: now } }],
        postingPlans: { none: { status: "UNDER_REVIEW", kind: "JOB_PLAN" } },
        ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
      },
      select: { id: true, name: true, ownerId: true, sizeBand: true, jobsVisibleUntil: true, _count: { select: { jobs: { where: { status: "PUBLISHED" } } } } },
      orderBy: { name: "asc" },
      take: 30,
    }),
    db.company.findMany({
      where: { isDemo: false, jobsVisibleUntil: { gt: now } },
      select: { id: true, name: true, ownerId: true, jobsVisibleUntil: true },
      orderBy: { jobsVisibleUntil: "asc" },
      take: 50,
    }),
  ]);
  // Names for the jobs and workers the waiting payments are for.
  const jobIds = waiting.map((w) => w.jobId).filter((x): x is string => !!x);
  const userIds = waiting.map((w) => w.userId).filter((x): x is string => !!x);
  const [jobs, workers] = await Promise.all([
    jobIds.length ? db.job.findMany({ where: { id: { in: jobIds } }, select: { id: true, title: true } }) : Promise.resolve([]),
    userIds.length ? db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } }) : Promise.resolve([]),
  ]);
  const jobTitle = (id: string | null) => jobs.find((j) => j.id === id)?.title ?? null;
  const workerName = (id: string | null) => workers.find((w) => w.id === id)?.fullName ?? "Worker";

  return (
    <div className="space-y-8">
      <section className="rounded-3xl bg-brand-deep px-6 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
              <Receipt className="h-7 w-7 text-gold" aria-hidden="true" /> Paid services
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-white/80">
              Job posting subscriptions, single job posts, featured jobs, premium profiles and featured listings. Confirm the money arrived, and the service starts at once. Prices are on the{" "}
              <Link href="/pricing" className="underline">Pricing page</Link>.
            </p>
          </div>
          <p className="text-right">
            <span className="block text-4xl font-bold text-gold">{waiting.length}</span>
            <span className="text-xs text-white/70">waiting</span>
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
          <Clock className="h-5 w-5 text-gold-600" aria-hidden="true" /> Waiting for your confirmation
        </h2>
        {waiting.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title="Nothing waiting" description="New payments appear here as soon as they are sent." />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {waiting.map((p) => (
              <Card key={p.id}>
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      {p.company ? (
                        <Link href={`/admin/users/${p.company.ownerId}`} className="flex items-center gap-1.5 text-lg font-semibold text-ink hover:text-brand">
                          <Building2 className="h-4 w-4 text-brand" aria-hidden="true" /> {p.company.name}
                        </Link>
                      ) : (
                        <Link href={`/admin/users/${p.userId}`} className="flex items-center gap-1.5 text-lg font-semibold text-ink hover:text-brand">
                          <User className="h-4 w-4 text-brand" aria-hidden="true" /> {workerName(p.userId)}
                        </Link>
                      )}
                      <p className="text-sm text-ink">{describePaidService(p, jobTitle(p.jobId))}</p>
                      <p className="text-xs text-muted">
                        Sent {timeAgo(p.createdAt, now)}
                        {p.company && ` · ${COMPANY_SIZE_LABEL[sizeOf(p.company.sizeBand)]}`}
                      </p>
                    </div>
                    <Badge tone="gold">{birr(p.amountMinor)}</Badge>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-3 text-sm">
                    <dt className="text-muted">Paid by</dt>
                    <dd className="font-medium text-ink">{paymentMethodLabel(p.method)}</dd>
                    <dt className="text-muted">Reference</dt>
                    <dd className="font-mono text-ink">{p.payerReference ?? "—"}</dd>
                    {p.note && (
                      <>
                        <dt className="text-muted">Their note</dt>
                        <dd className="text-ink">{p.note}</dd>
                      </>
                    )}
                  </dl>
                  <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                    <ActionForm action={approveJobPlanAction} className="space-y-2">
                      <input type="hidden" name="id" value={p.id} />
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium text-ink">Money received by…</span>
                        <select name="method" defaultValue={PAYMENT_METHODS.find((m) => m === p.method) ?? ""} className={inputClass}>
                          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                        </select>
                      </label>
                      <input name="note" maxLength={500} placeholder="Note (optional)" aria-label="Note (optional)" className={inputClass} />
                      <SubmitButton pendingText="Approving…" className="w-full">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve {birr(p.amountMinor)}
                      </SubmitButton>
                    </ActionForm>
                    <details className="self-start rounded-2xl border border-line p-3 sm:w-44">
                      <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 text-sm font-semibold text-danger [&::-webkit-details-marker]:hidden">
                        <XCircle className="h-4 w-4" aria-hidden="true" /> Not received…
                      </summary>
                      <ActionForm action={rejectJobPlanAction} className="mt-3 space-y-2">
                        <input type="hidden" name="id" value={p.id} />
                        <textarea name="reason" required minLength={3} maxLength={1000} rows={3} placeholder="Reason (they will see it)" aria-label="Reason" className={inputClass} />
                        <SubmitButton variant="danger" size="sm" pendingText="Saving…" className="w-full">Reject</SubmitButton>
                      </ActionForm>
                    </details>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Verified companies without a subscription</h2>
            <p className="text-sm text-muted">Their jobs are hidden (unless paid one by one). If a company paid its subscription in cash, record it here.</p>
          </div>
          <form method="get" role="search" className="flex gap-2">
            <label htmlFor="company-search" className="sr-only">Search companies</label>
            <input id="company-search" name="q" defaultValue={q ?? ""} placeholder="Company name" className={inputClass} />
            <button className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 text-sm font-semibold text-on-brand">
              <Search className="h-4 w-4" aria-hidden="true" /> Find
            </button>
          </form>
        </div>
        {unpaid.length === 0 ? (
          <p className="rounded-xl border border-line bg-card p-4 text-sm text-muted">{q ? "No company without a subscription matches that name." : "Every verified company has a subscription or a payment waiting."}</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {unpaid.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <Link href={`/admin/users/${c.ownerId}`} className="font-medium text-ink hover:text-brand">{c.name}</Link>
                  <p className="text-xs text-muted">
                    {COMPANY_SIZE_LABEL[sizeOf(c.sizeBand)]} · {c._count.jobs} published job(s){c.jobsVisibleUntil ? ` · subscription ended ${formatDate(c.jobsVisibleUntil)}` : " · never subscribed"}
                  </p>
                </div>
                <ActionForm action={recordJobPlanAction} className="flex flex-wrap items-center gap-2 space-y-0">
                  <input type="hidden" name="id" value={c.id} />
                  <select name="period" defaultValue="MONTHLY" aria-label="Plan" className={`${inputClass} w-auto`}>
                    {JOB_PLAN_PERIODS.map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]} · {birr(subscriptionPrice(c.sizeBand, p))}</option>)}
                  </select>
                  <select name="method" defaultValue="cash_office" aria-label="How it was paid" className={`${inputClass} w-auto`}>
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                  </select>
                  <SubmitButton size="sm" pendingText="Saving…">Record payment</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
          <CalendarCheck className="h-5 w-5 text-success" aria-hidden="true" /> Active subscriptions ({active.length})
        </h2>
        {active.length === 0 ? (
          <p className="text-sm text-muted">No company has an active subscription yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {active.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/users/${c.ownerId}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-sm hover:border-brand">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" /> {c.name}
                  <span className="text-xs text-muted">· until {formatDate(c.jobsVisibleUntil!)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
