import { describe, expect, it } from "vitest";
import { approximate, boundingBox, distanceKm, formatDistance, isInEthiopia, parsePoint } from "@/lib/domain/geo";

const hawassa = { lat: 7.0621, lng: 38.4764 };
const addis = { lat: 9.03, lng: 38.74 };

describe("geo", () => {
  it("measures real distances", () => {
    expect(distanceKm(hawassa, hawassa)).toBe(0);
    expect(distanceKm(hawassa, addis)).toBeGreaterThan(215);
    expect(distanceKm(hawassa, addis)).toBeLessThan(225); // ≈ 220 km as the crow flies
  });
  it("bounding box contains everything within the radius", () => {
    const box = boundingBox(hawassa, 10);
    const east = { lat: hawassa.lat, lng: hawassa.lng + 0.09 }; // ≈ 9.9 km east
    expect(distanceKm(hawassa, east)).toBeLessThan(10);
    expect(east.lng).toBeLessThanOrEqual(box.maxLng);
    expect(box.minLat).toBeLessThan(hawassa.lat);
  });
  it("accepts only Ethiopian coordinates and parses query values", () => {
    expect(isInEthiopia(hawassa)).toBe(true);
    expect(isInEthiopia({ lat: 38.47, lng: 7.06 })).toBe(false); // swapped
    expect(parsePoint("7.06", "38.47")).toEqual({ lat: 7.06, lng: 38.47 });
    expect(parsePoint("abc", "38.47")).toBeNull();
    expect(parsePoint(undefined, undefined)).toBeNull();
  });
  it("keeps public locations approximate and formats distances", () => {
    expect(approximate({ lat: 7.062134, lng: 38.476421 })).toEqual({ lat: 7.06, lng: 38.48 });
    expect(formatDistance(0.04)).toBe("100 m");
    expect(formatDistance(0.43)).toBe("400 m");
    expect(formatDistance(3.26)).toBe("3.3 km");
    expect(formatDistance(42.4)).toBe("42 km");
  });
});
