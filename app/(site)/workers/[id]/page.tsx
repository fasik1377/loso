import { Suspense } from "react";
import { connection } from "next/server";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import type { Metadata } from "next";
import { JsonLd, absoluteUrl, breadcrumbLd, summarize, workerLd } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Languages, MapPin, MessageSquare, Navigation, Phone, Wrench, Images } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { canSeeContact, getPublicWorker, publicWorkerWhere } from "@/lib/services/workers";
import { areaLocations } from "@/lib/services/taxonomy";
import { fileUrl } from "@/lib/services/files";
import { PhotoGallery } from "@/components/marketplace/photo-gallery";
import { workerTitle } from "@/lib/domain/worker-title";
import { contactUserAction } from "@/lib/actions/member";
import { formatRange } from "@/lib/money";
import { humanize, timeAgo } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { AppError } from "@/lib/errors";
import { Alert, Avatar, Badge, Button, ButtonLink, Card, CardBody, EmptyState } from "@/components/ui/primitives";
import { Rating, VerifiedBadge } from "@/components/ui/status";
import { ReviewCard, criteriaAverages } from "@/components/reviews/review-card";
import { WorkerBadges } from "@/components/marketplace/worker-badges";
import { workerBadges } from "@/lib/domain/ranking";
import { ReportButton } from "@/components/marketplace/report-button";
import { AdSlot } from "@/components/marketplace/ad-slot";
import { ServiceRequestForm } from "./service-request-form";
import { CallWorker } from "@/components/marketplace/call-worker";
import { AuthGate, ShareButton } from "@/components/marketplace/auth-gate";
import { DistanceFromYou } from "@/components/location/distance-from-you";
import { approximate, googleDirectionsUrl, googleMapsEmbedUrl, isFreshLocation } from "@/lib/domain/geo";

export async function generateMetadata({ params }: PageProps<"/workers/[id]">): Promise<Metadata> {
  const { id } = await params;
  const w = await db.workerProfile
    .findFirst({
      where: { userId: id, ...publicWorkerWhere() },
      select: { headline: true, ratingAverage: true, ratingCount: true, completedCount: true, user: { select: { fullName: true, profile: { select: { bio: true } } } }, portfolio: { select: { title: true }, take: 4 }, services: { where: { active: true }, select: { title: true, category: { select: { name: true } } }, take: 3 }, areas: { select: { location: { select: { name: true } } }, take: 3 } },
    })
    .catch(() => null);
  if (!w) return { title: "Worker profile", robots: { index: false, follow: true } };
  const trade = workerTitle({ headline: w.headline, services: w.services, bio: w.user.profile?.bio, portfolio: w.portfolio }, "Skilled worker");
  const rating = w.ratingCount > 0 && w.ratingAverage ? ` Rated ${w.ratingAverage.toFixed(1)}/5 from ${w.ratingCount} review${w.ratingCount === 1 ? "" : "s"}.` : "";
  const areas = w.areas.map((a) => a.location.name).join(", ");
  const title = `${w.user.fullName} — ${trade} in Hawassa`;
  const description = summarize(`${w.user.fullName}, ${trade.toLowerCase()} in Hawassa${areas ? ` (${areas})` : ""}.${rating} ${w.completedCount} jobs completed on Looso. Message or hire safely.`);
  return { title, description, alternates: { canonical: `/workers/${id}` }, openGraph: { type: "profile", url: `/workers/${id}`, title: `${title} | Looso`, description } };
}

async function WorkerProfilePageContent({ params, searchParams }: PageProps<"/workers/[id]">) {
  await connection(); // live data: render per request
  const { id } = await params;
  const viewer = await getCurrentUser();
  const autoCall = (await searchParams).call === "1";
  const worker = await getPublicWorker(id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const wp = worker.workerProfile!;
  const [approvedCount, showPhone, locations] = await Promise.all([
    db.verificationSubmission.count({ where: { userId: worker.id, companyId: null, status: "APPROVED" } }),
    canSeeContact(viewer, worker.id, worker.profile?.phoneVisibility ?? "CONNECTIONS"),
    areaLocations(),
  ]);
  const isVerified = !worker.isDemo && approvedCount > 0;
  const avg = wp.ratingAverage ? Number(wp.ratingAverage) : null;
  const price = formatRange(wp.priceMinMinor, wp.priceMaxMinor, wp.currency);
  const isSelf = viewer?.id === worker.id;
  const badges = worker.isDemo ? [] : workerBadges({ ...wp, joinedAt: worker.createdAt });
  const criteria = criteriaAverages(worker.reviewsReceived);
  // Public location: only the approximate area (~1 km), and only while the worker shares a fresh one.
  const fresh = isFreshLocation(wp.locationUpdatedAt);
  const area = wp.shareLocation && fresh && wp.latitude != null && wp.longitude != null ? approximate({ lat: wp.latitude, lng: wp.longitude }) : null;
  const recommendShare = wp.ratingCount > 0 ? Math.round(((wp.recommendCount ?? 0) / wp.ratingCount) * 100) : null;

  const trade = workerTitle({ headline: wp.headline, services: wp.services, skills: wp.skills, bio: worker.profile?.bio, portfolio: wp.portfolio });
  const avatar = fileUrl(worker.profile?.avatarFileId);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-28 pt-8 sm:px-6 lg:grid-cols-[1fr_360px] lg:pb-8">
      {!worker.isDemo && (
        <JsonLd
          data={[
            workerLd({
              id: worker.id,
              name: worker.fullName,
              headline: trade,
              description: summarize(worker.profile?.bio || `${worker.fullName}, ${trade.toLowerCase()} in Hawassa, on Looso.`, 300),
              image: avatar ? absoluteUrl(avatar) : null,
              services: wp.services.map((s) => s.title),
              areas: wp.areas.map((a) => a.location.name),
              rating: avg,
              ratingCount: wp.ratingCount,
              priceFrom: price || null,
              reviews: worker.reviewsReceived.map((r) => ({ author: r.author.fullName.split(" ")[0]!, rating: r.rating, comment: r.comment, date: r.createdAt })),
            }),
            breadcrumbLd([{ name: "Looso", path: "/" }, { name: "Workers in Hawassa", path: "/services" }, { name: worker.fullName, path: `/workers/${worker.id}` }]),
          ]}
        />
      )}
      <div className="space-y-6">
        <Card>
          <CardBody>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <Avatar name={worker.fullName} src={fileUrl(worker.profile?.avatarFileId)} size={88} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-ink">{worker.fullName}</h1>
                  {worker.isDemo ? <Badge tone="warning">Demo profile</Badge> : isVerified && <VerifiedBadge />}
                </div>
                <p className="mt-1 text-muted">{workerTitle({ headline: wp.headline, services: wp.services, skills: wp.skills, bio: worker.profile?.bio, portfolio: wp.portfolio })}</p>
                <WorkerBadges badges={badges} className="mt-2" />
                <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                  <Rating average={avg} count={wp.ratingCount} />
                  <span className="text-muted">{wp.completedCount} services completed on Looso</span>
                  <span className={wp.availability === "AVAILABLE" ? "font-medium text-success" : "text-muted"}>{humanize(wp.availability)}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                  {wp.areas.length > 0 && (
                    <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" /> {wp.areas.map((a) => a.location.name).join(", ")}</span>
                  )}
                  {worker.profile?.languages.length ? (
                    <span className="inline-flex items-center gap-1"><Languages className="h-4 w-4" /> {worker.profile.languages.join(", ")}</span>
                  ) : null}
                  {wp.yearsExperience != null && <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {wp.yearsExperience} years experience</span>}
                </div>
              </div>
            </div>
            {worker.profile?.bio && <p className="mt-4 whitespace-pre-line text-sm text-ink/90">{worker.profile.bio}</p>}
          </CardBody>
        </Card>

        {/* Photos of past work, right under the introduction so customers see them first. */}
        {wp.portfolio.length > 0 && (
          <Card>
            <CardBody>
              <h2 className="flex items-center gap-2 font-semibold text-ink">
                <Images className="h-5 w-5 text-brand" aria-hidden="true" /> Photos of my work <span className="text-sm font-normal text-muted">({wp.portfolio.length})</span>
              </h2>
              <p className="mb-3 text-xs text-muted">Tap a photo to see it full size.</p>
              <PhotoGallery photos={wp.portfolio.map((p) => ({ id: p.id, label: p.title, href: fileUrl(p.fileId)!, group: "Work photos" }))} />
            </CardBody>
          </Card>
        )}

        <Card>
          <CardBody>
            <h2 className="flex items-center gap-2 font-semibold text-ink"><Wrench className="h-5 w-5 text-brand" /> Services</h2>
            {wp.services.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No services listed yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {wp.services.map((s) => (
                  <li key={s.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="font-medium text-ink">{s.title}</p>
                      <p className="text-xs text-muted">{s.category.name}</p>
                      {s.description && <p className="mt-1 text-sm text-ink/80">{s.description}</p>}
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-brand">
                      {formatRange(s.priceMinMinor, s.priceMaxMinor, s.currency) ?? "Price on request"} {s.pricingMethod !== "NEGOTIABLE" && <span className="font-normal text-muted">({humanize(s.pricingMethod)})</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {wp.skills.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {wp.skills.map((s) => <Badge key={s.skillId} tone="brand">{s.skill.name}</Badge>)}
              </div>
            )}
          </CardBody>
        </Card>

        {(wp.experienceSummary || wp.qualifications) && (
          <Card>
            <CardBody className="space-y-4">
              {wp.experienceSummary && (
                <div>
                  <h2 className="font-semibold text-ink">Experience</h2>
                  <p className="mt-1 whitespace-pre-line text-sm text-ink/90">{wp.experienceSummary}</p>
                </div>
              )}
              {wp.qualifications && (
                <div>
                  <h2 className="font-semibold text-ink">Qualifications</h2>
                  <p className="mt-1 whitespace-pre-line text-sm text-ink/90">{wp.qualifications}</p>
                </div>
              )}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardBody>
            <h2 className="font-semibold text-ink">Reviews ({wp.ratingCount})</h2>
            {worker.reviewsReceived.length === 0 ? (
              <EmptyState title="No reviews yet" description="Reviews can only be left by customers after a completed service request." />
            ) : (
              <>
                {/* Summary: overall, detail ratings and would-hire-again */}
                <div className="mt-4 grid gap-5 rounded-2xl bg-canvas p-4 sm:grid-cols-[auto_1fr]">
                  <div className="text-center sm:pr-5 sm:text-left">
                    <p className="font-display text-5xl font-extrabold text-ink">{avg ? avg.toFixed(1) : "—"}</p>
                    <Rating average={avg} count={wp.ratingCount} />
                    {recommendShare != null && <p className="mt-2 text-sm font-medium text-teal-700">{recommendShare}% would hire again</p>}
                  </div>
                  <dl className="space-y-2 self-center">
                    {criteria.filter((c) => c.average != null).map((c) => (
                      <div key={c.key} className="flex items-center gap-3 text-sm">
                        <dt className="w-36 shrink-0 text-muted">{c.label}</dt>
                        <dd className="flex flex-1 items-center gap-2">
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-card">
                            <span className="block h-full rounded-full bg-gold" style={{ width: `${((c.average ?? 0) / 5) * 100}%` }} />
                          </span>
                          <span className="w-8 text-right font-semibold text-ink">{c.average!.toFixed(1)}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <ul className="mt-3 divide-y divide-line">
                  {worker.reviewsReceived.map((r) => (
                    <li key={r.id} className="py-4">
                      <ReviewCard review={{ ...r, authorName: r.author.fullName.split(" ")[0], context: `${r.serviceRequest.category.name} · Verified completed request` }} workerName={worker.fullName.split(" ")[0]} />
                      {viewer && viewer.id !== r.authorId && <div className="mt-2"><ReportButton targetType="REVIEW" targetId={r.id} label="Report review" /></div>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardBody>
        </Card>
        <AdSlot slot="WORKER_PROFILE" />
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardBody className="space-y-3">
            <p className="text-sm text-muted">Starting price</p>
            <p className="text-xl font-bold text-brand">{price ?? "Price on request"}</p>
            <p className="text-xs text-muted">Pricing: {humanize(wp.pricingMethod)}{wp.availabilityNote ? ` · ${wp.availabilityNote}` : ""}</p>
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                {wp.availability === "AVAILABLE" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal opacity-60" />}
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${wp.availability === "AVAILABLE" ? "bg-teal" : wp.availability === "BUSY" ? "bg-gold" : "bg-muted"}`} />
              </span>
              <span className={wp.availability === "AVAILABLE" ? "text-teal-700" : "text-muted"}>{wp.availability === "AVAILABLE" ? "Available for work" : humanize(wp.availability)}</span>
            </p>
            {isSelf ? (
              <ButtonLink href="/dashboard/profile" variant="outline" className="w-full">Edit my profile</ButtonLink>
            ) : (
              <>
                {wp.availability !== "UNAVAILABLE" && wp.services.length > 0 && (
                  <CallWorker
                    workerId={worker.id}
                    workerName={worker.fullName}
                    services={wp.services.map((s) => ({ value: s.categoryId, label: s.title }))}
                    available={wp.availability === "AVAILABLE"}
                    signedIn={viewer?.status === "ACTIVE"}
                    autoOpen={autoCall}
                    className="w-full"
                  />
                )}
                {viewer?.status === "ACTIVE" ? (
                  <form action={contactUserAction}>
                    <input type="hidden" name="userId" value={worker.id} />
                    <Button variant="outline" className="w-full"><MessageSquare className="h-4 w-4" /> Send a message</Button>
                  </form>
                ) : viewer ? (
                  <Alert tone="warning">Your account must be active to message workers.</Alert>
                ) : (
                  <AuthGate
                    reason={`Sign up to chat with ${worker.fullName.split(" ")[0]}, follow your job and rate the work afterwards.`}
                    returnTo={`/workers/${worker.id}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-line py-2.5 text-sm font-semibold text-ink hover:bg-canvas"
                  >
                    <MessageSquare className="h-4 w-4" aria-hidden="true" /> Send a message
                  </AuthGate>
                )}
                {showPhone && (
                  <a href={`tel:${worker.phone}`} className="flex w-full items-center justify-center gap-2 text-sm font-semibold text-brand hover:underline">
                    <Phone className="h-4 w-4" aria-hidden="true" /> {formatPhone(worker.phone)}
                  </a>
                )}
                <ShareButton title={`${worker.fullName} on Looso`} path={`/workers/${worker.id}`} className="w-full" />
              </>
            )}
          </CardBody>
        </Card>
        {area && (
          <Card>
            <CardBody className="space-y-3">
              <h2 className="flex items-center gap-2 font-semibold text-ink">
                <MapPin className="h-5 w-5 text-teal" aria-hidden="true" /> Location
              </h2>
              <iframe title={`Approximate area of ${worker.fullName} on Google Maps`} src={googleMapsEmbedUrl(area)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-48 w-full rounded-xl border border-line" />
              {!isSelf && <DistanceFromYou target={area} name={worker.fullName.split(" ")[0] ?? worker.fullName} />}
              <a href={googleDirectionsUrl(area)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
                <Navigation className="h-4 w-4" aria-hidden="true" /> Directions in Google Maps
              </a>
              <p className="text-xs text-muted">Approximate area (about 1 km), shared by the worker{wp.locationUpdatedAt ? ` · updated ${timeAgo(wp.locationUpdatedAt)}` : ""}.</p>
            </CardBody>
          </Card>
        )}
        {viewer?.status === "ACTIVE" && !isSelf && wp.services.length > 0 && wp.availability !== "UNAVAILABLE" && (
          <Card>
            <CardBody>
              <h2 className="font-semibold text-ink">Request a service</h2>
              <p className="mt-1 text-xs text-muted">The worker will accept or decline. Nothing is charged through Looso.</p>
              <div className="mt-4">
                <ServiceRequestForm
                  workerId={worker.id}
                  services={wp.services.map((s) => ({ value: s.categoryId, label: s.title }))}
                  locations={locations.map((l) => ({ value: l.id, label: l.label }))}
                />
              </div>
            </CardBody>
          </Card>
        )}
        {viewer && !isSelf && <ReportButton targetType="USER" targetId={worker.id} label="Report this profile" />}
        {!viewer && <p className="text-center text-xs text-muted"><Link href="/help#safety" className="underline">Safety tips</Link> for hiring workers</p>}
      </aside>

      {/* Phones: keep the two main actions within thumb reach. */}
      {!isSelf && wp.availability !== "UNAVAILABLE" && wp.services.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-line bg-card/95 p-3 shadow-[0_-8px_24px_rgb(0_0_0/0.08)] backdrop-blur lg:hidden">
          <CallWorker
            workerId={worker.id}
            workerName={worker.fullName}
            services={wp.services.map((s) => ({ value: s.categoryId, label: s.title }))}
            available={wp.availability === "AVAILABLE"}
            signedIn={viewer?.status === "ACTIVE"}
            className="flex-1"
          />
          {viewer?.status === "ACTIVE" ? (
            <form action={contactUserAction}>
              <input type="hidden" name="userId" value={worker.id} />
              <Button variant="outline" className="h-full px-4" aria-label="Send a message"><MessageSquare className="h-5 w-5" /></Button>
            </form>
          ) : (
            !viewer && (
              <AuthGate reason="Sign up to chat with this worker." returnTo={`/workers/${worker.id}`} className="inline-flex items-center justify-center rounded-xl border border-line px-4 text-ink">
                <MessageSquare className="h-5 w-5" aria-label="Send a message" />
              </AuthGate>
            )
          )}
        </div>
      )}
    </div>
  );
}

// Live data streams in behind Suspense so navigation shows the page shell instantly.
export default function WorkerProfilePage(props: PageProps<"/workers/[id]">) {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <WorkerProfilePageContent {...props} />
    </Suspense>
  );
}
