import type {
  CitySummary,
  CountrySummary,
  FlightLeg,
  GroundLeg,
  TripSummary,
} from '@atlas/timeline-parser';
import type { AtlasData } from '@atlas/timeline-parser';
import type { CountryEntry, CountryStyle } from '../globe/types';

export type {
  AtlasData,
  CitySummary,
  CountrySummary,
  FlightLeg,
  GroundLeg,
  TripSummary,
};

export interface CountryFocus {
  longitude: number;
  latitude: number;
  span: number;
}

export interface AtlasIndex {
  data: AtlasData;
  countriesByAdm0: Map<string, CountrySummary>;
  countriesByMapId: Map<number, CountrySummary>;
  countriesByIso2: Map<string, CountrySummary>;
  citiesById: Map<string, CitySummary>;
  citiesByAdm0: Map<string, CitySummary[]>;
  tripsByAdm0: Map<string, TripSummary[]>;
  tripsByCityId: Map<string, TripSummary[]>;
  flightsByAdm0: Map<string, FlightLeg[]>;
  flightsByCityId: Map<string, FlightLeg[]>;
  resolvedFlights: FlightLeg[];
  groundByAdm0: Map<string, GroundLeg[]>;
  groundByCityId: Map<string, GroundLeg[]>;
  focusByAdm0: Map<string, CountryFocus>;
  countryEntries: CountryEntry[];
  countryStyles: CountryStyle[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isLatLng = (lat: unknown, lng: unknown): boolean =>
  isNum(lat) &&
  isNum(lng) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180;
const isMapId = (v: unknown): v is number =>
  isNum(v) && Number.isInteger(v) && v >= 1 && v <= 242;

/** Lightweight runtime guard without bundling Zod into apps/web. */
export function parseAtlasData(raw: unknown): AtlasData {
  if (!isObj(raw) || raw.schemaVersion !== 1 || !isObj(raw.summary)) {
    throw new Error('Esquema atlas.json no válido.');
  }
  const { countries, cities, trips, flights, groundLegs } = raw;
  if (
    !Array.isArray(countries) ||
    !Array.isArray(cities) ||
    !Array.isArray(trips) ||
    !Array.isArray(flights) ||
    !Array.isArray(groundLegs)
  ) {
    throw new Error('Faltan colecciones en atlas.json.');
  }
  for (const c of countries) {
    if (
      !isObj(c) ||
      typeof c.adm0 !== 'string' ||
      typeof c.iso2 !== 'string' ||
      typeof c.nameEs !== 'string' ||
      !isMapId(c.mapId) ||
      !isNum(c.days) ||
      c.days < 0
    ) {
      throw new Error('País no válido en atlas.json.');
    }
  }
  for (const city of cities) {
    if (
      !isObj(city) ||
      typeof city.id !== 'string' ||
      typeof city.name !== 'string' ||
      typeof city.adm0 !== 'string' ||
      !isMapId(city.mapId) ||
      !isLatLng(city.lat, city.lng) ||
      !isNum(city.days)
    ) {
      throw new Error('Ciudad no válida en atlas.json.');
    }
  }
  for (const fl of flights) {
    if (
      !isObj(fl) ||
      typeof fl.id !== 'string' ||
      !isLatLng(fl.fromLat, fl.fromLng) ||
      !isLatLng(fl.toLat, fl.toLng)
    ) {
      throw new Error('Vuelo no válido en atlas.json.');
    }
  }
  for (const leg of groundLegs) {
    if (
      !isObj(leg) ||
      typeof leg.id !== 'string' ||
      !isLatLng(leg.fromLat, leg.fromLng) ||
      !isLatLng(leg.toLat, leg.toLng)
    ) {
      throw new Error('Trayecto no válido en atlas.json.');
    }
  }
  return raw as AtlasData;
}

export async function fetchAtlasData(signal: AbortSignal): Promise<AtlasData> {
  const url = `${import.meta.env.BASE_URL}data/atlas.json?v=${__ATLAS_DATA_V__}`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseAtlasData(await response.json());
}

const STOP_LOW: readonly [number, number, number] = [228, 181, 152];
const STOP_MID: readonly [number, number, number] = [197, 95, 62];
const STOP_HIGH: readonly [number, number, number] = [142, 54, 28];

const lerp = (a: number, b: number, t: number): number =>
  Math.round(a + (b - a) * t);

/** Editorial terracotta log-normalized choropleth ramp; every stop stays warm (r > g*1.08 && g > b*1.1). */
export function buildCountryStyles(
  countries: readonly CountrySummary[],
): CountryStyle[] {
  const maxDays = countries.reduce((m, c) => Math.max(m, c.days), 1);
  const denom = Math.log1p(maxDays) || 1;
  return countries.map((country) => {
    const rawT = Math.log1p(Math.max(0, country.days)) / denom;
    const t = Math.max(0.18, Math.min(1, rawT));
    const u = t <= 0.55 ? t / 0.55 : (t - 0.55) / 0.45;
    const a = t <= 0.55 ? STOP_LOW : STOP_MID;
    const b = t <= 0.55 ? STOP_MID : STOP_HIGH;
    return {
      id: country.mapId,
      color: [
        lerp(a[0], b[0], u),
        lerp(a[1], b[1], u),
        lerp(a[2], b[2], u),
      ] as const,
      alpha: 0.88 + 0.12 * t,
    };
  });
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export function computeCountryFocus(
  cities: readonly CitySummary[],
): CountryFocus {
  if (cities.length === 0) return { longitude: 0, latitude: 20, span: 16 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const c of cities) {
    const lon = c.lng * DEG;
    const lat = c.lat * DEG;
    const cos = Math.cos(lat);
    x += cos * Math.cos(lon);
    y += Math.sin(lat);
    z += cos * Math.sin(lon);
  }
  const len = Math.hypot(x, y, z) || 1;
  x /= len;
  y /= len;
  z /= len;
  const longitude = Math.atan2(z, x) * RAD;
  const latitude = Math.atan2(y, Math.hypot(x, z)) * RAD;
  if (cities.length === 1) return { longitude, latitude, span: 16 };
  let maxSpread = 0;
  for (const c of cities) {
    const dLon = Math.abs(((c.lng - longitude + 540) % 360) - 180);
    const dLat = Math.abs(c.lat - latitude);
    const spread = Math.hypot(dLon * Math.cos(latitude * DEG), dLat) * 2.4;
    if (spread > maxSpread) maxSpread = spread;
  }
  return {
    longitude,
    latitude,
    span: Math.max(10, Math.min(38, Math.max(14, maxSpread))),
  };
}

const EARTH_RADIUS_KM = 6371;

function distanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = (lat2 - lat1) * DEG;
  const dLng = (lng2 - lng1) * DEG;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function resolveCityId(
  cityId: string | null | undefined,
  adm0: string | null | undefined,
  lat: number,
  lng: number,
  citiesById: Map<string, CitySummary>,
  citiesByAdm0: Map<string, CitySummary[]>,
): string | null {
  if (cityId && citiesById.has(cityId)) return cityId;
  if (!adm0) return null;
  const candidates = citiesByAdm0.get(adm0);
  if (!candidates || candidates.length === 0) return null;
  let best: CitySummary | null = null;
  let bestKm = 55;
  for (const c of candidates) {
    const km = distanceKm(lat, lng, c.lat, c.lng);
    if (km <= bestKm) {
      bestKm = km;
      best = c;
    }
  }
  return best?.id ?? null;
}

function pushUnique<T extends { id: string }>(
  map: Map<string, T[]>,
  key: string | null | undefined,
  item: T,
): void {
  if (!key) return;
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  if (!list.some((existing) => existing.id === item.id)) list.push(item);
}

export function buildAtlasIndex(data: AtlasData): AtlasIndex {
  const countriesByAdm0 = new Map<string, CountrySummary>();
  const countriesByMapId = new Map<number, CountrySummary>();
  const countriesByIso2 = new Map<string, CountrySummary>();
  const citiesById = new Map<string, CitySummary>();
  const citiesByAdm0 = new Map<string, CitySummary[]>();
  const tripsByAdm0 = new Map<string, TripSummary[]>();
  const tripsByCityId = new Map<string, TripSummary[]>();
  const flightsByAdm0 = new Map<string, FlightLeg[]>();
  const flightsByCityId = new Map<string, FlightLeg[]>();
  const groundByAdm0 = new Map<string, GroundLeg[]>();
  const groundByCityId = new Map<string, GroundLeg[]>();
  const focusByAdm0 = new Map<string, CountryFocus>();

  for (const country of data.countries) {
    countriesByAdm0.set(country.adm0, country);
    countriesByMapId.set(country.mapId, country);
    countriesByIso2.set(country.iso2, country);
  }
  for (const city of data.cities) {
    citiesById.set(city.id, city);
    pushUnique(citiesByAdm0, city.adm0, city);
  }
  for (const country of data.countries) {
    focusByAdm0.set(
      country.adm0,
      computeCountryFocus(citiesByAdm0.get(country.adm0) ?? []),
    );
  }
  for (const trip of data.trips) {
    for (const adm0 of trip.countries) pushUnique(tripsByAdm0, adm0, trip);
    for (const stop of trip.stops) pushUnique(tripsByCityId, stop.cityId, trip);
  }
  const resolvedFlights: FlightLeg[] = [];
  for (const flight of data.flights) {
    pushUnique(flightsByAdm0, flight.fromAdm0, flight);
    pushUnique(flightsByAdm0, flight.toAdm0, flight);
    const fromId = resolveCityId(
      flight.fromCityId,
      flight.fromAdm0,
      flight.fromLat,
      flight.fromLng,
      citiesById,
      citiesByAdm0,
    );
    const toId = resolveCityId(
      flight.toCityId,
      flight.toAdm0,
      flight.toLat,
      flight.toLng,
      citiesById,
      citiesByAdm0,
    );
    pushUnique(flightsByCityId, fromId, flight);
    pushUnique(flightsByCityId, toId, flight);
    resolvedFlights.push({
      ...flight,
      fromCityId: fromId ?? flight.fromCityId,
      toCityId: toId ?? flight.toCityId,
    });
  }
  for (const leg of data.groundLegs) {
    pushUnique(groundByAdm0, leg.fromAdm0, leg);
    pushUnique(groundByAdm0, leg.toAdm0, leg);
    pushUnique(groundByCityId, leg.fromCityId, leg);
    pushUnique(groundByCityId, leg.toCityId, leg);
  }

  return {
    data,
    countriesByAdm0,
    countriesByMapId,
    countriesByIso2,
    citiesById,
    citiesByAdm0,
    tripsByAdm0,
    tripsByCityId,
    flightsByAdm0,
    flightsByCityId,
    resolvedFlights,
    groundByAdm0,
    groundByCityId,
    focusByAdm0,
    countryEntries: data.countries.map((c) => ({ code: c.adm0, id: c.mapId })),
    countryStyles: buildCountryStyles(data.countries),
  };
}

export const computeCitiesFocus = computeCountryFocus;
