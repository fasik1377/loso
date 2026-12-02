import Link from "next/link";
import { ArrowRight, Briefcase, Building2, Clock, GraduationCap, Laptop, MapPin, Users } from "lucide-react";
import { Avatar, Badge, ButtonLink, Card } from "@/components/ui/primitives";
import { VerifiedBadge } from "@/components/ui/status";
import { formatRange } from "@/lib/money";
import { formatDate, humanize, timeAgo } from "@/lib/format";
import { fileUrl } from "@/lib/services/files";
import { promotionLabel } from "@/lib/domain/pricing";
import { isPromoted } from "./cards";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

type Pro = Dictionary["home"]["pro"];

export interface BoardJob {
  id: string;
  title: string;
  employmentType: string;
  experienceLevel: string;
  workplaceType: string;
  salaryMinMinor: number | null;
  salaryMaxMinor: number | null;
  salaryVisible: boolean;
  currency: string;
  vacancies: number;
  deadline: Date | null;
  publishedAt: Date | null;
  isFeatured: boolean;
  promotion?: string | null;
  featuredUntil?: Date | null;
  company: { id: string; name: string; status: string; logoFileId: string | null; isDemo: boolean };
  location: { name: string } | null;
}

export interface HiringCompany {
  id: string;
  name: string;
  industry: string | null;
  logoFileId: string | null;
  status: string;
  isDemo: boolean;
  openCount: number;
  /** Paid: featured business listing / premium business profile currently running. */
  featured?: boolean;
  premium?: boolean;
}

const FILTER_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"] as const;

/** Home-page board of professional (non-daily-labour) jobs posted by companies, plus who is hiring. */
export function CompanyJobsBoard({ jobs, companies, t }: { jobs: BoardJob[]; companies: HiringCompany[]; t: Pro }) {
  return (
    <section className="relative overflow-hidden bg-brand-deep py-16 text-white">

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold">
              <Briefcase className="h-4 w-4" aria-hidden="true" /> {t.eyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{t.title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-white/70">{t.subtitle}</p>
          </div>
          <ButtonLink href="/jobs" variant="gold" className="shrink-0">
            {t.seeAll} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
        </div>

        <nav aria-label={t.title} className="mt-6 flex flex-wrap gap-2">
          {FILTER_TYPES.map((type) => (
            <Link
              key={type}
              href={`/jobs?type=${type}`}
              className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/20"
            >
              {t.filters[type]}
            </Link>
          ))}
          <Link
            href="/jobs?level=SENIOR"
            className="rounded-full bg-gold/15 px-3.5 py-1.5 text-sm font-medium text-gold ring-1 ring-gold/30 transition-colors hover:bg-gold/25"
          >
            {t.seniorRoles}
          </Link>
        </nav>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_20rem]">
          {jobs.length === 0 ? (
            <div className="rounded-2xl border border-white/15 bg-white/5 p-10 text-center">
              <Briefcase className="mx-auto h-8 w-8 text-gold" aria-hidden="true" />
              <p className="mt-3 font-semibold">{t.empty}</p>
              <p className="mt-1 text-sm text-white/70">{t.emptyDesc}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {jobs.map((job) => (
                <li key={job.id}>
                  <JobRow job={job} t={t} />
                </li>
              ))}
            </ul>
          )}

          <aside className="space-y-4">
            <Card className="p-5 text-ink">
              <h3 className="flex items-center gap-2 font-semibold">
                <Building2 className="h-4 w-4 text-brand" aria-hidden="true" /> {t.hiringTitle}
              </h3>
              {companies.length === 0 ? (
                <p className="mt-3 text-sm text-muted">{t.emptyDesc}</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {companies.map((c) => (
                    <li key={c.id}>
                      <Link href={`/companies/${c.id}`} className="group flex items-center gap-3 py-2.5">
                        <Avatar name={c.name} src={fileUrl(c.logoFileId)} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium group-hover:text-brand">{c.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {c.featured ? "Featured · " : c.premium ? "Premium · " : ""}
                            {c.openCount} {c.openCount === 1 ? t.openRole : t.openRoles}
                            {c.industry ? ` · ${c.industry}` : ""}
                          </span>
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="rounded-2xl border border-gold/40 bg-gold/10 p-5">
              <h3 className="font-semibold text-gold">{t.employerTitle}</h3>
              <p className="mt-1 text-sm text-white/75">{t.employerText}</p>
              <ButtonLink href="/register?type=employer" variant="gold" size="sm" className="mt-4">
                {t.employerButton} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </ButtonLink>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

function JobRow({ job, t }: { job: BoardJob; t: Pro }) {
  const salary = job.salaryVisible ? formatRange(job.salaryMinMinor, job.salaryMaxMinor, job.currency) : null;
  return (
    <Card className="group relative flex flex-col gap-4 p-5 text-ink transition-all hover:-translate-y-0.5 hover:shadow-xl sm:flex-row sm:items-center">
      <Avatar name={job.company.name} src={fileUrl(job.company.logoFileId)} size={52} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">
            <Link href={`/jobs/${job.id}`} className="after:absolute after:inset-0 group-hover:text-brand">
              {job.title}
            </Link>
          </h3>
          {isPromoted(job) && <Badge tone="gold">{job.promotion ? promotionLabel(job.promotion) : t.featured}</Badge>}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="inline-flex items-center gap-1">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" /> {job.company.name}
          </span>
          {job.company.isDemo ? <Badge tone="warning">{t.demo}</Badge> : job.company.status === "APPROVED" && <VerifiedBadge label={t.verified} />}
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Badge tone="brand">
            <Briefcase className="h-3 w-3" aria-hidden="true" /> {humanize(job.employmentType)}
          </Badge>
          <Badge>
            <GraduationCap className="h-3 w-3" aria-hidden="true" /> {humanize(job.experienceLevel)}
          </Badge>
          <Badge>
            <Laptop className="h-3 w-3" aria-hidden="true" /> {humanize(job.workplaceType)}
          </Badge>
          {job.location && (
            <Badge>
              <MapPin className="h-3 w-3" aria-hidden="true" /> {job.location.name}
            </Badge>
          )}
          {job.vacancies > 1 && (
            <Badge>
              <Users className="h-3 w-3" aria-hidden="true" /> {job.vacancies} {t.vacancies}
            </Badge>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end">
        <span className="text-sm font-semibold text-brand">{salary ?? t.salaryHidden}</span>
        <span className="flex items-center gap-1 text-xs text-muted">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {job.deadline ? `${t.applyBy} ${formatDate(job.deadline)}` : job.publishedAt ? `${t.posted} ${timeAgo(job.publishedAt)}` : ""}
        </span>
        <span className="hidden items-center gap-1 text-sm font-semibold text-brand sm:inline-flex">
          {t.viewApply} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </span>
      </div>
    </Card>
  );
}
