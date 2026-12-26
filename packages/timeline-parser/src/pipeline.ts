import type { OfflineGeocoder } from '@atlas/geo';
import { aggregateTimeline } from './aggregate';
import { mergeTimelineSources } from './merge';
import { parseTimelineBytes } from './parsers';
import {
  assertNoExcludedCoordinates,
  detectHomeWorkCandidates,
  sanitizeVisitsAndActivities,
} from './privacy';
import {
  AtlasConfigSchema,
  AtlasDataSchema,
  type AtlasConfigInput,
  type AtlasData,
} from './schema';
import type {
  IngestStats,
  InputFile,
  ParseResult,
  PrivacyReport,
} from './types';
import { extractZipJsonFiles, isZipBytes } from './zip';

export interface IngestOptions {
  geocoder: OfflineGeocoder;
  config?: AtlasConfigInput;
  synthetic?: boolean;
  generatedAt?: string;
  notice?: string;
}

export interface IngestResult {
  data: AtlasData;
  report: PrivacyReport;
  stats: IngestStats;
  warnings: string[];
  sources: Array<{
    filename: string;
    kind: ParseResult['kind'];
    visits: number;
    activities: number;
  }>;
}

export async function expandInputFiles(
  files: readonly InputFile[],
): Promise<InputFile[]> {
  const expanded: InputFile[] = [];
  for (const file of files) {
    if (isZipBytes(file.bytes) || file.name.toLowerCase().endsWith('.zip')) {
      const inner = await extractZipJsonFiles(file.bytes);
      for (const entry of inner) {
        expanded.push({
          name: `${file.name}!${entry.name}`,
          bytes: entry.bytes,
        });
      }
    } else if (file.name.toLowerCase().endsWith('.json')) {
      expanded.push(file);
    }
  }
  return expanded;
}

export async function ingestTimelineFiles(
  files: readonly InputFile[],
  options: IngestOptions,
): Promise<IngestResult> {
  const config = AtlasConfigSchema.parse(options.config ?? {});
  const jsonFiles = await expandInputFiles(files);
  const parsedResults = jsonFiles.map((file) => parseTimelineBytes(file));
  const merged = mergeTimelineSources(parsedResults);

  const homeWorkCandidates = detectHomeWorkCandidates(
    merged.visits,
    merged.profileHints,
    config.exclusionZones,
  );
  const sanitized = sanitizeVisitsAndActivities(
    merged.visits,
    merged.activities,
    config.exclusionZones,
    config.publicPlaces,
  );

  const report: PrivacyReport = {
    precision: config.precision,
    datePrecision: config.datePrecision,
    exclusionZonesCount: config.exclusionZones.length,
    excludedVisitsCount: sanitized.excludedVisitsCount,
    excludedActivitiesCount: sanitized.excludedActivitiesCount,
    strippedWaypointsCount: sanitized.strippedWaypointsCount,
    discardedWifiScans: merged.discardedWifiScans,
    discardedRawRecords: merged.discardedRecords,
    homeWorkCandidates,
    uncoveredHomeWorkCount: homeWorkCandidates.filter(
      (c) => !c.coveredByExclusion,
    ).length,
  };

  const generatedAt =
    options.generatedAt ?? new Date().toISOString().slice(0, 10);
  const rawData = aggregateTimeline({
    geocoder: options.geocoder,
    config,
    visits: sanitized.visits,
    activities: sanitized.activities,
    privacyReport: report,
    synthetic: options.synthetic ?? false,
    generatedAt,
    notice: options.notice,
  });

  // Validate schema and hard exclusion invariant before returning publishable JSON.
  const data = AtlasDataSchema.parse(rawData);
  assertNoExcludedCoordinates(data, config.exclusionZones, config.publicPlaces);

  const filesIgnored = parsedResults.filter(
    (r) =>
      r.kind === 'settings' ||
      r.kind === 'timeline-edits' ||
      r.kind === 'unknown',
  ).length;
  const stats: IngestStats = {
    filesProcessed: parsedResults.length - filesIgnored,
    filesIgnored,
    rawVisits: parsedResults.reduce((s, r) => s + r.visits.length, 0),
    rawActivities: parsedResults.reduce((s, r) => s + r.activities.length, 0),
    dedupedVisits: merged.dedupedVisits,
    dedupedActivities: merged.dedupedActivities,
    countries: data.summary.countriesCount,
    cities: data.summary.citiesCount,
    trips: data.summary.tripsCount,
    flights: data.summary.flightsCount,
    groundLegs: data.summary.groundLegsCount,
  };

  return {
    data,
    report,
    stats,
    warnings: merged.warnings,
    sources: merged.sources,
  };
}
