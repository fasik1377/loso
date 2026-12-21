import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import Link from "next/link";
import { BriefcaseBusiness, CheckCircle2, Circle, CircleDot, ImagePlus, XCircle } from "lucide-react";
import { requireUserPage } from "@/lib/auth/guards";
import { ensureRegistrationPayment, getAccountSnapshot } from "@/lib/services/accounts";
import { getSettings } from "@/lib/settings";
import { STAGE_INFO, requiresRegistrationFee, requiresVerification } from "@/lib/domain/account";
import { formatMoney } from "@/lib/money";
import { formatDateTime, humanize } from "@/lib/format";
import { logoutAction } from "@/lib/actions/auth";
import { Alert, Badge, ButtonLink, Card, CardBody } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { PaymentForm } from "./payment-form";
import { VerificationForm } from "./verification-form";
import { RemoveWorkPhotoButton, WorkPhotosForm } from "./work-photos-form";
import { WorkDetailsForm } from "./work-details-form";
import { areaLocations, serviceCategories } from "@/lib/services/taxonomy";
import { db } from "@/lib/db";
import { fileUrl } from "@/lib/services/files";
import { CompanyVerificationForm } from "@/app/employer/company/forms";

export const metadata: Metadata = { title: "Account status", robots: { index: false, follow: false } };

async function AccountStatusPageContent() {
  await connection(); // live data: render per request
  const user = await requireUserPage();
  if (user.status === "PENDING") await ensureRegistrationPayment(user.id, user.roles);
  const [{ payment, verification, snapshot, stage, user: full }, settings] = await Promise.all([getAccountSnapshot(user.id), getSettings()]);
  const info = STAGE_INFO[stage];
  const needsFee = requiresRegistrationFee(snapshot.roles);
  const needsDocs = requiresVerification(snapshot.roles);
  const isEmployer = snapshot.roles.includes("EMPLOYER");
  const isWorker = snapshot.roles.includes("WORKER");
  const [workPhotos, workProfile, areas, categories] = isWorker
    ? await Promise.all([
        db.portfolioItem.findMany({ where: { worker: { userId: user.id } }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, fileId: true } }),
        db.workerProfile.findUnique({
          where: { userId: user.id },
          select: {
            headline: true, seeksJobs: true, offersServices: true, yearsExperience: true, availability: true, pricingMethod: true,
            priceMinMinor: true, priceMaxMinor: true,
            areas: { select: { locationId: true } },
            services: { where: { active: true }, select: { categoryId: true, title: true }, take: 1 },
          },
        }),
        areaLocations(),
        serviceCategories(),
      ])
    : [[], null, [], []];
  const major = (minor: number | null) => (minor == null ? "" : String(Math.round(minor / 100)));
  const paymentDone = payment?.status === "VERIFIED" || payment?.status === "WAIVED";
  const latestTxn = payment?.transactions[0];
  const toneMap = { neutral: "neutral", warning: "warning", success: "success", danger: "danger" } as const;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Account status</h1>
        <Badge tone={toneMap[info.tone]}>{info.label}</Badge>
      </div>
      <p className="mt-2 text-muted">{info.help}</p>
      {stage !== "ACTIVE" && !["REJECTED", "SUSPENDED"].includes(stage) && (
        <div className="mt-4">
          <Alert tone="warning" title="Admin verification required">
            Every new Looso account is reviewed by an administrator. You can only use Looso after your account is approved — we&apos;ll notify you here.
          </Alert>
        </div>
      )}
      {full.statusReason && ["REJECTED", "SUSPENDED"].includes(stage) && (
        <div className="mt-4"><Alert tone="danger" title="Reason">{full.statusReason}</Alert></div>
      )}

      {stage === "ACTIVE" ? (
        <div className="mt-6">
          <ButtonLink href="/dashboard">Go to your dashboard</ButtonLink>
        </div>
      ) : (
        <ol className="mt-8 space-y-4">
          <Step n={1} title="Create your account" state="done" />

          {needsFee && (
            <Step
              n={2}
              title={isEmployer ? "Pay the company verification fee (one time)" : "Pay your lifetime membership (one time)"}
              state={paymentDone ? "done" : payment?.status === "UNDER_REVIEW" ? "waiting" : payment?.status === "REJECTED" ? "failed" : "current"}
            >
              {payment && (
                <div className="space-y-3 text-sm">
                  <p>
                    Amount due: <strong>{formatMoney(payment.amountMinor, payment.currency)}</strong> · Status: <StatusBadge status={payment.status} />
                  </p>
                  {payment.status === "VERIFIED" && payment.receiptNumber && (
                    <p className="text-muted">Receipt no. <span className="font-mono">{payment.receiptNumber}</span> · confirmed {formatDateTime(payment.reviewedAt)}</p>
                  )}
                  {payment.status === "WAIVED" && <p className="text-muted">{isEmployer ? "Your verification fee is waived by Looso." : "Your lifetime membership is sponsored by Looso: no payment is needed."}</p>}
                  {!isEmployer && payment.status !== "WAIVED" && <p className="text-muted">Pay once, for life: no renewals, and applying for jobs is always free.</p>}
                  {payment.status === "REJECTED" && payment.reviewNote && <Alert tone="danger" title="Why the payment was not confirmed">{payment.reviewNote}</Alert>}
                  {latestTxn && (
                    <p className="text-muted">
                      You told us you paid by {humanize(latestTxn.method ?? "manual")} on {formatDateTime(latestTxn.createdAt)} · <StatusBadge status={latestTxn.status} /> · Looso ref <span className="font-mono">{latestTxn.providerReference}</span>
                    </p>
                  )}
                  {(payment.status === "AWAITING_PAYMENT" || payment.status === "REJECTED") && (
                    <>
                      <Alert title="How to pay">
                        <p className="whitespace-pre-line">{settings.manualPaymentInstructions}</p>
                        <p className="mt-2 text-xs">
                          Payments are confirmed manually by Looso staff against the official account statement. Online payment (e.g. Chapa / Telebirr checkout) is not enabled yet.
                        </p>
                      </Alert>
                      <PaymentForm />
                    </>
                  )}
                </div>
              )}
            </Step>
          )}

          {needsDocs && (
            <Step
              n={needsFee ? 3 : 2}
              title={isEmployer ? "Verify your company" : "Verify your identity"}
              state={
                verification?.status === "APPROVED"
                  ? "done"
                  : verification?.status === "SUBMITTED"
                    ? "waiting"
                    : verification?.status === "REJECTED"
                      ? "failed"
                      : "current"
              }
            >
              <div className="space-y-3 text-sm">
                {verification && (
                  <p>
                    Submitted {formatDateTime(verification.createdAt)} · <StatusBadge status={verification.status} />
                  </p>
                )}
                {verification?.reviewerNote && verification.status !== "APPROVED" && (
                  <Alert tone={verification.status === "REJECTED" ? "danger" : "warning"} title="Reviewer note">{verification.reviewerNote}</Alert>
                )}
                {(!verification || verification.status === "CHANGES_REQUESTED") &&
                  (isEmployer ? (
                    <>
                      <p className="text-muted">Upload your business license or registration certificate. An administrator must verify it before you can sign in to your employer dashboard and post jobs.</p>
                      <CompanyVerificationForm />
                    </>
                  ) : (
                    <VerificationForm />
                  ))}
                {isWorker && workProfile && (
                  <section aria-labelledby="work-details-title" className="space-y-3 border-t border-line pt-4">
                    <div>
                      <h3 id="work-details-title" className="flex items-center gap-2 font-medium text-ink">
                        <BriefcaseBusiness className="h-4 w-4 text-brand" aria-hidden="true" /> Your work details: price and area
                        <span className="rounded-full bg-gold-50 px-2 py-0.5 text-xs font-normal text-gold-600">Recommended</span>
                      </h3>
                      <p className="mt-1 text-muted">Tell customers what you do, what you charge and where you work. This appears on your public profile once you are approved.</p>
                    </div>
                    <WorkDetailsForm
                      areas={areas.map((a) => ({ id: a.id, label: a.label }))}
                      categories={categories.map((c) => ({ value: c.id, label: c.name }))}
                      defaults={{
                        headline: workProfile.headline ?? "",
                        seeksJobs: workProfile.seeksJobs,
                        offersServices: workProfile.offersServices,
                        yearsExperience: workProfile.yearsExperience?.toString() ?? "",
                        availability: workProfile.availability,
                        pricingMethod: workProfile.pricingMethod,
                        priceMin: major(workProfile.priceMinMinor),
                        priceMax: major(workProfile.priceMaxMinor),
                        areaIds: workProfile.areas.map((a) => a.locationId),
                        categoryId: workProfile.services[0]?.categoryId ?? "",
                        serviceTitle: workProfile.services[0]?.title ?? "",
                      }}
                    />
                  </section>
                )}
                {isWorker && (
                  <section aria-labelledby="work-photos-title" className="space-y-3 border-t border-line pt-4">
                    <div>
                      <h3 id="work-photos-title" className="flex items-center gap-2 font-medium text-ink">
                        <ImagePlus className="h-4 w-4 text-brand" aria-hidden="true" /> Photos of your work or skills
                        <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-normal text-muted">Optional</span>
                      </h3>
                      <p className="mt-1 text-muted">
                        Show jobs you have done (for example furniture you made, a wall you painted, hair you styled). They help the reviewer and appear on your public profile once you are approved. You can skip this and add them later.
                      </p>
                    </div>
                    {workPhotos.length > 0 && (
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {workPhotos.map((p) => (
                          <li key={p.id} className="space-y-1">
                            {/* eslint-disable-next-line @next/next/no-img-element -- authorized file route */}
                            <img src={fileUrl(p.fileId)!} alt={p.title} className="aspect-square w-full rounded-lg border border-line object-cover" loading="lazy" />
                            <div className="flex items-center justify-between gap-1 text-xs text-muted">
                              <span className="truncate">{p.title}</span>
                              <RemoveWorkPhotoButton id={p.id} title={p.title} />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    <WorkPhotosForm remaining={12 - workPhotos.length} />
                  </section>
                )}
              </div>
            </Step>
          )}

          <Step n={2 + (needsFee ? 1 : 0) + (needsDocs ? 1 : 0)} title="Admin approval" state={stage === "AWAITING_ACTIVATION" ? "waiting" : "todo"}>
            <p className="text-sm text-muted">{needsFee || needsDocs ? "After the checks above pass, an" : "An"} administrator reviews and approves your account. You&apos;ll get a notification as soon as it is active.</p>
            {isEmployer && (
              <p className="mt-2 text-sm text-muted">
                Then, to show your jobs to workers, choose a <strong className="text-ink">job posting subscription</strong> (from 200 ETB per month) or pay for a single job post (100 ETB / 30 days) under “Plans & promotions” in your employer menu. <Link href="/pricing" className="underline">See all prices</Link>.
              </p>
            )}
          </Step>
        </ol>
      )}

      <div className="mt-10 flex flex-wrap gap-4 text-sm">
        <Link href="/support/chat" className="font-semibold text-brand hover:underline">Chat with Looso Support</Link>
        <Link href="/help" className="text-brand hover:underline">Help center</Link>
        <Link href="/contact" className="text-brand hover:underline">Contact support</Link>
        <form action={logoutAction}><button className="text-muted hover:text-ink">Sign out</button></form>
      </div>
    </div>
  );
}

function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "current" | "waiting" | "failed" | "todo"; children?: ReactNode }) {
  const Icon = state === "done" ? CheckCircle2 : state === "failed" ? XCircle : state === "todo" ? Circle : CircleDot;
  const color = state === "done" ? "text-success" : state === "failed" ? "text-danger" : state === "todo" ? "text-muted/40" : "text-gold-600";
  const label = { done: "Complete", current: "Action needed", waiting: "In review", failed: "Needs attention", todo: "Not started" }[state];
  return (
    <li>
      <Card>
        <CardBody>
          <div className="flex items-center gap-3">
            <Icon className={`h-6 w-6 shrink-0 ${color}`} aria-hidden="true" />
            <h2 className="flex-1 font-semibold text-ink">
              Step {n}: {title}
            </h2>
            <span className="text-xs text-muted">{label}</span>
          </div>
          {children && state !== "done" && <div className="mt-4 pl-9">{children}</div>}
          {children && state === "done" && <div className="mt-2 pl-9">{children}</div>}
        </CardBody>
      </Card>
    </li>
  );
}

// Live data streams in behind Suspense so navigation shows the page shell instantly.
export default function AccountStatusPage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <AccountStatusPageContent />
    </Suspense>
  );
}
