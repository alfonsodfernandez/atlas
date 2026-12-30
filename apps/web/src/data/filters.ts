import type { CountryEntry, CountryStyle } from '../globe/types';
import {
  buildCountryStyles,
  type AtlasIndex,
  type CitySummary,
  type CountrySummary,
  type FlightLeg,
  type GroundLeg,
  type TripSummary,
} from './atlas';

export type PlaceTypeFilter =
  'all' | 'destination' | 'base' | 'public' | 'manual';

export interface AtlasFilterState {
  year: string | null;
  continent: string | null;
  mode: string | null;
  placeType: PlaceTypeFilter;
  untilMonth: string | null;
}

export const DEFAULT_FILTERS: AtlasFilterState = {
  year: null,
  continent: null,
  mode: null,
  placeType: 'all',
  untilMonth: null,
};

export interface FilterOptions {
  years: string[];
  continents: string[];
  modes: string[];
  placeTypes: PlaceTypeFilter[];
}

export interface FilteredAtlasView {
  countries: CountrySummary[];
  countryEntries: CountryEntry[];
  countryStyles: CountryStyle[];
  cities: CitySummary[];
  trips: TripSummary[];
  flights: FlightLeg[];
  groundLegs: GroundLeg[];
  totalDays: number;
  activeFilterCount: number;
}

export interface SearchResult {
  kind: 'country' | 'city' | 'trip';
  id: string;
  title: string;
  subtitle: string;
}

export interface UrlViewState {
  country?: string;
  city?: string;
  trip?: string;
  filters: AtlasFilterState;
}

export function hasActiveFilters(state: AtlasFilterState): boolean {
  return (
    state.year !== null ||
    state.continent !== null ||
    state.mode !== null ||
    state.placeType !== 'all' ||
    state.untilMonth !== null
  );
}

export function buildTimelineMonths(start: string, end: string): string[] {
  const m1 = /^(\d{4})-(\d{2})$/.exec(start);
  const m2 = /^(\d{4})-(\d{2})$/.exec(end);
  if (!m1 || !m2) return start ? [start] : [];
  let y = Number(m1[1]);
  let m = Number(m1[2]);
  const endY = Number(m2[1]);
  const endM = Number(m2[2]);
  if (y > endY || (y === endY && m > endM)) return [start];
  const out: string[] = [];
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (out.length > 600) break;
  }
  return out;
}

export function extractFilterOptions(index: AtlasIndex): FilterOptions {
  const yearsSet = new Set<string>();
  const continentsSet = new Set<string>();
  const modesSet = new Set<string>();
  let hasPublic = false;
  let hasManual = false;

  const addRangeYears = (first: string, last: string): void => {
    const y0 = Number(first.slice(0, 4));
    const y1 = Number(last.slice(0, 4));
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) return;
    for (let y = y0; y <= y1; y += 1) yearsSet.add(String(y));
  };

  for (const c of index.data.countries) {
    continentsSet.add(c.continent);
    addRangeYears(c.firstDate, c.lastDate);
  }
  for (const city of index.data.cities) {
    if (city.isPublicPlace) hasPublic = true;
    if (city.isManual) hasManual = true;
  }
  for (const trip of index.data.trips) {
    addRangeYears(trip.startDate, trip.endDate);
    for (const m of trip.modes) modesSet.add(m);
  }
  for (const fl of index.data.flights) {
    if (fl.date.length >= 4) yearsSet.add(fl.date.slice(0, 4));
    modesSet.add('flight');
  }
  for (const leg of index.data.groundLegs) {
    if (leg.date.length >= 4) yearsSet.add(leg.date.slice(0, 4));
    modesSet.add(leg.mode);
  }

  const placeTypes: PlaceTypeFilter[] = ['all', 'destination', 'base'];
  if (hasPublic) placeTypes.push('public');
  if (hasManual) placeTypes.push('manual');

  return {
    years: [...yearsSet].sort(),
    continents: [...continentsSet].sort(),
    modes: [...modesSet].sort(),
    placeTypes,
  };
}

export function getTripConnections(
  trip: TripSummary,
  index: AtlasIndex,
): { flights: FlightLeg[]; groundLegs: GroundLeg[] } {
  const countrySet = new Set(trip.countries);
  const citySet = new Set(trip.stops.map((s) => s.cityId));
  const inRange = (d: string) => d >= trip.startDate && d <= trip.endDate;

  const flights = index.resolvedFlights.filter(
    (fl) =>
      inRange(fl.date) &&
      ((fl.fromAdm0 !== null && countrySet.has(fl.fromAdm0)) ||
        (fl.toAdm0 !== null && countrySet.has(fl.toAdm0)) ||
        (fl.fromCityId !== null && citySet.has(fl.fromCityId)) ||
        (fl.toCityId !== null && citySet.has(fl.toCityId))),
  );
  const groundLegs = index.data.groundLegs.filter(
    (leg) =>
      inRange(leg.date) &&
      (citySet.has(leg.fromCityId) ||
        citySet.has(leg.toCityId) ||
        (countrySet.has(leg.fromAdm0) && countrySet.has(leg.toAdm0))),
  );
  return { flights, groundLegs };
}

function overlapsYear(first: string, last: string, year: string): boolean {
  const f = first.slice(0, 4);
  const l = last.slice(0, 4);
  return f <= year && l >= year;
}

export function applyAtlasFilters(
  index: AtlasIndex,
  state: AtlasFilterState,
): FilteredAtlasView {
  const { year, continent, mode, placeType, untilMonth } = state;
  const activeFilterCount =
    (year !== null ? 1 : 0) +
    (continent !== null ? 1 : 0) +
    (mode !== null ? 1 : 0) +
    (placeType !== 'all' ? 1 : 0) +
    (untilMonth !== null ? 1 : 0);

  if (activeFilterCount === 0) {
    return {
      countries: index.data.countries,
      countryEntries: index.countryEntries,
      countryStyles: index.countryStyles,
      cities: index.data.cities,
      trips: index.data.trips,
      flights: index.resolvedFlights,
      groundLegs: index.data.groundLegs,
      totalDays: index.data.summary.totalDays,
      activeFilterCount: 0,
    };
  }

  const continentOfAdm0 = (adm0: string | null): string | null =>
    adm0 ? (index.countriesByAdm0.get(adm0)?.continent ?? null) : null;

  const trips = index.data.trips.filter((trip) => {
    if (placeType === 'base') return false;
    if (untilMonth && trip.startDate > untilMonth) return false;
    if (year && !overlapsYear(trip.startDate, trip.endDate, year)) return false;
    if (
      continent &&
      !(trip.continents as readonly string[]).includes(continent)
    )
      return false;
    if (mode && !(trip.modes as readonly string[]).includes(mode)) return false;
    if (placeType === 'public' || placeType === 'manual') {
      const ok = trip.stops.some((stop) => {
        const c = index.citiesById.get(stop.cityId);
        return c && (placeType === 'public' ? c.isPublicPlace : c.isManual);
      });
      if (!ok) return false;
    }
    return true;
  });

  const flights = index.resolvedFlights.filter((fl) => {
    if (placeType === 'base') return false;
    if (untilMonth && fl.date > untilMonth) return false;
    if (year && !fl.date.startsWith(year)) return false;
    if (
      continent &&
      continentOfAdm0(fl.fromAdm0) !== continent &&
      continentOfAdm0(fl.toAdm0) !== continent
    )
      return false;
    if (mode && mode !== 'flight') return false;
    return true;
  });

  const groundLegs = index.data.groundLegs.filter((leg) => {
    if (placeType === 'base') return false;
    if (untilMonth && leg.date > untilMonth) return false;
    if (year && !leg.date.startsWith(year)) return false;
    if (
      continent &&
      continentOfAdm0(leg.fromAdm0) !== continent &&
      continentOfAdm0(leg.toAdm0) !== continent
    )
      return false;
    if (mode && leg.mode !== mode) return false;
    return true;
  });

  let allowedByMode: Set<string> | null = null;
  if (mode) {
    allowedByMode = new Set<string>();
    for (const trip of trips) {
      for (const stop of trip.stops) allowedByMode.add(stop.cityId);
    }
    for (const fl of flights) {
      if (fl.fromCityId) allowedByMode.add(fl.fromCityId);
      if (fl.toCityId) allowedByMode.add(fl.toCityId);
    }
    for (const leg of groundLegs) {
      allowedByMode.add(leg.fromCityId);
      allowedByMode.add(leg.toCityId);
    }
  }

  const cities = index.data.cities.filter((city) => {
    if (untilMonth && city.firstDate > untilMonth) return false;
    if (year && !overlapsYear(city.firstDate, city.lastDate, year))
      return false;
    if (continent && city.continent !== continent) return false;
    if (placeType === 'destination' && city.isBase) return false;
    if (placeType === 'base' && !city.isBase) return false;
    if (placeType === 'public' && !city.isPublicPlace) return false;
    if (placeType === 'manual' && !city.isManual) return false;
    if (allowedByMode && !allowedByMode.has(city.id)) return false;
    return true;
  });

  const byAdm0 = new Map<
    string,
    {
      days: number;
      visits: number;
      citiesCount: number;
      first: string;
      last: string;
    }
  >();
  for (const city of cities) {
    const prev = byAdm0.get(city.adm0);
    if (!prev) {
      byAdm0.set(city.adm0, {
        days: city.days,
        visits: city.visits,
        citiesCount: 1,
        first: city.firstDate,
        last: city.lastDate,
      });
    } else {
      prev.days += city.days;
      prev.visits += city.visits;
      prev.citiesCount += 1;
      if (city.firstDate < prev.first) prev.first = city.firstDate;
      if (city.lastDate > prev.last) prev.last = city.lastDate;
    }
  }

  const countries: CountrySummary[] = [];
  for (const country of index.data.countries) {
    const agg = byAdm0.get(country.adm0);
    if (!agg) continue;
    countries.push({
      ...country,
      days: agg.days,
      visits: agg.visits,
      citiesCount: agg.citiesCount,
      firstDate: agg.first,
      lastDate: agg.last,
    });
  }
  countries.sort((a, b) => b.days - a.days || a.nameEs.localeCompare(b.nameEs));

  const totalDays = cities.reduce((sum, c) => sum + c.days, 0);

  return {
    countries,
    countryEntries: countries.map((c) => ({ code: c.adm0, id: c.mapId })),
    countryStyles: buildCountryStyles(countries),
    cities,
    trips,
    flights,
    groundLegs,
    totalDays,
    activeFilterCount,
  };
}

export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function searchAtlas(
  query: string,
  index: AtlasIndex,
  limit = 10,
): SearchResult[] {
  const q = normalizeSearch(query);
  if (!q) return [];
  const ranked: Array<{ score: number; result: SearchResult }> = [];

  for (const c of index.data.countries) {
    const fields = [c.nameEs, c.name, c.iso2, c.adm0].map(normalizeSearch);
    const exact = fields.some((f) => f === q);
    const prefix = fields.some((f) => f.startsWith(q));
    const sub = fields.some((f) => f.includes(q));
    if (exact || prefix || sub) {
      ranked.push({
        score: exact ? 0 : prefix ? 1 : 3,
        result: {
          kind: 'country',
          id: c.adm0,
          title: c.nameEs,
          subtitle: `${c.days} d · ${c.citiesCount} ciudades`,
        },
      });
    }
  }
  for (const city of index.data.cities) {
    const fields = [city.name, city.region ?? ''].map(normalizeSearch);
    const exact = fields.some((f) => f === q);
    const prefix = fields.some((f) => f.startsWith(q));
    const sub = fields.some((f) => f.includes(q));
    if (exact || prefix || sub) {
      const countryName =
        index.countriesByAdm0.get(city.adm0)?.nameEs ?? city.adm0;
      ranked.push({
        score: exact ? 0 : prefix ? 2 : 4,
        result: {
          kind: 'city',
          id: city.id,
          title: city.name,
          subtitle: `${countryName} · ${city.days} d`,
        },
      });
    }
  }
  for (const trip of index.data.trips) {
    const fields = [trip.title, ...trip.stops.map((s) => s.cityName)].map(
      normalizeSearch,
    );
    const prefix = fields.some((f) => f.startsWith(q));
    const sub = fields.some((f) => f.includes(q));
    if (prefix || sub) {
      ranked.push({
        score: prefix ? 2 : 5,
        result: {
          kind: 'trip',
          id: trip.id,
          title: trip.title,
          subtitle: `${trip.startDate} · ${trip.days} d`,
        },
      });
    }
  }

  ranked.sort(
    (a, b) => a.score - b.score || a.result.title.localeCompare(b.result.title),
  );
  return ranked.slice(0, limit).map((r) => r.result);
}

export function parseUrlState(
  search: string,
  index: AtlasIndex,
  months: readonly string[],
): UrlViewState {
  const params = new URLSearchParams(search);
  const options = extractFilterOptions(index);
  const filters: AtlasFilterState = { ...DEFAULT_FILTERS };

  const anio = params.get('anio');
  if (anio && options.years.includes(anio)) filters.year = anio;

  const cont = params.get('continente')?.toUpperCase() ?? null;
  if (cont && options.continents.includes(cont)) filters.continent = cont;

  const trans = params.get('transporte')?.toLowerCase() ?? null;
  if (trans && options.modes.includes(trans)) filters.mode = trans;

  const tipo = params.get('tipo') as PlaceTypeFilter | null;
  if (tipo && tipo !== 'all' && options.placeTypes.includes(tipo))
    filters.placeType = tipo;

  const hasta = params.get('hasta');
  if (
    hasta &&
    months.length > 0 &&
    months.includes(hasta) &&
    hasta !== months[months.length - 1]
  )
    filters.untilMonth = hasta;

  const state: UrlViewState = { filters };
  const viaje = params.get('viaje');
  const ciudad = params.get('ciudad');
  const pais = params.get('pais')?.toUpperCase();

  if (viaje && index.data.trips.some((t) => t.id === viaje)) {
    state.trip = viaje;
  } else if (ciudad && index.citiesById.has(ciudad)) {
    state.city = ciudad;
  } else if (pais) {
    const byAdm0 = index.countriesByAdm0.get(pais);
    const byIso2 = index.countriesByIso2.get(pais);
    const found = byAdm0 ?? byIso2;
    if (found) state.country = found.adm0;
  }

  return state;
}

export function serializeUrlState(
  selection:
    | { kind: 'country'; code: string }
    | { kind: 'city'; id: string }
    | { kind: 'trip'; id: string }
    | null,
  filters: AtlasFilterState,
  lastMonth: string | null,
): string {
  const params = new URLSearchParams();
  if (selection?.kind === 'country') params.set('pais', selection.code);
  else if (selection?.kind === 'city') params.set('ciudad', selection.id);
  else if (selection?.kind === 'trip') params.set('viaje', selection.id);

  if (filters.year) params.set('anio', filters.year);
  if (filters.continent) params.set('continente', filters.continent);
  if (filters.mode) params.set('transporte', filters.mode);
  if (filters.placeType !== 'all') params.set('tipo', filters.placeType);
  if (filters.untilMonth && filters.untilMonth !== lastMonth)
    params.set('hasta', filters.untilMonth);

  const out = params.toString();
  return out ? `?${out}` : '';
}
