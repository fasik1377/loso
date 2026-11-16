"use client";

import { useEffect, useState } from "react";
import { Loader2, Navigation } from "lucide-react";
import { distanceKm, formatDistance, type Point } from "@/lib/domain/geo";
import { getPosition, locationAlreadyAllowed, rememberNearMe } from "./geolocation";

/** "About 2.3 km from you" — computed on the device; the visitor's location is not sent anywhere. */
export function DistanceFromYou({ target, name }: { target: Point; name: string }) {
  const [km, setKm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const measure = async () => {
    setBusy(true);
    setError(null);
    try {
      const me = await getPosition();
      rememberNearMe(true);
      setKm(distanceKm(me, target));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    // Already allowed before: show the distance straight away, no prompt.
    void locationAlreadyAllowed().then((ok) => ok && void measure());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on load
  }, []);

  if (km != null) {
    return (
      <p className="inline-flex items-center gap-1.5 rounded-full bg-teal px-3 py-1 text-sm font-semibold text-white">
        <Navigation className="h-4 w-4" aria-hidden="true" /> About {formatDistance(km)} from you
      </p>
    );
  }
  return (
    <div>
      <button type="button" onClick={() => void measure()} disabled={busy} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Navigation className="h-4 w-4" aria-hidden="true" />} How far is {name} from me?
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
