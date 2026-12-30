import {
  haversineKm,
  type ContinentCode,
  type LatLng,
  type OfflineGeocoder,
} from '@atlas/geo';
import {
  enumerateCalendarDays,
  formatLocalCalendarDay,
  reduceDate,
  slugifyId,
} from './normalize';
import { isPointExcluded, isPointInPublicPlaces } from './privacy';
import {
  ATLAS_SCHEMA_VERSION,
  type AtlasConfig,
  type AtlasData,
} from './schema';
import type {
  CitySummary,
  CountrySummary,
  FlightLeg,
  GroundLeg,
  NormalizedActivity,
  NormalizedVisit,
  PrivacyReport,
  TransportMode,
  TripStop,
  TripSummary,
} from './types';

function roundCoord(
  value: number,
  precision: AtlasConfig['precision'],
): number {
  const factor = precision === 'city' ? 100 : 10;
  return Math.round(value * factor) / factor;
}

interface ResolvedVisit {
  visit: NormalizedVisit;
  cityId: string;
  cityName: string;
  region: string | null;
  adm0: string;
  iso2: string;
  mapId: number;
  countryName: string;
  countryNameEs: string;
  continent: ContinentCode;
  lat: number;
  lng: number;
  days: string[];
  isPublicPlace: boolean;
  isManual: boolean;
}

interface CityBucket {
  id: string;
  name: string;
  region: string | null;
  adm0: string;
  iso2: string;
  mapId: number;
  countryName: string;
  countryNameEs: string;
  continent: ContinentCode;
  lat: number;
  lng: number;
  daySet: Set<string>;
  visits: number;
  firstDay: string;
  lastDay: string;
  isPublicPlace: boolean;
  isManual: boolean;
}

export interface AggregateOptions {
  geocoder: OfflineGeocoder;
  config: AtlasConfig;
  visits: readonly NormalizedVisit[];
  activities: readonly NormalizedActivity[];
  privacyReport: PrivacyReport;
  synthetic: boolean;
  generatedAt: string;
  notice?: string | undefined;
}

export function aggregateTimeline(options: AggregateOptions): AtlasData {
  const { geocoder, config, visits, activities, privacyReport } = options;
  const hiddenPlaces = new Set(config.hiddenPlaceIds);
  const hiddenTrips = new Set(config.hiddenTripIds);

  const resolvedVisits: ResolvedVisit[] = [];
  const cityBuckets = new Map<string, CityBucket>();
  const allDays = new Set<string>();

  const registerCityVisit = (rv: ResolvedVisit) => {
    resolvedVisits.push(rv);
    let bucket = cityBuckets.get(rv.cityId);
    if (!bucket) {
      bucket = {
        id: rv.cityId,
        name: rv.cityName,
        region: rv.region,
        adm0: rv.adm0,
        iso2: rv.iso2,
        mapId: rv.mapId,
        countryName: rv.countryName,
        countryNameEs: rv.countryNameEs,
        continent: rv.continent,
        lat: rv.lat,
        lng: rv.lng,
        daySet: new Set(),
        visits: 0,
        firstDay: rv.days[0]!,
        lastDay: rv.days[rv.days.length - 1]!,
        isPublicPlace: rv.isPublicPlace,
        isManual: rv.isManual,
      };
      cityBuckets.set(rv.cityId, bucket);
    }
    bucket.visits += 1;
    bucket.isPublicPlace = bucket.isPublicPlace || rv.isPublicPlace;
    bucket.isManual = bucket.isManual || rv.isManual;
    for (const day of rv.days) {
      bucket.daySet.add(day);
      allDays.add(day);
      if (day < bucket.firstDay) bucket.firstDay = day;
      if (day > bucket.lastDay) bucket.lastDay = day;
    }
  };

  for (const visit of visits) {
    const geo = geocoder.geocode(visit);
    if (geo.isOcean || !geo.country) continue;
    const isPublic = isPointInPublicPlaces(visit, config.publicPlaces);
    const cityName =
      config.precision === 'country'
        ? geo.country.nameEs
        : config.precision === 'region'
          ? (geo.region ?? geo.city?.name ?? geo.country.nameEs)
          : (geo.city?.name ?? geo.region ?? geo.country.nameEs);
    const cityId =
      config.precision === 'country'
        ? `country-${geo.country.iso2.toLowerCase()}`
        : config.precision === 'region'
          ? `region-${geo.country.iso2.toLowerCase()}-${slugifyId(cityName)}`
          : `${geo.country.iso2.toLowerCase()}-${slugifyId(cityName)}`;
    if (hiddenPlaces.has(cityId)) continue;

    // Never publish raw home/street coordinates: default to city/region/country center.
    let anchorLat = geo.country.centroid[0];
    let anchorLng = geo.country.centroid[1];
    if (config.precision === 'city' && geo.city) {
      anchorLat = geo.city.lat;
      anchorLng = geo.city.lng;
    } else if (config.precision === 'region' && geo.city) {
      anchorLat = geo.city.lat;
      anchorLng = geo.city.lng;
    }
    if (isPublic) {
      anchorLat = Math.round(visit.lat * 1000) / 1000;
      anchorLng = Math.round(visit.lng * 1000) / 1000;
    } else {
      anchorLat = roundCoord(anchorLat, config.precision);
      anchorLng = roundCoord(anchorLng, config.precision);
    }

    if (
      !isPublic &&
      isPointExcluded({ lat: anchorLat, lng: anchorLng }, config.exclusionZones)
    ) {
      // Shift back to country centroid if rounded city center happens to fall inside an exclusion zone.
      anchorLat = roundCoord(geo.country.centroid[0], config.precision);
      anchorLng = roundCoord(geo.country.centroid[1], config.precision);
      if (
        isPointExcluded(
          { lat: anchorLat, lng: anchorLng },
          config.exclusionZones,
        )
      ) {
        continue;
      }
    }

    const days = enumerateCalendarDays(
      visit.startMs,
      visit.endMs,
      visit.startOffsetMin,
    );
    if (days.length === 0) continue;

    registerCityVisit({
      visit,
      cityId,
      cityName,
      region: config.precision === 'country' ? null : geo.region,
      adm0: geo.country.adm0,
      iso2: geo.country.iso2,
      mapId: geo.country.mapId,
      countryName: geo.country.name,
      countryNameEs: geo.country.nameEs,
      continent: geo.country.continent,
      lat: anchorLat,
      lng: anchorLng,
      days,
      isPublicPlace: isPublic,
      isManual: false,
    });
  }

  for (const manual of config.manualPlaces) {
    if (hiddenPlaces.has(manual.id)) continue;
    const geo = geocoder.geocode(manual);
    if (geo.isOcean || !geo.country) continue;
    const baseDay = manual.date
      ? manual.date.length === 4
        ? `${manual.date}-01-01`
        : manual.date.length === 7
          ? `${manual.date}-01`
          : manual.date
      : options.generatedAt.slice(0, 10);
    const days: string[] = [];
    const cursor = new Date(`${baseDay}T00:00:00Z`);
    for (let i = 0; i < manual.days; i += 1) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    const anchorLat = roundCoord(manual.lat, config.precision);
    const anchorLng = roundCoord(manual.lng, config.precision);
    if (
      isPointExcluded({ lat: anchorLat, lng: anchorLng }, config.exclusionZones)
    ) {
      continue;
    }
    registerCityVisit({
      visit: {
        id: `manual-${manual.id}`,
        source: 'takeout-semantic',
        sourceFile: 'manual',
        lat: anchorLat,
        lng: anchorLng,
        startMs: Date.parse(`${days[0]!}T12:00:00Z`),
        endMs: Date.parse(`${days[days.length - 1]!}T13:00:00Z`),
        startOffsetMin: 0,
        endOffsetMin: 0,
        placeId: null,
        semanticRole: 'other',
        confidence: 1,
      },
      cityId: manual.id,
      cityName: manual.name,
      region: geo.region,
      adm0: geo.country.adm0,
      iso2: geo.country.iso2,
      mapId: geo.country.mapId,
      countryName: geo.country.name,
      countryNameEs: geo.country.nameEs,
      continent: geo.country.continent,
      lat: anchorLat,
      lng: anchorLng,
      days,
      isPublicPlace: false,
      isManual: true,
    });
  }

  // Determine base city (configured or dominant >= 30% of recorded days).
  let baseBucket: CityBucket | null = null;
  if (typeof config.base === 'string') {
    const query = slugifyId(config.base);
    baseBucket =
      [...cityBuckets.values()].find(
        (b) => b.id === config.base || slugifyId(b.name) === query,
      ) ?? null;
  } else if (config.base !== null) {
    let bestDist = Infinity;
    for (const bucket of cityBuckets.values()) {
      const dist = haversineKm(config.base, bucket);
      if (dist < bestDist) {
        bestDist = dist;
        baseBucket = bucket;
      }
    }
  } else if (allDays.size > 0) {
    const sorted = [...cityBuckets.values()].sort(
      (a, b) => b.daySet.size - a.daySet.size,
    );
    const top = sorted[0];
    if (top && top.daySet.size / allDays.size >= 0.3) {
      baseBucket = top;
    }
  }

  const cities: CitySummary[] = [...cityBuckets.values()]
    .map((b) => ({
      id: b.id,
      name: b.name,
      region: b.region,
      adm0: b.adm0,
      iso2: b.iso2,
      mapId: b.mapId,
      continent: b.continent,
      lat: b.lat,
      lng: b.lng,
      days: b.daySet.size,
      visits: b.visits,
      firstDate: reduceDate(b.firstDay, config.datePrecision),
      lastDate: reduceDate(b.lastDay, config.datePrecision),
      isBase: baseBucket?.id === b.id,
      isPublicPlace: b.isPublicPlace,
      isManual: b.isManual,
    }))
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));

  // Country summaries.
  const countryMap = new Map<
    string,
    {
      meta: CountrySummary;
      daySet: Set<string>;
      cityIds: Set<string>;
      firstDay: string;
      lastDay: string;
    }
  >();
  for (const b of cityBuckets.values()) {
    let entry = countryMap.get(b.adm0);
    if (!entry) {
      entry = {
        meta: {
          adm0: b.adm0,
          iso2: b.iso2,
          mapId: b.mapId,
          name: b.countryName,
          nameEs: b.countryNameEs,
          continent: b.continent,
          days: 0,
          visits: 0,
          citiesCount: 0,
          firstDate: b.firstDay,
          lastDate: b.lastDay,
        },
        daySet: new Set(),
        cityIds: new Set(),
        firstDay: b.firstDay,
        lastDay: b.lastDay,
      };
      countryMap.set(b.adm0, entry);
    }
    entry.meta.visits += b.visits;
    entry.cityIds.add(b.id);
    for (const d of b.daySet) entry.daySet.add(d);
    if (b.firstDay < entry.firstDay) entry.firstDay = b.firstDay;
    if (b.lastDay > entry.lastDay) entry.lastDay = b.lastDay;
  }
  const countries: CountrySummary[] = [...countryMap.values()]
    .map((entry) => ({
      ...entry.meta,
      days: entry.daySet.size,
      citiesCount: entry.cityIds.size,
      firstDate: reduceDate(entry.firstDay, config.datePrecision),
      lastDate: reduceDate(entry.lastDay, config.datePrecision),
    }))
    .sort((a, b) => b.days - a.days || a.nameEs.localeCompare(b.nameEs));

  // Resolve flights and intercity ground legs safely using airport / city centers only.
  const flights: FlightLeg[] = [];
  const groundLegs: GroundLeg[] = [];
  const resolveCityCenter = (point: LatLng) => {
    const geo = geocoder.geocode(point);
    if (geo.isOcean || !geo.country) return null;
    const name =
      config.precision === 'country'
        ? geo.country.nameEs
        : config.precision === 'region'
          ? (geo.region ?? geo.city?.name ?? geo.country.nameEs)
          : (geo.city?.name ?? geo.region ?? geo.country.nameEs);
    const id =
      config.precision === 'country'
        ? `country-${geo.country.iso2.toLowerCase()}`
        : config.precision === 'region'
          ? `region-${geo.country.iso2.toLowerCase()}-${slugifyId(name)}`
          : `${geo.country.iso2.toLowerCase()}-${slugifyId(name)}`;
    const existing = cityBuckets.get(id);
    const lat = existing
      ? existing.lat
      : roundCoord(geo.city?.lat ?? geo.country.centroid[0], config.precision);
    const lng = existing
      ? existing.lng
      : roundCoord(geo.city?.lng ?? geo.country.centroid[1], config.precision);
    if (isPointExcluded({ lat, lng }, config.exclusionZones)) return null;
    return { id, adm0: geo.country.adm0, lat, lng };
  };

  let flightSeq = 0;
  let groundSeq = 0;
  for (const act of activities) {
    const distKm = Math.round(
      act.distanceMeters !== null
        ? act.distanceMeters / 1000
        : haversineKm(act.start, act.end),
    );
    const dtHours = Math.max(0.1, (act.endMs - act.startMs) / 3_600_000);
    const isFlight =
      act.mode === 'flight' || (distKm >= 300 && distKm / dtHours >= 280);
    const day = formatLocalCalendarDay(act.startMs, act.startOffsetMin);
    const date = reduceDate(day, config.datePrecision);

    if (isFlight && distKm >= 150) {
      const fromAp = geocoder.findNearestAirport(act.start, 30);
      const toAp = geocoder.findNearestAirport(act.end, 30);
      const fromCity = resolveCityCenter(act.start);
      const toCity = resolveCityCenter(act.end);
      const fromLat = fromAp
        ? roundCoord(fromAp.lat, config.precision)
        : fromCity?.lat;
      const fromLng = fromAp
        ? roundCoord(fromAp.lng, config.precision)
        : fromCity?.lng;
      const toLat = toAp ? roundCoord(toAp.lat, config.precision) : toCity?.lat;
      const toLng = toAp ? roundCoord(toAp.lng, config.precision) : toCity?.lng;
      if (
        fromLat === undefined ||
        fromLng === undefined ||
        toLat === undefined ||
        toLng === undefined
      ) {
        continue;
      }
      if (
        isPointExcluded(
          { lat: fromLat, lng: fromLng },
          config.exclusionZones,
        ) ||
        isPointExcluded({ lat: toLat, lng: toLng }, config.exclusionZones)
      ) {
        continue;
      }
      flightSeq += 1;
      flights.push({
        id: `fl-${flightSeq}`,
        fromIata: fromAp?.iata ?? null,
        toIata: toAp?.iata ?? null,
        fromCityId: fromCity?.id ?? null,
        toCityId: toCity?.id ?? null,
        fromAdm0: fromCity?.adm0 ?? null,
        toAdm0: toCity?.adm0 ?? null,
        fromLat,
        fromLng,
        toLat,
        toLng,
        date,
        distanceKm: distKm,
      });
    } else if (distKm >= 30 && act.mode !== 'walking') {
      const fromCity = resolveCityCenter(act.start);
      const toCity = resolveCityCenter(act.end);
      if (!fromCity || !toCity || fromCity.id === toCity.id) continue;
      groundSeq += 1;
      groundLegs.push({
        id: `gr-${groundSeq}`,
        mode: act.mode,
        fromCityId: fromCity.id,
        toCityId: toCity.id,
        fromAdm0: fromCity.adm0,
        toAdm0: toCity.adm0,
        fromLat: fromCity.lat,
        fromLng: fromCity.lng,
        toLat: toCity.lat,
        toLng: toCity.lng,
        date,
        distanceKm: distKm,
      });
    }
  }

  // Detect trips away from base city, treating short (< 4h) airport visits as layovers.
  const trips: TripSummary[] = [];
  if (baseBucket) {
    const sorted = [...resolvedVisits].sort(
      (a, b) => a.visit.startMs - b.visit.startMs,
    );
    let current: ResolvedVisit[] = [];
    let tripSeq = 0;

    const flushTrip = () => {
      if (current.length === 0) return;
      const startMs = current[0]!.visit.startMs;
      const endMs = current[current.length - 1]!.visit.endMs;
      const stopMap = new Map<
        string,
        {
          cityId: string;
          cityName: string;
          adm0: string;
          iso2: string;
          days: Set<string>;
          firstDay: string;
          lastDay: string;
        }
      >();
      const layoverSet = new Set<string>();
      const countrySet = new Set<string>();
      const continentSet = new Set<ContinentCode>();
      const tripDaySet = new Set<string>();

      for (const rv of current) {
        const durHours = (rv.visit.endMs - rv.visit.startMs) / 3_600_000;
        const ap =
          durHours < 4 ? geocoder.findNearestAirport(rv.visit, 5) : null;
        if (ap) {
          layoverSet.add(ap.iata);
          continue;
        }
        countrySet.add(rv.adm0);
        continentSet.add(rv.continent);
        for (const d of rv.days) tripDaySet.add(d);
        let stop = stopMap.get(rv.cityId);
        if (!stop) {
          stop = {
            cityId: rv.cityId,
            cityName: rv.cityName,
            adm0: rv.adm0,
            iso2: rv.iso2,
            days: new Set(),
            firstDay: rv.days[0]!,
            lastDay: rv.days[rv.days.length - 1]!,
          };
          stopMap.set(rv.cityId, stop);
        }
        for (const d of rv.days) {
          stop.days.add(d);
          if (d < stop.firstDay) stop.firstDay = d;
          if (d > stop.lastDay) stop.lastDay = d;
        }
      }

      if (stopMap.size === 0) {
        current = [];
        return;
      }

      const stops: TripStop[] = [...stopMap.values()]
        .sort((a, b) => a.firstDay.localeCompare(b.firstDay))
        .map((s) => ({
          cityId: s.cityId,
          cityName: s.cityName,
          adm0: s.adm0,
          iso2: s.iso2,
          days: s.days.size,
          firstDate: reduceDate(s.firstDay, config.datePrecision),
          lastDate: reduceDate(s.lastDay, config.datePrecision),
        }));

      const tripModes = new Set<TransportMode>();
      let tripDist = 0;
      for (const act of activities) {
        if (
          act.startMs >= startMs - 12 * 3_600_000 &&
          act.endMs <= endMs + 12 * 3_600_000
        ) {
          const d = Math.round(
            act.distanceMeters !== null
              ? act.distanceMeters / 1000
              : haversineKm(act.start, act.end),
          );
          if (d >= 20) {
            tripModes.add(act.mode);
            tripDist += d;
          }
        }
      }

      tripSeq += 1;
      const tripId = `trip-${tripSeq}-${slugifyId(stops[0]!.cityName)}`;
      const override = config.tripOverrides[tripId];
      if (!hiddenTrips.has(tripId) && !override?.hidden) {
        const defaultTitle =
          stops.length === 1
            ? stops[0]!.cityName
            : `${stops[0]!.cityName} – ${stops[stops.length - 1]!.cityName}`;
        const sortedDays = [...tripDaySet].sort();
        trips.push({
          id: tripId,
          title: override?.title ?? defaultTitle,
          startDate: reduceDate(sortedDays[0]!, config.datePrecision),
          endDate: reduceDate(
            sortedDays[sortedDays.length - 1]!,
            config.datePrecision,
          ),
          days: Math.max(1, sortedDays.length),
          countries: [...countrySet],
          continents: [...continentSet],
          stops,
          layoverIatas: [...layoverSet],
          modes: [...tripModes],
          distanceKm: tripDist,
        });
      }
      current = [];
    };

    for (const rv of sorted) {
      const distFromBase = haversineKm(baseBucket, rv);
      if (rv.cityId === baseBucket.id || distFromBase < config.tripDistanceKm) {
        flushTrip();
        continue;
      }
      if (
        current.length > 0 &&
        rv.visit.startMs - current[current.length - 1]!.visit.endMs >
          3 * 86_400_000
      ) {
        flushTrip();
      }
      current.push(rv);
    }
    flushTrip();
  }

  const sortedAllDays = [...allDays].sort();
  const continentSet = new Set(countries.map((c) => c.continent));
  const flightDistanceKm = flights.reduce((s, f) => s + f.distanceKm, 0);
  const groundDistanceKm = groundLegs.reduce((s, g) => s + g.distanceKm, 0);

  return {
    schemaVersion: ATLAS_SCHEMA_VERSION,
    generatedAt: reduceDate(options.generatedAt, config.datePrecision),
    synthetic: options.synthetic,
    ...(options.notice ? { notice: options.notice } : {}),
    privacy: {
      precision: config.precision,
      datePrecision: config.datePrecision,
      exclusionZonesApplied: privacyReport.exclusionZonesCount,
      excludedVisitsCount: privacyReport.excludedVisitsCount,
      excludedActivitiesCount: privacyReport.excludedActivitiesCount,
      strippedWaypointsCount: privacyReport.strippedWaypointsCount,
      exactCoordinatesPublished: config.publicPlaces.length > 0,
    },
    summary: {
      countriesCount: countries.length,
      citiesCount: cities.length,
      tripsCount: trips.length,
      flightsCount: flights.length,
      groundLegsCount: groundLegs.length,
      continentsCount: continentSet.size,
      totalDays: allDays.size,
      flightDistanceKm,
      groundDistanceKm,
      dateRange: {
        start: sortedAllDays[0]
          ? reduceDate(sortedAllDays[0], config.datePrecision)
          : null,
        end: sortedAllDays[sortedAllDays.length - 1]
          ? reduceDate(
              sortedAllDays[sortedAllDays.length - 1]!,
              config.datePrecision,
            )
          : null,
      },
    },
    countries,
    cities,
    trips,
    flights,
    groundLegs,
  };
}
