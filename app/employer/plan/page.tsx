import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CalendarCheck, Clock, EyeOff, Receipt } from "lucide-react";
import { requireRolePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { employerPlanState } from "@/lib/services/job-plans";
import { JOB_PLANS } from "@/lib/domain/job-plans";
import { paymentMethodLabel } from "@/lib/domain/payment-methods";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/format";
import { Alert, ButtonLink, Card, CardBody, EmptyState, PageHeader, Table } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { JobPlanForm } from "./plan-form";

export const metadata: Metadata = { title: "Job posting plan" };

export default async function EmployerPlanPage() {
  const user = await requireRolePage("EMPLOYER");
  await connection(); // live data
  const [state, settings] = await Promise.all([employerPlanState(user.id), getSettings()]);

  if (!state) {
    return (
      <div>
        <PageHeader title="Job posting plan" />
        <EmptyState title="Create your company first" description="Add your company profile and get it verified, then choose a plan." action={<ButtonLink href="/employer/company">Company profile</ButtonLink>} />
      </div>
    );
  }
  const { company, plans, pending, activeUntil } = state;
  const publishedJobs = await db.job.count({ where: { companyId: company.id, status: "PUBLISHED" } });
  const lastDecision = plans.find((p) => p.status !== "UNDER_REVIEW");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Job posting plan"
        description="Your jobs are shown to workers while you have an active plan: 200 birr per month or 1,000 birr per year."
      />

      {company.isDemo ? (
        <Alert title="Demo company">Demo listings are always shown and do not need a plan.</Alert>
      ) : activeUntil ? (
        <Card className="border-success/40 bg-success/5">
          <CardBody className="flex flex-wrap items-center gap-4">
            <CalendarCheck className="h-8 w-8 text-success" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold text-ink">Your plan is active until {formatDate(activeUntil)}</p>
              <p className="text-sm text-muted">{publishedJobs} published job(s) are visible to workers. You can renew early; the extra time is added after the current end date.</p>
            </div>
            <ButtonLink href="/employer/jobs/new" variant="outline">Post a job</ButtonLink>
          </CardBody>
        </Card>
      ) : (
        <Card className="border-gold/60 bg-gold-50">
          <CardBody className="flex flex-wrap items-center gap-4">
            <EyeOff className="h-8 w-8 text-gold-600" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold text-ink">Your jobs are hidden from workers</p>
              <p className="text-sm text-muted">
                You can write and publish jobs now. Workers will see them as soon as you pay and a Looso admin approves your plan.
                {publishedJobs > 0 && ` You have ${publishedJobs} published job(s) waiting to be shown.`}
              </p>
            </div>
          </CardBody>
        </Card>
      )}

      {pending && (
        <Alert tone="warning" title="Waiting for admin confirmation">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {JOB_PLANS[pending.period].label} plan, {formatMoney(pending.amountMinor, pending.currency)} by {paymentMethodLabel(pending.method)}, sent {formatDateTime(pending.createdAt)}.
          </span>{" "}
          We&apos;ll notify you as soon as it is approved.
        </Alert>
      )}
      {!pending && lastDecision?.status === "REJECTED" && (
        <Alert tone="danger" title="Your last payment was not confirmed">
          {lastDecision.reviewNote ?? "Please contact Looso support."} You can send it again below.
        </Alert>
      )}

      {!company.isDemo && !pending && (
        company.status !== "APPROVED" ? (
          <Alert tone="warning" title="Company verification needed">
            Your company must be verified by Looso before you can buy a plan. <Link href="/employer/company" className="underline">Check your company status</Link>.
          </Alert>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
            <Card>
              <CardBody>
                <JobPlanForm renewing={!!activeUntil} />
              </CardBody>
            </Card>
            <Card className="h-fit">
              <CardBody className="space-y-2 text-sm">
                <h2 className="font-semibold text-ink">How to pay</h2>
                <p className="whitespace-pre-line text-muted">{settings.manualPaymentInstructions}</p>
                <p className="text-xs text-muted">You can also pay cash to a Looso admin, who will record it for you.</p>
              </CardBody>
            </Card>
          </div>
        )
      )}

      {plans.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-ink">
            <Receipt className="h-4 w-4 text-brand" aria-hidden="true" /> Payment history
          </h2>
          <Table>
            <thead>
              <tr>
                <th>Plan</th>
                <th>Amount</th>
                <th>Paid by</th>
                <th>Status</th>
                <th>Valid</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {plans.map((p) => (
                <tr key={p.id}>
                  <td>{JOB_PLANS[p.period].label}</td>
                  <td>{formatMoney(p.amountMinor, p.currency)}</td>
                  <td>{paymentMethodLabel(p.method)}</td>
                  <td><StatusBadge status={p.status} /></td>
                  <td className="whitespace-nowrap">{p.startsAt && p.endsAt ? `${formatDate(p.startsAt)} – ${formatDate(p.endsAt)}` : "—"}</td>
                  <td className="font-mono text-xs">{p.receiptNumber ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      )}
    </div>
  );
}
