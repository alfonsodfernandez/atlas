import type { DetectedKind } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Detects export format from JSON structure rather than filename alone. */
export function detectFormat(data: unknown, filename = ''): DetectedKind {
  if (Array.isArray(data)) {
    if (data.length === 0) {
      return /location-history/i.test(filename)
        ? 'ios-location-history'
        : 'unknown';
    }
    const sample = data.slice(0, 10);
    const matchesIos = sample.some(
      (item) =>
        isRecord(item) &&
        'startTime' in item &&
        'endTime' in item &&
        ('visit' in item || 'activity' in item || 'timelinePath' in item),
    );
    return matchesIos ? 'ios-location-history' : 'unknown';
  }

  if (!isRecord(data)) return 'unknown';

  if (
    Array.isArray(data.semanticSegments) ||
    Array.isArray(data.rawSignals) ||
    isRecord(data.userLocationProfile)
  ) {
    return 'android-timeline';
  }
  if (Array.isArray(data.timelineObjects)) {
    return 'takeout-semantic';
  }
  if (Array.isArray(data.locations)) {
    const first = data.locations[0];
    if (
      first === undefined ||
      (isRecord(first) &&
        ('latitudeE7' in first ||
          'longitudeE7' in first ||
          'timestamp' in first ||
          'timestampMs' in first))
    ) {
      return 'takeout-records';
    }
  }
  if ('deviceSettings' in data || 'hasSetRetention' in data) {
    return 'settings';
  }
  if ('timelineEdits' in data) {
    return 'timeline-edits';
  }

  const base = filename.split(/[/\\]/).pop()?.toLowerCase() ?? '';
  if (base === 'settings.json') return 'settings';
  if (base === 'timeline edits.json' || base === 'timeline-edits.json') {
    return 'timeline-edits';
  }
  return 'unknown';
}
