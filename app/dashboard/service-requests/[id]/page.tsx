import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, MessageSquare, Navigation, Phone, Star } from "lucide-react";
import { googleDirectionsUrl, googleMapsEmbedUrl } from "@/lib/domain/geo";
import { requireActivePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getServiceRequestFor } from "@/lib/services/service-requests";
import { canSeeContact } from "@/lib/services/workers";
import { availableActions } from "@/lib/domain/service-request";
import { reviewEligibility } from "@/lib/domain/review";
import { fileUrl } from "@/lib/services/files";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { getSettings } from "@/lib/settings";
import { str } from "@/lib/search-params";
import { openServiceChatAction } from "@/lib/actions/member";
import { Alert, Button, Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { ReportButton } from "@/components/marketplace/report-button";
import { RequestActions, ReviewForm } from "./request-actions";
import { ReviewCard } from "@/components/reviews/review-card";
import { ReviewReplyForm } from "@/components/reviews/reply-form";

export const metadata: Metadata = { title: "Service request" };

export default async function ServiceRequestDetailPage({ params, searchParams }: PageProps<"/dashboard/service-requests/[id]">) {
  const user = await requireActivePage();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const req = await getServiceRequestFor(user, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const role = req.customerId === user.id ? "customer" : "worker";
  const other = role === "customer" ? req.worker : req.customer;
  const otherProfile = await db.userProfile.findUnique({ where: { userId: other.id }, select: { phoneVisibility: true } });
  const showPhone = await canSeeContact(user, other.id, otherProfile?.phoneVisibility ?? "CONNECTIONS");
  const actions = availableActions(req.status, role).filter((a) => !(a === "markFinished" && req.workerFinishedAt));
  const reviewOk = reviewEligibility({ ...req, hasReview: !!req.review }, user.id).ok;

  const timeline = [
    ["Requested", req.createdAt],
    ["Accepted", req.acceptedAt],
    ["Started", req.startedAt],
    ["Worker reported finished", req.workerFinishedAt],
    ["Completed (confirmed by customer)", req.completedAt],
    ["Declined", req.declinedAt],
    ["Cancelled", req.cancelledAt],
  ].filter(([, d]) => d) as [string, Date][];

  return (
    <div className="space-y-6">
      {str(sp, "created") && <Alert tone="success">Your request was sent. You&apos;ll be notified when the worker responds.</Alert>}
      <PageHeader title={req.title} description={`${req.category.name} · ${role === "customer" ? "Worker" : "Customer"}: ${other.fullName}`} actions={<StatusBadge status={req.status} />} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardBody className="space-y-4 text-sm">
              <p className="whitespace-pre-line text-ink">{req.description}</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div><dt className="text-xs text-muted">Preferred time</dt><dd>{req.preferredAt ? formatDateTime(req.preferredAt) : "Flexible"}</dd></div>
                <div><dt className="text-xs text-muted">Area</dt><dd>{req.location?.name ?? "Not specified"}</dd></div>
                <div><dt className="text-xs text-muted">Address details</dt><dd>{req.addressDetail ?? "—"}</dd></div>
                <div><dt className="text-xs text-muted">Budget</dt><dd>{req.budgetMinor != null ? formatMoney(req.budgetMinor, req.currency) : "Not specified"}</dd></div>
              </dl>
              {/* Job location shared by the customer: map + directions (only the two parties see this page). */}
              {req.customerLat != null && req.customerLng != null && (
                <div className="space-y-2 rounded-xl border border-teal/30 bg-teal-50/50 p-3">
                  <p className="flex items-center gap-1.5 font-medium text-teal-700">
                    <MapPin className="h-4 w-4" aria-hidden="true" /> {role === "worker" ? "The customer shared their location" : "You shared your location for this job"}
                  </p>
                  <iframe title="Job location on Google Maps" src={googleMapsEmbedUrl({ lat: req.customerLat, lng: req.customerLng }, 16)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-48 w-full rounded-lg border border-line" />
                  {role === "worker" && (
                    <a href={googleDirectionsUrl({ lat: req.customerLat, lng: req.customerLng })} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-brand">
                      <Navigation className="h-4 w-4" aria-hidden="true" /> Get directions in Google Maps
                    </a>
                  )}
                </div>
              )}
              {req.attachments.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {req.attachments.map((a) => (
                    <a key={a.id} href={fileUrl(a.fileId)!} target="_blank" rel="noopener">
                      {/* eslint-disable-next-line @next/next/no-img-element -- authorized private file route */}
                      <img src={fileUrl(a.fileId)!} alt="Attached photo" className="aspect-square w-full rounded-lg border border-line object-cover" />
                    </a>
                  ))}
                </div>
              )}
              {req.declineReason && <Alert tone="danger" title="Decline reason">{req.declineReason}</Alert>}
              {req.cancelReason && <Alert title="Cancellation reason">{req.cancelReason}</Alert>}
              {role === "customer" && req.workerFinishedAt && req.status === "IN_PROGRESS" && (
                <Alert tone="warning" title="The worker reported this job as finished">Check the work, then confirm completion below. Only confirm if the work was actually done.</Alert>
              )}
            </CardBody>
          </Card>

          {actions.length > 0 && (
            <Card>
              <CardBody>
                <h2 className="mb-3 font-semibold text-ink">Next steps</h2>
                <RequestActions id={req.id} actions={actions} />
              </CardBody>
            </Card>
          )}

          {req.review ? (
            <Card>
              <CardBody className="space-y-3">
                <h2 className="font-semibold text-ink">{role === "customer" ? "Your review" : "The customer's review"}</h2>
                <ReviewCard review={req.review} workerName={req.worker.fullName} />
                {req.review.status === "HIDDEN" && <p className="text-xs text-muted">This review was hidden by a moderator.</p>}
                {role === "worker" && req.review.status === "VISIBLE" && <ReviewReplyForm reviewId={req.review.id} existing={req.review.workerReply} />}
                {role === "customer" && <GoogleReviewInvite />}
              </CardBody>
            </Card>
          ) : reviewOk ? (
            <Card className="border-gold/60 ring-2 ring-gold/20">
              <CardBody>
                <h2 className="font-display text-xl font-bold text-ink">How did {req.worker.fullName} do?</h2>
                <p className="mb-4 text-sm text-muted">Rate the work and the worker. Your review is public, can be written once, and helps the best workers rise to the top on Looso.</p>
                <ReviewForm serviceRequestId={req.id} workerName={req.worker.fullName.split(" ")[0]} />
              </CardBody>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4">
          <Card>
            <CardBody className="space-y-3">
              <h2 className="font-semibold text-ink">{other.fullName}</h2>
              {role === "customer" && <Link href={`/workers/${other.id}`} className="text-sm text-brand hover:underline">View worker profile</Link>}
              <form action={openServiceChatAction}>
                <input type="hidden" name="id" value={req.id} />
                <Button variant="outline" className="w-full"><MessageSquare className="h-4 w-4" /> Open chat</Button>
              </form>
              {showPhone ? (
                <a href={`tel:${other.phone}`} className="flex items-center justify-center gap-2 rounded-lg border border-line py-2 text-sm font-semibold text-brand hover:bg-canvas">
                  <Phone className="h-4 w-4" /> {formatPhone(other.phone)}
                </a>
              ) : (
                <p className="text-xs text-muted">Phone number not shared. Use chat.</p>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <h2 className="mb-2 font-semibold text-ink">Timeline</h2>
              <ol className="space-y-2 text-sm">
                {timeline.map(([label, d]) => (
                  <li key={label} className="flex justify-between gap-2"><span>{label}</span><span className="text-xs text-muted">{formatDateTime(d)}</span></li>
                ))}
              </ol>
            </CardBody>
          </Card>
          <ReportButton targetType="SERVICE_REQUEST" targetId={req.id} label="Report a problem with this request" />
        </aside>
      </div>
    </div>
  );
}

/**
 * After a customer has reviewed the worker, invite them to share their experience of Looso itself
 * on Google. Shown to every reviewer whatever their rating (Google forbids asking only happy customers).
 */
async function GoogleReviewInvite() {
  const { googleReviewUrl } = await getSettings();
  if (!googleReviewUrl) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-gold-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-ink">How was your experience with Looso? Your Google review helps other people in Hawassa find trusted workers.</p>
      <a href={googleReviewUrl} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gold px-3.5 py-2 text-sm font-semibold text-on-gold">
        <Star className="h-4 w-4 fill-current" aria-hidden="true" /> Review Looso on Google
      </a>
    </div>
  );
}
