import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";

/**
 * Categories, skills and areas change only when staff edit them (Admin → Categories), but almost
 * every public page reads them. They are cached per server for an hour and cleared immediately by
 * the admin actions through this tag, saving a database round trip on most page views.
 */
export const TAXONOMY_TAG = "taxonomy";

function taxonomyCache() {
  cacheTag(TAXONOMY_TAG);
  cacheLife("hours");
}

export async function serviceCategories() {
  "use cache";
  taxonomyCache();
  return db.serviceCategory.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
}

export async function jobCategories() {
  "use cache";
  taxonomyCache();
  return db.jobCategory.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
}

export async function skills() {
  "use cache";
  taxonomyCache();
  return db.skill.findMany({ where: { active: true }, orderBy: { name: "asc" } });
}

/** Neighborhoods / sub-cities (children of cities), labelled with their parent. */
export async function areaLocations() {
  "use cache";
  taxonomyCache();
  const rows = await db.location.findMany({
    where: { active: true, parentId: { not: null } },
    include: { parent: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  // Group by parent order (MongoDB can't sort by a related document's field).
  rows.sort((a, b) => (a.parent?.sortOrder ?? 0) - (b.parent?.sortOrder ?? 0));
  return rows.map((l) => ({ id: l.id, slug: l.slug, name: l.name, label: l.parent ? `${l.name}, ${l.parent.name}` : l.name }));
}

export const toOptions = <T extends { name: string }>(rows: T[], key: (r: T) => string) =>
  rows.map((r) => ({ value: key(r), label: r.name }));
