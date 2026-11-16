/** Location helpers (pure). Coordinates are WGS84 degrees, as given by the browser. */

export interface Point {
  lat: number;
  lng: number;
}

const EARTH_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle ("as the crow flies") distance in kilometres. */
export function distanceKm(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A lat/lng box around a point, used to pre-filter in the database before exact distances. */
export function boundingBox(p: Point, radiusKm: number) {
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.max(0.1, Math.cos(rad(p.lat))));
  return { minLat: p.lat - dLat, maxLat: p.lat + dLat, minLng: p.lng - dLng, maxLng: p.lng + dLng };
}

/** Looso serves Ethiopia: reject coordinates outside the country (typos, spoofed or swapped values). */
export function isInEthiopia(p: Point): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= 3 && p.lat <= 15.2 && p.lng >= 32.9 && p.lng <= 48.1;
}

/** Rounds to ~1 km so a worker's public map shows their area, never their exact spot. */
export function approximate(p: Point): Point {
  return { lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 };
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Parses "lat"/"lng" query values; returns null unless both are valid Ethiopian coordinates. */
export function parsePoint(lat: unknown, lng: unknown): Point | null {
  const p = { lat: Number(lat), lng: Number(lng) };
  return typeof lat === "string" && typeof lng === "string" && isInEthiopia(p) ? p : null;
}

/** A shared location counts for 30 days; older ones are not shown as "nearby". */
export const LOCATION_FRESH_DAYS = 30;
export function isFreshLocation(updatedAt: Date | null | undefined, now: Date = new Date()): boolean {
  return !!updatedAt && now.getTime() - updatedAt.getTime() < LOCATION_FRESH_DAYS * 86_400_000;
}

/** Google Maps links (no API key needed). */
export const googleMapsUrl = (p: Point) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
export const googleDirectionsUrl = (p: Point) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
export const googleMapsEmbedUrl = (p: Point, zoom = 14) => `https://maps.google.com/maps?q=${p.lat},${p.lng}&z=${zoom}&output=embed`;
