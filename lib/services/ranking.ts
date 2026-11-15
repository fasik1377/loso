import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma";
import { averageRating } from "@/lib/domain/review";
import { rankScore } from "@/lib/domain/ranking";

type Client = Prisma.TransactionClient | typeof db;

/**
 * Recomputes a worker's public numbers from real data only: visible reviews of completed
 * service requests, confirmed completions and an approved identity verification.
 * Called after reviews (new/hidden/restored), completions and verification decisions.
 */
export async function recomputeWorkerStats(client: Client, workerUserId: string): Promise<void> {
  const profile = await client.workerProfile.findUnique({ where: { userId: workerUserId }, select: { id: true, completedCount: true } });
  if (!profile) return;
  const [reviews, verified] = await Promise.all([
    client.review.findMany({ where: { subjectId: workerUserId, status: "VISIBLE" }, select: { rating: true, comment: true, recommend: true, createdAt: true } }),
    client.verificationSubmission.count({ where: { userId: workerUserId, status: "APPROVED", companyId: null } }),
  ]);
  await client.workerProfile.update({
    where: { id: profile.id },
    data: {
      ratingAverage: averageRating(reviews.map((r) => r.rating)),
      ratingCount: reviews.length,
      recommendCount: reviews.filter((r) => r.recommend === true).length,
      rankScore: rankScore({
        reviews: reviews.map((r) => ({ rating: r.rating, createdAt: r.createdAt, hasComment: (r.comment?.trim().length ?? 0) >= 20, recommend: r.recommend ?? null })),
        completedCount: profile.completedCount,
        verified: verified > 0,
      }),
    },
  });
}

/** Recompute every worker (maintenance / after changing the formula). */
export async function recomputeAllWorkerStats(): Promise<number> {
  const all = await db.workerProfile.findMany({ select: { userId: true } });
  for (const w of all) await recomputeWorkerStats(db, w.userId);
  return all.length;
}
