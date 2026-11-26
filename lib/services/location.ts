import "server-only";
import { db } from "@/lib/db";
import { AppError, forbidden } from "@/lib/errors";
import type { Prisma } from "@/lib/generated/prisma";
import type { SessionUser } from "@/lib/auth/session";
import { boundingBox, distanceKm, isInEthiopia, type Point } from "@/lib/domain/geo";
import { publicWorkerWhere, workerUserSelect } from "./workers";

/** A shared location older than this no longer counts as "nearby". */
export const LOCATION_FRESH_DAYS = 30;

/** The worker shares (or refreshes) their live location from the browser. */
export async function updateWorkerLocation(user: SessionUser, p: Point & { accuracy?: number | null }) {
  if (!user.roles.includes("WORKER")) throw forbidden("Only workers share their location.");
  if (!isInEthiopia(p)) throw new AppError("That location is outside Ethiopia. Please try again with location turned on.");
  await db.workerProfile.update({
    where: { userId: user.id },
    data: { shareLocation: true, latitude: p.lat, longitude: p.lng, locationAccuracyM: p.accuracy ?? null, locationUpdatedAt: new Date() },
  });
}

/** Stops sharing and erases the stored coordinates. */
export async function stopSharingLocation(user: SessionUser) {
  await db.workerProfile.update({ where: { userId: user.id }, data: { shareLocation: false, latitude: null, longitude: null, locationAccuracyM: null, locationUpdatedAt: null } });
}

/** Database pre-filter: public workers sharing a fresh location inside the box around `p`. */
export function nearbyWhere(p: Point, radiusKm: number): Prisma.WorkerProfileWhereInput {
  const box = boundingBox(p, radiusKm);
  return {
    AND: [
      publicWorkerWhere(),
      { shareLocation: true },
      { latitude: { gte: box.minLat, lte: box.maxLat } },
      { longitude: { gte: box.minLng, lte: box.maxLng } },
      { locationUpdatedAt: { gte: new Date(Date.now() - LOCATION_FRESH_DAYS * 86_400_000) } },
    ],
  };
}

/** Nearest public workers to a point, closest first (ties: better ranking first). */
export async function nearbyWorkers(p: Point, radiusKm = 10, take = 6) {
  const candidates = await db.workerProfile.findMany({
    where: nearbyWhere(p, radiusKm),
    include: {
      user: { select: workerUserSelect },
      services: { where: { active: true }, include: { category: true }, take: 3 },
      areas: { include: { location: true }, take: 3 },
      portfolio: { select: { title: true }, orderBy: { createdAt: "desc" }, take: 4 },
    },
    take: 300,
  });
  return candidates
    .map((w) => ({ ...w, distanceKm: distanceKm(p, { lat: w.latitude!, lng: w.longitude! }) }))
    .filter((w) => w.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm || (b.rankScore ?? 0) - (a.rankScore ?? 0))
    .slice(0, take);
}
