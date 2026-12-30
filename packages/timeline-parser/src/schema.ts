import { z } from 'zod';

export const ATLAS_SCHEMA_VERSION = 1 as const;

const REDUCED_DATE_RE = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/;

export const LatLngSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

export const CircleExclusionZoneSchema = z.object({
  type: z.literal('circle').optional(),
  name: z.string().min(1).max(120).optional(),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  radiusKm: z.number().finite().positive().max(250),
});

export const PolygonExclusionZoneSchema = z.object({
  type: z.literal('polygon'),
  name: z.string().min(1).max(120).optional(),
  coordinates: z.array(LatLngSchema).min(3),
});

export const ExclusionZoneSchema = z.union([
  PolygonExclusionZoneSchema,
  CircleExclusionZoneSchema,
]);

export type ExclusionZone = z.infer<typeof ExclusionZoneSchema>;

export const ManualPlaceSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  date: z.string().regex(REDUCED_DATE_RE).optional(),
  days: z.number().int().positive().max(3650).default(1),
});

export const PublicPlaceSchema = z.object({
  name: z.string().min(1).max(120),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  radiusKm: z.number().finite().positive().max(10).default(0.5),
});

export const TripOverrideSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  hidden: z.boolean().optional(),
});

export const AtlasConfigSchema = z.object({
  precision: z.enum(['city', 'region', 'country']).default('city'),
  datePrecision: z.enum(['day', 'month', 'year']).default('month'),
  exclusionZones: z.array(ExclusionZoneSchema).default([]),
  base: z
    .union([
      z.null(),
      z.string().min(1).max(120),
      LatLngSchema.extend({
        cityName: z.string().min(1).max(120).optional(),
        adm0: z.string().min(2).max(4).optional(),
      }),
    ])
    .default(null),
  tripDistanceKm: z.number().finite().positive().max(2000).default(100),
  manualPlaces: z.array(ManualPlaceSchema).default([]),
  publicPlaces: z.array(PublicPlaceSchema).default([]),
  hiddenPlaceIds: z.array(z.string().min(1)).default([]),
  hiddenTripIds: z.array(z.string().min(1)).default([]),
  tripOverrides: z.record(z.string(), TripOverrideSchema).default({}),
});

export type AtlasConfig = z.infer<typeof AtlasConfigSchema>;
export type AtlasConfigInput = z.input<typeof AtlasConfigSchema>;

const ContinentCodeSchema = z.enum(['EU', 'AS', 'NA', 'SA', 'AF', 'OC', 'AN']);

const TransportModeSchema = z.enum([
  'flight',
  'train',
  'bus',
  'car',
  'taxi',
  'ferry',
  'cycling',
  'walking',
  'other',
]);

const ReducedDateSchema = z.string().regex(REDUCED_DATE_RE);

export const AtlasDataSchema = z.object({
  schemaVersion: z.literal(ATLAS_SCHEMA_VERSION),
  generatedAt: z.string().regex(REDUCED_DATE_RE),
  synthetic: z.boolean(),
  notice: z.string().min(1).max(300).optional(),
  privacy: z.object({
    precision: z.enum(['city', 'region', 'country']),
    datePrecision: z.enum(['day', 'month', 'year']),
    exclusionZonesApplied: z.number().int().nonnegative(),
    excludedVisitsCount: z.number().int().nonnegative(),
    excludedActivitiesCount: z.number().int().nonnegative(),
    strippedWaypointsCount: z.number().int().nonnegative(),
    exactCoordinatesPublished: z.boolean(),
  }),
  summary: z.object({
    countriesCount: z.number().int().nonnegative(),
    citiesCount: z.number().int().nonnegative(),
    tripsCount: z.number().int().nonnegative(),
    flightsCount: z.number().int().nonnegative(),
    groundLegsCount: z.number().int().nonnegative(),
    continentsCount: z.number().int().nonnegative(),
    totalDays: z.number().int().nonnegative(),
    flightDistanceKm: z.number().int().nonnegative(),
    groundDistanceKm: z.number().int().nonnegative(),
    dateRange: z.object({
      start: ReducedDateSchema.nullable(),
      end: ReducedDateSchema.nullable(),
    }),
  }),
  countries: z.array(
    z.object({
      adm0: z.string().min(2).max(4),
      iso2: z.string().min(2).max(3),
      mapId: z.number().int().min(1).max(242),
      name: z.string().min(1),
      nameEs: z.string().min(1),
      continent: ContinentCodeSchema,
      days: z.number().int().nonnegative(),
      visits: z.number().int().nonnegative(),
      citiesCount: z.number().int().nonnegative(),
      firstDate: ReducedDateSchema,
      lastDate: ReducedDateSchema,
    }),
  ),
  cities: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      region: z.string().min(1).nullable(),
      adm0: z.string().min(2).max(4),
      iso2: z.string().min(2).max(3),
      mapId: z.number().int().min(1).max(242),
      continent: ContinentCodeSchema,
      lat: z.number().finite().min(-90).max(90),
      lng: z.number().finite().min(-180).max(180),
      days: z.number().int().nonnegative(),
      visits: z.number().int().nonnegative(),
      firstDate: ReducedDateSchema,
      lastDate: ReducedDateSchema,
      isBase: z.boolean(),
      isPublicPlace: z.boolean(),
      isManual: z.boolean(),
    }),
  ),
  trips: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      startDate: ReducedDateSchema,
      endDate: ReducedDateSchema,
      days: z.number().int().positive(),
      countries: z.array(z.string().min(2).max(4)),
      continents: z.array(ContinentCodeSchema),
      stops: z.array(
        z.object({
          cityId: z.string().min(1),
          cityName: z.string().min(1),
          adm0: z.string().min(2).max(4),
          iso2: z.string().min(2).max(3),
          days: z.number().int().positive(),
          firstDate: ReducedDateSchema,
          lastDate: ReducedDateSchema,
        }),
      ),
      layoverIatas: z.array(z.string().regex(/^[A-Z]{3}$/)),
      modes: z.array(TransportModeSchema),
      distanceKm: z.number().int().nonnegative(),
    }),
  ),
  flights: z.array(
    z.object({
      id: z.string().min(1),
      fromIata: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .nullable(),
      toIata: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .nullable(),
      fromCityId: z.string().nullable(),
      toCityId: z.string().nullable(),
      fromAdm0: z.string().nullable(),
      toAdm0: z.string().nullable(),
      fromLat: z.number().finite().min(-90).max(90),
      fromLng: z.number().finite().min(-180).max(180),
      toLat: z.number().finite().min(-90).max(90),
      toLng: z.number().finite().min(-180).max(180),
      date: ReducedDateSchema,
      distanceKm: z.number().int().nonnegative(),
    }),
  ),
  groundLegs: z.array(
    z.object({
      id: z.string().min(1),
      mode: TransportModeSchema,
      fromCityId: z.string().min(1),
      toCityId: z.string().min(1),
      fromAdm0: z.string().min(2).max(4),
      toAdm0: z.string().min(2).max(4),
      fromLat: z.number().finite().min(-90).max(90),
      fromLng: z.number().finite().min(-180).max(180),
      toLat: z.number().finite().min(-90).max(90),
      toLng: z.number().finite().min(-180).max(180),
      date: ReducedDateSchema,
      distanceKm: z.number().int().nonnegative(),
    }),
  ),
});

export type AtlasData = z.infer<typeof AtlasDataSchema>;
