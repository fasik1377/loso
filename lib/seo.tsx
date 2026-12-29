import { appUrl } from "@/lib/config";

/**
 * Search engine optimisation: one place for the brand identity, local (Hawassa) signals and the
 * structured data (schema.org JSON-LD) that Google uses for rich results and Google for Jobs.
 */

export const SITE_URL = appUrl;
export const SITE_NAME = "Looso";
/** Spellings people type when looking for us; listed as alternate names in structured data. */
export const SITE_ALT_NAMES = ["Loso", "Luso", "ሎሶ", "Looso Hawassa", "Looso Ethiopia", "Looso Jobs", "looso.et"];
export const SITE_TAGLINE = "Every Skill Has Value.";
export const SITE_DESCRIPTION =
  "Looso (ሎሶ) is Hawassa's jobs and local services marketplace. Find jobs and vacancies in Hawassa, Sidama, and hire verified electricians, plumbers, drivers, cleaners, carpenters and other skilled workers near you.";
export const SITE_KEYWORDS = [
  "Looso",
  "Loso",
  "ሎሶ",
  "jobs in Hawassa",
  "Hawassa jobs",
  "Hawassa vacancy",
  "vacancy in Hawassa",
  "jobs in Sidama",
  "Ethiopia jobs",
  "Hawassa job site",
  "find work Hawassa",
  "hire workers Hawassa",
  "electrician Hawassa",
  "plumber Hawassa",
  "driver jobs Hawassa",
  "daily labor Hawassa",
  "Hawassa jobs today",
  "new vacancy Hawassa",
  "Sidama jobs",
  "Hawassa University jobs",
  "Hawassa Industrial Park jobs",
  "house maid Hawassa",
  "cleaner Hawassa",
  "mechanic Hawassa",
  "carpenter Hawassa",
  "painter Hawassa",
  "skilled workers Ethiopia",
  "Awasa jobs",
  "ሀዋሳ ክፍት የስራ ቦታ",
  "ሀዋሳ ባለሙያ",
  "ሀዋሳ ስራ",
  "ስራ ማስታወቂያ ሀዋሳ",
  "የሀዋሳ ስራ",
];

/** Hawassa city centre (for local search signals). */
export const HAWASSA = { lat: 7.0621, lng: 38.4764, city: "Hawassa", region: "Sidama", country: "ET" } as const;

export const absoluteUrl = (path = "/") => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

const hawassaAddress = {
  "@type": "PostalAddress",
  addressLocality: HAWASSA.city,
  addressRegion: HAWASSA.region,
  addressCountry: HAWASSA.country,
};

/** Renders JSON-LD safely ("<" escaped so content can't close the script tag). */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

const hawassaPlace = { "@type": "City", name: "Hawassa", alternateName: ["Awasa", "Awassa", "ሀዋሳ"], containedInPlace: { "@type": "AdministrativeArea", name: "Sidama Region, Ethiopia" } };

/**
 * Looso as a local business in Hawassa (an employment agency / marketplace): name, logo, address,
 * map position, area served and contact, so it can appear in local results.
 */
export function organizationLd(contact?: { phone?: string; email?: string; sameAs?: string[] }) {
  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "EmploymentAgency"],
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    alternateName: SITE_ALT_NAMES,
    url: SITE_URL,
    logo: absoluteUrl("/images/brand/logo-navy.png"),
    image: absoluteUrl("/opengraph-image.png"),
    slogan: SITE_TAGLINE,
    description: SITE_DESCRIPTION,
    address: hawassaAddress,
    geo: { "@type": "GeoCoordinates", latitude: HAWASSA.lat, longitude: HAWASSA.lng },
    areaServed: hawassaPlace,
    knowsLanguage: ["en", "am", "sid"],
    // Official social profiles: tells search engines these pages and looso.et are the same brand.
    ...(contact?.sameAs?.length ? { sameAs: contact.sameAs } : {}),
    currenciesAccepted: "ETB",
    paymentAccepted: "Cash, Telebirr, CBE Birr, Bank transfer, M-Pesa",
    ...(contact?.phone ? { telephone: contact.phone } : {}),
    ...(contact?.email ? { email: contact.email } : {}),
    ...(contact?.phone || contact?.email
      ? { contactPoint: { "@type": "ContactPoint", contactType: "customer support", areaServed: "ET", availableLanguage: ["English", "Amharic", "Sidamo"], ...(contact.phone ? { telephone: contact.phone } : {}), ...(contact.email ? { email: contact.email } : {}) } }
      : {}),
  };
}

/** FAQPage: questions that are shown on the page. */
export function faqLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

/** A service offered in Hawassa through Looso (one per service category page). */
export function serviceLd(s: { name: string; path: string; description: string; serviceType: string; areas: readonly string[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${s.name} in Hawassa`,
    serviceType: s.serviceType,
    description: s.description,
    url: absoluteUrl(s.path),
    provider: { "@id": `${SITE_URL}/#organization` },
    areaServed: [hawassaPlace, ...s.areas.map((a) => ({ "@type": "Place", name: `${a}, Hawassa` }))],
  };
}

/** A worker's public profile: a local professional in Hawassa, with their rating when they have reviews. */
/** Reviews for structured data: first name only (as on the page), newest first, at most 5. */
export type LdReview = { author: string; rating: number; comment: string | null; date: Date };
function reviewsLd(reviews: LdReview[] | undefined) {
  const list = (reviews ?? []).slice(0, 5);
  return list.length
    ? {
        review: list.map((r) => ({
          "@type": "Review",
          author: { "@type": "Person", name: r.author },
          datePublished: r.date.toISOString().slice(0, 10),
          reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
          ...(r.comment ? { reviewBody: r.comment.slice(0, 500) } : {}),
        })),
      }
    : {};
}

const ratingLd = (rating: number | null, count: number) =>
  rating && count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(rating.toFixed(1)), reviewCount: count, bestRating: 5, worstRating: 1 } } : {};

export function workerLd(w: { id: string; name: string; headline: string | null; description: string; image: string | null; services: string[]; areas: string[]; rating: number | null; ratingCount: number; priceFrom?: string | null; reviews?: LdReview[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": absoluteUrl(`/workers/${w.id}`),
    name: w.headline ? `${w.name}, ${w.headline}` : w.name,
    description: w.description,
    url: absoluteUrl(`/workers/${w.id}`),
    ...(w.image ? { image: w.image } : {}),
    address: hawassaAddress,
    areaServed: w.areas.length ? w.areas.map((a) => ({ "@type": "Place", name: `${a}, Hawassa` })) : hawassaPlace,
    ...(w.services.length ? { knowsAbout: w.services } : {}),
    ...(w.priceFrom ? { priceRange: w.priceFrom } : {}),
    ...ratingLd(w.rating, w.ratingCount),
    ...reviewsLd(w.reviews),
  };
}

/** An employer on Looso: name, logo, place, and the rating job seekers gave it. */
export function companyLd(c: { id: string; name: string; description: string | null; logo: string | null; website: string | null; industry: string | null; place: string | null; rating: number | null; ratingCount: number; reviews?: LdReview[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": absoluteUrl(`/companies/${c.id}`),
    name: c.name,
    url: absoluteUrl(`/companies/${c.id}`),
    ...(c.description ? { description: summarize(c.description, 300) } : {}),
    ...(c.logo ? { logo: c.logo, image: c.logo } : {}),
    ...(c.website ? { sameAs: [c.website] } : {}),
    ...(c.industry ? { knowsAbout: c.industry } : {}),
    address: { ...hawassaAddress, ...(c.place ? { streetAddress: c.place } : {}) },
    ...ratingLd(c.rating, c.ratingCount),
    ...reviewsLd(c.reviews),
  };
}

/** WebSite with a search action, so Google can show a search box for Looso in results. */
export function websiteLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: SITE_ALT_NAMES,
    url: SITE_URL,
    inLanguage: ["en", "am", "sid"],
    publisher: { "@id": `${SITE_URL}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/jobs?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: absoluteUrl(it.path) })),
  };
}

const EMPLOYMENT: Record<string, string> = {
  FULL_TIME: "FULL_TIME",
  PART_TIME: "PART_TIME",
  CONTRACT: "CONTRACTOR",
  TEMPORARY: "TEMPORARY",
  INTERNSHIP: "INTERN",
  VOLUNTEER: "VOLUNTEER",
  DAILY_LABOR: "PER_DIEM",
};

export interface JobForLd {
  id: string;
  title: string;
  description: string;
  responsibilities: string | null;
  qualifications: string | null;
  employmentType: string;
  workplaceType: string;
  publishedAt: Date | null;
  createdAt: Date;
  deadline: Date | null;
  salaryVisible: boolean;
  salaryMinMinor: number | null;
  salaryMaxMinor: number | null;
  currency: string;
  vacancies: number;
  applicationMethod: string;
  company: { name: string; website: string | null; logoFileId: string | null };
  location: { name: string } | null;
}

/** schema.org JobPosting: makes vacancies eligible for Google's job search experience. */
export function jobPostingLd(job: JobForLd) {
  const description = [job.description, job.responsibilities && `Responsibilities:\n${job.responsibilities}`, job.qualifications && `Qualifications:\n${job.qualifications}`]
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n/g, "<br>");
  const posted = job.publishedAt ?? job.createdAt;
  // Google needs an end date; without a deadline we use 60 days after posting.
  const validThrough = job.deadline ?? new Date(posted.getTime() + 60 * 86_400_000);
  const min = job.salaryMinMinor != null ? job.salaryMinMinor / 100 : null;
  const max = job.salaryMaxMinor != null ? job.salaryMaxMinor / 100 : null;
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description,
    identifier: { "@type": "PropertyValue", name: SITE_NAME, value: job.id },
    datePosted: posted.toISOString(),
    validThrough: validThrough.toISOString(),
    employmentType: EMPLOYMENT[job.employmentType] ?? "OTHER",
    totalJobOpenings: job.vacancies,
    directApply: job.applicationMethod === "IN_APP",
    url: absoluteUrl(`/jobs/${job.id}`),
    hiringOrganization: {
      "@type": "Organization",
      name: job.company.name,
      ...(job.company.website ? { sameAs: job.company.website } : {}),
      ...(job.company.logoFileId ? { logo: absoluteUrl(`/api/files/${job.company.logoFileId}`) } : {}),
    },
    ...(job.workplaceType === "REMOTE"
      ? { jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { "@type": "Country", name: "Ethiopia" } }
      : { jobLocation: { "@type": "Place", address: { ...hawassaAddress, ...(job.location ? { streetAddress: job.location.name } : {}) } } }),
    ...(job.salaryVisible && (min != null || max != null)
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: job.currency,
            value: { "@type": "QuantitativeValue", ...(min != null ? { minValue: min } : {}), ...(max != null ? { maxValue: max } : {}), unitText: "MONTH" },
          },
        }
      : {}),
  };
}

/** Short plain-text summary for meta descriptions (max ~160 characters). */
export function summarize(text: string | null | undefined, max = 158): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t;
}
