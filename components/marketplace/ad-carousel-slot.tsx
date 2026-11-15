import { activeAdsFor } from "@/lib/services/ads";
import { fileUrl } from "@/lib/services/files";
import { getDictionary } from "@/lib/i18n/server";
import type { AdPlacementSlot } from "@/lib/generated/prisma";
import { formatRange } from "@/lib/money";
import { humanize } from "@/lib/format";
import officeWorker from "@/public/images/office_worker.jpg";
import { AdCarousel, type AdSlide } from "./ad-carousel";

/**
 * Sliding banner of the approved, currently running ads for a placement (managed in
 * Admin → Advertisements). When none are running, `houseAd` shows Looso's own invitation to
 * advertise instead of leaving an empty space; otherwise nothing is rendered.
 */
export async function AdCarouselSlot({ slot, title, houseAd = false, className }: { slot: AdPlacementSlot; title?: string; houseAd?: boolean; className?: string }) {
  const [ads, { t }] = await Promise.all([activeAdsFor(slot, 8), getDictionary()]);

  const slides: AdSlide[] = ads.map((ad) => {
    const job = ad.job;
    return {
      id: ad.id,
      kind: job ? "job" : "general",
      title: ad.title,
      body: ad.body,
      business: job?.company.name ?? ad.businessName,
      image: fileUrl(ad.imageFileId),
      // Clicks go through the tracking route, which redirects to the job or a sanitized link.
      href: job || ad.destinationUrl ? `/api/ads/${ad.id}/click?slot=${slot}` : null,
      external: !job && !!ad.destinationUrl,
      job: job
        ? {
            title: job.title,
            type: humanize(job.employmentType),
            location: job.location?.name ?? null,
            salary: job.salaryVisible ? formatRange(job.salaryMinMinor, job.salaryMaxMinor, job.currency) : null,
          }
        : undefined,
    };
  });

  if (slides.length === 0) {
    if (!houseAd) return null;
    slides.push({ id: null, kind: "house", title: t.ads.houseTitle, body: t.ads.houseText, business: "Looso", image: officeWorker.src, href: "/contact", external: false });
  }

  return (
    <div className={className}>
      <AdCarousel slides={slides} slot={slot} t={t.ads} title={title} />
    </div>
  );
}
