import Link from "next/link";
import { Briefcase, Building2, Clock, MapPin, Navigation, PhoneCall, Sparkles } from "lucide-react";
import { formatDistance } from "@/lib/domain/geo";
import { Avatar, Badge, Card, cx } from "@/components/ui/primitives";
import { workerBadges } from "@/lib/domain/ranking";
import { WorkerBadges } from "./worker-badges";
import { Rating, VerifiedBadge } from "@/components/ui/status";
import { formatRange } from "@/lib/money";
import { formatDate, humanize, timeAgo } from "@/lib/format";
import { fileUrl } from "@/lib/services/files";
import { promotionLabel } from "@/lib/domain/pricing";

/** A paid promotion that is still running (or a job an admin featured with no end date). */
export function isPromoted(job: { isFeatured: boolean; featuredUntil?: Date | string | null }): boolean {
  if (!job.isFeatured) return false;
  return !job.featuredUntil || new Date(job.featuredUntil).getTime() > Date.now();
}
export function isFeaturedWorker(w: { featuredUntil?: Date | string | null }): boolean {
  return !!w.featuredUntil && new Date(w.featuredUntil).getTime() > Date.now();
}
import { workerTitle } from "@/lib/domain/worker-title";

export interface JobCardData {
  id: string;
  title: string;
  employmentType: string;
  salaryMinMinor: number | null;
  salaryMaxMinor: number | null;
  salaryVisible: boolean;
  currency: string;
  deadline: Date | null;
  publishedAt: Date | null;
  isFeatured: boolean;
  /** FEATURED / PREMIUM / URGENT while a paid promotion runs (until featuredUntil). */
  promotion?: string | null;
  featuredUntil?: Date | string | null;
  company: { id: string; name: string; status: string; logoFileId: string | null; isDemo: boolean };
  location: { name: string } | null;
}

export function JobCard({ job }: { job: JobCardData }) {
  const salary = job.salaryVisible ? formatRange(job.salaryMinMinor, job.salaryMaxMinor, job.currency) : null;
  return (
    <Card className="relative flex flex-col p-5 transition-all hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-lg">
      <div className="flex items-start gap-3">
        <Avatar name={job.company.name} src={fileUrl(job.company.logoFileId)} size={44} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-ink">
            <Link href={`/jobs/${job.id}`} className="after:absolute after:inset-0 hover:text-brand">
              {job.title}
            </Link>
          </h3>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" /> {job.company.name}
          </p>
        </div>
        {isPromoted(job) && <Badge tone="gold">{promotionLabel(job.promotion)}</Badge>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <Badge tone="brand">
          <Briefcase className="h-3 w-3" aria-hidden="true" /> {humanize(job.employmentType)}
        </Badge>
        {job.location && (
          <Badge>
            <MapPin className="h-3 w-3" aria-hidden="true" /> {job.location.name}
          </Badge>
        )}
        {job.company.isDemo ? <Badge tone="warning">Demo listing</Badge> : job.company.status === "APPROVED" && <VerifiedBadge label="Verified employer" />}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="font-semibold text-brand">{salary ?? "Salary not disclosed"}</span>
        <span className="flex items-center gap-1 text-xs text-muted">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {job.deadline ? `Apply by ${formatDate(job.deadline)}` : job.publishedAt ? timeAgo(job.publishedAt) : ""}
        </span>
      </div>
    </Card>
  );
}

export interface WorkerCardData {
  userId: string;
  headline: string | null;
  availability: string;
  ratingAverage: number | null;
  ratingCount: number;
  completedCount: number;
  recommendCount?: number | null;
  priceMinMinor: number | null;
  priceMaxMinor: number | null;
  currency: string;
  pricingMethod: string;
  user: { id: string; fullName: string; isDemo: boolean; createdAt: Date; profile: { avatarFileId: string | null; bio?: string | null } | null; verifications: { id: string }[] };
  /** Work-photo captions, used for the title when there is no headline or service. */
  portfolio?: { title: string }[];
  /** Featured service provider (paid) until this date. */
  featuredUntil?: Date | string | null;
  services: { id: string; title: string; category: { name: string } }[];
  areas: { location: { name: string } }[];
}

/**
 * Worker card. `pick` (1–3) marks a top pick from the ranking: it gets a ribbon and a gold frame
 * so the best workers stand out and are easy to choose.
 */
export function WorkerCard({ worker, pick, distanceKm }: { worker: WorkerCardData; pick?: number; distanceKm?: number | null }) {
  const avg = worker.ratingAverage;
  const price = formatRange(worker.priceMinMinor, worker.priceMaxMinor, worker.currency);
  const badges = workerBadges({ ratingAverage: worker.ratingAverage, ratingCount: worker.ratingCount, completedCount: worker.completedCount, recommendCount: worker.recommendCount ?? 0, joinedAt: worker.user.createdAt });
  return (
    <Card className={cx("relative flex flex-col p-5 transition-all hover:-translate-y-0.5 hover:shadow-lg", pick ? "animate-pop-in border-gold/70 shadow-md shadow-gold/10 ring-1 ring-gold/30" : "hover:border-brand/30")}>
      {!pick && isFeaturedWorker(worker) && (
        <span className="absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-on-brand shadow-sm">
          <Sparkles className="h-3 w-3" aria-hidden="true" /> Featured
        </span>
      )}
      {pick && (
        <span className="absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full bg-gold px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-on-gold shadow-sm">
          <Sparkles className="h-3 w-3" aria-hidden="true" /> {pick === 1 ? "Best match" : `Top pick #${pick}`}
        </span>
      )}
      <div className="flex items-start gap-3">
        <Avatar name={worker.user.fullName} src={fileUrl(worker.user.profile?.avatarFileId)} size={52} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-ink">
            <Link href={`/workers/${worker.user.id}`} className="after:absolute after:inset-0 hover:text-brand">
              {worker.user.fullName}
            </Link>
          </h3>
          <p className="truncate text-sm text-muted">{workerTitle({ headline: worker.headline, services: worker.services, bio: worker.user.profile?.bio, portfolio: worker.portfolio })}</p>
          <div className="mt-1 flex items-center gap-2">
            <Rating average={avg} count={worker.ratingCount} />
          </div>
          <WorkerBadges badges={badges} max={2} className="mt-2" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {distanceKm != null && (
          <span className="inline-flex items-center gap-1 rounded-full bg-teal px-2.5 py-0.5 text-xs font-semibold text-white">
            <Navigation className="h-3 w-3" aria-hidden="true" /> {formatDistance(distanceKm)} away
          </span>
        )}
        {worker.user.isDemo ? <Badge tone="warning">Demo profile</Badge> : worker.user.verifications.length > 0 ? <VerifiedBadge /> : null}
        {worker.services.map((s) => (
          <Badge key={s.id} tone="brand">{s.category.name}</Badge>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="flex items-center gap-1 text-xs text-muted">
          <MapPin className="h-3 w-3" aria-hidden="true" />
          {worker.areas.map((a) => a.location.name).join(", ") || "Area not set"}
        </span>
        <span className="text-xs font-medium text-ink">
          {price ? `${price}${worker.pricingMethod === "HOURLY" ? "/hr" : worker.pricingMethod === "DAILY" ? "/day" : ""}` : "Price on request"}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span>{worker.completedCount} completed on Looso</span>
        <span className={worker.availability === "AVAILABLE" ? "font-medium text-success" : ""}>{humanize(worker.availability)}</span>
      </div>
      {worker.availability !== "UNAVAILABLE" && (
        <div className="relative z-10 mt-4 flex gap-2 border-t border-line pt-3">
          {/* Opens the worker's profile with the "Call for a job" dialog already open. */}
          <Link href={`/workers/${worker.user.id}?call=1`} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gold px-3 py-2 text-sm font-semibold text-on-gold transition-colors hover:bg-gold-400">
            <PhoneCall className="h-4 w-4" aria-hidden="true" /> Call for a job
          </Link>
          <Link href={`/workers/${worker.user.id}`} className="inline-flex items-center justify-center rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-canvas">
            Profile
          </Link>
        </div>
      )}
    </Card>
  );
}
