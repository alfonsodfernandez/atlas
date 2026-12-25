export interface CountryStyle {
  id: number;
  color: readonly [number, number, number];
  alpha?: number;
}

export interface CountryEntry {
  code: string;
  id: number;
}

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
  setHoveredCountry: (code: string | null) => void;
  setCountryStyles: (styles: readonly CountryStyle[]) => void;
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
  reducedMotion: boolean;
  onInteraction: () => void;
  onStatus: (status: GlobeStatus) => void;
  onHoverCountry?: (code: string | null) => void;
  onSelectCountry?: (code: string | null) => void;
}
