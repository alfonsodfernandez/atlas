import {
  angularDistance,
  clamp,
  degrees,
  radians,
  surfacePoint,
  type Vec3,
} from './math';
import type {
  GlobeCity,
  GlobeFlight,
  GlobeGroundLeg,
  GlobeMarker,
  GlobeSelection,
} from './types';

export const ROUTE_STRIDE = 11;
export const MARKER_STRIDE = 8;
const CLUSTER_RADII_DEG = [7.5, 2.6, 0, 0] as const;

export function zoomLodBucket(range: number): number {
  if (range >= 2.2) return 0;
  if (range >= 1.1) return 1;
  if (range >= 0.5) return 2;
  return 3;
}

export function clusterCities(
  cities: readonly GlobeCity[],
  range: number,
): GlobeMarker[] {
  const clusterDeg = CLUSTER_RADII_DEG[zoomLodBucket(range)] ?? 0;
  const sorted = [...cities].sort(
    (a, b) => b.days - a.days || a.name.localeCompare(b.name),
  );
  if (clusterDeg <= 0) {
    return sorted.map((c) => ({
      kind: 'city',
      id: c.id,
      cityIds: [c.id],
      count: 1,
      lat: c.lat,
      lng: c.lng,
      days: c.days,
      adm0: c.adm0,
      label: c.name,
      isBase: c.isBase,
      spanDeg: 10,
    }));
  }

  const thresholdRad = radians(clusterDeg);
  const groups: GlobeCity[][] = [];
  for (const city of sorted) {
    let matched: GlobeCity[] | undefined;
    let bestDist = Infinity;
    for (const group of groups) {
      const lead = group[0]!;
      const dist = angularDistance(lead.lng, lead.lat, city.lng, city.lat);
      if (dist <= thresholdRad && dist < bestDist) {
        bestDist = dist;
        matched = group;
      }
    }
    if (matched) matched.push(city);
    else groups.push([city]);
  }

  return groups.map((group) => {
    const lead = group[0]!;
    if (group.length === 1) {
      return {
        kind: 'city',
        id: lead.id,
        cityIds: [lead.id],
        count: 1,
        lat: lead.lat,
        lng: lead.lng,
        days: lead.days,
        adm0: lead.adm0,
        label: lead.name,
        isBase: lead.isBase,
        spanDeg: 10,
      };
    }
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let totalW = 0;
    let totalDays = 0;
    let isBase = false;
    for (const c of group) {
      const w = Math.log1p(Math.max(1, c.days));
      const lon = radians(c.lng);
      const lat = radians(c.lat);
      const cos = Math.cos(lat);
      sx += cos * Math.cos(lon) * w;
      sy += Math.sin(lat) * w;
      sz += cos * Math.sin(lon) * w;
      totalW += w;
      totalDays += c.days;
      if (c.isBase) isBase = true;
    }
    const len = Math.hypot(sx, sy, sz) || totalW || 1;
    const lng = degrees(Math.atan2(sz / len, sx / len));
    const lat = degrees(Math.atan2(sy / len, Math.hypot(sx / len, sz / len)));
    let maxDeg = 4;
    for (const c of group) {
      const d = degrees(angularDistance(lng, lat, c.lng, c.lat)) * 2.6;
      if (d > maxDeg) maxDeg = d;
    }
    return {
      kind: 'cluster',
      id: `cluster:${lead.id}:${group.length}`,
      cityIds: group.map((c) => c.id),
      count: group.length,
      lat,
      lng,
      days: totalDays,
      adm0: lead.adm0,
      label: `${lead.name} +${group.length - 1}`,
      isBase,
      spanDeg: clamp(maxDeg, 5, 16),
    };
  });
}

function unitVec(lon: number, lat: number): Vec3 {
  const rLon = radians(lon);
  const rLat = radians(lat);
  const cos = Math.cos(rLat);
  return [cos * Math.cos(rLon), Math.sin(rLat), -cos * Math.sin(rLon)];
}

/** Spherical great-circle interpolation lifted onto WGS84 ellipsoid radius. */
export function slerpArcPoint(
  fromLon: number,
  fromLat: number,
  toLon: number,
  toLat: number,
  t: number,
  lift: number,
): Vec3 {
  const a = unitVec(fromLon, fromLat);
  const b = unitVec(toLon, toLat);
  const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
  const omega = Math.acos(dot);
  let x: number;
  let y: number;
  let z: number;
  if (omega < 1e-4) {
    x = a[0] + (b[0] - a[0]) * t;
    y = a[1] + (b[1] - a[1]) * t;
    z = a[2] + (b[2] - a[2]) * t;
  } else {
    const sinO = Math.sin(omega);
    const wA = Math.sin((1 - t) * omega) / sinO;
    const wB = Math.sin(t * omega) / sinO;
    x = a[0] * wA + b[0] * wB;
    y = a[1] * wA + b[1] * wB;
    z = a[2] * wA + b[2] * wB;
  }
  const len = Math.hypot(x, y, z) || 1;
  const lon = degrees(Math.atan2(-z / len, x / len));
  const lat = degrees(Math.asin(clamp(y / len, -1, 1)));
  return surfacePoint(lon, lat, lift);
}

export interface RouteMeshData {
  vertices: Float32Array;
  indices: Uint16Array | Uint32Array;
  indexCount: number;
  useUint32: boolean;
  routeCount: number;
}

function routeEmphasis(
  selection: GlobeSelection,
  routeId: string,
  isFlight: boolean,
  fromAdm0: string | null,
  toAdm0: string | null,
  fromCityId: string | null,
  toCityId: string | null,
): number {
  if (!selection) return 1.0;
  if (selection.kind === 'trip') {
    const ids = isFlight ? selection.flightIds : selection.groundIds;
    return ids.includes(routeId) ? 1.35 : 0.22;
  }
  if (selection.kind === 'country') {
    return fromAdm0 === selection.code || toAdm0 === selection.code
      ? 1.35
      : 0.26;
  }
  return fromCityId === selection.id || toCityId === selection.id ? 1.35 : 0.26;
}

function pushRouteRibbon(
  verts: number[],
  inds: number[],
  fromLon: number,
  fromLat: number,
  toLon: number,
  toLat: number,
  segments: number,
  kind: 0 | 1,
  phase: number,
  emph: number,
  peakOffset = 0,
): void {
  const dist = angularDistance(fromLon, fromLat, toLon, toLat);
  if (dist < 1e-4) return;
  const chord = 2 * Math.sin(dist * 0.5);
  const peak =
    kind === 1
      ? Math.max(0.018, clamp(chord * 0.11, 0.024, 0.15) + peakOffset)
      : 0.003;
  const baseLift = kind === 1 ? 1.004 : 1.003;

  const pts: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const lift = baseLift + Math.sin(Math.PI * t) * peak;
    pts.push(slerpArcPoint(fromLon, fromLat, toLon, toLat, t, lift));
  }

  const baseVertex = verts.length / ROUTE_STRIDE;
  for (let i = 0; i <= segments; i += 1) {
    const p = pts[i]!;
    const pPrev = pts[Math.max(0, i - 1)]!;
    const pNext = pts[Math.min(segments, i + 1)]!;
    let tx = pNext[0] - pPrev[0];
    let ty = pNext[1] - pPrev[1];
    let tz = pNext[2] - pPrev[2];
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;
    const prog = i / segments;
    verts.push(
      p[0],
      p[1],
      p[2],
      tx,
      ty,
      tz,
      -1,
      prog,
      phase,
      kind,
      emph,
      p[0],
      p[1],
      p[2],
      tx,
      ty,
      tz,
      1,
      prog,
      phase,
      kind,
      emph,
    );
  }
  for (let i = 0; i < segments; i += 1) {
    const a = baseVertex + i * 2;
    inds.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function flightPairKey(fl: GlobeFlight): string {
  const a =
    fl.fromCityId ?? `${fl.fromLat.toFixed(1)},${fl.fromLng.toFixed(1)}`;
  const b = fl.toCityId ?? `${fl.toLat.toFixed(1)},${fl.toLng.toFixed(1)}`;
  return a <= b ? `${a}|${b}` : `${b}|${a}`;
}

export function buildRouteMesh(
  flights: readonly GlobeFlight[],
  groundLegs: readonly GlobeGroundLeg[],
  flightsVisible: boolean,
  groundVisible: boolean,
  selection: GlobeSelection,
): RouteMeshData {
  const verts: number[] = [];
  const inds: number[] = [];
  let routeCount = 0;

  if (groundVisible) {
    for (let i = 0; i < groundLegs.length; i += 1) {
      const leg = groundLegs[i]!;
      const emph = routeEmphasis(
        selection,
        leg.id,
        false,
        leg.fromAdm0,
        leg.toAdm0,
        leg.fromCityId,
        leg.toCityId,
      );
      pushRouteRibbon(
        verts,
        inds,
        leg.fromLng,
        leg.fromLat,
        leg.toLng,
        leg.toLat,
        16,
        0,
        (i * 0.17) % 1,
        emph,
      );
      routeCount += 1;
    }
  }
  if (flightsVisible) {
    const pairTotals = new Map<string, number>();
    const pairSeen = new Map<string, number>();
    for (const fl of flights) {
      const key = flightPairKey(fl);
      pairTotals.set(key, (pairTotals.get(key) ?? 0) + 1);
    }
    for (let i = 0; i < flights.length; i += 1) {
      const fl = flights[i]!;
      const key = flightPairKey(fl);
      const total = pairTotals.get(key) ?? 1;
      const idx = pairSeen.get(key) ?? 0;
      pairSeen.set(key, idx + 1);
      const peakOffset = total > 1 ? (idx === 0 ? -0.006 : 0.014 * idx) : 0;
      const emph = routeEmphasis(
        selection,
        fl.id,
        true,
        fl.fromAdm0,
        fl.toAdm0,
        fl.fromCityId,
        fl.toCityId,
      );
      pushRouteRibbon(
        verts,
        inds,
        fl.fromLng,
        fl.fromLat,
        fl.toLng,
        fl.toLat,
        32,
        1,
        (i * 0.23) % 1,
        emph,
        peakOffset,
      );
      routeCount += 1;
    }
  }

  const vertexCount = verts.length / ROUTE_STRIDE;
  const useUint32 = vertexCount > 65_535;
  return {
    vertices: new Float32Array(verts),
    indices: useUint32 ? new Uint32Array(inds) : new Uint16Array(inds),
    indexCount: inds.length,
    useUint32,
    routeCount,
  };
}

export function markerRadiusCss(marker: GlobeMarker, active: boolean): number {
  const base =
    marker.kind === 'cluster'
      ? clamp(7.5 + Math.log1p(marker.count) * 1.4, 7.5, 10.5)
      : clamp(4.5 + Math.log1p(Math.max(1, marker.days)) * 0.58, 4.5, 7.5);
  return base + (active ? 1.8 : 0);
}

/**
 * Flags bitmask:
 *   1 = cluster
 *   2 = base city
 *   4 = selected or hovered
 *   8 = dimmed (another country/city is selected)
 */
export function packMarkerVertices(
  markers: readonly GlobeMarker[],
  selection: GlobeSelection,
  hoveredMarkerId: string | null,
  prev?: Float32Array | null,
): Float32Array {
  const needed = markers.length * MARKER_STRIDE;
  const out = prev && prev.length === needed ? prev : new Float32Array(needed);

  for (let i = 0; i < markers.length; i += 1) {
    const m = markers[i]!;
    const p = surfacePoint(m.lng, m.lat, 1.005);
    const n = unitVec(m.lng, m.lat);
    const selected =
      selection !== null &&
      ((selection.kind === 'city' && m.cityIds.includes(selection.id)) ||
        (selection.kind === 'country' && m.adm0 === selection.code) ||
        (selection.kind === 'trip' &&
          m.cityIds.some((id) => selection.cityIds.includes(id))));
    const focused =
      (selection?.kind === 'city' && m.cityIds.includes(selection.id)) ||
      (selection?.kind === 'trip' &&
        Boolean(
          selection.activeCityId && m.cityIds.includes(selection.activeCityId),
        )) ||
      m.id === hoveredMarkerId;
    const dimmed = selection !== null && !selected;
    let flags = 0;
    if (m.kind === 'cluster') flags |= 1;
    if (m.isBase) flags |= 2;
    if (focused) flags |= 4;
    if (dimmed) flags |= 8;

    const o = i * MARKER_STRIDE;
    out[o] = p[0];
    out[o + 1] = p[1];
    out[o + 2] = p[2];
    out[o + 3] = n[0];
    out[o + 4] = n[1];
    out[o + 5] = n[2];
    out[o + 6] = markerRadiusCss(m, focused);
    out[o + 7] = flags;
  }
  return out;
}

export function pickMarkerScreen(
  markers: readonly GlobeMarker[],
  mvp: Float32Array,
  eye: Vec3,
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  selection: GlobeSelection,
  hoveredMarkerId: string | null,
): GlobeMarker | null {
  if (rect.width <= 0 || rect.height <= 0 || markers.length === 0) return null;
  let best: GlobeMarker | null = null;
  let bestDist = Infinity;

  for (const m of markers) {
    const p = surfacePoint(m.lng, m.lat, 1.005);
    const n = unitVec(m.lng, m.lat);
    const vx = eye[0] - p[0];
    const vy = eye[1] - p[1];
    const vz = eye[2] - p[2];
    const vLen = Math.hypot(vx, vy, vz) || 1;
    if ((n[0] * vx + n[1] * vy + n[2] * vz) / vLen <= 0.04) continue;

    const w = mvp[3]! * p[0] + mvp[7]! * p[1] + mvp[11]! * p[2] + mvp[15]!;
    if (w <= 0) continue;
    const ndcX =
      (mvp[0]! * p[0] + mvp[4]! * p[1] + mvp[8]! * p[2] + mvp[12]!) / w;
    const ndcY =
      (mvp[1]! * p[0] + mvp[5]! * p[1] + mvp[9]! * p[2] + mvp[13]!) / w;
    const sx = rect.left + (ndcX * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (0.5 - ndcY * 0.5) * rect.height;

    const active =
      (selection?.kind === 'city' && m.cityIds.includes(selection.id)) ||
      m.id === hoveredMarkerId;
    const hitRadius = Math.max(markerRadiusCss(m, active) + 6, 15);
    const dist = Math.hypot(clientX - sx, clientY - sy);
    if (dist <= hitRadius && dist < bestDist) {
      bestDist = dist;
      best = m;
    }
  }
  return best;
}
