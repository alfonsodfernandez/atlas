export interface CountryStyle {
  id: number;
  color: readonly [number, number, number];
  alpha?: number;
}

export interface CountryEntry {
  code: string;
  id: number;
}

export interface GlobeCity {
  id: string;
  name: string;
  lat: number;
  lng: number;
  days: number;
  visits: number;
  adm0: string;
  isBase: boolean;
}

export interface GlobeFlight {
  id: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  fromAdm0: string | null;
  toAdm0: string | null;
  fromCityId: string | null;
  toCityId: string | null;
}

export interface GlobeGroundLeg {
  id: string;
  mode: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  fromAdm0: string;
  toAdm0: string;
  fromCityId: string;
  toCityId: string;
}

export interface GlobeMarker {
  kind: 'city' | 'cluster';
  id: string;
  cityIds: string[];
  count: number;
  lat: number;
  lng: number;
  days: number;
  adm0: string;
  label: string;
  isBase: boolean;
  spanDeg: number;
}

export type GlobeSelection =
  | { kind: 'country'; code: string }
  | { kind: 'city'; id: string }
  | {
      kind: 'trip';
      id: string;
      cityIds: readonly string[];
      countries: readonly string[];
      flightIds: readonly string[];
      groundIds: readonly string[];
      activeCityId?: string | null;
    }
  | null;

export interface GlobeHandle {
  home: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  tilt: () => void;
  goTo: (
    longitude: number,
    latitude: number,
    range?: number,
    span?: number,
  ) => void;
  /** -1/1: left/right; -2/2: up/down. */
  rotate: (direction: number) => void;
  setAutoRotate: (value: boolean) => void;
  setBordersVisible: (value: boolean) => void;
  setDemoVisible: (value: boolean) => void;
  setFlightsVisible: (value: boolean) => void;
  setGroundVisible: (value: boolean) => void;
  setCitiesVisible: (value: boolean) => void;
  setHoveredCountry: (code: string | null) => void;
  setCountries: (entries: readonly CountryEntry[]) => void;
  setCountryStyles: (styles: readonly CountryStyle[]) => void;
  setCities: (cities: readonly GlobeCity[]) => void;
  setFlights: (flights: readonly GlobeFlight[]) => void;
  setGroundLegs: (legs: readonly GlobeGroundLeg[]) => void;
  setSelection: (selection: GlobeSelection) => void;
  setReducedMotion: (value: boolean) => void;
  destroy: () => void;
}

export interface GlobeStatus {
  state: 'loading' | 'ready' | 'error';
  message?: string;
}

export interface GlobeProps {
  countries: readonly CountryEntry[];
  autoRotate: boolean;
  bordersVisible: boolean;
  demoVisible: boolean;
  flightsVisible?: boolean;
  groundVisible?: boolean;
  citiesVisible?: boolean;
  reducedMotion: boolean;
  onInteraction: () => void;
  onStatus: (status: GlobeStatus) => void;
  onHoverCountry?: (code: string | null) => void;
  onSelectCountry?: (code: string | null) => void;
  onHoverMarker?: (marker: GlobeMarker | null) => void;
  onSelectMarker?: (marker: GlobeMarker | null) => void;
}
