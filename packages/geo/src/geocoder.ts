import {
  decodeDeltaPolygons,
  isValidLatLng,
  minDistanceToPolygonsKm,
  pointInBounds,
  pointInDecodedPolygon,
  type DecodedPolygon,
  type PolygonBounds,
} from './math';
import { SpatialGrid } from './spatial';
import type {
  AirportMatch,
  AirportRecord,
  CityMatch,
  CityRecord,
  CountryMeta,
  GeocodeOptions,
  GeocodeResult,
  GeoDatasets,
  LatLng,
  OfflineGeocoder,
} from './types';

interface IndexedCountry {
  meta: CountryMeta;
  polygons: DecodedPolygon[];
  bounds: PolygonBounds;
}

interface IndexedAdmin1 {
  code: string;
  name: string;
  adm0: string;
  polygons: DecodedPolygon[];
  bounds: PolygonBounds;
}

const OCEAN_RESULT: GeocodeResult = {
  country: null,
  region: null,
  regionCode: null,
  city: null,
  continent: null,
  isOcean: true,
};

function selectBestCity(
  candidates: Array<{ item: CityRecord; distanceKm: number }>,
): CityMatch | null {
  if (candidates.length === 0) return null;
  let best: CityMatch | null = null;
  let bestScore = Infinity;
  for (const { item, distanceKm } of candidates) {
    const metroScale = Math.max(0, Math.min(1, (20 - distanceKm) / 10));
    const popBonus =
      4 * metroScale * Math.log10(Math.max(item.pop, 15_000) / 15_000);
    const score = distanceKm - popBonus;
    if (score < bestScore) {
      bestScore = score;
      best = { ...item, distanceKm };
    }
  }
  return best;
}

export function createGeocoder(datasets: GeoDatasets): OfflineGeocoder {
  const countries = datasets.countriesMeta.countries;
  const byAdm0 = new Map<string, CountryMeta>();
  const byIso2 = new Map<string, CountryMeta>();
  for (const country of countries) {
    byAdm0.set(country.adm0, country);
    const existing = byIso2.get(country.iso2);
    if (
      !existing ||
      (country.adm0 === country.iso3 && existing.adm0 !== existing.iso3)
    ) {
      byIso2.set(country.iso2, country);
    }
  }

  const indexedCountries: IndexedCountry[] = [];
  for (const feature of datasets.countryPolygons.features) {
    const meta = byAdm0.get(feature.id);
    if (!meta) continue;
    const decoded = decodeDeltaPolygons(
      feature.polygons,
      datasets.countryPolygons.scale,
    );
    if (decoded.polygons.length > 0) {
      indexedCountries.push({
        meta,
        polygons: decoded.polygons,
        bounds: decoded.bounds,
      });
    }
  }

  const admin1ByAdm0 = new Map<string, IndexedAdmin1[]>();
  for (const feature of datasets.admin1Polygons.features) {
    const decoded = decodeDeltaPolygons(
      feature.polygons,
      datasets.admin1Polygons.scale,
    );
    if (decoded.polygons.length === 0) continue;
    let list = admin1ByAdm0.get(feature.adm0);
    if (!list) {
      list = [];
      admin1ByAdm0.set(feature.adm0, list);
    }
    list.push({
      code: feature.code,
      name: feature.name,
      adm0: feature.adm0,
      polygons: decoded.polygons,
      bounds: decoded.bounds,
    });
  }

  const cities: CityRecord[] = datasets.cities.rows.map((row) => ({
    id: row[0],
    name: row[1],
    iso2: row[2],
    admin1: row[3],
    lat: row[4] / 1e4,
    lng: row[5] / 1e4,
    pop: row[6],
  }));
  const cityGrid = new SpatialGrid(cities);

  const airports: AirportRecord[] = datasets.airports.rows.map((row) => ({
    iata: row[0],
    icao: row[1],
    name: row[2],
    iso2: row[3],
    municipality: row[4],
    lat: row[5] / 1e4,
    lng: row[6] / 1e4,
    size: row[7],
  }));
  const airportGrid = new SpatialGrid(airports);
  const airportsByIata = new Map<string, AirportRecord>();
  for (const airport of airports) {
    if (!airportsByIata.has(airport.iata)) {
      airportsByIata.set(airport.iata, airport);
    }
  }

  function findCountryExact(lat: number, lng: number): CountryMeta | null {
    for (const entry of indexedCountries) {
      if (!pointInBounds(lng, lat, entry.bounds)) continue;
      for (const poly of entry.polygons) {
        if (pointInDecodedPolygon(lng, lat, poly)) return entry.meta;
      }
    }
    return null;
  }

  function findCountryCoastal(
    lat: number,
    lng: number,
    maxKm: number,
  ): CountryMeta | null {
    const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
    const padDeg = maxKm / (110.574 * cosLat) + 0.05;
    let best: { meta: CountryMeta; dist: number } | null = null;
    for (const entry of indexedCountries) {
      if (!pointInBounds(lng, lat, entry.bounds, padDeg)) continue;
      const dist = minDistanceToPolygonsKm(lat, lng, entry.polygons, padDeg);
      if (dist <= maxKm && (!best || dist < best.dist)) {
        best = { meta: entry.meta, dist };
      }
    }
    return best ? best.meta : null;
  }

  function findAdmin1Polygon(
    adm0: string,
    lat: number,
    lng: number,
  ): { code: string; name: string } | null {
    const entries = admin1ByAdm0.get(adm0);
    if (!entries) return null;
    for (const entry of entries) {
      if (!pointInBounds(lng, lat, entry.bounds)) continue;
      for (const poly of entry.polygons) {
        if (pointInDecodedPolygon(lng, lat, poly)) {
          return { code: entry.code, name: entry.name };
        }
      }
    }
    return null;
  }

  function geocode(point: LatLng, options?: GeocodeOptions): GeocodeResult {
    if (!isValidLatLng(point.lat, point.lng)) return OCEAN_RESULT;
    const maxCityDistanceKm = options?.maxCityDistanceKm ?? 75;
    const coastalSnapKm = options?.coastalSnapKm ?? 12;

    let country = findCountryExact(point.lat, point.lng);
    if (!country && coastalSnapKm > 0) {
      country = findCountryCoastal(point.lat, point.lng, coastalSnapKm);
    }
    if (!country) {
      const nearbyCity = cityGrid.nearest(point, 8);
      if (nearbyCity) {
        country = byIso2.get(nearbyCity.item.iso2) ?? null;
      }
    }
    if (!country) return OCEAN_RESULT;

    const candidates = cityGrid.withinRadius(point, maxCityDistanceKm);
    const sameCountry = candidates.filter((c) => c.item.iso2 === country.iso2);
    const city = selectBestCity(
      sameCountry.length > 0 ? sameCountry : candidates,
    );

    const admin1Poly = findAdmin1Polygon(country.adm0, point.lat, point.lng);
    let region: string | null = admin1Poly?.name ?? null;
    let regionCode: string | null = admin1Poly?.code ?? null;
    if (!region && city && city.admin1) {
      const key = `${city.iso2}.${city.admin1}`;
      region = datasets.admin1Names.names[key] ?? null;
      regionCode = region ? key : null;
    }

    return {
      country,
      region,
      regionCode,
      city,
      continent: country.continent,
      isOcean: false,
    };
  }

  function findNearestAirport(point: LatLng, maxKm = 25): AirportMatch | null {
    if (!isValidLatLng(point.lat, point.lng)) return null;
    const candidates = airportGrid.withinRadius(point, maxKm);
    if (candidates.length === 0) return null;
    const largeClose = candidates
      .filter((c) => c.item.size === 'L' && c.distanceKm <= Math.min(15, maxKm))
      .sort((a, b) => a.distanceKm - b.distanceKm);
    if (largeClose[0]) {
      return { ...largeClose[0].item, distanceKm: largeClose[0].distanceKm };
    }
    candidates.sort((a, b) => a.distanceKm - b.distanceKm);
    const best = candidates[0]!;
    return { ...best.item, distanceKm: best.distanceKm };
  }

  return {
    geocode,
    findNearestAirport,
    findAirportByIata: (iata) =>
      airportsByIata.get(iata.trim().toUpperCase()) ?? null,
    getCountryByAdm0: (adm0) => byAdm0.get(adm0.trim().toUpperCase()) ?? null,
    getCountryByIso2: (iso2) => byIso2.get(iso2.trim().toUpperCase()) ?? null,
    listCountries: () => countries,
  };
}
