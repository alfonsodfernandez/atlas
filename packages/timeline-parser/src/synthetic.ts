import type { AtlasConfigInput } from './schema';
import type { InputFile } from './types';

/**
 * Unequivocally fictitious 2.5-year history (2024-01 to 2026-06) covering all
 * four Google Timeline export formats plus Settings.json. Generated in memory
 * so no raw-format JSON fixtures are ever committed to the repository.
 */
export const SYNTHETIC_HOME = { lat: 40.4485, lng: -3.6582 }; // Fictional residential pin in Madrid
export const SYNTHETIC_WORK = { lat: 40.4612, lng: -3.6884 }; // Fictional office pin in Madrid

export const SYNTHETIC_DEFAULT_CONFIG: AtlasConfigInput = {
  precision: 'city',
  datePrecision: 'month',
  exclusionZones: [
    {
      type: 'circle',
      name: 'Casa ficticia (muestra sintética)',
      lat: SYNTHETIC_HOME.lat,
      lng: SYNTHETIC_HOME.lng,
      radiusKm: 0.6,
    },
    {
      type: 'circle',
      name: 'Trabajo ficticio (muestra sintética)',
      lat: SYNTHETIC_WORK.lat,
      lng: SYNTHETIC_WORK.lng,
      radiusKm: 0.5,
    },
  ],
  base: 'Madrid',
  tripDistanceKm: 100,
  manualPlaces: [],
  publicPlaces: [],
  hiddenPlaceIds: [],
  hiddenTripIds: [],
  tripOverrides: {},
};

const MADRID_CENTER = { lat: 40.4168, lng: -3.7038 };
const MAD_AIRPORT = { lat: 40.4936, lng: -3.5668 };
const BARCELONA = { lat: 41.3888, lng: 2.159 };
const LISBON = { lat: 38.7223, lng: -9.1393 };
const PARIS = { lat: 48.8566, lng: 2.3522 };
const CDG_AIRPORT = { lat: 49.0097, lng: 2.5479 };
const AMSTERDAM = { lat: 52.3676, lng: 4.9041 };
const AMS_AIRPORT = { lat: 52.3105, lng: 4.7683 };
const ROME = { lat: 41.9028, lng: 12.4964 };
const FCO_AIRPORT = { lat: 41.8003, lng: 12.2389 };
const LONDON = { lat: 51.5074, lng: -0.1278 };
const LHR_AIRPORT = { lat: 51.47, lng: -0.4543 };
const TOKYO = { lat: 35.6762, lng: 139.6503 };
const HND_AIRPORT = { lat: 35.5494, lng: 139.7798 };
const KYOTO = { lat: 35.0116, lng: 135.7681 };
const OSAKA = { lat: 34.6937, lng: 135.5023 };
const KIX_AIRPORT = { lat: 34.4347, lng: 135.2442 };
const MEXICO_CITY = { lat: 19.4326, lng: -99.1332 };
const MEX_AIRPORT = { lat: 19.4363, lng: -99.0721 };
const OAXACA = { lat: 17.0732, lng: -96.7266 };
const NEW_YORK = { lat: 40.7128, lng: -74.006 };
const JFK_AIRPORT = { lat: 40.6413, lng: -73.7781 };

const e7 = (value: number) => Math.round(value * 1e7);
const deg = (lat: number, lng: number) =>
  `${lat.toFixed(6)}°, ${lng.toFixed(6)}°`;
const geo = (lat: number, lng: number) =>
  `geo:${lat.toFixed(6)},${lng.toFixed(6)}`;

function iso(date: string, hour: number, offset = '+01:00'): string {
  return `${date}T${String(hour).padStart(2, '0')}:00:00.000${offset}`;
}

function addDays(startIso: string, delta: number): string {
  const d = new Date(`${startIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function encode(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

function semanticVisit(
  lat: number,
  lng: number,
  startDate: string,
  endDate: string,
  role = 'UNKNOWN',
  startHour = 10,
  endHour = 20,
) {
  return {
    placeVisit: {
      location: {
        latitudeE7: e7(lat),
        longitudeE7: e7(lng),
        semanticType: role,
      },
      duration: {
        startTimestamp: `${startDate}T${String(startHour).padStart(2, '0')}:00:00Z`,
        endTimestamp: `${endDate}T${String(endHour).padStart(2, '0')}:00:00Z`,
      },
      visitConfidence: 90,
    },
  };
}

function semanticActivity(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  date: string,
  startHour: number,
  endHour: number,
  activityType: string,
  distance: number,
) {
  return {
    activitySegment: {
      startLocation: { latitudeE7: e7(start.lat), longitudeE7: e7(start.lng) },
      endLocation: { latitudeE7: e7(end.lat), longitudeE7: e7(end.lng) },
      duration: {
        startTimestamp: `${date}T${String(startHour).padStart(2, '0')}:00:00Z`,
        endTimestamp: `${date}T${String(endHour).padStart(2, '0')}:00:00Z`,
      },
      distance,
      activityType,
    },
  };
}

function androidVisit(
  lat: number,
  lng: number,
  startDate: string,
  endDate: string,
  offset = '+01:00',
  offsetMin = 60,
  semanticType = 'UNKNOWN',
  startHour = 10,
  endHour = 20,
) {
  return {
    startTime: iso(startDate, startHour, offset),
    endTime: iso(endDate, endHour, offset),
    startTimeTimezoneUtcOffsetMinutes: offsetMin,
    endTimeTimezoneUtcOffsetMinutes: offsetMin,
    visit: {
      hierarchyLevel: 0,
      probability: 0.91,
      topCandidate: {
        placeId: 'SYNTHETIC-PLACE',
        semanticType,
        probability: 0.89,
        placeLocation: { latLng: deg(lat, lng) },
      },
    },
  };
}

function androidActivity(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  date: string,
  startHour: number,
  endHour: number,
  type: string,
  distanceMeters: number,
  offset = '+01:00',
  offsetMin = 60,
) {
  return {
    startTime: iso(date, startHour, offset),
    endTime: iso(date, endHour, offset),
    startTimeTimezoneUtcOffsetMinutes: offsetMin,
    endTimeTimezoneUtcOffsetMinutes: offsetMin,
    activity: {
      start: { latLng: deg(start.lat, start.lng) },
      end: { latLng: deg(end.lat, end.lng) },
      distanceMeters,
      topCandidate: { type, probability: 0.93 },
    },
  };
}

function iosVisit(
  lat: number,
  lng: number,
  startDate: string,
  endDate: string,
  offset = '+01:00',
  startHour = 10,
  endHour = 20,
) {
  return {
    startTime: iso(startDate, startHour, offset),
    endTime: iso(endDate, endHour, offset),
    visit: {
      hierarchyLevel: '0',
      probability: '0.880000',
      topCandidate: {
        placeID: 'SYNTHETIC-IOS-PLACE',
        semanticType: 'Unknown',
        probability: '0.870000',
        placeLocation: geo(lat, lng),
      },
    },
  };
}

function iosActivity(
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  date: string,
  startHour: number,
  endHour: number,
  type: string,
  distanceMeters: number,
  offset = '+01:00',
) {
  return {
    startTime: iso(date, startHour, offset),
    endTime: iso(date, endHour, offset),
    activity: {
      start: geo(start.lat, start.lng),
      end: geo(end.lat, end.lng),
      distanceMeters: `${distanceMeters}.000000`,
      topCandidate: { type, probability: '0.920000' },
    },
  };
}

export function buildSyntheticTimelineInputs(): InputFile[] {
  // 1. Legacy Takeout Semantic (2024: Madrid base + Barcelona AVE + Lisbon drive).
  const takeoutObjects: unknown[] = [];
  const madridLeisure = [
    { lat: 40.4153, lng: -3.6845 }, // Parque del Retiro
    { lat: 40.4155, lng: -3.7074 }, // Plaza Mayor
    { lat: 40.4138, lng: -3.6921 }, // Paseo del Prado
    { lat: 40.424, lng: -3.7178 }, // Templo de Debod
  ];
  for (let i = 0; i < 6; i += 1) {
    const day = addDays('2024-01-10', i * 10);
    const spot = madridLeisure[i % madridLeisure.length]!;
    takeoutObjects.push(
      semanticVisit(
        SYNTHETIC_HOME.lat,
        SYNTHETIC_HOME.lng,
        day,
        addDays(day, 1),
        'TYPE_HOME',
        22,
        6,
      ),
      semanticVisit(
        SYNTHETIC_WORK.lat,
        SYNTHETIC_WORK.lng,
        addDays(day, 1),
        addDays(day, 1),
        'TYPE_WORK',
        9,
        17,
      ),
      semanticVisit(spot.lat, spot.lng, addDays(day, 2), addDays(day, 5)),
    );
  }
  // Trip 1: Barcelona by train (2024-03).
  takeoutObjects.push(
    semanticActivity(
      MADRID_CENTER,
      BARCELONA,
      '2024-03-14',
      9,
      12,
      'IN_TRAIN',
      620_000,
    ),
    semanticVisit(BARCELONA.lat, BARCELONA.lng, '2024-03-14', '2024-03-18'),
    semanticActivity(
      BARCELONA,
      MADRID_CENTER,
      '2024-03-18',
      17,
      20,
      'IN_TRAIN',
      620_000,
    ),
  );
  // Trip 2: Lisbon by car (2024-06).
  takeoutObjects.push(
    semanticActivity(
      MADRID_CENTER,
      LISBON,
      '2024-06-05',
      8,
      14,
      'IN_PASSENGER_VEHICLE',
      625_000,
    ),
    semanticVisit(LISBON.lat, LISBON.lng, '2024-06-05', '2024-06-09'),
    semanticActivity(
      LISBON,
      MADRID_CENTER,
      '2024-06-09',
      15,
      21,
      'IN_PASSENGER_VEHICLE',
      625_000,
    ),
  );

  // 2. Legacy Takeout Records (2024-03 overlap in Barcelona + extra Madrid pings).
  const rawLocations: unknown[] = [];
  for (let h = 12; h <= 18; h += 1) {
    rawLocations.push({
      latitudeE7: e7(BARCELONA.lat),
      longitudeE7: e7(BARCELONA.lng),
      accuracy: 15,
      deviceTag: 1001,
      timestamp: `2024-03-15T${String(h).padStart(2, '0')}:00:00Z`,
    });
  }
  for (let h = 10; h <= 16; h += 1) {
    rawLocations.push({
      latitudeE7: e7(MADRID_CENTER.lat),
      longitudeE7: e7(MADRID_CENTER.lng),
      accuracy: 20,
      deviceTag: 1001,
      timestamp: `2024-04-02T${String(h).padStart(2, '0')}:00:00Z`,
    });
  }

  // 3. Android on-device export (2024-06 overlap in Lisbon + 2024-10 Paris/Amsterdam + 2025-04 Japan + 2026-05 NYC).
  const androidSegments: unknown[] = [];
  // Intentional overlap with Lisbon Takeout entry to verify deduplication.
  androidSegments.push(
    androidVisit(
      LISBON.lat,
      LISBON.lng,
      '2024-06-05',
      '2024-06-09',
      '+01:00',
      60,
    ),
    // Base stay in Madrid between Lisbon (2024-06) and Paris/Amsterdam (2024-10).
    androidVisit(
      madridLeisure[0]!.lat,
      madridLeisure[0]!.lng,
      '2024-07-10',
      '2024-07-24',
    ),
  );
  // Madrid base days in 2025.
  for (let m = 0; m < 4; m += 1) {
    const start = addDays('2025-01-06', m * 20);
    const spot = madridLeisure[(m + 1) % madridLeisure.length]!;
    androidSegments.push(
      androidVisit(spot.lat, spot.lng, start, addDays(start, 4)),
    );
  }
  // Trip 3: Paris -> Amsterdam (flight + train + flight, 2024-10).
  androidSegments.push(
    androidActivity(
      MAD_AIRPORT,
      CDG_AIRPORT,
      '2024-10-10',
      8,
      10,
      'FLYING',
      1_054_000,
    ),
    androidVisit(PARIS.lat, PARIS.lng, '2024-10-10', '2024-10-13'),
    androidActivity(
      PARIS,
      AMSTERDAM,
      '2024-10-13',
      10,
      14,
      'IN_TRAIN',
      510_000,
    ),
    androidVisit(AMSTERDAM.lat, AMSTERDAM.lng, '2024-10-13', '2024-10-16'),
    androidActivity(
      AMS_AIRPORT,
      MAD_AIRPORT,
      '2024-10-16',
      18,
      21,
      'FLYING',
      1_480_000,
    ),
    androidVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2024-10-17',
      '2024-10-28',
    ),
  );
  // Trip 4: Japan — Tokyo, Kyoto, Osaka (2025-04).
  androidSegments.push(
    androidActivity(
      MAD_AIRPORT,
      HND_AIRPORT,
      '2025-04-03',
      11,
      23,
      'FLYING',
      10_765_000,
      '+09:00',
      540,
    ),
    androidVisit(
      TOKYO.lat,
      TOKYO.lng,
      '2025-04-04',
      '2025-04-09',
      '+09:00',
      540,
    ),
    androidActivity(
      TOKYO,
      KYOTO,
      '2025-04-09',
      9,
      12,
      'IN_TRAIN',
      450_000,
      '+09:00',
      540,
    ),
    androidVisit(
      KYOTO.lat,
      KYOTO.lng,
      '2025-04-09',
      '2025-04-12',
      '+09:00',
      540,
    ),
    androidActivity(
      KYOTO,
      OSAKA,
      '2025-04-12',
      13,
      14,
      'IN_TRAIN',
      55_000,
      '+09:00',
      540,
    ),
    androidVisit(
      OSAKA.lat,
      OSAKA.lng,
      '2025-04-12',
      '2025-04-15',
      '+09:00',
      540,
    ),
    androidActivity(
      KIX_AIRPORT,
      MAD_AIRPORT,
      '2025-04-15',
      10,
      22,
      'FLYING',
      10_640_000,
      '+01:00',
      60,
    ),
    androidVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2025-04-16',
      '2025-05-05',
    ),
  );
  // Trip 5: New York (2026-05) plus brief home/work routine so base detection stays clear.
  androidSegments.push(
    androidVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2026-01-10',
      '2026-01-22',
    ),
    androidVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2026-03-04',
      '2026-03-14',
    ),
    androidActivity(
      MAD_AIRPORT,
      JFK_AIRPORT,
      '2026-05-12',
      12,
      20,
      'FLYING',
      5_760_000,
      '-04:00',
      -240,
    ),
    androidVisit(
      NEW_YORK.lat,
      NEW_YORK.lng,
      '2026-05-12',
      '2026-05-18',
      '-04:00',
      -240,
    ),
    androidActivity(
      JFK_AIRPORT,
      MAD_AIRPORT,
      '2026-05-18',
      21,
      23,
      'FLYING',
      5_760_000,
      '+02:00',
      120,
    ),
    androidVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2026-05-20',
      '2026-06-10',
    ),
  );

  const androidDoc = {
    semanticSegments: androidSegments,
    rawSignals: [
      {
        wifiScan: {
          deliveryTime: '2025-01-10T21:00:00.000+01:00',
          devicesRecords: [{ mac: 123456789, rawRssi: -55 }],
        },
      },
    ],
    userLocationProfile: {
      frequentPlaces: [
        {
          placeLocation: deg(SYNTHETIC_HOME.lat, SYNTHETIC_HOME.lng),
          label: 'HOME',
        },
        {
          placeLocation: deg(SYNTHETIC_WORK.lat, SYNTHETIC_WORK.lng),
          label: 'WORK',
        },
      ],
    },
  };

  // 4. iOS on-device export (2025-07 Rome, 2025-11 Mexico City + Oaxaca, 2026-02 London, plus Japan overlap).
  const iosDoc = [
    // Partial overlap with Android Kyoto stay.
    iosVisit(KYOTO.lat, KYOTO.lng, '2025-04-09', '2025-04-12', '+09:00'),
    // Trip 6: Rome (2025-07).
    iosActivity(
      MAD_AIRPORT,
      FCO_AIRPORT,
      '2025-07-08',
      9,
      12,
      'flying',
      1_360_000,
      '+02:00',
    ),
    iosVisit(ROME.lat, ROME.lng, '2025-07-08', '2025-07-13', '+02:00'),
    iosActivity(
      FCO_AIRPORT,
      MAD_AIRPORT,
      '2025-07-13',
      18,
      21,
      'flying',
      1_360_000,
      '+02:00',
    ),
    iosVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2025-07-14',
      '2025-08-05',
      '+02:00',
    ),
    // Trip 7: Mexico City + Oaxaca (2025-11).
    iosActivity(
      MAD_AIRPORT,
      MEX_AIRPORT,
      '2025-11-02',
      12,
      23,
      'flying',
      9_060_000,
      '-06:00',
    ),
    iosVisit(
      MEXICO_CITY.lat,
      MEXICO_CITY.lng,
      '2025-11-02',
      '2025-11-07',
      '-06:00',
    ),
    iosActivity(
      MEXICO_CITY,
      OAXACA,
      '2025-11-07',
      8,
      15,
      'in bus',
      465_000,
      '-06:00',
    ),
    iosVisit(OAXACA.lat, OAXACA.lng, '2025-11-07', '2025-11-11', '-06:00'),
    iosActivity(
      OAXACA,
      MEXICO_CITY,
      '2025-11-11',
      9,
      16,
      'in bus',
      465_000,
      '-06:00',
    ),
    iosActivity(
      MEX_AIRPORT,
      MAD_AIRPORT,
      '2025-11-12',
      18,
      23,
      'flying',
      9_060_000,
      '+01:00',
    ),
    iosVisit(
      MADRID_CENTER.lat,
      MADRID_CENTER.lng,
      '2025-11-14',
      '2025-12-01',
      '+01:00',
    ),
    // Trip 8: London (2026-02).
    iosActivity(
      MAD_AIRPORT,
      LHR_AIRPORT,
      '2026-02-14',
      10,
      12,
      'flying',
      1_265_000,
      '+00:00',
    ),
    iosVisit(LONDON.lat, LONDON.lng, '2026-02-14', '2026-02-18', '+00:00'),
    iosActivity(
      LHR_AIRPORT,
      MAD_AIRPORT,
      '2026-02-18',
      19,
      22,
      'flying',
      1_265_000,
      '+01:00',
    ),
  ];

  // 5. Ignored non-history file matching Takeout archives.
  const settingsDoc = {
    deviceSettings: [{ deviceTag: 1001, reportingEnabled: true }],
    hasSetRetention: true,
  };

  return [
    {
      name: 'synthetic-2024-semantic.json',
      bytes: encode({ timelineObjects: takeoutObjects }),
    },
    {
      name: 'synthetic-2024-raw-pings.json',
      bytes: encode({ locations: rawLocations }),
    },
    {
      name: 'synthetic-2024-2026-android.json',
      bytes: encode(androidDoc),
    },
    {
      name: 'synthetic-2025-2026-ios.json',
      bytes: encode(iosDoc),
    },
    {
      name: 'synthetic-settings.json',
      bytes: encode(settingsDoc),
    },
  ];
}
