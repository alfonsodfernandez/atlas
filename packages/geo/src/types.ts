/** Shared coordinate contract. */
export interface LatLng {
  lat: number;
  lng: number;
}

export type ContinentCode = 'EU' | 'AS' | 'NA' | 'SA' | 'AF' | 'OC' | 'AN';

export const CONTINENT_LABELS_ES: Record<ContinentCode, string> = {
  EU: 'Europa',
  AS: 'Asia',
  NA: 'América del Norte',
  SA: 'América del Sur',
  AF: 'África',
  OC: 'Oceanía',
  AN: 'Antártida',
};

export interface DatasetSource {
  url: string;
  sha256: string;
  retrievedAt?: string;
  license: string;
  licenseUrl?: string;
}

export interface CountryMeta {
  mapId: number;
  adm0: string;
  iso2: string;
  iso3: string;
  name: string;
  nameEs: string;
  continent: ContinentCode;
  subregion: string;
  centroid: [number, number];
}

export interface CountriesMetaDataset {
  format: 'ATLAS-COUNTRIES-META';
  version: 1;
  source: DatasetSource;
  countries: CountryMeta[];
}

export interface RawPolygonFeature {
  id: string;
  polygons: number[][][];
}

export interface CountryPolygonDataset {
  format: 'ATLAS-NE50M';
  version: 1;
  scale: number;
  source: DatasetSource;
  features: RawPolygonFeature[];
}

export interface RawAdmin1Feature {
  code: string;
  name: string;
  adm0: string;
  iso2: string;
  polygons: number[][][];
}

export interface Admin1PolygonDataset {
  format: 'ATLAS-NE50M-ADMIN1';
  version: 1;
  scale: number;
  source: DatasetSource;
  features: RawAdmin1Feature[];
}

export interface Admin1NamesDataset {
  format: 'ATLAS-GEONAMES-ADMIN1';
  version: 1;
  source: DatasetSource;
  names: Record<string, string>;
}

export type CityRow = [
  id: number,
  name: string,
  iso2: string,
  admin1: string,
  latE4: number,
  lngE4: number,
  pop: number,
];

export interface CitiesDataset {
  format: 'ATLAS-GEONAMES-CITIES';
  version: 1;
  source: DatasetSource;
  columns: string[];
  rows: CityRow[];
}

export type AirportSize = 'L' | 'M' | 'S';

export type AirportRow = [
  iata: string,
  icao: string,
  name: string,
  iso2: string,
  municipality: string,
  latE4: number,
  lngE4: number,
  size: AirportSize,
];

export interface AirportsDataset {
  format: 'ATLAS-OURAIRPORTS';
  version: 1;
  source: DatasetSource;
  columns: string[];
  rows: AirportRow[];
}

export interface CityRecord {
  id: number;
  name: string;
  iso2: string;
  admin1: string;
  lat: number;
  lng: number;
  pop: number;
}

export interface AirportRecord {
  iata: string;
  icao: string;
  name: string;
  iso2: string;
  municipality: string;
  lat: number;
  lng: number;
  size: AirportSize;
}

export interface CityMatch extends CityRecord {
  distanceKm: number;
}

export interface AirportMatch extends AirportRecord {
  distanceKm: number;
}

export interface GeocodeResult {
  country: CountryMeta | null;
  region: string | null;
  regionCode: string | null;
  city: CityMatch | null;
  continent: ContinentCode | null;
  isOcean: boolean;
}

export interface GeocodeOptions {
  maxCityDistanceKm?: number;
  coastalSnapKm?: number;
}

export interface GeoDatasets {
  countriesMeta: CountriesMetaDataset;
  countryPolygons: CountryPolygonDataset;
  admin1Polygons: Admin1PolygonDataset;
  admin1Names: Admin1NamesDataset;
  cities: CitiesDataset;
  airports: AirportsDataset;
}

export interface OfflineGeocoder {
  geocode(point: LatLng, options?: GeocodeOptions): GeocodeResult;
  findNearestAirport(point: LatLng, maxKm?: number): AirportMatch | null;
  findAirportByIata(iata: string): AirportRecord | null;
  getCountryByAdm0(adm0: string): CountryMeta | null;
  getCountryByIso2(iso2: string): CountryMeta | null;
  listCountries(): readonly CountryMeta[];
}
