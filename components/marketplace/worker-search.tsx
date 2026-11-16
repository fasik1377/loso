import type { ReactNode } from "react";
import Link from "next/link";
import { Award, BadgeCheck, MessageSquareText, SlidersHorizontal, Sparkles, Users, X, Zap } from "lucide-react";
import { WORKER_SORTS, searchWorkers, type WorkerSort } from "@/lib/services/workers";
import { areaLocations, serviceCategories } from "@/lib/services/taxonomy";
import { buildQuery, int, str, type SP } from "@/lib/search-params";
import { WorkerCard } from "./cards";
import { AdCarouselSlot } from "./ad-carousel-slot";
import { EmptyState, Pagination, buttonClass, cx } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/form";
import { NearMe } from "@/components/location/near-me";
import { parsePoint } from "@/lib/domain/geo";

const SORT_LABELS: Record<WorkerSort, string> = {
  best: "Best match",
  near: "Nearest",
  rating: "Highest rated",
  reviews: "Most reviews",
  jobs: "Most jobs done",
  price: "Lowest price",
  newest: "Newest",
};

/** How many of the first results are presented as "top picks" (best match only). */
const TOP_PICKS = 3;

/** Shared worker search used by /services and /services/[category]. */
export async function WorkerSearchView({ sp, basePath, fixedCategory }: { sp: SP; basePath: string; fixedCategory?: string }) {
  const minRatingRaw = Number.parseFloat(str(sp, "minRating") ?? "");
  const filters = {
    q: str(sp, "q"),
    category: fixedCategory ?? str(sp, "category"),
    location: str(sp, "location"),
    minRating: Number.isFinite(minRatingRaw) && minRatingRaw > 0 ? Math.min(5, minRatingRaw) : undefined,
    available: str(sp, "available") === "1",
    verified: str(sp, "verified") === "1",
    hasReviews: str(sp, "reviewed") === "1",
    maxPrice: int(sp, "maxPrice") ? int(sp, "maxPrice")! * 100 : undefined,
    sort: WORKER_SORTS.find((s) => s === str(sp, "sort")) ?? ("best" as WorkerSort),
    page: int(sp, "page"),
    near: parsePoint(str(sp, "lat"), str(sp, "lng")) ?? undefined,
    radiusKm: int(sp, "radius") ?? undefined,
  };
  // "Nearest" needs the customer's location; without it fall back to best match.
  if (filters.sort === "near" && !filters.near) filters.sort = "best";
  const [result, locations, categories] = await Promise.all([searchWorkers(filters), areaLocations(), serviceCategories()]);

  // The ranking already puts the best workers first; on page one of "Best match" the leading
  // workers with real reviews are spotlighted as top picks, the rest follow in the normal grid.
  const showPicks = filters.sort === "best" && result.page === 1;
  const picks = showPicks ? result.workers.slice(0, TOP_PICKS).filter((w) => w.ratingCount > 0) : [];
  const rest = result.workers.slice(picks.length);

  const href = (patch: Record<string, string | number | undefined>) => `${basePath}${buildQuery(sp, { page: undefined, ...patch })}`;
  const locName = locations.find((l) => l.slug === filters.location)?.name;
  const catName = categories.find((c) => c.slug === filters.category)?.name;
  const active: { label: string; remove: string }[] = [
    ...(filters.q ? [{ label: `“${filters.q}”`, remove: href({ q: undefined }) }] : []),
    ...(!fixedCategory && catName ? [{ label: catName, remove: href({ category: undefined }) }] : []),
    ...(locName ? [{ label: locName, remove: href({ location: undefined }) }] : []),
    ...(filters.minRating ? [{ label: `${filters.minRating}+ stars`, remove: href({ minRating: undefined }) }] : []),
    ...(filters.available ? [{ label: "Available now", remove: href({ available: undefined }) }] : []),
    ...(filters.verified ? [{ label: "Verified", remove: href({ verified: undefined }) }] : []),
    ...(filters.hasReviews ? [{ label: "Has reviews", remove: href({ reviewed: undefined }) }] : []),
    ...(filters.maxPrice ? [{ label: `Up to ETB ${filters.maxPrice / 100}`, remove: href({ maxPrice: undefined }) }] : []),
  ];

  const quick: { label: string; icon: typeof Award; on: boolean; toggle: string }[] = [
    { label: "Top rated 4.5+", icon: Award, on: filters.minRating === 4.5, toggle: href({ minRating: filters.minRating === 4.5 ? undefined : "4.5" }) },
    { label: "Available now", icon: Zap, on: filters.available, toggle: href({ available: filters.available ? undefined : "1" }) },
    { label: "Verified", icon: BadgeCheck, on: filters.verified, toggle: href({ verified: filters.verified ? undefined : "1" }) },
    { label: "Has reviews", icon: MessageSquareText, on: filters.hasReviews, toggle: href({ reviewed: filters.hasReviews ? undefined : "1" }) },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <form method="get" action={basePath} className="space-y-4 self-start rounded-2xl border border-line bg-card p-4 lg:sticky lg:top-24" aria-label="Filter workers">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <SlidersHorizontal className="h-4 w-4 text-teal" aria-hidden="true" /> Filters
        </p>
        <input type="hidden" name="sort" value={filters.sort} />
        <Filter label="Search">
          <input name="q" defaultValue={filters.q} placeholder="Name, service or skill" className={inputClass} />
        </Filter>
        {!fixedCategory && (
          <Filter label="Service">
            <select name="category" defaultValue={filters.category ?? ""} className={inputClass}>
              <option value="">All services</option>
              {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
          </Filter>
        )}
        <Filter label="Area">
          <select name="location" defaultValue={filters.location ?? ""} className={inputClass}>
            <option value="">All areas</option>
            {locations.map((l) => <option key={l.id} value={l.slug}>{l.name}</option>)}
          </select>
        </Filter>
        <Filter label="Minimum rating">
          <select name="minRating" defaultValue={String(filters.minRating ?? "")} className={inputClass}>
            <option value="">Any rating</option>
            {[4.5, 4, 3].map((r) => <option key={r} value={r}>{r}+ stars</option>)}
          </select>
        </Filter>
        <Filter label="Max starting price (ETB)">
          <input name="maxPrice" type="number" min={0} step={50} defaultValue={int(sp, "maxPrice")} className={inputClass} />
        </Filter>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-ink">Show only</legend>
          {[
            ["available", "Available now", filters.available],
            ["verified", "Verified identity", filters.verified],
            ["reviewed", "Has customer reviews", filters.hasReviews],
          ].map(([name, label, on]) => (
            <label key={name as string} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={name as string} value="1" defaultChecked={on as boolean} className="h-4 w-4 accent-brand" />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="flex gap-2">
          <button className={buttonClass("primary", "md", "flex-1")}>Apply filters</button>
          <Link href={basePath} className={buttonClass("outline", "md")}>Reset</Link>
        </div>
      </form>

      <div className="min-w-0">
        <AdCarouselSlot slot="SERVICES" className="mb-6" />

        {/* Workers near the customer (browser location, with permission). */}
        <div className="mb-4">
          <NearMe active={!!filters.near} radiusKm={filters.radiusKm ?? 10} />
        </div>

        {/* One-tap filters */}
        <div className="mb-4 flex flex-wrap gap-2">
          {quick.map(({ label, icon: Icon, on, toggle }) => (
            <Link
              key={label}
              href={toggle}
              aria-pressed={on}
              className={cx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors", on ? "border-teal bg-teal text-white" : "border-line bg-card text-ink hover:border-teal/60")}
            >
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            </Link>
          ))}
        </div>

        {/* Sort */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            <strong className="text-ink">{result.total}</strong> {result.total === 1 ? "worker" : "workers"} found
          </p>
          <nav aria-label="Sort workers" className="flex gap-1 overflow-x-auto rounded-xl bg-canvas p-1 ring-1 ring-line">
            {WORKER_SORTS.filter((s) => s !== "near" || filters.near).map((s) => (
              <Link
                key={s}
                href={href({ sort: s === "best" ? undefined : s })}
                aria-current={filters.sort === s ? "true" : undefined}
                className={cx("shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors", filters.sort === s ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink")}
              >
                {SORT_LABELS[s]}
              </Link>
            ))}
          </nav>
        </div>

        {active.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {active.map((a) => (
              <Link key={a.label} href={a.remove} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand hover:bg-brand-100">
                {a.label} <X className="h-3.5 w-3.5" aria-label="Remove filter" />
              </Link>
            ))}
            <Link href={basePath} className="text-xs font-semibold text-muted hover:text-ink">Clear all</Link>
          </div>
        )}

        {result.workers.length === 0 ? (
          <EmptyState icon={<Users className="h-8 w-8" />} title="No workers match your search" description="Try a different area or remove some filters." />
        ) : (
          <>
            {picks.length > 0 && (
              <section aria-labelledby="top-picks" className="mb-8 rounded-3xl bg-gradient-to-br from-gold-50 via-card to-teal-50 p-4 ring-1 ring-gold/30 sm:p-5">
                <h2 id="top-picks" className="flex items-center gap-2 font-display text-lg font-bold text-ink">
                  <Sparkles className="h-5 w-5 text-gold-600" aria-hidden="true" /> Top picks for you
                </h2>
                <p className="mb-5 text-sm text-muted">Chosen by customer ratings, reviews, completed jobs and verification.</p>
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {picks.map((w, i) => (
                    <div key={w.id} style={{ animationDelay: `${i * 90}ms` }} className="animate-fade-up pt-2">
                      <WorkerCard worker={w} pick={i + 1} distanceKm={w.distanceKm} />
                    </div>
                  ))}
                </div>
              </section>
            )}
            {rest.length > 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                {rest.map((w) => <WorkerCard key={w.id} worker={w} distanceKm={w.distanceKm} />)}
              </div>
            )}
          </>
        )}
        <Pagination page={result.page} pages={result.pages} hrefFor={(p) => `${basePath}${buildQuery(sp, { page: p })}`} />
      </div>
    </div>
  );
}

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">{label}</span>
      {children}
    </label>
  );
}
