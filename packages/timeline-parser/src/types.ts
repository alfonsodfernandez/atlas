import type { ContinentCode, LatLng } from '@atlas/geo';

export type SourceKind =
  | 'android-timeline'
  | 'ios-location-history'
  | 'takeout-semantic'
  | 'takeout-records';

export type IgnoredSourceKind = 'settings' | 'timeline-edits';

export type DetectedKind = SourceKind | IgnoredSourceKind | 'unknown';

export type TransportMode =
  | 'flight'
  | 'train'
  | 'bus'
  | 'car'
  | 'taxi'
  | 'ferry'
  | 'cycling'
  | 'walking'
  | 'other';

export type SemanticPlaceRole = 'home' | 'work' | 'other';

export interface NormalizedVisit {
  id: string;
  source: SourceKind;
  sourceFile: string;
  lat: number;
  lng: number;
  startMs: number;
  endMs: number;
  startOffsetMin: number | null;
  endOffsetMin: number | null;
  placeId: string | null;
  semanticRole: SemanticPlaceRole;
  confidence: number | null;
}

export interface NormalizedActivity {
  id: string;
  source: SourceKind;
  sourceFile: string;
  start: LatLng;
  end: LatLng;
  startMs: number;
  endMs: number;
  startOffsetMin: number | null;
  endOffsetMin: number | null;
  mode: TransportMode;
  distanceMeters: number | null;
  confidence: number | null;
  waypoints: LatLng[];
}

export interface HomeWorkHint {
  lat: number;
  lng: number;
  role: 'home' | 'work';
  source: SourceKind;
}

export interface ParseResult {
  kind: DetectedKind;
  filename: string;
  visits: NormalizedVisit[];
  activities: NormalizedActivity[];
  profileHints: HomeWorkHint[];
  discardedWifiScans: number;
  discardedRecords: number;
  warnings: string[];
}

export interface InputFile {
  name: string;
  bytes: Uint8Array;
}

export interface MergedTimeline {
  visits: NormalizedVisit[];
  activities: NormalizedActivity[];
  profileHints: HomeWorkHint[];
  dedupedVisits: number;
  dedupedActivities: number;
  discardedWifiScans: number;
  discardedRecords: number;
  warnings: string[];
  sources: Array<{
    filename: string;
    kind: DetectedKind;
    visits: number;
    activities: number;
  }>;
}

export interface HomeWorkCandidate {
  role: 'home' | 'work';
  lat: number;
  lng: number;
  nightsOrSessions: number;
  fromProfile: boolean;
  coveredByExclusion: boolean;
}

export interface PrivacyReport {
  precision: 'city' | 'region' | 'country';
  datePrecision: 'day' | 'month' | 'year';
  exclusionZonesCount: number;
  excludedVisitsCount: number;
  excludedActivitiesCount: number;
  strippedWaypointsCount: number;
  discardedWifiScans: number;
  discardedRawRecords: number;
  homeWorkCandidates: HomeWorkCandidate[];
  uncoveredHomeWorkCount: number;
}

export interface CountrySummary {
  adm0: string;
  iso2: string;
  mapId: number;
  name: string;
  nameEs: string;
  continent: ContinentCode;
  days: number;
  visits: number;
  citiesCount: number;
  firstDate: string;
  lastDate: string;
}

export interface CitySummary {
  id: string;
  name: string;
  region: string | null;
  adm0: string;
  iso2: string;
  mapId: number;
  continent: ContinentCode;
  lat: number;
  lng: number;
  days: number;
  visits: number;
  firstDate: string;
  lastDate: string;
  isBase: boolean;
  isPublicPlace: boolean;
  isManual: boolean;
}

export interface FlightLeg {
  id: string;
  fromIata: string | null;
  toIata: string | null;
  fromCityId: string | null;
  toCityId: string | null;
  fromAdm0: string | null;
  toAdm0: string | null;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  date: string;
  distanceKm: number;
}

export interface GroundLeg {
  id: string;
  mode: TransportMode;
  fromCityId: string;
  toCityId: string;
  fromAdm0: string;
  toAdm0: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  date: string;
  distanceKm: number;
}

export interface TripStop {
  cityId: string;
  cityName: string;
  adm0: string;
  iso2: string;
  days: number;
  firstDate: string;
  lastDate: string;
}

export interface TripSummary {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  days: number;
  countries: string[];
  continents: ContinentCode[];
  stops: TripStop[];
  layoverIatas: string[];
  modes: TransportMode[];
  distanceKm: number;
}

export interface IngestStats {
  filesProcessed: number;
  filesIgnored: number;
  rawVisits: number;
  rawActivities: number;
  dedupedVisits: number;
  dedupedActivities: number;
  countries: number;
  cities: number;
  trips: number;
  flights: number;
  groundLegs: number;
}
