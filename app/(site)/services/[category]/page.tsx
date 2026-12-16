import { Suspense } from "react";
import { connection } from "next/server";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import type { Metadata } from "next";
import { JsonLd, breadcrumbLd, faqLd, serviceLd, summarize } from "@/lib/seo";
import { HAWASSA_AREAS, localServiceSeo, serviceFaqs } from "@/lib/seo-local";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { db } from "@/lib/db";
import { CategoryTile } from "@/components/marketplace/category-icon";
import { WorkerSearchView } from "@/components/marketplace/worker-search";

export async function generateMetadata({ params }: PageProps<"/services/[category]">): Promise<Metadata> {
  const { category: slug } = await params;
  const category = await db.serviceCategory.findFirst({ where: { slug, active: true }, select: { name: true, description: true } }).catch(() => null);
  if (!category) return { title: "Service not found", robots: { index: false, follow: true } };
  const local = localServiceSeo(slug, category.name);
  const title = `${local.people} in Hawassa: ${category.name}`;
  const description = summarize(`${local.intro} Verified, rated workers in Tabor, Menaharia, Hayk Dar and all of Hawassa. Compare prices and hire on Looso.`);
  return {
    title,
    description,
    keywords: [`${local.people.toLowerCase()} in Hawassa`, `${category.name} Hawassa`, ...local.tasks.map((t) => `${t} Hawassa`), local.am, "Looso"],
    alternates: { canonical: `/services/${slug}` },
    openGraph: { url: `/services/${slug}`, title: `${title} | Looso`, description },
  };
}

async function ServiceCategoryPageContent({ params, searchParams }: PageProps<"/services/[category]">) {
  await connection(); // live data: render per request
  const [{ category: slug }, sp] = await Promise.all([params, searchParams]);
  const category = await db.serviceCategory.findFirst({ where: { slug, active: true } });
  if (!category) notFound();
  const local = localServiceSeo(category.slug, category.name);
  const faqs = serviceFaqs(category.name, local);
  const path = `/services/${category.slug}`;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <JsonLd
        data={[
          breadcrumbLd([{ name: "Looso", path: "/" }, { name: "Services in Hawassa", path: "/services" }, { name: category.name, path }]),
          serviceLd({ name: category.name, path, description: local.intro, serviceType: local.people, areas: HAWASSA_AREAS }),
          faqLd(faqs),
        ]}
      />
      <Link href="/services" className="inline-flex items-center gap-1 text-sm text-muted hover:text-brand">
        <ChevronLeft className="h-4 w-4" /> All services
      </Link>
      <div className="group mt-3 flex items-center gap-4">
        <CategoryTile name={category.icon} size="lg" />
        <div>
          <h1 className="text-2xl font-bold text-ink">{local.people} in Hawassa</h1>
          <p className="text-sm text-muted">{category.name}{category.description ? ` · ${category.description}` : ""}</p>
        </div>
      </div>
      <div className="mt-6">
        <WorkerSearchView sp={sp} basePath={`/services/${category.slug}`} fixedCategory={category.slug} />
      </div>

      {/* Local information: helps people (and search engines) understand this service in Hawassa. */}
      <section className="mt-12 grid gap-8 border-t border-line pt-10 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="text-xl font-bold text-ink">Hire {local.one} in Hawassa</h2>
          <p className="mt-2 text-muted">{local.intro}</p>
          <p className="mt-3 text-sm text-muted">Every worker on Looso is identity-checked and approved by our team. Compare ratings, reviews, prices and work photos, then contact them directly. It&apos;s free for customers.</p>
          <h3 className="mt-6 font-semibold text-ink">Popular jobs</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {local.tasks.map((t) => (
              <li key={t} className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand">{t}</li>
            ))}
          </ul>
          <h3 className="mt-6 font-semibold text-ink">Areas we cover</h3>
          <p className="mt-1 text-sm text-muted">{HAWASSA_AREAS.join(" · ")} and the surrounding Sidama region.</p>
          <p className="mt-1 text-sm text-muted" lang="am">{local.am}</p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-ink">Questions about {category.name.toLowerCase()} in Hawassa</h2>
          <div className="mt-3 divide-y divide-line rounded-2xl border border-line bg-card">
            {faqs.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="text-xl text-muted transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="mt-2 text-sm text-muted">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">
            Looking for work as {local.one}? <Link href="/register" className="font-semibold text-brand hover:underline">Join Looso</Link> and get found by customers in Hawassa. Or see <Link href="/hawassa" className="font-semibold text-brand hover:underline">all jobs and services in Hawassa</Link>.
          </p>
        </div>
      </section>
    </div>
  );
}

// Live data streams in behind Suspense so navigation shows the page shell instantly.
export default function ServiceCategoryPage(props: PageProps<"/services/[category]">) {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <ServiceCategoryPageContent {...props} />
    </Suspense>
  );
}
