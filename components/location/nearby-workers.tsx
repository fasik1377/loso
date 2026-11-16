"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, MapPin, Navigation, Star } from "lucide-react";
import { formatDistance } from "@/lib/domain/geo";
import { cx } from "@/components/ui/primitives";
import { getPosition, locationAlreadyAllowed, rememberNearMe, roundCoord } from "./geolocation";

interface NearbyWorker {
  id: string;
  name: string;
  headline: string;
  avatar: string | null;
  rating: number | null;
  reviews: number;
  available: boolean;
  distanceKm: number;
}

/**
 * Homepage "Workers near you": appears by itself when the visitor already allowed location,
 * otherwise offers a one-tap button (the browser asks for permission).
 */
export function NearbyWorkers() {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [workers, setWorkers] = useState<NearbyWorker[]>([]);
  const [where, setWhere] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setState("loading");
    setError(null);
    try {
      const p = await getPosition();
      rememberNearMe(true);
      const at = { lat: roundCoord(p.lat), lng: roundCoord(p.lng) };
      setWhere(at);
      const res = await fetch(`/api/workers/nearby?lat=${at.lat}&lng=${at.lng}`, { cache: "no-store" });
      const data = (await res.json()) as { workers?: NearbyWorker[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not load nearby workers.");
      setWorkers(data.workers ?? []);
      setState("done");
    } catch (e) {
      setError((e as Error).message);
      setState("error");
    }
  };

  useEffect(() => {
    void locationAlreadyAllowed().then((ok) => ok && void load());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on load
  }, []);

  return (
    <section aria-labelledby="nearby-title" className="relative overflow-hidden rounded-3xl border border-teal/30 bg-gradient-to-br from-teal-50 via-card to-card p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-700">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-teal" />
            </span>
            Near you
          </p>
          <h2 id="nearby-title" className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">Skilled workers close to you</h2>
          <p className="mt-1 text-sm text-muted">Using your current location — no need to type an address.</p>
        </div>
        {state === "done" && where && (
          <Link href={`/services?lat=${where.lat}&lng=${where.lng}&sort=near&radius=10`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
            See all near me <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>

      {state === "idle" || state === "error" ? (
        <div className="mt-5">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-2xl bg-teal px-5 py-3 text-sm font-semibold text-white shadow-md shadow-teal/20 transition-transform hover:-translate-y-0.5">
            <MapPin className="h-4 w-4" aria-hidden="true" /> Show workers near me
          </button>
          {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
        </div>
      ) : state === "loading" ? (
        <p className="mt-5 inline-flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Finding workers near you…
        </p>
      ) : workers.length === 0 ? (
        <p className="mt-5 text-sm text-muted">
          No workers are sharing a location within 15 km yet. <Link href="/services" className="font-semibold text-brand hover:underline">Browse all workers</Link>
        </p>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workers.map((w, i) => (
            <li key={w.id} style={{ animationDelay: `${i * 70}ms` }} className="animate-fade-up">
              <Link href={`/workers/${w.id}`} className="group flex items-center gap-3 rounded-2xl border border-line bg-card p-3 transition-all hover:-translate-y-0.5 hover:shadow-md">
                <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-50 text-sm font-bold text-brand">
                  {w.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element -- authorized file route
                    <img src={w.avatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    w.name.split(" ").map((p) => p[0]).slice(0, 2).join("")
                  )}
                  <span className={cx("absolute bottom-0 right-0 h-3 w-3 rounded-full ring-2 ring-card", w.available ? "bg-teal" : "bg-gold")} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink group-hover:text-brand">{w.name}</span>
                  <span className="block truncate text-xs text-muted">{w.headline}</span>
                  <span className="mt-1 flex items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal px-2 py-0.5 font-semibold text-white">
                      <Navigation className="h-3 w-3" aria-hidden="true" /> {formatDistance(w.distanceKm)}
                    </span>
                    {w.reviews > 0 && w.rating != null && (
                      <span className="inline-flex items-center gap-0.5 text-ink">
                        <Star className="h-3 w-3 fill-gold text-gold" aria-hidden="true" /> {w.rating.toFixed(1)}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
