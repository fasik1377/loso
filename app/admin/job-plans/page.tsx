import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BriefcaseBusiness, Building2, CalendarCheck, CheckCircle2, Clock, Search, XCircle } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { JOB_PLANS, JOB_PLAN_PERIODS } from "@/lib/domain/job-plans";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, paymentMethodLabel } from "@/lib/domain/payment-methods";
import { formatMoney } from "@/lib/money";
import { formatDate, timeAgo } from "@/lib/format";
import { str } from "@/lib/search-params";
import { approveJobPlanAction, recordJobPlanAction, rejectJobPlanAction } from "@/lib/actions/job-plans";
import { ActionForm, SubmitButton, inputClass } from "@/components/ui/form";
import { Badge, Card, CardBody, EmptyState } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Company job plans" };

const birr = (minor: number) => formatMoney(minor, "ETB");

/** Companies pay 200 birr / month or 1,000 birr / year to have their jobs shown. Confirm payments here. */
export default async function JobPlansPage({ searchParams }: PageProps<"/admin/job-plans">) {
  await requirePermissionPage("payments.review");
  await connection(); // live queue
  const sp = await searchParams;
  const q = str(sp, "q")?.trim();
  const now = new Date();

  const [waiting, unpaid, active] = await Promise.all([
    db.jobPostingPlan.findMany({
      where: { status: "UNDER_REVIEW" },
      include: { company: { select: { id: true, name: true, ownerId: true, jobsVisibleUntil: true, _count: { select: { jobs: { where: { status: "PUBLISHED" } } } } } } },
      orderBy: { createdAt: "asc" },
      take: 50,
    }),
    db.company.findMany({
      where: {
        status: "APPROVED",
        isDemo: false,
        OR: [{ jobsVisibleUntil: null }, { jobsVisibleUntil: { isSet: false } }, { jobsVisibleUntil: { lte: now } }],
        postingPlans: { none: { status: "UNDER_REVIEW" } },
        ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
      },
      select: { id: true, name: true, ownerId: true, jobsVisibleUntil: true, _count: { select: { jobs: { where: { status: "PUBLISHED" } } } } },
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

  return (
    <div className="space-y-8">
      <section className="rounded-3xl bg-brand-deep px-6 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
              <BriefcaseBusiness className="h-7 w-7 text-gold" aria-hidden="true" /> Company job plans
            </h1>
            <p className="mt-1 max-w-xl text-sm text-white/80">
              Companies pay <strong className="text-gold">200 birr / month</strong> or <strong className="text-gold">1,000 birr / year</strong>. Their jobs are shown to workers only after you confirm the payment.
            </p>
          </div>
          <p className="text-right">
            <span className="block text-4xl font-bold text-gold">{waiting.length}</span>
            <span className="text-xs text-white/70">waiting</span>
          </p>
        </div>
      </section>

      {/* 1. Payments the companies reported */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
          <Clock className="h-5 w-5 text-gold-600" aria-hidden="true" /> Waiting for your confirmation
        </h2>
        {waiting.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title="Nothing waiting" description="New company payments appear here as soon as they are sent." />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {waiting.map((p) => (
              <Card key={p.id}>
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/admin/users/${p.company.ownerId}`} className="flex items-center gap-1.5 text-lg font-semibold text-ink hover:text-brand">
                        <Building2 className="h-4 w-4 text-brand" aria-hidden="true" /> {p.company.name}
                      </Link>
                      <p className="text-sm text-muted">Sent {timeAgo(p.createdAt, now)} · {p.company._count.jobs} published job(s) waiting to be shown</p>
                    </div>
                    <Badge tone="gold">{JOB_PLANS[p.period].label} · {birr(p.amountMinor)}</Badge>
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
                    {p.company.jobsVisibleUntil && p.company.jobsVisibleUntil > now && (
                      <>
                        <dt className="text-muted">Current plan ends</dt>
                        <dd className="text-ink">{formatDate(p.company.jobsVisibleUntil)} (new time is added after)</dd>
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

      {/* 2. Cash handed over in person */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Verified companies without a plan</h2>
            <p className="text-sm text-muted">Their jobs are hidden. If a company paid you in cash, record it here.</p>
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
          <p className="rounded-xl border border-line bg-card p-4 text-sm text-muted">{q ? "No company without a plan matches that name." : "Every verified company has a plan or a payment waiting."}</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {unpaid.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-48 flex-1">
                  <Link href={`/admin/users/${c.ownerId}`} className="font-medium text-ink hover:text-brand">{c.name}</Link>
                  <p className="text-xs text-muted">
                    {c._count.jobs} published job(s) hidden{c.jobsVisibleUntil ? ` · plan ended ${formatDate(c.jobsVisibleUntil)}` : " · never paid"}
                  </p>
                </div>
                <ActionForm action={recordJobPlanAction} className="flex flex-wrap items-center gap-2 space-y-0">
                  <input type="hidden" name="id" value={c.id} />
                  <select name="period" defaultValue="MONTHLY" aria-label="Plan" className={`${inputClass} w-auto`}>
                    {JOB_PLAN_PERIODS.map((p) => <option key={p} value={p}>{JOB_PLANS[p].label} · {birr(JOB_PLANS[p].amountMinor)}</option>)}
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

      {/* 3. Active */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-ink">
          <CalendarCheck className="h-5 w-5 text-success" aria-hidden="true" /> Active plans ({active.length})
        </h2>
        {active.length === 0 ? (
          <p className="text-sm text-muted">No company has an active plan yet.</p>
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
