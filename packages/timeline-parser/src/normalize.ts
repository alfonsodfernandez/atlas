import { isValidLatLng, type LatLng } from '@atlas/geo';
import type { SemanticPlaceRole, TransportMode } from './types';

const MIN_TIMESTAMP_MS = Date.UTC(2005, 0, 1);
const MAX_TIMESTAMP_MS = Date.UTC(2100, 0, 1);

const ISO_OFFSET_RE = /([+-])(\d{2}):?(\d{2})$/;

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function fromE7(latE7: unknown, lngE7: unknown): LatLng | null {
  if (typeof latE7 !== 'number' || typeof lngE7 !== 'number') return null;
  if (!Number.isFinite(latE7) || !Number.isFinite(lngE7)) return null;
  const lat = latE7 / 1e7;
  const lng = lngE7 / 1e7;
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

/** Parses Android ("lat°, lng°" / mojibake "Â°") and iOS ("geo:lat,lng") strings. */
export function parseLatLngString(value: unknown): LatLng | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .trim()
    .replace(/^geo:/i, '')
    .replaceAll('Â°', '')
    .replaceAll('°', '');
  const parts = cleaned.split(',');
  if (parts.length !== 2) return null;
  const lat = Number.parseFloat(parts[0]!.trim());
  const lng = Number.parseFloat(parts[1]!.trim());
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

export function parseNumberLike(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number.parseFloat(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseUtcOffsetMinutes(iso: string): number | null {
  if (iso.endsWith('Z') || iso.endsWith('z')) return 0;
  const match = ISO_OFFSET_RE.exec(iso.trim());
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const hours = Number.parseInt(match[2]!, 10);
  const mins = Number.parseInt(match[3]!, 10);
  if (hours > 14 || mins >= 60) return null;
  return sign * (hours * 60 + mins);
}

export interface ParsedTimestamp {
  ms: number;
  offsetMin: number | null;
}

export function parseTimestamp(
  value: unknown,
  explicitOffsetMin?: unknown,
): ParsedTimestamp | null {
  let ms = NaN;
  let offsetMin: number | null = null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{12,15}$/.test(trimmed)) {
      ms = Number(trimmed);
      offsetMin = 0;
    } else if (/^\d{9,11}$/.test(trimmed)) {
      ms = Number(trimmed) * 1000;
      offsetMin = 0;
    } else {
      ms = Date.parse(trimmed);
      offsetMin = parseUtcOffsetMinutes(trimmed);
    }
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    ms = value > 1e11 ? value : value * 1000;
    offsetMin = 0;
  }
  if (!Number.isFinite(ms) || ms < MIN_TIMESTAMP_MS || ms > MAX_TIMESTAMP_MS) {
    return null;
  }
  const explicit = parseNumberLike(explicitOffsetMin);
  if (explicit !== null && explicit >= -840 && explicit <= 840) {
    offsetMin = Math.round(explicit);
  }
  return { ms, offsetMin };
}

export function normalizeTransportMode(raw: unknown): TransportMode {
  if (typeof raw !== 'string') return 'other';
  const key = raw.trim().toUpperCase().replaceAll(' ', '_');
  if (key.includes('FLY')) return 'flight';
  if (
    key.includes('TRAIN') ||
    key.includes('SUBWAY') ||
    key.includes('TRAM') ||
    key.includes('RAIL')
  ) {
    return 'train';
  }
  if (key.includes('BUS')) return 'bus';
  if (key.includes('TAXI')) return 'taxi';
  if (
    key.includes('PASSENGER_VEHICLE') ||
    key === 'IN_VEHICLE' ||
    key === 'IN_ROAD_VEHICLE' ||
    key.includes('DRIVE') ||
    key.includes('MOTORCYCL')
  ) {
    return 'car';
  }
  if (key.includes('FERRY') || key.includes('BOAT') || key.includes('SAIL')) {
    return 'ferry';
  }
  if (key.includes('CYCL') || key.includes('BICYCL')) return 'cycling';
  if (
    key.includes('WALK') ||
    key.includes('HIK') ||
    key.includes('RUN') ||
    key.includes('ON_FOOT')
  ) {
    return 'walking';
  }
  return 'other';
}

export function normalizeSemanticRole(raw: unknown): SemanticPlaceRole {
  if (typeof raw !== 'string') return 'other';
  const key = raw.trim().toUpperCase();
  if (key.includes('HOME')) return 'home';
  if (key.includes('WORK')) return 'work';
  return 'other';
}

export function formatLocalCalendarDay(
  ms: number,
  offsetMin: number | null,
): string {
  const shifted = new Date(ms + (offsetMin ?? 0) * 60_000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function localHourOfDay(ms: number, offsetMin: number | null): number {
  return new Date(ms + (offsetMin ?? 0) * 60_000).getUTCHours();
}

export function localDayOfWeek(ms: number, offsetMin: number | null): number {
  return new Date(ms + (offsetMin ?? 0) * 60_000).getUTCDay();
}

export function enumerateCalendarDays(
  startMs: number,
  endMs: number,
  offsetMin: number | null,
): string[] {
  const days: string[] = [];
  const startDay = formatLocalCalendarDay(startMs, offsetMin);
  const endDay = formatLocalCalendarDay(
    Math.max(startMs, endMs - 1),
    offsetMin,
  );
  const cursor = new Date(`${startDay}T00:00:00Z`);
  const limit = Date.parse(`${endDay}T00:00:00Z`);
  let guard = 0;
  while (cursor.getTime() <= limit && guard < 4000) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return days;
}

export function reduceDate(
  dayIso: string,
  precision: 'day' | 'month' | 'year',
): string {
  if (precision === 'year') return dayIso.slice(0, 4);
  if (precision === 'month') return dayIso.slice(0, 7);
  return dayIso.slice(0, 10);
}

export function slugifyId(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
