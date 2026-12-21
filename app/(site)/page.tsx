import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Flag,
  Lock,
  MessageSquare,
  Search,
  ShieldCheck,
  Star,
  UserPlus,
  Users,
} from "lucide-react";
import type { Prisma } from "@/lib/generated/prisma";
import { db } from "@/lib/db";
import { publicJobWhere, jobCompanySelect } from "@/lib/services/jobs";
import { publicWorkerWhere, workerUserSelect } from "@/lib/services/workers";
import { workerTitle } from "@/lib/domain/worker-title";
import { areaLocations, jobCategories, serviceCategories } from "@/lib/services/taxonomy";
import { topRated } from "@/lib/services/companies";
import { fileUrl } from "@/lib/services/files";
import { getDictionary } from "@/lib/i18n/server";
import { ButtonLink, Card, EmptyState } from "@/components/ui/primitives";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import { HeroSearch } from "@/components/marketplace/hero-search";
import { HeroStageProvider, StageCaption, StagePhotos } from "@/components/marketplace/hero-stage";
import { CategoryTile } from "@/components/marketplace/category-icon";
import { WorkerCard, isFeaturedWorker } from "@/components/marketplace/cards";
import { CompanyJobsBoard } from "@/components/marketplace/company-jobs-board";
import { AdCarouselSlot } from "@/components/marketplace/ad-carousel-slot";
import { TopRatedShowcase } from "@/components/marketplace/spotlight";
import { SpotlightPopup, type SpotlightItem } from "@/components/marketplace/spotlight-popup";
import { AssistantChat } from "@/components/marketplace/assistant-chat";
import { CategoryMarquee } from "@/components/marketplace/category-marquee";
import { Reveal } from "@/components/ui/reveal";
import { CountUp } from "@/components/ui/count-up";
import { AnimatedLogo } from "@/components/brand/animated-logo";
import { JsonLd, organizationLd, websiteLd } from "@/lib/seo";
import { getSettings, socialProfiles } from "@/lib/settings";

export const metadata: Metadata = { alternates: { canonical: "/" } };
import { NearbyWorkers } from "@/components/location/nearby-workers";

/** Professional roles from companies: everything except daily labour and volunteering. */
function professionalJobWhere(): Prisma.JobWhereInput {
  return { AND: [publicJobWhere(), { employmentType: { notIn: ["DAILY_LABOR", "VOLUNTEER"] } }] };
}

async function hiringCompanies() {
  const groups = await db.job.groupBy({
    by: ["companyId"],
    where: professionalJobWhere(),
    _count: { _all: true },
    orderBy: { _count: { companyId: "desc" } },
    take: 12,
  });
  if (groups.length === 0) return [];
  const companies = await db.company.findMany({
    where: { id: { in: groups.map((g) => g.companyId) } },
    select: { id: true, name: true, industry: true, logoFileId: true, status: true, isDemo: true, premiumUntil: true, featuredUntil: true },
  });
  const byId = new Map(companies.map((c) => [c.id, c]));
  const now = new Date();
  // Featured business listings first, then premium profiles, then by open roles.
  const rank = (c: { featuredUntil: Date | null; premiumUntil: Date | null }) => (c.featuredUntil && c.featuredUntil > now ? 2 : 0) + (c.premiumUntil && c.premiumUntil > now ? 1 : 0);
  return groups
    .flatMap((g) => {
      const c = byId.get(g.companyId);
      return c ? [{ ...c, openCount: g._count._all, featured: !!(c.featuredUntil && c.featuredUntil > now), premium: !!(c.premiumUntil && c.premiumUntil > now) }] : [];
    })
    .sort((a, b) => rank(b) - rank(a) || b.openCount - a.openCount)
    .slice(0, 5);
}

async function HomePageContent() {
  await connection(); // live data: render per request
  const [{ t }, services, jobCats, locations, jobs, hiring, workers, top, stats, settings] = await Promise.all([
    getDictionary(),
    serviceCategories(),
    jobCategories(),
    areaLocations(),
    db.job.findMany({
      where: professionalJobWhere(),
      include: { company: { select: jobCompanySelect }, location: true },
      orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }],
      take: 6,
    }),
    hiringCompanies(),
    db.workerProfile.findMany({
      where: publicWorkerWhere(),
      include: {
        user: { select: workerUserSelect },
        services: { where: { active: true }, include: { category: true }, take: 2 },
        areas: { include: { location: true }, take: 2 },
        portfolio: { select: { title: true }, orderBy: { createdAt: "desc" }, take: 4 },
      },
      orderBy: [{ rankScore: "desc" }, { completedCount: "desc" }],
      take: 6,
    }),
    topRated(5),
    Promise.all([
      db.workerProfile.count({ where: { user: { status: "ACTIVE", isDemo: false } } }),
      db.job.count({ where: publicJobWhere() }),
      db.serviceRequest.count({ where: { status: "COMPLETED" } }),
      db.company.count({ where: { status: "APPROVED", isDemo: false } }),
    ]),
    getSettings(),
  ]);
  const [workerCount, jobCount, completedCount, companyCount] = stats;
  const h = t.home;

  // Pop-up spotlight: #1 worker and #1 employer (plus runners-up), by real ratings only.
  const spotlight: SpotlightItem[] = [
    ...top.workers.slice(0, 2).map((w) => ({
      kind: "worker" as const,
      href: `/workers/${w.user.id}`,
      name: w.user.fullName,
      sub: workerTitle({ headline: w.headline, services: w.services, bio: w.user.profile?.bio, portfolio: w.portfolio }, t.spotlight.serviceProvider),
      avatar: fileUrl(w.user.profile?.avatarFileId),
      rating: w.ratingAverage ?? 0,
      count: w.ratingCount,
    })),
    ...top.companies.slice(0, 2).map((c) => ({
      kind: "company" as const,
      href: `/companies/${c.id}`,
      name: c.name,
      sub: c.industry ?? t.spotlight.verifiedEmployer,
      avatar: fileUrl(c.logoFileId),
      rating: c.ratingAverage ?? 0,
      count: c.ratingCount,
    })),
  ];

  return (
    <>
      {/* Structured data: who Looso is (with the spellings people search for) + site search. */}
      <JsonLd data={[organizationLd({ phone: settings.supportPhone || undefined, email: settings.supportEmail || undefined, sameAs: socialProfiles(settings).map((p) => p.url) }), websiteLd()]} />
      {/* Hero: full-bleed "stage" of real work, shutter transitions, one strong message */}
      <HeroStageProvider>
        <section className="relative isolate flex min-h-[44rem] flex-col overflow-hidden bg-brand-deep lg:min-h-[calc(100svh-4.5rem)]">
          <StagePhotos label={t.hero.photoGridLabel} />
          {/* Legibility: deep fade from the left (text side) and from the bottom (search). */}
          <div aria-hidden="true" className="absolute inset-0 bg-brand-deep/55 lg:bg-gradient-to-r lg:from-brand-deep lg:via-brand-deep/70 lg:to-brand-deep/0" />
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-brand-deep via-brand-deep/60 to-transparent" />
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-brand-deep/70 to-transparent" />

          <div className="relative mx-auto flex w-full max-w-7xl flex-1 flex-col justify-end px-4 pb-20 pt-16 sm:px-6 lg:pb-24">
            <div className="grid items-end gap-10 lg:grid-cols-[1fr_20rem]">
              <div>
                {/* The Looso logo, then the motto. */}
                <h1>
                  <span className="sr-only">Looso: jobs and skilled workers in Hawassa</span>
                  <AnimatedLogo className="w-[19rem] sm:w-[28rem] xl:w-[34rem]" />
                </h1>
                <p className="mt-4 font-display text-2xl font-bold tracking-tight text-gold sm:text-4xl">{t.hero.motto}</p>
                <p className="mt-4 max-w-md animate-fade-up text-lg text-white/75 [animation-delay:1.4s]">{t.hero.subtitle}</p>
                <div className="mt-8 flex animate-fade-up flex-wrap gap-3 [animation-delay:1.5s]">
                  <ButtonLink href="/jobs" variant="gold" size="lg" className="group">
                    <Briefcase className="h-5 w-5" aria-hidden="true" /> {t.hero.ctaFindWork}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </ButtonLink>
                  <ButtonLink href="/services" size="lg" className="bg-white/10 text-white ring-1 ring-white/25 backdrop-blur-sm hover:bg-white/20">
                    <Search className="h-5 w-5" aria-hidden="true" /> {t.hero.ctaHire}
                  </ButtonLink>
                </div>
              </div>
              <StageCaption labels={t.hero.photos} sceneLabel={t.hero.sceneLabel} className="animate-fade-up [animation-delay:900ms]" />
            </div>

            <div className="mt-12 animate-fade-up [animation-delay:850ms]">
              <HeroSearch
                t={t.search}
                locations={locations.map((l) => ({ value: l.slug, label: l.name }))}
                serviceCategories={services.map((c) => ({ value: c.slug, label: c.name }))}
                jobCategories={jobCats.map((c) => ({ value: c.slug, label: c.name }))}
              />
            </div>
          </div>
        </section>
      </HeroStageProvider>

      {/* Live stats */}
      <section aria-label={t.stats.label} className="relative z-10 mx-auto -mt-8 max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-xl shadow-brand/5 md:grid-cols-4">
          <StatTile icon={<Users className="h-5 w-5" />} value={workerCount} label={t.stats.verifiedWorkers} />
          <StatTile icon={<Briefcase className="h-5 w-5" />} value={jobCount} label={t.stats.openJobs} />
          <StatTile icon={<CheckCircle2 className="h-5 w-5" />} value={completedCount} label={t.stats.servicesCompleted} />
          <StatTile icon={<Building2 className="h-5 w-5" />} value={companyCount} label={t.stats.verifiedEmployers} />
        </div>
      </section>

      {/* Moving ribbon of services */}
      <div className="mx-auto mt-10 max-w-7xl px-4 sm:px-6">
        <CategoryMarquee label={h.servicesTitle} items={services.map((c) => ({ slug: c.slug, name: c.name, icon: c.icon }))} />
      </div>

      {/* Workers near the visitor (browser location, with permission) */}
      <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
        <Reveal>
          <NearbyWorkers />
        </Reveal>
      </div>

      {/* Sponsored jobs (admin-posted paid placements) */}
      <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
        <Reveal>
          <AdCarouselSlot slot="HOME" title={h.sponsored} houseAd />
        </Reveal>
      </div>

      {/* Categories */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <Reveal>
          <SectionHeading eyebrow={h.servicesEyebrow} title={h.servicesTitle} subtitle={h.servicesSubtitle} href="/services" linkLabel={h.allServices} />
        </Reveal>
        {services.length === 0 ? (
          <EmptyState title={h.noCategories} description={h.noCategoriesDesc} />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {services.slice(0, 10).map((c, i) => (
              <Link
                key={c.id}
                href={`/services/${c.slug}`}
                style={{ animationDelay: `${i * 50}ms` }}
                className="group flex animate-fade-up flex-col items-center gap-3 rounded-2xl border border-line bg-card p-5 text-center transition-all hover:-translate-y-1 hover:border-brand/40 hover:shadow-lg"
              >
                <CategoryTile name={c.icon} />
                <span className="text-sm font-semibold text-ink">{c.name}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Top rated */}
      <section className="relative overflow-hidden bg-card py-14">
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <SectionHeading eyebrow={h.topEyebrow} title={h.topTitle} subtitle={h.topSubtitle} />
            <TopRatedShowcase data={top} t={t.spotlight} />
          </Reveal>
        </div>
      </section>

      {/* Professional jobs from companies */}
      <CompanyJobsBoard jobs={jobs} companies={hiring} t={h.pro} />

      {/* Workers */}
      <section className="bg-card py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <SectionHeading eyebrow={h.workersEyebrow} title={h.workersTitle} subtitle={h.workersSubtitle} href="/services" linkLabel={h.findMoreWorkers} />
          </Reveal>
          {workers.length === 0 ? (
            <EmptyState title={h.noWorkers} description={h.noWorkersDesc} action={<ButtonLink href="/register" variant="outline">{h.offerServices}</ButtonLink>} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[...workers].sort((a, b) => Number(isFeaturedWorker(b)) - Number(isFeaturedWorker(a))).map((w, i) => (
                <Reveal key={w.id} delay={i * 70}>
                  <WorkerCard worker={w} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6">
        <Reveal>
          <SectionHeading eyebrow={h.howEyebrow} title={h.howTitle} subtitle={h.howSubtitle} href="/how-it-works" linkLabel={t.howItWorks.fullGuide} />
        </Reveal>
        <div className="grid gap-6 md:grid-cols-2">
          <Reveal>
            <HowColumn title={h.howWorkersTitle} icons={[UserPlus, BadgeCheck, Search, Star]} steps={h.howWorkersSteps} />
          </Reveal>
          <Reveal delay={120}>
            <HowColumn title={h.howEmployersTitle} icons={[Building2, Briefcase, MessageSquare, Star]} steps={h.howEmployersSteps} />
          </Reveal>
        </div>
      </section>

      {/* Benefits */}
      <section className="relative overflow-hidden bg-card py-14">
        <div className="relative mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 md:grid-cols-3">
          {h.benefits.map((b, i) => {
            const Icon = [ShieldCheck, Star, Lock][i] ?? ShieldCheck;
            return (
              <Reveal key={b.title} delay={i * 100}>
                <div className="group relative h-full overflow-hidden rounded-2xl border border-line bg-card p-6 transition-all hover:-translate-y-1 hover:border-gold/50 hover:shadow-lg">
                  <span className="relative inline-flex rounded-xl bg-gold-50 p-3 ring-1 ring-gold/20">
                    <Icon className="h-6 w-6 text-gold-600" aria-hidden="true" />
                  </span>
                  <h3 className="relative mt-4 font-semibold text-ink">{b.title}</h3>
                  <p className="relative mt-1 text-sm text-muted">{b.text}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* Trust & safety */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <Reveal>
        <Card className="flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between">
          <div className="flex gap-4">
            <span className="h-fit rounded-xl bg-danger/10 p-3">
              <Flag className="h-6 w-6 text-danger" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-ink">{h.trustTitle}</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted">{h.trustText}</p>
            </div>
          </div>
          <ButtonLink href="/help#safety" variant="outline">{h.safetyTips}</ButtonLink>
        </Card>
        </Reveal>
      </section>

      {/* CTAs */}
      <section className="mx-auto grid max-w-7xl gap-4 px-4 pb-20 sm:px-6 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-3xl bg-brand-deep p-8 text-white">
          <h2 className="relative text-2xl font-bold">{h.ctaWorkerTitle}</h2>
          <p className="relative mt-2 text-white/80">{h.ctaWorkerText}</p>
          <ButtonLink href="/register" variant="gold" className="relative mt-6">
            {h.ctaWorkerButton} <ArrowRight className="h-4 w-4" />
          </ButtonLink>
        </div>
        <div className="relative overflow-hidden rounded-3xl border border-gold bg-gold-50 p-8">
          <h2 className="relative text-2xl font-bold text-brand">{h.ctaEmployerTitle}</h2>
          <p className="relative mt-2 text-ink/80">{h.ctaEmployerText}</p>
          <ButtonLink href="/register?type=employer" className="relative mt-6">
            {h.ctaEmployerButton} <ArrowRight className="h-4 w-4" />
          </ButtonLink>
        </div>
      </section>

      <SpotlightPopup items={spotlight} t={t.spotlight} />
      <AssistantChat />
    </>
  );
}

function StatTile({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return (
    <div className="group flex items-center gap-3 bg-card px-5 py-5 transition-colors hover:bg-brand-50/60">
      <span className="rounded-xl bg-teal-50 p-2.5 text-teal-700 transition-transform group-hover:scale-110" aria-hidden="true">{icon}</span>
      <div>
        <p className="text-2xl font-bold text-ink">
          <CountUp value={value} />
        </p>
        <p className="text-xs text-muted">{label}</p>
      </div>
    </div>
  );
}

function SectionHeading({ eyebrow, title, subtitle, href, linkLabel }: { eyebrow: string; title: string; subtitle: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">{eyebrow}</p>
        <h2 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">{title}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>
      </div>
      {href && linkLabel && (
        <Link href={href} className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-brand hover:underline sm:inline-flex">
          {linkLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function HowColumn({ title, steps, icons }: { title: string; steps: string[]; icons: (typeof Search)[] }) {
  return (
    <Card className="p-6">
      <h3 className="font-semibold text-brand">{title}</h3>
      <ol className="relative mt-5 space-y-5 before:absolute before:bottom-5 before:left-5 before:top-5 before:w-px before:bg-gradient-to-b before:from-gold/60 before:to-transparent">
        {steps.map((text, i) => {
          const Icon = icons[i] ?? Star;
          return (
            <li key={i} className="flex gap-4">
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-600 ring-4 ring-card">
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-on-brand">{i + 1}</span>
              </span>
              <span className="pt-2 text-sm text-ink">{text}</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// Live data streams in behind Suspense so navigation shows the page shell instantly.
export default function HomePage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <HomePageContent />
    </Suspense>
  );
}
