import { NextResponse, type NextRequest } from "next/server";
import { nearbyWorkers } from "@/lib/services/location";
import { workerTitle } from "@/lib/domain/worker-title";
import { fileUrl } from "@/lib/services/files";
import { parsePoint } from "@/lib/domain/geo";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { AppError } from "@/lib/errors";

/**
 * Nearest public workers to the visitor's location (sent by their browser, with permission).
 * Returns only public profile data and a rounded distance; the coordinates are not stored.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const point = parsePoint(sp.get("lat"), sp.get("lng"));
  if (!point) return NextResponse.json({ error: "A location in Ethiopia is required." }, { status: 400 });
  try {
    await rateLimit(`nearby:${await clientIp()}`, 60, 60 * 60);
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: 429 });
    throw e;
  }
  const radius = Math.min(50, Math.max(1, Number(sp.get("radius")) || 15));
  const workers = await nearbyWorkers(point, radius, 6);
  return NextResponse.json(
    {
      workers: workers.map((w) => ({
        id: w.user.id,
        name: w.user.fullName,
        headline: workerTitle({ headline: w.headline, services: w.services, bio: w.user.profile?.bio, portfolio: w.portfolio }, "Skilled worker"),
        avatar: fileUrl(w.user.profile?.avatarFileId),
        rating: w.ratingAverage,
        reviews: w.ratingCount,
        available: w.availability === "AVAILABLE",
        distanceKm: Math.round(w.distanceKm * 10) / 10,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
