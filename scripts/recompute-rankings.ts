/**
 * Recomputes every worker's rating aggregates and ranking score from real data
 * (visible reviews, confirmed completions, approved identity verification).
 * Safe to run any time, e.g. after changing the formula in lib/domain/ranking.ts.
 *
 *   npm run rank:recompute
 */
import "dotenv/config";
import { PrismaClient } from "../lib/generated/prisma";
import { rankScore } from "../lib/domain/ranking";
import { averageRating } from "../lib/domain/review";

const db = new PrismaClient();

async function main() {
  const workers = await db.workerProfile.findMany({ select: { id: true, userId: true, completedCount: true } });
  for (const w of workers) {
    const [reviews, verified] = await Promise.all([
      db.review.findMany({ where: { subjectId: w.userId, status: "VISIBLE" }, select: { rating: true, comment: true, recommend: true, createdAt: true } }),
      db.verificationSubmission.count({ where: { userId: w.userId, status: "APPROVED", companyId: null } }),
    ]);
    await db.workerProfile.update({
      where: { id: w.id },
      data: {
        ratingAverage: averageRating(reviews.map((r) => r.rating)),
        ratingCount: reviews.length,
        recommendCount: reviews.filter((r) => r.recommend === true).length,
        rankScore: rankScore({
          reviews: reviews.map((r) => ({ rating: r.rating, createdAt: r.createdAt, hasComment: (r.comment?.trim().length ?? 0) >= 20, recommend: r.recommend ?? null })),
          completedCount: w.completedCount,
          verified: verified > 0,
        }),
      },
    });
  }
  console.log(`✓ Recomputed ${workers.length} worker ranking(s)`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
