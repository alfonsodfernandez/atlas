import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createGeocoder,
  haversineKm,
  type Admin1NamesDataset,
  type Admin1PolygonDataset,
  type AirportsDataset,
  type CitiesDataset,
  type CountriesMetaDataset,
  type CountryPolygonDataset,
} from '@atlas/geo';
import {
  assertNoExcludedCoordinates,
  AtlasDataSchema,
  buildSyntheticTimelineInputs,
  createZipBytes,
  ingestTimelineFiles,
  SYNTHETIC_DEFAULT_CONFIG,
  SYNTHETIC_HOME,
  SYNTHETIC_WORK,
} from '../src/index';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const readJson = <T>(relPath: string): T =>
  JSON.parse(readFileSync(resolve(root, relPath), 'utf8')) as T;

const geocoder = createGeocoder({
  countriesMeta: readJson<CountriesMetaDataset>(
    'packages/geo/data/countries-meta.json',
  ),
  countryPolygons: readJson<CountryPolygonDataset>(
    'scripts/geo/ne-50m-countries.json',
  ),
  admin1Polygons: readJson<Admin1PolygonDataset>(
    'packages/geo/data/ne-50m-admin1.json',
  ),
  admin1Names: readJson<Admin1NamesDataset>(
    'packages/geo/data/admin1-names.json',
  ),
  cities: readJson<CitiesDataset>('packages/geo/data/cities.json'),
  airports: readJson<AirportsDataset>('packages/geo/data/airports.json'),
});

describe('pipeline integral @atlas/timeline-parser', () => {
  it('procesa muestras sintéticas de los 4 formatos, deduplica y valida con Zod', async () => {
    const inputs = buildSyntheticTimelineInputs();
    const result = await ingestTimelineFiles(inputs, {
      geocoder,
      config: SYNTHETIC_DEFAULT_CONFIG,
      synthetic: true,
      generatedAt: '2026-06-30',
      notice:
        'Datos sintéticos inventados para desarrollo; no representan el historial de Alfonso.',
    });

    const parsed = AtlasDataSchema.parse(result.data);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.synthetic).toBe(true);
    expect(result.stats.filesProcessed).toBe(4);
    expect(result.stats.filesIgnored).toBe(1); // synthetic-settings.json
    expect(result.stats.dedupedVisits).toBeGreaterThanOrEqual(2); // Lisbon + Kyoto overlaps
    expect(result.report.discardedWifiScans).toBe(1);
    expect(result.report.excludedVisitsCount).toBeGreaterThan(0);

    // Countries & canonical IDs synced with the WebGL globe.
    const adm0Set = new Set(parsed.countries.map((c) => c.adm0));
    for (const code of [
      'ESP',
      'PRT',
      'FRA',
      'NLD',
      'ITA',
      'GBR',
      'JPN',
      'MEX',
      'USA',
    ]) {
      expect(adm0Set.has(code)).toBe(true);
    }
    expect(parsed.countries.find((c) => c.adm0 === 'ESP')?.mapId).toBe(67);
    expect(parsed.countries.find((c) => c.adm0 === 'MEX')?.mapId).toBe(140);
    expect(parsed.countries.find((c) => c.adm0 === 'JPN')?.mapId).toBe(111);

    // Trips & flights with resolved IATA codes.
    expect(parsed.trips).toHaveLength(8);
    const iatas = new Set(
      parsed.flights.flatMap((f) => [f.fromIata, f.toIata]).filter(Boolean),
    );
    for (const code of [
      'MAD',
      'CDG',
      'AMS',
      'FCO',
      'LHR',
      'HND',
      'KIX',
      'MEX',
      'JFK',
    ]) {
      expect(iatas.has(code)).toBe(true);
    }

    // No published date may contain exact hours or timestamps.
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toMatch(/T\d{2}:\d{2}/);
    // Home/work candidates are detected and reported covered by default synthetic config.
    expect(result.report.homeWorkCandidates.length).toBeGreaterThanOrEqual(2);
    expect(result.report.uncoveredHomeWorkCount).toBe(0);
    // Hard invariant: zero excluded coordinates leak.
    expect(() =>
      assertNoExcludedCoordinates(
        parsed,
        SYNTHETIC_DEFAULT_CONFIG.exclusionZones ?? [],
        [],
      ),
    ).not.toThrow();
    for (const city of parsed.cities) {
      expect(haversineKm(city, SYNTHETIC_HOME)).toBeGreaterThan(0.6);
      expect(haversineKm(city, SYNTHETIC_WORK)).toBeGreaterThan(0.5);
    }
  });

  it('funciona desde un ZIP en memoria y bloquea zonas poligonales y waypoints cercanos', async () => {
    const privatePoly = {
      type: 'polygon' as const,
      name: 'Barrio privado sintético',
      coordinates: [
        { lat: 40.44, lng: -3.67 },
        { lat: 40.44, lng: -3.64 },
        { lat: 40.46, lng: -3.64 },
        { lat: 40.46, lng: -3.67 },
      ],
    };
    const inputs = buildSyntheticTimelineInputs();
    const zipBytes = createZipBytes(inputs);
    const res = await ingestTimelineFiles(
      [{ name: 'synthetic-archive.zip', bytes: zipBytes }],
      {
        geocoder,
        config: {
          precision: 'city',
          datePrecision: 'month',
          exclusionZones: [privatePoly],
          base: 'Madrid',
        },
        synthetic: true,
        generatedAt: '2026-06-30',
      },
    );

    expect(res.report.excludedVisitsCount).toBeGreaterThan(0);
    expect(res.report.uncoveredHomeWorkCount).toBeGreaterThanOrEqual(1); // SYNTHETIC_WORK not in polygon
    expect(() =>
      assertNoExcludedCoordinates(res.data, [privatePoly], []),
    ).not.toThrow();
  });

  it('separa escalas breves de aeropuerto (< 4 h) como layoverIatas', async () => {
    const tripWithLayover = [
      {
        startTime: '2025-05-01T10:00:00.000+02:00',
        endTime: '2025-05-02T20:00:00.000+02:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:40.4168,-3.7038' },
        },
      },
      {
        startTime: '2025-05-03T08:00:00.000+02:00',
        endTime: '2025-05-03T10:00:00.000+02:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:49.0097,2.5479' }, // CDG 2h layover
        },
      },
      {
        startTime: '2025-05-03T14:00:00.000+09:00',
        endTime: '2025-05-08T18:00:00.000+09:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:35.6762,139.6503' },
        },
      },
      {
        startTime: '2025-05-09T10:00:00.000+02:00',
        endTime: '2025-05-12T10:00:00.000+02:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:40.4168,-3.7038' },
        },
      },
    ];
    const res = await ingestTimelineFiles(
      [
        {
          name: 'layover.json',
          bytes: new TextEncoder().encode(JSON.stringify(tripWithLayover)),
        },
      ],
      {
        geocoder,
        config: { base: 'Madrid', datePrecision: 'day' },
        synthetic: true,
        generatedAt: '2025-05-15',
      },
    );
    expect(res.data.trips).toHaveLength(1);
    expect(res.data.trips[0]?.layoverIatas).toContain('CDG');
    expect(res.data.trips[0]?.stops.map((s) => s.cityName)).toEqual(['Tokyo']);
  });

  it('assertNoExcludedCoordinates rechaza una salida que filtre un punto excluido', async () => {
    const res = await ingestTimelineFiles(buildSyntheticTimelineInputs(), {
      geocoder,
      config: { base: 'Madrid', datePrecision: 'month' },
      synthetic: true,
      generatedAt: '2026-06-30',
    });
    const badZone = {
      type: 'circle' as const,
      lat: 40.4168,
      lng: -3.7038,
      radiusKm: 2,
    };
    expect(() => assertNoExcludedCoordinates(res.data, [badZone], [])).toThrow(
      /Privacidad/,
    );
  });

  it('divide viajes separados por un hueco mayor de 3 días sin visita base intermedia', async () => {
    const gapped = [
      {
        startTime: '2025-02-01T10:00:00.000+01:00',
        endTime: '2025-02-15T20:00:00.000+01:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:40.4168,-3.7038' },
        },
      },
      {
        startTime: '2025-03-01T10:00:00.000+00:00',
        endTime: '2025-03-04T18:00:00.000+00:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:38.7223,-9.1393' },
        },
      },
      {
        startTime: '2025-05-10T10:00:00.000+02:00',
        endTime: '2025-05-13T18:00:00.000+02:00',
        visit: {
          probability: 0.9,
          topCandidate: { placeLocation: 'geo:48.8566,2.3522' },
        },
      },
    ];
    const res = await ingestTimelineFiles(
      [
        {
          name: 'gapped.json',
          bytes: new TextEncoder().encode(JSON.stringify(gapped)),
        },
      ],
      {
        geocoder,
        config: { base: 'Madrid', datePrecision: 'month' },
        synthetic: true,
        generatedAt: '2025-06-01',
      },
    );
    expect(res.data.trips).toHaveLength(2);
    expect(res.data.trips.map((t) => t.title)).toEqual(['Lisbon', 'Paris']);
  });
});
