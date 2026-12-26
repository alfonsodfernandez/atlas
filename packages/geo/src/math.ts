import type { LatLng } from './types';

const EARTH_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;

export type Ring = Float64Array;
export interface DecodedPolygon {
  rings: Ring[];
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
}

export interface PolygonBounds {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function normalizeLng(lng: number): number {
  let out = lng;
  while (out > 180) out -= 360;
  while (out < -180) out += 360;
  return out;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function decodeDeltaRing(encoded: number[], scale: number): Ring {
  const coords = new Float64Array(encoded.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i < encoded.length; i += 2) {
    const dx = encoded[i] ?? 0;
    const dy = encoded[i + 1] ?? 0;
    if (i === 0) {
      x = dx;
      y = dy;
    } else {
      x += dx;
      y += dy;
    }
    coords[i] = x / scale;
    coords[i + 1] = y / scale;
  }
  return coords;
}

export function decodeDeltaPolygons(
  rawPolygons: number[][][],
  scale: number,
): { polygons: DecodedPolygon[]; bounds: PolygonBounds } {
  const polygons: DecodedPolygon[] = [];
  let entityMinLng = Infinity;
  let entityMaxLng = -Infinity;
  let entityMinLat = Infinity;
  let entityMaxLat = -Infinity;

  for (const rawPoly of rawPolygons) {
    const rings: Ring[] = [];
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (let r = 0; r < rawPoly.length; r += 1) {
      const encoded = rawPoly[r];
      if (!encoded || encoded.length < 6) continue;
      const ring = decodeDeltaRing(encoded, scale);
      rings.push(ring);
      if (r === 0) {
        for (let i = 0; i < ring.length; i += 2) {
          const lng = ring[i]!;
          const lat = ring[i + 1]!;
          if (lng < minLng) minLng = lng;
          if (lng > maxLng) maxLng = lng;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }
    if (rings.length === 0) continue;
    polygons.push({ rings, minLng, maxLng, minLat, maxLat });
    if (minLng < entityMinLng) entityMinLng = minLng;
    if (maxLng > entityMaxLng) entityMaxLng = maxLng;
    if (minLat < entityMinLat) entityMinLat = minLat;
    if (maxLat > entityMaxLat) entityMaxLat = maxLat;
  }

  return {
    polygons,
    bounds: {
      minLng: entityMinLng,
      maxLng: entityMaxLng,
      minLat: entityMinLat,
      maxLat: entityMaxLat,
    },
  };
}

export function pointInBounds(
  lng: number,
  lat: number,
  bounds: PolygonBounds,
  padDeg = 0,
): boolean {
  return (
    lat >= bounds.minLat - padDeg &&
    lat <= bounds.maxLat + padDeg &&
    lng >= bounds.minLng - padDeg &&
    lng <= bounds.maxLng + padDeg
  );
}

/** Ray-casting test on a flat [lng, lat, ...] ring. */
export function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  const len = ring.length;
  for (let i = 0, j = len - 2; i < len; j = i, i += 2) {
    const xi = ring[i]!;
    const yi = ring[i + 1]!;
    const xj = ring[j]!;
    const yj = ring[j + 1]!;
    if (yi > lat !== yj > lat) {
      const intersectX = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (lng < intersectX) inside = !inside;
    }
  }
  return inside;
}

export function pointInDecodedPolygon(
  lng: number,
  lat: number,
  poly: DecodedPolygon,
): boolean {
  if (!pointInBounds(lng, lat, poly)) return false;
  const outer = poly.rings[0];
  if (!outer || !pointInRing(lng, lat, outer)) return false;
  for (let i = 1; i < poly.rings.length; i += 1) {
    if (pointInRing(lng, lat, poly.rings[i]!)) return false;
  }
  return true;
}

/** Ray-casting test for exclusion polygons given as LatLng vertices. */
export function pointInPolygon2D(
  point: LatLng,
  polygon: readonly LatLng[],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const pi = polygon[i]!;
    const pj = polygon[j]!;
    if (pi.lat > point.lat !== pj.lat > point.lat) {
      const intersectLng =
        ((pj.lng - pi.lng) * (point.lat - pi.lat)) / (pj.lat - pi.lat) + pi.lng;
      if (point.lng < intersectLng) inside = !inside;
    }
  }
  return inside;
}

function pointToSegmentDistanceKm(
  lat: number,
  lng: number,
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const cosLat = Math.cos(lat * DEG_TO_RAD);
  const kx = 111.32 * cosLat;
  const ky = 110.574;
  const dx = (lng2 - lng1) * kx;
  const dy = (lat2 - lat1) * ky;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return haversineKm({ lat, lng }, { lat: lat1, lng: lng1 });
  }
  const px = (lng - lng1) * kx;
  const py = (lat - lat1) * ky;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  return haversineKm(
    { lat, lng },
    { lat: lat1 + t * (lat2 - lat1), lng: lng1 + t * (lng2 - lng1) },
  );
}

/** Minimum distance in km from a point to any outer edge of a polygon list. */
export function minDistanceToPolygonsKm(
  lat: number,
  lng: number,
  polygons: readonly DecodedPolygon[],
  padDeg: number,
): number {
  let best = Infinity;
  for (const poly of polygons) {
    if (!pointInBounds(lng, lat, poly, padDeg)) continue;
    const outer = poly.rings[0];
    if (!outer) continue;
    for (let i = 0; i < outer.length - 2; i += 2) {
      const dist = pointToSegmentDistanceKm(
        lat,
        lng,
        outer[i + 1]!,
        outer[i]!,
        outer[i + 3]!,
        outer[i + 2]!,
      );
      if (dist < best) best = dist;
    }
  }
  return best;
}
