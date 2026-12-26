import { haversineKm, pointInPolygon2D, type LatLng } from '@atlas/geo';
import { localDayOfWeek, localHourOfDay } from './normalize';
import type { AtlasData, ExclusionZone } from './schema';
import type {
  HomeWorkCandidate,
  HomeWorkHint,
  NormalizedActivity,
  NormalizedVisit,
} from './types';

export function isPointInExclusionZone(
  point: LatLng,
  zone: ExclusionZone,
  extraPadKm = 0,
): boolean {
  if (zone.type === 'polygon') {
    if (pointInPolygon2D(point, zone.coordinates)) return true;
    if (extraPadKm <= 0) return false;
    // Approximate pad check against polygon vertices and edges via vertex distance / centroid check.
    return zone.coordinates.some(
      (vertex) => haversineKm(point, vertex) <= extraPadKm,
    );
  }
  return haversineKm(point, zone) <= zone.radiusKm + extraPadKm;
}

export function isPointExcluded(
  point: LatLng,
  zones: readonly ExclusionZone[],
  extraPadKm = 0,
): boolean {
  return zones.some((zone) => isPointInExclusionZone(point, zone, extraPadKm));
}

export function isPointInPublicPlaces(
  point: LatLng,
  publicPlaces: ReadonlyArray<{ lat: number; lng: number; radiusKm: number }>,
): boolean {
  return publicPlaces.some(
    (place) => haversineKm(point, place) <= place.radiusKm,
  );
}

interface ClusterBucket {
  role: 'home' | 'work';
  latSum: number;
  lngSum: number;
  count: number;
  fromProfile: boolean;
}

export function detectHomeWorkCandidates(
  visits: readonly NormalizedVisit[],
  profileHints: readonly HomeWorkHint[],
  zones: readonly ExclusionZone[],
): HomeWorkCandidate[] {
  const buckets: ClusterBucket[] = [];

  const addObservation = (
    role: 'home' | 'work',
    point: LatLng,
    fromProfile: boolean,
  ) => {
    const existing = buckets.find(
      (b) =>
        b.role === role &&
        haversineKm(
          { lat: b.latSum / b.count, lng: b.lngSum / b.count },
          point,
        ) <= 0.3,
    );
    if (existing) {
      existing.latSum += point.lat;
      existing.lngSum += point.lng;
      existing.count += 1;
      existing.fromProfile = existing.fromProfile || fromProfile;
      return;
    }
    buckets.push({
      role,
      latSum: point.lat,
      lngSum: point.lng,
      count: 1,
      fromProfile,
    });
  };

  for (const hint of profileHints) {
    addObservation(hint.role, hint, true);
  }

  for (const visit of visits) {
    if (visit.semanticRole === 'home' || visit.semanticRole === 'work') {
      addObservation(visit.semanticRole, visit, false);
      continue;
    }
    const durationHours = (visit.endMs - visit.startMs) / 3_600_000;
    const startHour = localHourOfDay(visit.startMs, visit.startOffsetMin);
    const dow = localDayOfWeek(visit.startMs, visit.startOffsetMin);
    if ((startHour >= 22 || startHour < 6) && durationHours >= 4) {
      addObservation('home', visit, false);
    } else if (
      dow >= 1 &&
      dow <= 5 &&
      startHour >= 8 &&
      startHour <= 18 &&
      durationHours >= 2 &&
      durationHours <= 14
    ) {
      addObservation('work', visit, false);
    }
  }

  return buckets
    .filter((b) => b.fromProfile || b.count >= 5)
    .map((b) => {
      const lat = b.latSum / b.count;
      const lng = b.lngSum / b.count;
      return {
        role: b.role,
        lat,
        lng,
        nightsOrSessions: b.count,
        fromProfile: b.fromProfile,
        coveredByExclusion: isPointExcluded({ lat, lng }, zones),
      };
    })
    .sort((a, b) => {
      if (a.role !== b.role) return a.role.localeCompare(b.role);
      return b.nightsOrSessions - a.nightsOrSessions;
    });
}

export interface SanitizedEvents {
  visits: NormalizedVisit[];
  activities: NormalizedActivity[];
  excludedVisitsCount: number;
  excludedActivitiesCount: number;
  strippedWaypointsCount: number;
}

export function sanitizeVisitsAndActivities(
  visits: readonly NormalizedVisit[],
  activities: readonly NormalizedActivity[],
  zones: readonly ExclusionZone[],
  publicPlaces: ReadonlyArray<{ lat: number; lng: number; radiusKm: number }>,
): SanitizedEvents {
  if (zones.length === 0) {
    return {
      visits: [...visits],
      activities: activities.map((a) => ({
        ...a,
        waypoints: [...a.waypoints],
      })),
      excludedVisitsCount: 0,
      excludedActivitiesCount: 0,
      strippedWaypointsCount: 0,
    };
  }

  let excludedVisitsCount = 0;
  const keptVisits: NormalizedVisit[] = [];
  for (const visit of visits) {
    if (
      isPointExcluded(visit, zones) &&
      !isPointInPublicPlaces(visit, publicPlaces)
    ) {
      excludedVisitsCount += 1;
      continue;
    }
    keptVisits.push(visit);
  }

  let excludedActivitiesCount = 0;
  let strippedWaypointsCount = 0;
  const keptActivities: NormalizedActivity[] = [];
  for (const act of activities) {
    const startExcluded =
      isPointExcluded(act.start, zones) &&
      !isPointInPublicPlaces(act.start, publicPlaces);
    const endExcluded =
      isPointExcluded(act.end, zones) &&
      !isPointInPublicPlaces(act.end, publicPlaces);
    const directKm = haversineKm(act.start, act.end);

    // Strip any raw trace points inside or within 5 km of any exclusion zone.
    const cleanWaypoints = act.waypoints.filter(
      (wp) =>
        !isPointExcluded(wp, zones, 5) ||
        isPointInPublicPlaces(wp, publicPlaces),
    );
    strippedWaypointsCount += act.waypoints.length - cleanWaypoints.length;

    // Drop local movements touching excluded zones; retain long intercity legs (endpoints are replaced by city centers during aggregation).
    if ((startExcluded || endExcluded) && directKm < 30) {
      excludedActivitiesCount += 1;
      continue;
    }
    keptActivities.push({
      ...act,
      waypoints: cleanWaypoints,
    });
  }

  return {
    visits: keptVisits,
    activities: keptActivities,
    excludedVisitsCount,
    excludedActivitiesCount,
    strippedWaypointsCount,
  };
}

/** Final hard invariant check: throws if any published coordinate falls inside an exclusion zone. */
export function assertNoExcludedCoordinates(
  data: AtlasData,
  zones: readonly ExclusionZone[],
  publicPlaces: ReadonlyArray<{ lat: number; lng: number; radiusKm: number }>,
): void {
  if (zones.length === 0) return;

  const checkPoint = (lat: number, lng: number, label: string) => {
    const pt = { lat, lng };
    if (
      isPointExcluded(pt, zones) &&
      !isPointInPublicPlaces(pt, publicPlaces)
    ) {
      throw new Error(
        `Privacidad: se bloqueó la salida porque ${label} cae dentro de una zona de exclusión.`,
      );
    }
  };

  for (const city of data.cities) {
    checkPoint(city.lat, city.lng, `la ciudad "${city.name}"`);
  }
  for (const flight of data.flights) {
    checkPoint(flight.fromLat, flight.fromLng, `origen del vuelo ${flight.id}`);
    checkPoint(flight.toLat, flight.toLng, `destino del vuelo ${flight.id}`);
  }
  for (const leg of data.groundLegs) {
    checkPoint(leg.fromLat, leg.fromLng, `origen del trayecto ${leg.id}`);
    checkPoint(leg.toLat, leg.toLng, `destino del trayecto ${leg.id}`);
  }
}
