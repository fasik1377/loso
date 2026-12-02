import "server-only";
import type { z } from "zod";
import { db } from "@/lib/db";
import { notFound } from "@/lib/errors";
import type { Prisma } from "@/lib/generated/prisma";
import type { ContactVisibility } from "@/lib/generated/prisma";
import type { SessionUser } from "@/lib/auth/session";
import type { profileSchema, workerProfileSchema, workerServiceSchema } from "@/lib/validation/schemas";
import { boundingBox, distanceKm, type Point } from "@/lib/domain/geo";

/**
 * Public worker listing: active accounts that offer services and have their National ID on file
 * (required to build a profile). Verified = activated by staff after document review.
 */
export function publicWorkerWhere(): Prisma.WorkerProfileWhereInput {
  return { offersServices: true, user: { status: "ACTIVE", profile: { is: { nationalIdSubmittedAt: { not: null } } } } };
}

/** Fields needed to render a worker card, including whether identity verification was approved. */
export const workerUserSelect = {
  id: true,
  fullName: true,
  isDemo: true,
  createdAt: true,
  profile: { select: { avatarFileId: true, bio: true } },
  verifications: { where: { status: "APPROVED", companyId: null }, select: { id: true }, take: 1 },
} satisfies Prisma.UserSelect;

export const WORKER_SORTS = ["best", "near", "rating", "reviews", "jobs", "price", "newest"] as const;
export type WorkerSort = (typeof WORKER_SORTS)[number];

export interface WorkerSearch {
  q?: string;
  category?: string;
  location?: string;
  minRating?: number;
  available?: boolean;
  verified?: boolean;
  hasReviews?: boolean;
  maxPrice?: number;
  sort?: WorkerSort;
  page?: number;
  /** The customer's current location (from their browser, with permission). */
  near?: Point;
  /** Only workers within this distance (km); requires `near`. */
  radiusKm?: number;
}

/**
 * "Best match" uses the ranking score (lib/domain/ranking.ts): proven quality and experience
 * first. The other sorts let customers choose what matters most to them.
 */
const ORDER: Record<WorkerSort, Prisma.WorkerProfileOrderByWithRelationInput[]> = {
  best: [{ rankScore: "desc" }, { completedCount: "desc" }, { updatedAt: "desc" }],
  rating: [{ ratingAverage: "desc" }, { ratingCount: "desc" }, { rankScore: "desc" }],
  reviews: [{ ratingCount: "desc" }, { ratingAverage: "desc" }],
  jobs: [{ completedCount: "desc" }, { rankScore: "desc" }],
  price: [{ priceMinMinor: "asc" }, { rankScore: "desc" }],
  newest: [{ createdAt: "desc" }],
  near: [{ rankScore: "desc" }], // distance order is applied in code (see below)
};

const LOCATION_FRESH_MS = 30 * 86_400_000;

export async function searchWorkers(s: WorkerSearch, pageSize = 12) {
  const and: Prisma.WorkerProfileWhereInput[] = [publicWorkerWhere()];
  if (s.q) {
    and.push({
      OR: [
        { user: { fullName: { contains: s.q, mode: "insensitive" } } },
        { headline: { contains: s.q, mode: "insensitive" } },
        { services: { some: { active: true, title: { contains: s.q, mode: "insensitive" } } } },
        { skills: { some: { skill: { name: { contains: s.q, mode: "insensitive" } } } } },
      ],
    });
  }
  if (s.category) and.push({ services: { some: { active: true, category: { slug: s.category, active: true } } } });
  if (s.location) and.push({ areas: { some: { OR: [{ location: { slug: s.location } }, { location: { parent: { slug: s.location } } }] } } });
  if (s.minRating) and.push({ ratingAverage: { gte: s.minRating } });
  if (s.available) and.push({ availability: "AVAILABLE" });
  if (s.verified) and.push({ user: { verifications: { some: { status: "APPROVED", companyId: null } } } });
  if (s.hasReviews) and.push({ ratingCount: { gt: 0 } });
  if (s.maxPrice) and.push({ OR: [{ priceMinMinor: null }, { priceMinMinor: { lte: s.maxPrice } }] });
  const page = Math.max(1, s.page ?? 1);
  const include = {
    user: { select: workerUserSelect },
    services: { where: { active: true }, include: { category: true }, take: 3 },
    areas: { include: { location: true }, take: 3 },
    portfolio: { select: { title: true }, orderBy: { createdAt: "desc" }, take: 4 },
  } satisfies Prisma.WorkerProfileInclude;
  const distanceTo = (w: { latitude: number | null; longitude: number | null; shareLocation: boolean | null }) =>
    s.near && w.shareLocation && w.latitude != null && w.longitude != null ? distanceKm(s.near, { lat: w.latitude, lng: w.longitude }) : null;

  // Nearby search: workers sharing a fresh location within the radius, closest first.
  if (s.near && (s.sort === "near" || s.radiusKm)) {
    const radius = Math.min(100, Math.max(1, s.radiusKm ?? 10));
    const box = boundingBox(s.near, radius);
    and.push(
      { shareLocation: true },
      { latitude: { gte: box.minLat, lte: box.maxLat } },
      { longitude: { gte: box.minLng, lte: box.maxLng } },
      { locationUpdatedAt: { gte: new Date(Date.now() - LOCATION_FRESH_MS) } },
    );
    const candidates = await db.workerProfile.findMany({ where: { AND: and }, include, orderBy: ORDER[s.sort ?? "best"], take: 500 });
    const inRange = candidates
      .map((w) => ({ ...w, distanceKm: distanceTo(w) }))
      .filter((w) => w.distanceKm != null && w.distanceKm <= radius);
    if (s.sort === "near") inRange.sort((a, b) => a.distanceKm! - b.distanceKm! || (b.rankScore ?? 0) - (a.rankScore ?? 0));
    return {
      total: inRange.length,
      workers: inRange.slice((page - 1) * pageSize, page * pageSize),
      page,
      pages: Math.max(1, Math.ceil(inRange.length / pageSize)),
    };
  }

  const where: Prisma.WorkerProfileWhereInput = { AND: and };
  const [total, found] = await Promise.all([
    db.workerProfile.count({ where }),
    db.workerProfile.findMany({ where, include, orderBy: ORDER[s.sort ?? "best"], skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  // Featured service providers (paid, 100 ETB / 7 days) lead the first page of the default order.
  let list = found;
  if (page === 1 && (s.sort ?? "best") === "best") {
    const featured = await db.workerProfile.findMany({ where: { AND: [...and, { featuredUntil: { gt: new Date() } }] }, include, orderBy: { featuredUntil: "desc" }, take: 3 });
    const ids = new Set(featured.map((f) => f.id));
    list = [...featured, ...found.filter((w) => !ids.has(w.id))].slice(0, Math.max(pageSize, featured.length));
  }
  const workers = list.map((w) => ({ ...w, distanceKm: distanceTo(w) }));
  return { total, workers, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

/**
 * Phone numbers are not public by default. The owner chooses who can see them:
 * HIDDEN (in-app messages only), CONNECTIONS (people with an accepted request/active application),
 * REGISTERED_USERS (any active signed-in user), or PUBLIC (anyone, so customers can call
 * without an account — what most workers want).
 */
export async function canSeeContact(viewer: SessionUser | null, ownerId: string, visibility: ContactVisibility): Promise<boolean> {
  // PUBLIC: the owner wants calls from anyone, including visitors without an account.
  if (visibility === "PUBLIC") return true;
  if (!viewer || viewer.status !== "ACTIVE") return false;
  if (viewer.id === ownerId) return true;
  if (visibility === "HIDDEN") return false;
  if (visibility === "REGISTERED_USERS") return true;
  const [requests, applications] = await Promise.all([
    db.serviceRequest.count({
      where: {
        status: { in: ["ACCEPTED", "IN_PROGRESS", "COMPLETED"] },
        OR: [
          { customerId: viewer.id, workerId: ownerId },
          { customerId: ownerId, workerId: viewer.id },
        ],
      },
    }),
    db.jobApplication.count({
      where: {
        status: { in: ["SHORTLISTED", "INTERVIEW", "OFFERED", "HIRED"] },
        OR: [
          { applicantId: ownerId, job: { postedById: viewer.id } },
          { applicantId: viewer.id, job: { postedById: ownerId } },
        ],
      },
    }),
  ]);
  return requests + applications > 0;
}

export async function getPublicWorker(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      profile: { include: { location: true } },
      workerProfile: {
        include: {
          skills: { include: { skill: true } },
          services: { where: { active: true }, include: { category: true } },
          areas: { include: { location: true } },
          portfolio: { orderBy: { createdAt: "desc" } },
        },
      },
      reviewsReceived: {
        where: { status: "VISIBLE" },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { author: { select: { fullName: true } }, serviceRequest: { select: { category: { select: { name: true } } } } },
      },
    },
  });
  if (!user || user.status !== "ACTIVE" || !user.workerProfile) throw notFound("Worker not found.");
  return user;
}

export async function updateProfile(userId: string, d: z.output<typeof profileSchema>, avatarFileId?: string) {
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { fullName: d.fullName, email: d.email ?? null } }),
    db.userProfile.upsert({
      where: { userId },
      create: { userId, bio: d.bio, locationId: d.locationId ?? null, languages: d.languages, phoneVisibility: d.phoneVisibility, ...(avatarFileId ? { avatarFileId } : {}) },
      update: { bio: d.bio ?? null, locationId: d.locationId ?? null, languages: d.languages, phoneVisibility: d.phoneVisibility, ...(avatarFileId ? { avatarFileId } : {}) },
    }),
  ]);
}

export async function updateWorkerProfile(userId: string, d: z.output<typeof workerProfileSchema>) {
  const wp = await db.workerProfile.findUnique({ where: { userId } });
  if (!wp) throw notFound("Worker profile not found.");
  // Only accept ids that exist and are active (ignore anything else a client might post).
  const [skills, areas] = await Promise.all([
    db.skill.findMany({ where: { id: { in: d.skillIds }, active: true }, select: { id: true } }),
    db.location.findMany({ where: { id: { in: d.areaIds }, active: true }, select: { id: true } }),
  ]);
  await db.$transaction([
    db.workerProfile.update({
      where: { id: wp.id },
      data: {
        headline: d.headline ?? null,
        seeksJobs: d.seeksJobs,
        offersServices: d.offersServices,
        yearsExperience: d.yearsExperience ?? null,
        experienceSummary: d.experienceSummary ?? null,
        qualifications: d.qualifications ?? null,
        availability: d.availability,
        availabilityNote: d.availabilityNote ?? null,
        pricingMethod: d.pricingMethod,
        priceMinMinor: d.priceMin ?? null,
        priceMaxMinor: d.priceMax ?? null,
      },
    }),
    db.workerSkill.deleteMany({ where: { workerId: wp.id } }),
    // MongoDB rejects an empty insert ("No documents provided to insert_many"): only insert when there is something.
    ...(skills.length ? [db.workerSkill.createMany({ data: skills.map((s) => ({ workerId: wp.id, skillId: s.id })) })] : []),
    db.serviceArea.deleteMany({ where: { workerId: wp.id } }),
    ...(areas.length ? [db.serviceArea.createMany({ data: areas.map((a) => ({ workerId: wp.id, locationId: a.id })) })] : []),
  ]);
}

export async function upsertWorkerService(userId: string, d: z.output<typeof workerServiceSchema>) {
  const wp = await db.workerProfile.findUnique({ where: { userId } });
  if (!wp) throw notFound("Worker profile not found.");
  const category = await db.serviceCategory.findFirst({ where: { id: d.categoryId, active: true } });
  if (!category) throw notFound("Category not found.");
  const fields = {
    title: d.title,
    description: d.description ?? null,
    pricingMethod: d.pricingMethod,
    priceMinMinor: d.priceMin ?? null,
    priceMaxMinor: d.priceMax ?? null,
    active: true,
  };
  await db.workerService.upsert({
    where: { workerId_categoryId: { workerId: wp.id, categoryId: d.categoryId } },
    create: { workerId: wp.id, categoryId: d.categoryId, ...fields },
    update: fields,
  });
  if (!wp.offersServices) await db.workerProfile.update({ where: { id: wp.id }, data: { offersServices: true } });
}

export async function removeWorkerService(userId: string, serviceId: string) {
  const res = await db.workerService.deleteMany({ where: { id: serviceId, worker: { userId } } });
  if (res.count === 0) throw notFound();
}
