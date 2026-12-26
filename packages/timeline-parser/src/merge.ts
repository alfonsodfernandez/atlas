import { haversineKm } from '@atlas/geo';
import type {
  HomeWorkHint,
  MergedTimeline,
  NormalizedActivity,
  NormalizedVisit,
  ParseResult,
  SourceKind,
} from './types';

const SOURCE_PRIORITY: Record<SourceKind, number> = {
  'takeout-semantic': 4,
  'android-timeline': 3,
  'ios-location-history': 2,
  'takeout-records': 1,
};

function overlapRatio(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): number {
  const overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
  if (overlap <= 0) return 0;
  const minDur = Math.max(1, Math.min(aEnd - aStart, bEnd - bStart));
  return overlap / minDur;
}

export function mergeTimelineSources(
  results: readonly ParseResult[],
): MergedTimeline {
  const allVisits: NormalizedVisit[] = [];
  const allActivities: NormalizedActivity[] = [];
  const profileHints: HomeWorkHint[] = [];
  const warnings: string[] = [];
  let discardedWifiScans = 0;
  let discardedRecords = 0;
  const sources: MergedTimeline['sources'] = [];

  for (const res of results) {
    sources.push({
      filename: res.filename,
      kind: res.kind,
      visits: res.visits.length,
      activities: res.activities.length,
    });
    allVisits.push(...res.visits);
    allActivities.push(...res.activities);
    profileHints.push(...res.profileHints);
    warnings.push(...res.warnings);
    discardedWifiScans += res.discardedWifiScans;
    discardedRecords += res.discardedRecords;
  }

  // Sort higher-priority sources first so semantic labels win when overlapping.
  allVisits.sort((a, b) => {
    const pDiff = SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source];
    if (pDiff !== 0) return pDiff;
    return a.startMs - b.startMs;
  });

  const mergedVisits: NormalizedVisit[] = [];
  let dedupedVisits = 0;
  for (const visit of allVisits) {
    const dup = mergedVisits.find(
      (existing) =>
        overlapRatio(
          existing.startMs,
          existing.endMs,
          visit.startMs,
          visit.endMs,
        ) >= 0.5 && haversineKm(existing, visit) < 2,
    );
    if (dup) {
      dedupedVisits += 1;
      if (dup.semanticRole === 'other' && visit.semanticRole !== 'other') {
        dup.semanticRole = visit.semanticRole;
      }
      if (!dup.placeId && visit.placeId) dup.placeId = visit.placeId;
      continue;
    }
    mergedVisits.push({ ...visit });
  }
  mergedVisits.sort((a, b) => a.startMs - b.startMs);

  allActivities.sort((a, b) => {
    const pDiff = SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source];
    if (pDiff !== 0) return pDiff;
    return a.startMs - b.startMs;
  });

  const mergedActivities: NormalizedActivity[] = [];
  let dedupedActivities = 0;
  for (const act of allActivities) {
    const dup = mergedActivities.find((existing) => {
      if (
        overlapRatio(existing.startMs, existing.endMs, act.startMs, act.endMs) <
        0.5
      ) {
        return false;
      }
      const thresholdKm =
        existing.mode === 'flight' || act.mode === 'flight' ? 50 : 5;
      return (
        haversineKm(existing.start, act.start) < thresholdKm &&
        haversineKm(existing.end, act.end) < thresholdKm
      );
    });
    if (dup) {
      dedupedActivities += 1;
      if (dup.mode === 'other' && act.mode !== 'other') dup.mode = act.mode;
      if (dup.waypoints.length === 0 && act.waypoints.length > 0) {
        dup.waypoints = [...act.waypoints];
      }
      continue;
    }
    mergedActivities.push({ ...act, waypoints: [...act.waypoints] });
  }
  mergedActivities.sort((a, b) => a.startMs - b.startMs);

  return {
    visits: mergedVisits,
    activities: mergedActivities,
    profileHints,
    dedupedVisits,
    dedupedActivities,
    discardedWifiScans,
    discardedRecords,
    warnings,
    sources,
  };
}
