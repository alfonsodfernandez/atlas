import { haversineKm, isValidLatLng, type LatLng } from '@atlas/geo';
import { detectFormat } from './detect';
import {
  fromE7,
  normalizeSemanticRole,
  normalizeTransportMode,
  parseLatLngString,
  parseNumberLike,
  parseTimestamp,
  stripBom,
} from './normalize';
import type {
  HomeWorkHint,
  InputFile,
  NormalizedActivity,
  NormalizedVisit,
  ParseResult,
  SourceKind,
  TransportMode,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function makeEmptyResult(
  kind: ParseResult['kind'],
  filename: string,
): ParseResult {
  return {
    kind,
    filename,
    visits: [],
    activities: [],
    profileHints: [],
    discardedWifiScans: 0,
    discardedRecords: 0,
    warnings: [],
  };
}

function parsePointObject(raw: unknown): LatLng | null {
  if (typeof raw === 'string') return parseLatLngString(raw);
  if (!isRecord(raw)) return null;
  if (typeof raw.latLng === 'string') return parseLatLngString(raw.latLng);
  if (typeof raw.LatLng === 'string') return parseLatLngString(raw.LatLng);
  if (typeof raw.placeLocation === 'string') {
    return parseLatLngString(raw.placeLocation);
  }
  if (isRecord(raw.placeLocation)) {
    const nested = parsePointObject(raw.placeLocation);
    if (nested) return nested;
  }
  const e7 = fromE7(raw.latitudeE7 ?? raw.latE7, raw.longitudeE7 ?? raw.lngE7);
  if (e7) return e7;
  const lat = parseNumberLike(raw.lat ?? raw.latitude);
  const lng = parseNumberLike(raw.lng ?? raw.longitude);
  if (lat !== null && lng !== null && isValidLatLng(lat, lng)) {
    return { lat, lng };
  }
  return null;
}

function inferSpeedMode(
  distanceKm: number,
  durationHours: number,
): TransportMode {
  if (durationHours <= 0) return 'other';
  const speedKmh = distanceKm / durationHours;
  if (distanceKm >= 250 && speedKmh >= 250) return 'flight';
  if (speedKmh >= 95 && distanceKm >= 80) return 'train';
  if (speedKmh >= 18) return 'car';
  if (speedKmh >= 7) return 'cycling';
  if (speedKmh >= 0.5) return 'walking';
  return 'other';
}

function parseAndroid(
  data: Record<string, unknown>,
  filename: string,
): ParseResult {
  const result = makeEmptyResult('android-timeline', filename);
  const segments = Array.isArray(data.semanticSegments)
    ? data.semanticSegments
    : [];

  let visitSeq = 0;
  let activitySeq = 0;

  for (const item of segments) {
    if (!isRecord(item)) continue;
    const startTs = parseTimestamp(
      item.startTime,
      item.startTimeTimezoneUtcOffsetMinutes,
    );
    const endTs = parseTimestamp(
      item.endTime,
      item.endTimeTimezoneUtcOffsetMinutes,
    );
    if (!startTs || !endTs || endTs.ms < startTs.ms) {
      result.discardedRecords += 1;
      continue;
    }

    if (isRecord(item.visit)) {
      const top = isRecord(item.visit.topCandidate)
        ? item.visit.topCandidate
        : null;
      const point = top ? parsePointObject(top.placeLocation) : null;
      if (!point) {
        result.discardedRecords += 1;
        continue;
      }
      visitSeq += 1;
      result.visits.push({
        id: `android-v-${visitSeq}`,
        source: 'android-timeline',
        sourceFile: filename,
        lat: point.lat,
        lng: point.lng,
        startMs: startTs.ms,
        endMs: endTs.ms,
        startOffsetMin: startTs.offsetMin,
        endOffsetMin: endTs.offsetMin,
        placeId: typeof top?.placeId === 'string' ? top.placeId : null,
        semanticRole: normalizeSemanticRole(top?.semanticType),
        confidence: parseNumberLike(top?.probability ?? item.visit.probability),
      });
    } else if (isRecord(item.activity)) {
      const start = parsePointObject(item.activity.start);
      const end = parsePointObject(item.activity.end);
      if (!start || !end) {
        result.discardedRecords += 1;
        continue;
      }
      const top = isRecord(item.activity.topCandidate)
        ? item.activity.topCandidate
        : null;
      activitySeq += 1;
      result.activities.push({
        id: `android-a-${activitySeq}`,
        source: 'android-timeline',
        sourceFile: filename,
        start,
        end,
        startMs: startTs.ms,
        endMs: endTs.ms,
        startOffsetMin: startTs.offsetMin,
        endOffsetMin: endTs.offsetMin,
        mode: normalizeTransportMode(top?.type),
        distanceMeters: parseNumberLike(item.activity.distanceMeters),
        confidence: parseNumberLike(
          top?.probability ?? item.activity.probability,
        ),
        waypoints: [],
      });
    } else if (Array.isArray(item.timelinePath)) {
      const waypoints: LatLng[] = [];
      for (const wp of item.timelinePath) {
        if (!isRecord(wp)) continue;
        const pt = parsePointObject(wp.point);
        if (pt) waypoints.push(pt);
      }
      if (waypoints.length >= 2) {
        const first = waypoints[0]!;
        const last = waypoints[waypoints.length - 1]!;
        const distKm = haversineKm(first, last);
        if (distKm >= 0.5 && result.activities.length === 0) {
          activitySeq += 1;
          result.activities.push({
            id: `android-p-${activitySeq}`,
            source: 'android-timeline',
            sourceFile: filename,
            start: first,
            end: last,
            startMs: startTs.ms,
            endMs: endTs.ms,
            startOffsetMin: startTs.offsetMin,
            endOffsetMin: endTs.offsetMin,
            mode: inferSpeedMode(distKm, (endTs.ms - startTs.ms) / 3_600_000),
            distanceMeters: Math.round(distKm * 1000),
            confidence: null,
            waypoints,
          });
        }
      }
    }
  }

  // Raw signals: always count and discard wifiScan; only fall back to positions if no semantic visits exist.
  const rawPositions: Array<{
    lat: number;
    lng: number;
    ms: number;
    offsetMin: number | null;
    accuracy: number | null;
    deviceTag: number;
    modeHint: TransportMode | null;
  }> = [];

  if (Array.isArray(data.rawSignals)) {
    for (const signal of data.rawSignals) {
      if (!isRecord(signal)) continue;
      if ('wifiScan' in signal) {
        result.discardedWifiScans += 1;
        continue;
      }
      if (result.visits.length === 0 && isRecord(signal.position)) {
        const pt = parsePointObject(signal.position);
        const ts = parseTimestamp(signal.position.timestamp);
        if (!pt || !ts) continue;
        const accuracy = parseNumberLike(signal.position.accuracyMeters);
        if (accuracy !== null && accuracy > 2000) {
          result.discardedRecords += 1;
          continue;
        }
        rawPositions.push({
          lat: pt.lat,
          lng: pt.lng,
          ms: ts.ms,
          offsetMin: ts.offsetMin,
          accuracy,
          deviceTag: 0,
          modeHint: null,
        });
      }
    }
  }

  if (result.visits.length === 0 && rawPositions.length > 0) {
    const segmented = segmentRawPositions(
      rawPositions,
      'android-timeline',
      filename,
    );
    result.visits.push(...segmented.visits);
    result.activities.push(...segmented.activities);
  }

  // User location profile hints stay local for privacy warnings only.
  if (
    isRecord(data.userLocationProfile) &&
    Array.isArray(data.userLocationProfile.frequentPlaces)
  ) {
    for (const fp of data.userLocationProfile.frequentPlaces) {
      if (!isRecord(fp)) continue;
      const role = normalizeSemanticRole(fp.label);
      if (role !== 'home' && role !== 'work') continue;
      const pt = parsePointObject(fp.placeLocation);
      if (!pt) continue;
      const hint: HomeWorkHint = {
        lat: pt.lat,
        lng: pt.lng,
        role,
        source: 'android-timeline',
      };
      result.profileHints.push(hint);
    }
  }

  return result;
}

function parseIos(data: unknown[], filename: string): ParseResult {
  const result = makeEmptyResult('ios-location-history', filename);
  let visitSeq = 0;
  let activitySeq = 0;

  for (const item of data) {
    if (!isRecord(item)) continue;
    const startTs = parseTimestamp(item.startTime);
    const endTs = parseTimestamp(item.endTime);
    if (!startTs || !endTs || endTs.ms < startTs.ms) {
      result.discardedRecords += 1;
      continue;
    }

    if (isRecord(item.visit)) {
      const top = isRecord(item.visit.topCandidate)
        ? item.visit.topCandidate
        : null;
      const point = top ? parsePointObject(top.placeLocation) : null;
      if (!point) {
        result.discardedRecords += 1;
        continue;
      }
      visitSeq += 1;
      const placeId =
        typeof top?.placeID === 'string'
          ? top.placeID
          : typeof top?.placeId === 'string'
            ? top.placeId
            : null;
      result.visits.push({
        id: `ios-v-${visitSeq}`,
        source: 'ios-location-history',
        sourceFile: filename,
        lat: point.lat,
        lng: point.lng,
        startMs: startTs.ms,
        endMs: endTs.ms,
        startOffsetMin: startTs.offsetMin,
        endOffsetMin: endTs.offsetMin,
        placeId,
        semanticRole: normalizeSemanticRole(top?.semanticType),
        confidence: parseNumberLike(top?.probability ?? item.visit.probability),
      });
    } else if (isRecord(item.activity)) {
      const start = parsePointObject(item.activity.start);
      const end = parsePointObject(item.activity.end);
      if (!start || !end) {
        result.discardedRecords += 1;
        continue;
      }
      const top = isRecord(item.activity.topCandidate)
        ? item.activity.topCandidate
        : null;
      activitySeq += 1;
      result.activities.push({
        id: `ios-a-${activitySeq}`,
        source: 'ios-location-history',
        sourceFile: filename,
        start,
        end,
        startMs: startTs.ms,
        endMs: endTs.ms,
        startOffsetMin: startTs.offsetMin,
        endOffsetMin: endTs.offsetMin,
        mode: normalizeTransportMode(top?.type),
        distanceMeters: parseNumberLike(item.activity.distanceMeters),
        confidence: parseNumberLike(
          top?.probability ?? item.activity.probability,
        ),
        waypoints: [],
      });
    } else if (Array.isArray(item.timelinePath)) {
      const waypoints: LatLng[] = [];
      for (const wp of item.timelinePath) {
        if (!isRecord(wp)) continue;
        const pt = parsePointObject(wp.point);
        if (pt) waypoints.push(pt);
      }
      if (waypoints.length >= 2 && result.activities.length === 0) {
        const first = waypoints[0]!;
        const last = waypoints[waypoints.length - 1]!;
        const distKm = haversineKm(first, last);
        if (distKm >= 0.5) {
          activitySeq += 1;
          result.activities.push({
            id: `ios-p-${activitySeq}`,
            source: 'ios-location-history',
            sourceFile: filename,
            start: first,
            end: last,
            startMs: startTs.ms,
            endMs: endTs.ms,
            startOffsetMin: startTs.offsetMin,
            endOffsetMin: endTs.offsetMin,
            mode: inferSpeedMode(distKm, (endTs.ms - startTs.ms) / 3_600_000),
            distanceMeters: Math.round(distKm * 1000),
            confidence: null,
            waypoints,
          });
        }
      }
    }
  }

  return result;
}

function parseTakeoutDuration(raw: unknown): {
  start: { ms: number; offsetMin: number | null };
  end: { ms: number; offsetMin: number | null };
} | null {
  if (!isRecord(raw)) return null;
  const start = parseTimestamp(raw.startTimestamp ?? raw.startTimestampMs);
  const end = parseTimestamp(raw.endTimestamp ?? raw.endTimestampMs);
  if (!start || !end || end.ms < start.ms) return null;
  return { start, end };
}

function parseTakeoutSemantic(
  data: Record<string, unknown>,
  filename: string,
): ParseResult {
  const result = makeEmptyResult('takeout-semantic', filename);
  const objects = Array.isArray(data.timelineObjects)
    ? data.timelineObjects
    : [];
  let visitSeq = 0;
  let activitySeq = 0;

  for (const obj of objects) {
    if (!isRecord(obj)) continue;

    if (isRecord(obj.placeVisit)) {
      const pv = obj.placeVisit;
      const duration = parseTakeoutDuration(pv.duration);
      if (!duration) {
        result.discardedRecords += 1;
        continue;
      }
      const loc = isRecord(pv.location) ? pv.location : null;
      let point = loc ? parsePointObject(loc) : null;
      let semanticRole = normalizeSemanticRole(loc?.semanticType);
      let placeId = typeof loc?.placeId === 'string' ? loc.placeId : null;

      if (!point) {
        point = fromE7(pv.centerLatE7, pv.centerLngE7);
      }
      if (!point && Array.isArray(pv.otherCandidateLocations)) {
        for (const candidate of pv.otherCandidateLocations) {
          if (!isRecord(candidate)) continue;
          const pt = parsePointObject(candidate);
          if (pt) {
            point = pt;
            if (semanticRole === 'other') {
              semanticRole = normalizeSemanticRole(candidate.semanticType);
            }
            if (!placeId && typeof candidate.placeId === 'string') {
              placeId = candidate.placeId;
            }
            break;
          }
        }
      }
      if (!point) {
        result.discardedRecords += 1;
        continue;
      }
      visitSeq += 1;
      const rawConf = parseNumberLike(
        pv.visitConfidence ?? loc?.locationConfidence,
      );
      result.visits.push({
        id: `semantic-v-${visitSeq}`,
        source: 'takeout-semantic',
        sourceFile: filename,
        lat: point.lat,
        lng: point.lng,
        startMs: duration.start.ms,
        endMs: duration.end.ms,
        startOffsetMin: duration.start.offsetMin,
        endOffsetMin: duration.end.offsetMin,
        placeId,
        semanticRole,
        confidence: rawConf !== null && rawConf > 1 ? rawConf / 100 : rawConf,
      });
    } else if (isRecord(obj.activitySegment)) {
      const seg = obj.activitySegment;
      const duration = parseTakeoutDuration(seg.duration);
      const start = parsePointObject(seg.startLocation);
      const end = parsePointObject(seg.endLocation);
      if (!duration || !start || !end) {
        result.discardedRecords += 1;
        continue;
      }
      const waypoints: LatLng[] = [];
      if (
        isRecord(seg.waypointPath) &&
        Array.isArray(seg.waypointPath.waypoints)
      ) {
        for (const wp of seg.waypointPath.waypoints) {
          const pt = parsePointObject(wp);
          if (pt) waypoints.push(pt);
        }
      } else if (
        isRecord(seg.simplifiedRawPath) &&
        Array.isArray(seg.simplifiedRawPath.points)
      ) {
        for (const wp of seg.simplifiedRawPath.points) {
          const pt = parsePointObject(wp);
          if (pt) waypoints.push(pt);
        }
      } else if (
        isRecord(seg.transitPath) &&
        Array.isArray(seg.transitPath.transitStops)
      ) {
        for (const wp of seg.transitPath.transitStops) {
          const pt = parsePointObject(wp);
          if (pt) waypoints.push(pt);
        }
      }

      let topMode = normalizeTransportMode(seg.activityType);
      let topProb: number | null = null;
      if (topMode === 'other' && Array.isArray(seg.activities)) {
        let bestProb = -1;
        for (const act of seg.activities) {
          if (!isRecord(act)) continue;
          const p = parseNumberLike(act.probability) ?? 0;
          if (p > bestProb) {
            bestProb = p;
            topMode = normalizeTransportMode(act.activityType);
            topProb = p > 1 ? p / 100 : p;
          }
        }
      }
      activitySeq += 1;
      result.activities.push({
        id: `semantic-a-${activitySeq}`,
        source: 'takeout-semantic',
        sourceFile: filename,
        start,
        end,
        startMs: duration.start.ms,
        endMs: duration.end.ms,
        startOffsetMin: duration.start.offsetMin,
        endOffsetMin: duration.end.offsetMin,
        mode: topMode,
        distanceMeters: parseNumberLike(seg.distance),
        confidence: topProb,
        waypoints,
      });
    }
  }

  return result;
}

interface RawPing {
  lat: number;
  lng: number;
  ms: number;
  offsetMin: number | null;
  accuracy: number | null;
  deviceTag: number;
  modeHint: TransportMode | null;
}

function segmentRawPositions(
  pings: RawPing[],
  source: SourceKind,
  filename: string,
): { visits: NormalizedVisit[]; activities: NormalizedActivity[] } {
  const visits: NormalizedVisit[] = [];
  const activities: NormalizedActivity[] = [];
  const byDevice = new Map<number, RawPing[]>();
  for (const ping of pings) {
    let list = byDevice.get(ping.deviceTag);
    if (!list) {
      list = [];
      byDevice.set(ping.deviceTag, list);
    }
    list.push(ping);
  }

  const STAY_RADIUS_KM = 0.25;
  const MIN_STAY_MS = 15 * 60_000;
  const MAX_GAP_MS = 6 * 3_600_000;

  let visitSeq = 0;
  let activitySeq = 0;

  for (const devicePings of byDevice.values()) {
    devicePings.sort((a, b) => a.ms - b.ms);
    let cluster: RawPing[] = [];
    const stays: Array<{
      lat: number;
      lng: number;
      startMs: number;
      endMs: number;
      offsetMin: number | null;
      modeHints: TransportMode[];
    }> = [];

    const flushCluster = () => {
      if (cluster.length === 0) return;
      const first = cluster[0]!;
      const last = cluster[cluster.length - 1]!;
      if (last.ms - first.ms >= MIN_STAY_MS || cluster.length === 1) {
        const lat = cluster.reduce((s, p) => s + p.lat, 0) / cluster.length;
        const lng = cluster.reduce((s, p) => s + p.lng, 0) / cluster.length;
        stays.push({
          lat,
          lng,
          startMs: first.ms,
          endMs: Math.max(last.ms, first.ms + MIN_STAY_MS),
          offsetMin: first.offsetMin,
          modeHints: cluster
            .map((p) => p.modeHint)
            .filter((m): m is TransportMode => m !== null),
        });
      }
      cluster = [];
    };

    for (const ping of devicePings) {
      if (cluster.length === 0) {
        cluster.push(ping);
        continue;
      }
      const prev = cluster[cluster.length - 1]!;
      const anchor = cluster[0]!;
      const dist = haversineKm(anchor, ping);
      if (dist <= STAY_RADIUS_KM && ping.ms - prev.ms <= MAX_GAP_MS) {
        cluster.push(ping);
      } else {
        flushCluster();
        cluster.push(ping);
      }
    }
    flushCluster();

    for (let i = 0; i < stays.length; i += 1) {
      const stay = stays[i]!;
      visitSeq += 1;
      visits.push({
        id: `${source}-v-${visitSeq}`,
        source,
        sourceFile: filename,
        lat: stay.lat,
        lng: stay.lng,
        startMs: stay.startMs,
        endMs: stay.endMs,
        startOffsetMin: stay.offsetMin,
        endOffsetMin: stay.offsetMin,
        placeId: null,
        semanticRole: 'other',
        confidence: null,
      });

      if (i > 0) {
        const prev = stays[i - 1]!;
        const distKm = haversineKm(prev, stay);
        const dtHours = Math.max(0.05, (stay.startMs - prev.endMs) / 3_600_000);
        if (distKm >= 0.5 && stay.startMs >= prev.endMs) {
          const hinted = stay.modeHints[0];
          const mode =
            hinted && hinted !== 'other' && hinted !== 'walking'
              ? hinted
              : inferSpeedMode(distKm, dtHours);
          activitySeq += 1;
          activities.push({
            id: `${source}-a-${activitySeq}`,
            source,
            sourceFile: filename,
            start: { lat: prev.lat, lng: prev.lng },
            end: { lat: stay.lat, lng: stay.lng },
            startMs: prev.endMs,
            endMs: stay.startMs,
            startOffsetMin: prev.offsetMin,
            endOffsetMin: stay.offsetMin,
            mode,
            distanceMeters: Math.round(distKm * 1000),
            confidence: null,
            waypoints: [],
          });
        }
      }
    }
  }

  return { visits, activities };
}

function extractRecordsModeHint(rawActivity: unknown): TransportMode | null {
  if (!Array.isArray(rawActivity)) return null;
  let bestConf = 0;
  let bestMode: TransportMode | null = null;
  for (const snapshot of rawActivity) {
    if (!isRecord(snapshot) || !Array.isArray(snapshot.activity)) continue;
    for (const act of snapshot.activity) {
      if (!isRecord(act)) continue;
      const conf = parseNumberLike(act.confidence) ?? 0;
      const mode = normalizeTransportMode(act.type);
      if (mode !== 'other' && conf > bestConf) {
        bestConf = conf;
        bestMode = mode;
      }
    }
  }
  return bestMode;
}

function parseTakeoutRecords(
  data: Record<string, unknown>,
  filename: string,
): ParseResult {
  const result = makeEmptyResult('takeout-records', filename);
  const locations = Array.isArray(data.locations) ? data.locations : [];
  const pings: RawPing[] = [];

  for (const loc of locations) {
    if (!isRecord(loc)) continue;
    const pt = fromE7(loc.latitudeE7, loc.longitudeE7);
    const ts = parseTimestamp(loc.timestamp ?? loc.timestampMs);
    if (!pt || !ts) {
      result.discardedRecords += 1;
      continue;
    }
    const accuracy = parseNumberLike(loc.accuracy);
    if (accuracy !== null && accuracy > 2000) {
      result.discardedRecords += 1;
      continue;
    }
    const deviceTag = parseNumberLike(loc.deviceTag) ?? 0;
    pings.push({
      lat: pt.lat,
      lng: pt.lng,
      ms: ts.ms,
      offsetMin: ts.offsetMin,
      accuracy,
      deviceTag,
      modeHint: extractRecordsModeHint(loc.activity),
    });
  }

  const segmented = segmentRawPositions(pings, 'takeout-records', filename);
  result.visits.push(...segmented.visits);
  result.activities.push(...segmented.activities);
  return result;
}

export function parseTimelineJson(
  data: unknown,
  filename = 'input.json',
): ParseResult {
  const kind = detectFormat(data, filename);
  if (kind === 'android-timeline' && isRecord(data)) {
    return parseAndroid(data, filename);
  }
  if (kind === 'ios-location-history' && Array.isArray(data)) {
    return parseIos(data, filename);
  }
  if (kind === 'takeout-semantic' && isRecord(data)) {
    return parseTakeoutSemantic(data, filename);
  }
  if (kind === 'takeout-records' && isRecord(data)) {
    return parseTakeoutRecords(data, filename);
  }
  const result = makeEmptyResult(kind, filename);
  if (kind === 'unknown') {
    result.warnings.push(`Formato no reconocido en ${filename}.`);
  }
  return result;
}

export function parseTimelineBytes(file: InputFile): ParseResult {
  const text = stripBom(new TextDecoder('utf-8').decode(file.bytes)).trim();
  if (!text) {
    const empty = makeEmptyResult('unknown', file.name);
    empty.warnings.push(`Archivo vacío: ${file.name}.`);
    return empty;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    const bad = makeEmptyResult('unknown', file.name);
    bad.warnings.push(`JSON no válido en ${file.name}.`);
    return bad;
  }
  return parseTimelineJson(parsed, file.name);
}
