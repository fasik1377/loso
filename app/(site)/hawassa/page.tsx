import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Briefcase, MapPin, ShieldCheck, Users } from "lucide-react";
import { db } from "@/lib/db";
import { publicJobWhere } from "@/lib/services/jobs";
import { publicWorkerWhere } from "@/lib/services/workers";
import { serviceCategories } from "@/lib/services/taxonomy";
import { JsonLd, breadcrumbLd, faqLd, organizationLd } from "@/lib/seo";
import { HAWASSA_FAQS, localServiceSeo } from "@/lib/seo-local";
import { formatDate, humanize } from "@/lib/format";
import { getSettings, socialProfiles } from "@/lib/settings";
import { CategoryTile } from "@/components/marketplace/category-icon";
import { ButtonLink } from "@/components/ui/primitives";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";

export const metadata: Metadata = {
  title: "Jobs and skilled workers in Hawassa (ሀዋሳ): vacancies, electricians, plumbers & more",
  description:
    "Looso is Hawassa's jobs and local services site. Find new vacancies in Hawassa and Sidama, and hire verified electricians, plumbers, cleaners, mechanics and other workers in Tabor, Menaharia, Hayk Dar and every sub-city.",
  keywords: ["Hawassa", "jobs in Hawassa", "Hawassa vacancy", "workers in Hawassa", "Hawassa services", "ሀዋሳ ስራ", "ሀዋሳ ክፍት የስራ ቦታ", "Awasa jobs", "Sidama jobs", "Looso"],
  alternates: { canonical: "/hawassa" },
  openGraph: { url: "/hawassa", title: "Jobs and skilled workers in Hawassa | Looso" },
};

async function HawassaContent() {
  await connection(); // live counts and latest jobs
  const now = new Date();
  const [settings, categories, areas, jobCount, workerCount, latestJobs] = await Promise.all([
    getSettings(),
    serviceCategories(),
    db.location.findMany({ where: { active: true, type: "SUB_CITY", parent: { slug: "hawassa" } }, orderBy: { sortOrder: "asc" }, select: { name: true, slug: true } }),
    db.job.count({ where: publicJobWhere(now) }),
    db.workerProfile.count({ where: publicWorkerWhere() }),
    db.job.findMany({
      where: publicJobWhere(now),
      orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }],
      take: 6,
      select: { id: true, title: true, employmentType: true, publishedAt: true, company: { select: { name: true } }, location: { select: { name: true } } },
    }),
  ]);

  return (
    <div>
      <JsonLd
        data={[
          organizationLd({ phone: settings.supportPhone || undefined, email: settings.supportEmail || undefined, sameAs: socialProfiles(settings).map((p) => p.url) }),
          breadcrumbLd([{ name: "Looso", path: "/" }, { name: "Hawassa", path: "/hawassa" }]),
          faqLd(HAWASSA_FAQS),
        ]}
      />

      <section className="bg-brand-deep text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-gold">
            <MapPin className="h-4 w-4" aria-hidden="true" /> Hawassa, Sidama, Ethiopia
          </p>
          <h1 className="mt-2 max-w-3xl font-display text-4xl font-extrabold tracking-tight sm:text-5xl">Jobs and skilled workers in Hawassa</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/75">
            Find work in Hawassa and hire trusted local people, all in one place. Every worker and company on Looso is checked by our team. <span lang="am">በሀዋሳ ስራ ያግኙ፣ ባለሙያ ይቅጠሩ።</span>
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/jobs" variant="gold">
              <Briefcase className="h-4 w-4" aria-hidden="true" /> Browse {jobCount > 0 ? `${jobCount} ` : ""}{jobCount === 1 ? "job" : "jobs"} in Hawassa
            </ButtonLink>
            <ButtonLink href="/services" className="bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20">
              <Users className="h-4 w-4" aria-hidden="true" /> Find {workerCount > 0 ? `${workerCount} ` : ""}verified {workerCount === 1 ? "worker" : "workers"}
            </ButtonLink>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-14 sm:px-6">
        {/* Services */}
        <section>
          <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">Hire local workers in Hawassa</h2>
          <p className="mt-1 max-w-2xl text-muted">Choose a service to compare verified workers by rating, price and area.</p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((c) => {
              const local = localServiceSeo(c.slug, c.name);
              return (
                <li key={c.id}>
                  <Link href={`/services/${c.slug}`} className="group flex items-center gap-3 rounded-2xl border border-line bg-card p-4 transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md">
                    <CategoryTile name={c.icon} />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{local.people} in Hawassa</span>
                      <span className="block truncate text-sm text-muted">{c.name}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Latest jobs */}
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">Latest vacancies in Hawassa</h2>
              <p className="mt-1 text-muted">New jobs from verified companies in Hawassa and Sidama.</p>
            </div>
            <Link href="/jobs" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
              All jobs <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          {latestJobs.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-dashed border-line bg-card p-6 text-muted">
              New vacancies are added every week. <Link href="/register?type=employer" className="font-semibold text-brand hover:underline">Hiring? Post your job on Looso.</Link>
            </p>
          ) : (
            <ul className="mt-6 grid gap-3 md:grid-cols-2">
              {latestJobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/jobs/${j.id}`} className="block rounded-2xl border border-line bg-card p-4 transition-colors hover:border-brand/40">
                    <span className="block font-semibold text-ink">{j.title}</span>
                    <span className="mt-1 block text-sm text-muted">
                      {j.company.name} · {humanize(j.employmentType)} · {j.location?.name ?? "Hawassa"}
                      {j.publishedAt ? ` · ${formatDate(j.publishedAt)}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Areas */}
        <section>
          <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">Every sub-city of Hawassa</h2>
          <p className="mt-1 max-w-2xl text-muted">Find jobs and workers near you, wherever you are in the city.</p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {areas.map((a) => (
              <li key={a.slug} className="rounded-2xl border border-line bg-card p-4">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <MapPin className="h-4 w-4 text-brand" aria-hidden="true" /> {a.name}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                  <Link href={`/jobs?location=${a.slug}`} className="text-brand hover:underline">Jobs in {a.name}</Link>
                  <Link href={`/services?location=${a.slug}`} className="text-brand hover:underline">Workers in {a.name}</Link>
                </p>
              </li>
            ))}
          </ul>
        </section>

        {/* Trust */}
        <section className="grid gap-4 rounded-3xl bg-brand-50/60 p-6 sm:grid-cols-3 sm:p-8">
          {[
            { title: "Checked by our team", text: "Workers' IDs and companies' business licences are reviewed before they appear." },
            { title: "Made for Hawassa", text: "Built in Hawassa for the city's workers, families and businesses, in English, Amharic and Sidaamu Afoo." },
            { title: "Free for customers", text: "Search, compare and contact workers for free. Job seekers pay once, for life." },
          ].map((x) => (
            <div key={x.title}>
              <p className="flex items-center gap-2 font-semibold text-ink">
                <ShieldCheck className="h-5 w-5 text-brand" aria-hidden="true" /> {x.title}
              </p>
              <p className="mt-1 text-sm text-muted">{x.text}</p>
            </div>
          ))}
        </section>

        {/* FAQ */}
        <section>
          <h2 className="font-display text-2xl font-bold text-ink sm:text-3xl">Questions about jobs and services in Hawassa</h2>
          <div className="mt-6 divide-y divide-line rounded-2xl border border-line bg-card">
            {HAWASSA_FAQS.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="text-xl text-muted transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="mt-2 text-sm text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function HawassaPage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <HawassaContent />
    </Suspense>
  );
}
