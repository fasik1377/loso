"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, LocateFixed, MapPin, X } from "lucide-react";
import { cx } from "@/components/ui/primitives";
import { getPosition, locationAlreadyAllowed, rememberNearMe, roundCoord, wantsNearMe } from "./geolocation";

const RADII = [2, 5, 10, 25];

/**
 * "Workers near me" for customers: asks for location once (browser prompt), then sorts the
 * search by distance. If the visitor allowed location before and likes near-me results, it is
 * applied automatically on later visits, with no typing and no new prompt.
 */
export function NearMe({ active, radiusKm }: { active: boolean; radiusKm: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const locate = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await getPosition();
      rememberNearMe(true);
      go({ lat: String(roundCoord(p.lat)), lng: String(roundCoord(p.lng)), sort: "near", radius: params.get("radius") ?? "10" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Auto-apply on later visits when location is already allowed (no prompt is shown).
  useEffect(() => {
    if (active || params.get("nolocate") === "1" || !wantsNearMe()) return;
    let cancelled = false;
    void locationAlreadyAllowed().then((ok) => {
      if (ok && !cancelled) void locate();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on arrival
  }, []);

  if (active) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-teal/40 bg-teal-50 px-3 py-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold text-teal-700">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-teal" />
          </span>
          Showing workers near you
        </span>
        <span className="text-muted">within</span>
        <div className="flex gap-1" role="group" aria-label="Distance">
          {RADII.map((r) => (
            <button key={r} type="button" aria-pressed={radiusKm === r} onClick={() => go({ radius: String(r) })} className={cx("rounded-full px-2.5 py-0.5 text-xs font-semibold", radiusKm === r ? "bg-teal text-white" : "bg-card text-ink ring-1 ring-line hover:bg-canvas")}>
              {r} km
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void locate()} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline" aria-label="Update my location">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />} Update
        </button>
        <button
          type="button"
          onClick={() => {
            rememberNearMe(false);
            go({ lat: null, lng: null, radius: null, sort: null, nolocate: "1" });
          }}
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Turn off
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void locate()}
        disabled={busy}
        className="group inline-flex items-center gap-2 rounded-2xl bg-teal px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-teal/20 transition-transform hover:-translate-y-0.5 disabled:opacity-70"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MapPin className="h-4 w-4 transition-transform group-hover:scale-110" aria-hidden="true" />}
        {busy ? "Finding your location…" : "Show workers near me"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      {!error && <p className="mt-1.5 text-xs text-muted">Your browser will ask to allow location. It is only used to sort workers by distance and is never saved.</p>}
    </div>
  );
}
