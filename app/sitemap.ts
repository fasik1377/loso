import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { publicJobWhere } from "@/lib/services/jobs";
import { publicWorkerWhere } from "@/lib/services/workers";
import { absoluteUrl } from "@/lib/seo";

/**
 * /sitemap.xml — every public page search engines should know about, built per request so new
 * jobs and workers appear as soon as they are published. Private areas are never listed.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // live data: don't freeze the sitemap at build time
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: absoluteUrl("/"), lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/jobs"), lastModified: now, changeFrequency: "hourly", priority: 0.95 },
    { url: absoluteUrl("/services"), lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: absoluteUrl("/hawassa"), lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: absoluteUrl("/pricing"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl("/how-it-works"), changeFrequency: "monthly", priority: 0.7 },
    { url: absoluteUrl("/register"), changeFrequency: "monthly", priority: 0.7 },
    { url: absoluteUrl("/support"), changeFrequency: "monthly", priority: 0.5 },
    { url: absoluteUrl("/help"), changeFrequency: "monthly", priority: 0.5 },
    { url: absoluteUrl("/about"), changeFrequency: "monthly", priority: 0.5 },
    { url: absoluteUrl("/contact"), changeFrequency: "yearly", priority: 0.4 },
    { url: absoluteUrl("/verify"), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl("/terms"), changeFrequency: "yearly", priority: 0.2 },
    { url: absoluteUrl("/privacy"), changeFrequency: "yearly", priority: 0.2 },
  ];
  try {
    const [jobs, workers, companies, categories] = await Promise.all([
      db.job.findMany({ where: publicJobWhere(now), select: { id: true, updatedAt: true }, orderBy: { publishedAt: "desc" }, take: 5000 }),
      db.workerProfile.findMany({ where: publicWorkerWhere(), select: { userId: true, updatedAt: true }, orderBy: { rankScore: "desc" }, take: 5000 }),
      db.company.findMany({ where: { status: "APPROVED", isDemo: false }, select: { id: true, updatedAt: true }, take: 2000 }),
      db.serviceCategory.findMany({ where: { active: true }, select: { slug: true } }),
    ]);
    return [
      ...pages,
      ...categories.map((c) => ({ url: absoluteUrl(`/services/${c.slug}`), lastModified: now, changeFrequency: "daily" as const, priority: 0.8 })),
      ...jobs.map((j) => ({ url: absoluteUrl(`/jobs/${j.id}`), lastModified: j.updatedAt, changeFrequency: "daily" as const, priority: 0.85 })),
      ...workers.map((w) => ({ url: absoluteUrl(`/workers/${w.userId}`), lastModified: w.updatedAt, changeFrequency: "weekly" as const, priority: 0.6 })),
      ...companies.map((c) => ({ url: absoluteUrl(`/companies/${c.id}`), lastModified: c.updatedAt, changeFrequency: "weekly" as const, priority: 0.5 })),
    ];
  } catch {
    // Database unavailable: still serve the main pages.
    return pages;
  }
}
