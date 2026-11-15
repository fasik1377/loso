/**
 * Worker ranking: how the best workers "pop up" on Looso.
 *
 * A plain average lets one 5-star review beat fifty 4.8-star reviews, so the score combines:
 *  - a Bayesian (shrunk) rating: few reviews are pulled towards a neutral prior until enough
 *    evidence exists; recent reviews and reviews with a written comment weigh a little more;
 *  - how many reviews and completed jobs the worker has (diminishing returns);
 *  - how often customers say they would hire the worker again;
 *  - whether the worker's identity was verified by an administrator.
 * Only real data counts: visible reviews of completed service requests and confirmed completions.
 */

export interface RankReview {
  rating: number; // 1..5
  createdAt: Date;
  hasComment: boolean;
  recommend: boolean | null;
}

export interface RankInput {
  reviews: RankReview[];
  completedCount: number;
  verified: boolean;
  now?: Date;
}

export const PRIOR_MEAN = 3.8; // what we assume before there is evidence
export const PRIOR_WEIGHT = 4; // ≈ how many reviews the prior is "worth"
const HALF_LIFE_DAYS = 365; // a year-old review counts half
const COMMENT_BONUS = 1.25; // a review with a real written comment counts a bit more
const DAY = 86_400_000;

/** Shrunk, time- and comment-weighted rating (1..5). */
export function weightedRating(reviews: RankReview[], now = new Date()): number {
  let sum = 0;
  let weight = 0;
  for (const r of reviews) {
    const ageDays = Math.max(0, (now.getTime() - r.createdAt.getTime()) / DAY);
    const w = Math.pow(0.5, ageDays / HALF_LIFE_DAYS) * (r.hasComment ? COMMENT_BONUS : 1);
    sum += w * r.rating;
    weight += w;
  }
  return (PRIOR_WEIGHT * PRIOR_MEAN + sum) / (PRIOR_WEIGHT + weight);
}

/** Diminishing returns: 0 → 0, `full` → 1 (log scale), capped at 1. */
function saturate(n: number, full: number): number {
  return Math.min(1, Math.log10(1 + Math.max(0, n)) / Math.log10(1 + full));
}

/** Ranking score from 0 to 100 (higher = shown first). */
export function rankScore(input: RankInput): number {
  const now = input.now ?? new Date();
  const rating = weightedRating(input.reviews, now); // 1..5
  const answered = input.reviews.filter((r) => r.recommend !== null);
  const recommendRate = answered.length ? answered.filter((r) => r.recommend).length / answered.length : 0.5;
  const score =
    ((rating - 1) / 4) * 60 + // quality of the work, as rated by customers
    saturate(input.reviews.length, 20) * 12 + // amount of evidence
    saturate(input.completedCount, 50) * 13 + // experience on Looso
    recommendRate * 10 + // would hire again
    (input.verified ? 5 : 0); // identity checked by an administrator
  return Math.round(score * 10) / 10;
}

export type WorkerBadge = "TOP_RATED" | "RISING_STAR" | "MOST_HIRED" | "RECOMMENDED";

export interface BadgeInput {
  ratingAverage: number | null;
  ratingCount: number;
  completedCount: number;
  recommendCount: number | null;
  joinedAt: Date;
  now?: Date;
}

/** Earned badges, most important first. Thresholds need real evidence, so new accounts can't game them. */
export function workerBadges(w: BadgeInput): WorkerBadge[] {
  const now = w.now ?? new Date();
  const avg = w.ratingAverage ?? 0;
  const out: WorkerBadge[] = [];
  const topRated = w.ratingCount >= 3 && avg >= 4.5;
  if (topRated) out.push("TOP_RATED");
  if (!topRated && w.ratingCount >= 1 && avg >= 4.5 && now.getTime() - w.joinedAt.getTime() < 90 * DAY) out.push("RISING_STAR");
  if (w.completedCount >= 10) out.push("MOST_HIRED");
  if (w.ratingCount >= 3 && (w.recommendCount ?? 0) / w.ratingCount >= 0.9) out.push("RECOMMENDED");
  return out;
}

export const BADGE_LABELS: Record<WorkerBadge, string> = {
  TOP_RATED: "Top rated",
  RISING_STAR: "Rising star",
  MOST_HIRED: "Most hired",
  RECOMMENDED: "Highly recommended",
};
