import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createGeocoder,
  haversineKm,
  pointInPolygon2D,
  type Admin1NamesDataset,
  type Admin1PolygonDataset,
  type AirportsDataset,
  type CitiesDataset,
  type CountriesMetaDataset,
  type CountryPolygonDataset,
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

describe('geocodificador offline @atlas/geo', () => {
  it('mantiene 242 países e IDs canónicos sincronizados con el globo', () => {
    expect(geocoder.listCountries()).toHaveLength(242);
    expect(geocoder.getCountryByAdm0('ESP')?.mapId).toBe(67);
    expect(geocoder.getCountryByAdm0('MEX')?.mapId).toBe(140);
    expect(geocoder.getCountryByAdm0('JPN')?.mapId).toBe(111);
    expect(geocoder.getCountryByIso2('AU')?.adm0).toBe('AUS');
    expect(geocoder.getCountryByIso2('FR')?.adm0).toBe('FRA');
  });

  it.each([
    ['Madrid', 40.4168, -3.7038, 'ESP', 67, 'EU', 'Madrid'],
    ['Barcelona', 41.3888, 2.159, 'ESP', 67, 'EU', 'Barcelona'],
    ['Lisboa', 38.7223, -9.1393, 'PRT', 178, 'EU', 'Lisbon'],
    ['París', 48.8566, 2.3522, 'FRA', 73, 'EU', 'Paris'],
    ['Roma', 41.9028, 12.4964, 'ITA', 107, 'EU', 'Rome'],
    ['Londres', 51.5074, -0.1278, 'GBR', 77, 'EU', 'London'],
    ['Ámsterdam', 52.3676, 4.9041, 'NLD', 162, 'EU', 'Amsterdam'],
    ['Tokio', 35.6762, 139.6503, 'JPN', 111, 'AS', 'Tokyo'],
    ['Kioto', 35.0116, 135.7681, 'JPN', 111, 'AS', 'Kyoto'],
    ['Ciudad de México', 19.4326, -99.1332, 'MEX', 140, 'NA', 'Mexico City'],
    ['Oaxaca', 17.0732, -96.7266, 'MEX', 140, 'NA', 'Oaxaca'],
    ['Nueva York', 40.7128, -74.006, 'USA', 228, 'NA', 'New York'],
  ])(
    'geocodifica %s en su país, continente y ciudad',
    (_label, lat, lng, adm0, mapId, continent, expectedCity) => {
      const result = geocoder.geocode({ lat, lng });
      expect(result.isOcean).toBe(false);
      expect(result.country?.adm0).toBe(adm0);
      expect(result.country?.mapId).toBe(mapId);
      expect(result.continent).toBe(continent);
      expect(result.city?.name).toContain(expectedCity);
      expect(result.region).toBeTruthy();
    },
  );

  it.each([
    ['Badajoz', 38.8794, -6.9707, 'ESP', 'ES'],
    ['Elvas', 38.8803, -7.1636, 'PRT', 'PT'],
    ['Irún', 43.3378, -1.7888, 'ESP', 'ES'],
    ['Hendaya', 43.3596, -1.7745, 'FRA', 'FR'],
    ['Tijuana', 32.5149, -117.0382, 'MEX', 'MX'],
    ['San Diego', 32.7157, -117.1611, 'USA', 'US'],
  ])(
    'respeta la frontera en %s sin saltar al país vecino',
    (_label, lat, lng, adm0, iso2) => {
      const result = geocoder.geocode({ lat, lng });
      expect(result.country?.adm0).toBe(adm0);
      expect(result.city?.iso2).toBe(iso2);
    },
  );

  it('resuelve aeropuertos costeros y cercanos por proximidad', () => {
    const hnd = geocoder.findNearestAirport({ lat: 35.5494, lng: 139.7798 });
    const kix = geocoder.findNearestAirport({ lat: 34.4347, lng: 135.2442 });
    const bcn = geocoder.findNearestAirport({ lat: 41.2974, lng: 2.0833 });
    const mad = geocoder.findNearestAirport({ lat: 40.4936, lng: -3.5668 });
    const cdg = geocoder.findNearestAirport({ lat: 49.0097, lng: 2.5479 });
    const jfk = geocoder.findNearestAirport({ lat: 40.6413, lng: -73.7781 });
    const mex = geocoder.findNearestAirport({ lat: 19.4363, lng: -99.0721 });

    expect(hnd?.iata).toBe('HND');
    expect(kix?.iata).toBe('KIX');
    expect(bcn?.iata).toBe('BCN');
    expect(mad?.iata).toBe('MAD');
    expect(cdg?.iata).toBe('CDG');
    expect(jfk?.iata).toBe('JFK');
    expect(mex?.iata).toBe('MEX');

    expect(
      geocoder.geocode({ lat: 35.5494, lng: 139.7798 }).country?.adm0,
    ).toBe('JPN');
    expect(
      geocoder.geocode({ lat: 34.4347, lng: 135.2442 }).country?.adm0,
    ).toBe('JPN');
    expect(geocoder.geocode({ lat: 41.2974, lng: 2.0833 }).country?.adm0).toBe(
      'ESP',
    );
  });

  it.each([
    ['Atlántico', 30, -40],
    ['Pacífico', 0, -140],
    ['Mediterráneo', 37.5, 5.0],
    ['Índico', -20, 80],
    ['Latitud inválida', 95, 0],
    ['NaN', Number.NaN, 0],
  ])('marca %s como mar o inválido', (_label, lat, lng) => {
    const result = geocoder.geocode({ lat, lng });
    expect(result.isOcean).toBe(true);
    expect(result.country).toBeNull();
    expect(result.city).toBeNull();
    expect(result.region).toBeNull();
    expect(result.continent).toBeNull();
  });

  it('funciona junto al antimeridiano y con polígonos de exclusión', () => {
    const fijiWest = geocoder.geocode({ lat: -17.8, lng: 177.9 });
    expect(fijiWest.country?.adm0).toBe('FJI');
    const square = [
      { lat: 40.4, lng: -3.72 },
      { lat: 40.4, lng: -3.68 },
      { lat: 40.43, lng: -3.68 },
      { lat: 40.43, lng: -3.72 },
    ];
    expect(pointInPolygon2D({ lat: 40.415, lng: -3.7 }, square)).toBe(true);
    expect(pointInPolygon2D({ lat: 40.5, lng: -3.7 }, square)).toBe(false);
    expect(
      haversineKm({ lat: 40.4168, lng: -3.7038 }, { lat: 41.3888, lng: 2.159 }),
    ).toBeGreaterThan(500);
  });
});
