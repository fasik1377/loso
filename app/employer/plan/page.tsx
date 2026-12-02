import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { BadgeCheck, Briefcase, CalendarCheck, Clock, EyeOff, Megaphone, Receipt, Sparkles, Star, Zap } from "lucide-react";
import { requireRolePage } from "@/lib/auth/guards";
import { getSettings } from "@/lib/settings";
import { describePaidService, employerPlanState } from "@/lib/services/job-plans";
import { paymentMethodLabel } from "@/lib/domain/payment-methods";
import {
  COMPANY_SIZE_LABEL,
  FEATURED_LISTING,
  INTRODUCTORY_NOTE,
  JOB_PROMOTIONS,
  JOB_PROMOTION_KEYS,
  PREMIUM_PROFILE,
  SINGLE_JOB_POST,
  SUBSCRIPTION,
  birr,
  sizeOf,
} from "@/lib/domain/pricing";
import { formatDate, formatDateTime } from "@/lib/format";
import { Alert, Badge, ButtonLink, Card, CardBody, EmptyState, PageHeader, Table } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { PaidServiceForm } from "./plan-form";

export const metadata: Metadata = { title: "Plans & promotions" };

export default async function EmployerPlanPage() {
  const user = await requireRolePage("EMPLOYER");
  await connection(); // live data
  const [state, settings] = await Promise.all([employerPlanState(user.id), getSettings()]);

  if (!state) {
    return (
      <div>
        <PageHeader title="Plans & promotions" />
        <EmptyState title="Create your company first" description="Add your company profile and get it verified, then choose a plan." action={<ButtonLink href="/employer/company">Company profile</ButtonLink>} />
      </div>
    );
  }
  const { company, plans, jobs, pending, activeUntil } = state;
  const now = new Date();
  const size = sizeOf(company.sizeBand);
  const sub = SUBSCRIPTION[size];
  const approved = company.status === "APPROVED";
  const openJobs = jobs.filter((j) => j.status !== "DRAFT");
  const lastRejected = plans.find((p) => p.status === "REJECTED" && !pending.some((q) => q.kind === p.kind));
  const pendingKinds = new Set(pending.map((p) => p.kind));
  const jobTitle = (id: string | null) => jobs.find((j) => j.id === id)?.title ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans & promotions"
        description={`Prices for ${COMPANY_SIZE_LABEL[size]} companies, in Ethiopian Birr. Pay in cash or by transfer, press “I have paid”, and a Looso admin confirms it. ${INTRODUCTORY_NOTE}`}
      />

      {/* Where the company stands */}
      <div className="grid gap-3 sm:grid-cols-3">
        <StatusTile ok={approved} icon={<BadgeCheck className="h-5 w-5" />} title="Company verification" text={approved ? "Verified (one-time fee paid)" : "Not verified yet"} />
        <StatusTile
          ok={!!activeUntil || company.isDemo}
          icon={activeUntil ? <CalendarCheck className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
          title="Job posting subscription"
          text={company.isDemo ? "Demo company: always shown" : activeUntil ? `Active until ${formatDate(activeUntil)}` : "None: jobs are hidden unless paid one by one"}
        />
        <StatusTile
          ok={!!(company.premiumUntil && company.premiumUntil > now)}
          icon={<Star className="h-5 w-5" />}
          title="Premium profile / featured listing"
          text={[
            company.premiumUntil && company.premiumUntil > now ? `Premium until ${formatDate(company.premiumUntil)}` : "No premium profile",
            company.featuredUntil && company.featuredUntil > now ? `featured until ${formatDate(company.featuredUntil)}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      </div>

      {pending.length > 0 && (
        <Alert tone="warning" title="Waiting for admin confirmation">
          <ul className="mt-1 space-y-1">
            {pending.map((p) => (
              <li key={p.id} className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" /> {describePaidService(p, jobTitle(p.jobId))}: {birr(p.amountMinor)} by {paymentMethodLabel(p.method)}, sent {formatDateTime(p.createdAt)}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {lastRejected && (
        <Alert tone="danger" title={`Not confirmed: ${describePaidService(lastRejected, jobTitle(lastRejected.jobId))}`}>
          {lastRejected.reviewNote ?? "Please contact Looso support."} You can send it again below.
        </Alert>
      )}

      {!approved && !company.isDemo ? (
        <Alert tone="warning" title="Verify your company first">
          Basic employer registration is free. Company verification is a one-time {birr(size === "LARGE" ? 500_00 : 300_00)} for {COMPANY_SIZE_LABEL[size]}; pay it and upload your business licence on your{" "}
          <Link href="/account-status" className="underline">account status page</Link>. After that you can buy a plan here.
        </Alert>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
            <div className="space-y-6">
              <Section
                icon={<CalendarCheck className="h-5 w-5" />}
                title="Job posting subscription"
                tag="Monthly or yearly"
                text={`Post as many standard jobs as you like, with up to ${sub.maxVacancies} active vacancies at a time. Renewing early adds the time after the current end date.`}
              >
                {pendingKinds.has("JOB_PLAN") ? (
                  <Waiting />
                ) : (
                  <PaidServiceForm
                    kind="JOB_PLAN"
                    optionName="period"
                    defaultOption="YEARLY"
                    options={[
                      { value: "MONTHLY", label: "Monthly", amountMinor: sub.MONTHLY, note: `1 month · up to ${sub.maxVacancies} vacancies` },
                      { value: "YEARLY", label: "Yearly", amountMinor: sub.YEARLY, note: `12 months · save ${birr(sub.MONTHLY * 12 - sub.YEARLY)}`, badge: "Best value" },
                    ]}
                  />
                )}
              </Section>

              <Section
                icon={<Briefcase className="h-5 w-5" />}
                title="Single job post (no subscription)"
                tag="Optional · per job"
                text={`${birr(SINGLE_JOB_POST.amount)} shows one job to workers for ${SINGLE_JOB_POST.days} days, without a subscription. It doesn't count toward your vacancy limit.`}
              >
                {pendingKinds.has("SINGLE_JOB_POST") ? (
                  <Waiting />
                ) : (
                  <PaidServiceForm kind="SINGLE_JOB_POST" options={[{ value: "SINGLE", label: "30 days", amountMinor: SINGLE_JOB_POST.amount }]} jobs={jobs.map((j) => ({ id: j.id, title: j.title }))} />
                )}
              </Section>

              <Section
                icon={<Zap className="h-5 w-5" />}
                title="Featured job promotion"
                tag="Optional promotion"
                text="Your job is shown first, with a badge, in job lists and on the home page."
              >
                <PaidServiceForm
                  kind="JOB_PROMOTION"
                  optionName="packageKey"
                  options={JOB_PROMOTION_KEYS.map((k) => ({ value: k, label: JOB_PROMOTIONS[k].label, amountMinor: JOB_PROMOTIONS[k].amount, note: `${JOB_PROMOTIONS[k].days} days` }))}
                  jobs={openJobs.map((j) => ({ id: j.id, title: j.title }))}
                />
              </Section>

              <Section icon={<Star className="h-5 w-5" />} title="Premium business profile" tag="Monthly or yearly" text="A Premium badge on your company page and jobs, and your company listed first among companies hiring.">
                {pendingKinds.has("PREMIUM_PROFILE") ? (
                  <Waiting />
                ) : (
                  <PaidServiceForm
                    kind="PREMIUM_PROFILE"
                    optionName="period"
                    defaultOption="YEARLY"
                    options={[
                      { value: "MONTHLY", label: "Monthly", amountMinor: PREMIUM_PROFILE.MONTHLY, note: "1 month" },
                      { value: "YEARLY", label: "Yearly", amountMinor: PREMIUM_PROFILE.YEARLY, note: "12 months", badge: "Best value" },
                    ]}
                  />
                )}
              </Section>

              <Section icon={<Sparkles className="h-5 w-5" />} title="Featured business listing" tag="Optional promotion" text={`${birr(FEATURED_LISTING.amount)} for ${FEATURED_LISTING.days} days: your company is highlighted at the top of “Companies hiring now” on the home page.`}>
                {pendingKinds.has("FEATURED_LISTING") ? (
                  <Waiting />
                ) : (
                  <PaidServiceForm kind="FEATURED_LISTING" options={[{ value: "LISTING", label: `${FEATURED_LISTING.days} days`, amountMinor: FEATURED_LISTING.amount }]} />
                )}
              </Section>
            </div>

            <div className="space-y-4">
              <Card className="h-fit">
                <CardBody className="space-y-2 text-sm">
                  <h2 className="font-semibold text-ink">How to pay</h2>
                  <p className="whitespace-pre-line text-muted">{settings.manualPaymentInstructions}</p>
                  <p className="text-xs text-muted">You can also pay cash to a Looso admin at the office.</p>
                </CardBody>
              </Card>
              <Card className="h-fit">
                <CardBody className="space-y-2 text-sm">
                  <h2 className="flex items-center gap-2 font-semibold text-ink">
                    <Megaphone className="h-4 w-4 text-brand" aria-hidden="true" /> Website advertising
                  </h2>
                  <p className="text-muted">Bronze to Diamond packages, from 100 ETB for 7 days.</p>
                  <ButtonLink href="/employer/advertisements" variant="outline" size="sm">Create an ad</ButtonLink>
                </CardBody>
              </Card>
              <Card className="h-fit">
                <CardBody className="space-y-1 text-sm">
                  <h2 className="font-semibold text-ink">Recruitment assistance & bulk hiring</h2>
                  <p className="text-muted">Custom pricing. Talk to us about your hiring needs.</p>
                  <Link href="/support/chat" className="font-semibold text-brand hover:underline">Chat with Looso</Link>
                </CardBody>
              </Card>
              <p className="text-xs text-muted">
                All prices: <Link href="/pricing" className="underline">Pricing page</Link>.
              </p>
            </div>
          </div>
        </>
      )}

      {plans.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-ink">
            <Receipt className="h-4 w-4 text-brand" aria-hidden="true" /> Payment history
          </h2>
          <Table>
            <thead>
              <tr>
                <th>What</th>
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
                  <td>{describePaidService(p, jobTitle(p.jobId))}</td>
                  <td className="whitespace-nowrap">{birr(p.amountMinor)}</td>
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

function StatusTile({ ok, icon, title, text }: { ok: boolean; icon: ReactNode; title: string; text: string }) {
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${ok ? "border-success/40 bg-success/5" : "border-line bg-card"}`}>
      <span className={ok ? "text-success" : "text-muted"} aria-hidden="true">{icon}</span>
      <div>
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="text-xs text-muted">{text}</p>
      </div>
    </div>
  );
}

function Section({ icon, title, tag, text, children }: { icon: ReactNode; title: string; tag: string; text: string; children: ReactNode }) {
  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-brand" aria-hidden="true">{icon}</span>
          <h2 className="font-semibold text-ink">{title}</h2>
          <Badge>{tag}</Badge>
        </div>
        <p className="text-sm text-muted">{text}</p>
        {children}
      </CardBody>
    </Card>
  );
}

function Waiting() {
  return <p className="text-sm text-gold-600">Your payment is waiting for admin confirmation.</p>;
}
