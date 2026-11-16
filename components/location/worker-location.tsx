"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, LocateFixed, MapPin, MapPinOff } from "lucide-react";
import { stopSharingLocationAction, updateMyLocationAction } from "@/lib/actions/location";
import { distanceKm } from "@/lib/domain/geo";
import { getPosition } from "./geolocation";

/**
 * Profile card for workers: share the live location once (browser asks permission), see the
 * approximate area customers see, refresh it, or stop sharing.
 */
export function WorkerLocationCard({ sharing, updatedAtLabel, mapUrl }: { sharing: boolean; updatedAtLabel: string | null; mapUrl: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await getPosition();
      const r = await updateMyLocationAction({ lat: p.lat, lng: p.lng, accuracy: p.accuracy });
      if (!r.ok) throw new Error(r.error ?? "Could not save your location.");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {sharing ? (
        <>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 font-semibold text-teal-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Sharing your location
            </span>
            {updatedAtLabel && <span className="text-muted">Updated {updatedAtLabel}. It refreshes automatically while you use Looso.</span>}
          </p>
          {mapUrl && (
            <iframe
              title="Your approximate area on Google Maps"
              src={mapUrl}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-56 w-full rounded-xl border border-line"
            />
          )}
          <p className="text-xs text-muted">Customers only see this approximate area (about 1 km) and how far you are — never your exact spot.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void share()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LocateFixed className="h-4 w-4" aria-hidden="true" />} Update now
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await stopSharingLocationAction();
                  router.refresh();
                })
              }
              className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-60"
            >
              <MapPinOff className="h-4 w-4" aria-hidden="true" /> Stop sharing
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">
            Share your location so customers nearby find you first. Your browser will ask for permission; you don&apos;t need to type an address.
          </p>
          <button type="button" onClick={() => void share()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-teal px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-teal/20 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MapPin className="h-4 w-4" aria-hidden="true" />} {busy ? "Finding your location…" : "Share my location"}
          </button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}

const REFRESH_EVERY_MS = 5 * 60_000; // at most every 5 minutes…
const MIN_MOVE_KM = 0.15; // …and only after moving ~150 m (or every 30 min regardless)
const MAX_SILENCE_MS = 30 * 60_000;

/**
 * Keeps a sharing worker's location fresh while they use Looso (no prompts: it only runs when
 * location was already allowed). Websites can't track in the background once closed.
 */
export function LocationKeeper() {
  const last = useRef<{ lat: number; lng: number; at: number } | null>(null);
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let watchId: number | null = null;
    let cancelled = false;
    const send = (lat: number, lng: number, accuracy: number) => {
      const now = Date.now();
      const prev = last.current;
      const moved = prev ? distanceKm(prev, { lat, lng }) : Infinity;
      if (prev && (now - prev.at < REFRESH_EVERY_MS || moved < MIN_MOVE_KM) && now - prev.at < MAX_SILENCE_MS) return;
      last.current = { lat, lng, at: now };
      void updateMyLocationAction({ lat, lng, accuracy }).catch(() => undefined);
    };
    void (async () => {
      try {
        const state = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
        if (cancelled || state?.state !== "granted") return;
      } catch {
        return;
      }
      watchId = navigator.geolocation.watchPosition((p) => send(p.coords.latitude, p.coords.longitude, p.coords.accuracy), () => undefined, {
        enableHighAccuracy: false,
        maximumAge: 120_000,
        timeout: 30_000,
      });
    })();
    return () => {
      cancelled = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, []);
  return null;
}
