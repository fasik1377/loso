import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Star, TrendingUp } from "lucide-react";
import { requireActivePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { workerBadges } from "@/lib/domain/ranking";
import { Card, CardBody, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { ReportButton } from "@/components/marketplace/report-button";
import { ReviewCard, criteriaAverages } from "@/components/reviews/review-card";
import { ReviewReplyForm } from "@/components/reviews/reply-form";
import { WorkerBadges } from "@/components/marketplace/worker-badges";

export const metadata: Metadata = { title: "Reviews" };

export default async function ReviewsPage() {
  const user = await requireActivePage();
  const isWorker = user.roles.includes("WORKER");
  const [received, written, wp, awaiting, account] = await Promise.all([
    isWorker ? db.review.findMany({ where: { subjectId: user.id }, include: { author: { select: { fullName: true } }, serviceRequest: { select: { title: true } } }, orderBy: { createdAt: "desc" } }) : [],
    db.review.findMany({ where: { authorId: user.id }, include: { subject: { select: { id: true, fullName: true } }, serviceRequest: { select: { title: true } } }, orderBy: { createdAt: "desc" } }),
    isWorker ? db.workerProfile.findUnique({ where: { userId: user.id }, select: { ratingAverage: true, ratingCount: true, completedCount: true, rankScore: true, recommendCount: true } }) : null,
    db.serviceRequest.findMany({ where: { customerId: user.id, status: "COMPLETED", review: null }, select: { id: true, title: true, worker: { select: { fullName: true } } } }),
    db.user.findUnique({ where: { id: user.id }, select: { createdAt: true } }),
  ]);
  const visible = received.filter((r) => r.status === "VISIBLE");
  const badges = wp && account ? workerBadges({ ...wp, joinedAt: account.createdAt }) : [];
  const criteria = criteriaAverages(visible);

  return (
    <div className="space-y-6">
      <PageHeader title="Reviews" description="Ratings come only from completed service requests — one review per request." />

      {awaiting.length > 0 && (
        <Card className="border-gold/60 ring-2 ring-gold/20">
          <CardBody>
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <Star className="h-5 w-5 fill-gold text-gold" aria-hidden="true" /> Waiting for your review
            </h2>
            <p className="mt-1 text-sm text-muted">Your rating helps great workers get found.</p>
            <ul className="mt-3 divide-y divide-line">
              {awaiting.map((r) => (
                <li key={r.id}>
                  <Link href={`/dashboard/service-requests/${r.id}`} className="group flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span>
                      <span className="font-medium text-ink">{r.title}</span> <span className="text-muted">· {r.worker.fullName}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-brand">
                      Rate now <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      {isWorker && wp && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Average rating" value={wp.ratingAverage ? Number(wp.ratingAverage).toFixed(2) : "—"} />
            <Stat label="Visible reviews" value={wp.ratingCount} />
            <Stat label="Completed services" value={wp.completedCount} />
            <Stat label="Ranking score" value={`${(wp.rankScore ?? 0).toFixed(0)} / 100`} hint="Decides how high you appear in search and on the homepage." />
          </div>
          <Card>
            <CardBody className="grid gap-6 lg:grid-cols-2">
              <div>
                <h2 className="flex items-center gap-2 font-semibold text-ink">
                  <TrendingUp className="h-5 w-5 text-teal" aria-hidden="true" /> How to rise to the top
                </h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
                  <li>Great ratings from customers count most — recent reviews count more.</li>
                  <li>Reviews with a written comment weigh a little more.</li>
                  <li>More completed jobs and more customers who would hire you again help too.</li>
                  <li>A verified identity gives a bonus.</li>
                </ul>
                {badges.length > 0 && (
                  <div className="mt-4">
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Your badges</p>
                    <WorkerBadges badges={badges} />
                  </div>
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink">What customers say about…</h3>
                <dl className="mt-3 space-y-2">
                  {criteria.map((c) => (
                    <div key={c.key} className="flex items-center gap-3 text-sm">
                      <dt className="w-36 shrink-0 text-muted">{c.label}</dt>
                      <dd className="flex flex-1 items-center gap-2">
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas">
                          <span className="block h-full rounded-full bg-gold" style={{ width: `${((c.average ?? 0) / 5) * 100}%` }} />
                        </span>
                        <span className="w-10 text-right font-semibold text-ink">{c.average ? c.average.toFixed(1) : "—"}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
                {wp.ratingCount > 0 && (
                  <p className="mt-3 text-sm text-muted">
                    <strong className="text-teal-700">{wp.recommendCount ?? 0}</strong> of {wp.ratingCount} customers would hire you again.
                  </p>
                )}
              </div>
            </CardBody>
          </Card>
        </>
      )}

      {isWorker && (
        <section>
          <h2 className="mb-3 font-semibold text-ink">Reviews about me</h2>
          {received.length === 0 ? (
            <EmptyState title="No reviews yet" description="Complete service requests to start building your reputation." />
          ) : (
            <div className="space-y-3">
              {received.map((r) => (
                <Card key={r.id}>
                  <CardBody className="space-y-3">
                    <ReviewCard review={{ ...r, authorName: r.author.fullName, context: r.serviceRequest.title }} workerName="you" />
                    {r.status === "HIDDEN" && <p className="text-xs text-muted">Hidden by a moderator.</p>}
                    <div className="flex flex-wrap items-center gap-4">
                      {r.status === "VISIBLE" && <ReviewReplyForm reviewId={r.id} existing={r.workerReply} />}
                      <ReportButton targetType="REVIEW" targetId={r.id} label="Report or dispute this review" />
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 font-semibold text-ink">Reviews I wrote</h2>
        {written.length === 0 ? (
          <EmptyState title="You haven't written any reviews" />
        ) : (
          <div className="space-y-3">
            {written.map((r) => (
              <Card key={r.id}>
                <CardBody>
                  <ReviewCard review={{ ...r, context: r.serviceRequest.title }} workerName={r.subject.fullName} />
                  <p className="mt-2 text-xs text-muted">
                    For <Link href={`/workers/${r.subject.id}`} className="underline">{r.subject.fullName}</Link>
                  </p>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
