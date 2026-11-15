import { describe, expect, it } from "vitest";
import { PRIOR_MEAN, rankScore, weightedRating, workerBadges, type RankReview } from "@/lib/domain/ranking";

const now = new Date("2026-11-16T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const reviews = (n: number, rating: number, extra: Partial<RankReview> = {}): RankReview[] =>
  Array.from({ length: n }, () => ({ rating, createdAt: daysAgo(10), hasComment: false, recommend: null, ...extra }));

describe("worker ranking", () => {
  it("starts from a neutral prior when there are no reviews", () => {
    expect(weightedRating([], now)).toBeCloseTo(PRIOR_MEAN);
  });

  it("does not let one 5-star review beat many excellent reviews", () => {
    const one = rankScore({ reviews: reviews(1, 5), completedCount: 1, verified: true, now });
    const many = rankScore({ reviews: reviews(40, 4.8), completedCount: 40, verified: true, now });
    expect(many).toBeGreaterThan(one);
  });

  it("ranks better ratings higher when the evidence is equal", () => {
    const good = rankScore({ reviews: reviews(10, 4.9), completedCount: 10, verified: true, now });
    const poor = rankScore({ reviews: reviews(10, 2.5), completedCount: 10, verified: true, now });
    expect(good).toBeGreaterThan(poor);
  });

  it("weighs recent reviews and written comments more", () => {
    const oldBad = [...reviews(3, 5), { rating: 1, createdAt: daysAgo(900), hasComment: false, recommend: null }];
    const newBad = [...reviews(3, 5), { rating: 1, createdAt: daysAgo(1), hasComment: false, recommend: null }];
    expect(weightedRating(oldBad, now)).toBeGreaterThan(weightedRating(newBad, now));
    const commented = weightedRating(reviews(3, 5, { hasComment: true }), now);
    expect(commented).toBeGreaterThan(weightedRating(reviews(3, 5), now));
  });

  it("rewards verification, completed jobs and 'would hire again'", () => {
    const base = { reviews: reviews(5, 4.6), completedCount: 5, verified: false, now };
    expect(rankScore({ ...base, verified: true })).toBeGreaterThan(rankScore(base));
    expect(rankScore({ ...base, completedCount: 30 })).toBeGreaterThan(rankScore(base));
    expect(rankScore({ ...base, reviews: reviews(5, 4.6, { recommend: true }) })).toBeGreaterThan(rankScore({ ...base, reviews: reviews(5, 4.6, { recommend: false }) }));
  });

  it("stays within 0..100", () => {
    const best = rankScore({ reviews: reviews(200, 5, { hasComment: true, recommend: true }), completedCount: 500, verified: true, now });
    const worst = rankScore({ reviews: reviews(50, 1, { recommend: false }), completedCount: 0, verified: false, now });
    expect(best).toBeLessThanOrEqual(100);
    expect(worst).toBeGreaterThanOrEqual(0);
  });
});

describe("worker badges", () => {
  const joinedLongAgo = daysAgo(400);
  it("needs real evidence for Top rated", () => {
    expect(workerBadges({ ratingAverage: 5, ratingCount: 2, completedCount: 2, recommendCount: 2, joinedAt: joinedLongAgo, now })).not.toContain("TOP_RATED");
    expect(workerBadges({ ratingAverage: 4.7, ratingCount: 3, completedCount: 3, recommendCount: 3, joinedAt: joinedLongAgo, now })).toEqual(["TOP_RATED", "RECOMMENDED"]);
  });
  it("marks promising newcomers as Rising star and busy workers as Most hired", () => {
    expect(workerBadges({ ratingAverage: 5, ratingCount: 1, completedCount: 1, recommendCount: 1, joinedAt: daysAgo(20), now })).toEqual(["RISING_STAR"]);
    expect(workerBadges({ ratingAverage: 4, ratingCount: 12, completedCount: 12, recommendCount: 6, joinedAt: joinedLongAgo, now })).toEqual(["MOST_HIRED"]);
  });
});
