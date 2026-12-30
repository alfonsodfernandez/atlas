import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGeocoder,
  type Admin1NamesDataset,
  type Admin1PolygonDataset,
  type AirportsDataset,
  type CitiesDataset,
  type CountriesMetaDataset,
  type CountryPolygonDataset,
  type OfflineGeocoder,
} from '@atlas/geo';

const DEFAULT_ROOT = fileURLToPath(new URL('../../', import.meta.url));

function readJson<T>(rootDir: string, relPath: string): T {
  return JSON.parse(readFileSync(resolve(rootDir, relPath), 'utf8')) as T;
}

/** Loads pinned offline geographic datasets from disk with zero network calls. */
export function loadOfflineGeocoder(rootDir = DEFAULT_ROOT): OfflineGeocoder {
  return createGeocoder({
    countriesMeta: readJson<CountriesMetaDataset>(
      rootDir,
      'packages/geo/data/countries-meta.json',
    ),
    countryPolygons: readJson<CountryPolygonDataset>(
      rootDir,
      'scripts/geo/ne-50m-countries.json',
    ),
    admin1Polygons: readJson<Admin1PolygonDataset>(
      rootDir,
      'packages/geo/data/ne-50m-admin1.json',
    ),
    admin1Names: readJson<Admin1NamesDataset>(
      rootDir,
      'packages/geo/data/admin1-names.json',
    ),
    cities: readJson<CitiesDataset>(rootDir, 'packages/geo/data/cities.json'),
    airports: readJson<AirportsDataset>(
      rootDir,
      'packages/geo/data/airports.json',
    ),
  });
}
