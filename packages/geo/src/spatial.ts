import { haversineKm } from './math';
import type { LatLng } from './types';

function wrapCellX(x: number): number {
  const mod = x % 360;
  return mod < 0 ? mod + 360 : mod;
}

function clampCellY(y: number): number {
  return Math.max(0, Math.min(179, y));
}

function cellKey(x: number, y: number): number {
  return y * 360 + x;
}

/** Lightweight 1°×1° spatial hash grid with antimeridian wrap-around. */
export class SpatialGrid<T extends LatLng> {
  private readonly cells = new Map<number, T[]>();

  constructor(items: readonly T[]) {
    for (const item of items) {
      const x = wrapCellX(Math.floor(item.lng + 180));
      const y = clampCellY(Math.floor(item.lat + 90));
      const key = cellKey(x, y);
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = [];
        this.cells.set(key, bucket);
      }
      bucket.push(item);
    }
  }

  withinRadius(
    point: LatLng,
    maxKm: number,
  ): Array<{ item: T; distanceKm: number }> {
    const results: Array<{ item: T; distanceKm: number }> = [];
    const latDelta = Math.ceil(maxKm / 110.574) + 1;
    const cosLat = Math.max(0.1, Math.cos((point.lat * Math.PI) / 180));
    const lngDelta = Math.min(180, Math.ceil(maxKm / (111.32 * cosLat)) + 1);
    const centerX = Math.floor(point.lng + 180);
    const centerY = Math.floor(point.lat + 90);
    const minY = clampCellY(centerY - latDelta);
    const maxY = clampCellY(centerY + latDelta);
    const visited = lngDelta >= 180 ? new Set<number>() : null;

    for (let y = minY; y <= maxY; y += 1) {
      for (let dx = -lngDelta; dx <= lngDelta; dx += 1) {
        const x = wrapCellX(centerX + dx);
        const key = cellKey(x, y);
        if (visited) {
          if (visited.has(key)) continue;
          visited.add(key);
        }
        const bucket = this.cells.get(key);
        if (!bucket) continue;
        for (const item of bucket) {
          const distanceKm = haversineKm(point, item);
          if (distanceKm <= maxKm) results.push({ item, distanceKm });
        }
      }
    }
    return results;
  }

  nearest(
    point: LatLng,
    maxKm: number,
    predicate?: (item: T) => boolean,
  ): { item: T; distanceKm: number } | null {
    let best: { item: T; distanceKm: number } | null = null;
    for (const candidate of this.withinRadius(point, maxKm)) {
      if (predicate && !predicate(candidate.item)) continue;
      if (!best || candidate.distanceKm < best.distanceKm) best = candidate;
    }
    return best;
  }
}
