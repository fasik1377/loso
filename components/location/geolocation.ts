"use client";

/** Browser location helpers. The browser always asks the user first; nothing runs without "Allow". */

export interface BrowserPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

const REMEMBER_KEY = "looso-near-me";

export function getPosition(options: PositionOptions = {}): Promise<BrowserPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Your browser can't share location."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Location is blocked. Allow location for this site in your browser settings, then try again."
              : e.code === e.TIMEOUT
                ? "Finding your location took too long. Please try again."
                : "We couldn't find your location. Check that location (GPS) is turned on.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000, ...options },
    );
  });
}

/** True when the user already allowed location for this site (so we can use it without asking again). */
export async function locationAlreadyAllowed(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    return status?.state === "granted";
  } catch {
    return false;
  }
}

/** Remembers that the visitor likes "near me" results (per device, nothing sent anywhere). */
export function rememberNearMe(on: boolean) {
  try {
    if (on) localStorage.setItem(REMEMBER_KEY, "1");
    else localStorage.removeItem(REMEMBER_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function wantsNearMe(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) === "1";
  } catch {
    return false;
  }
}

/** ~100 m precision for URLs (enough for "near me", without putting an exact spot in links). */
export const roundCoord = (n: number) => Math.round(n * 1000) / 1000;
