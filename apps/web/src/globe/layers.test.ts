import { describe, expect, it } from 'vitest';
import {
  buildRouteMesh,
  clusterCities,
  packMarkerVertices,
  pickMarkerScreen,
  ROUTE_STRIDE,
  slerpArcPoint,
  zoomLodBucket,
} from './layers';
import { cameraPose, lookAt, multiply, perspective } from './math';
import type { GlobeCity, GlobeFlight, GlobeGroundLeg } from './types';

const cities: GlobeCity[] = [
  {
    id: 'jp-tokyo',
    name: 'Tokyo',
    lat: 35.69,
    lng: 139.69,
    days: 6,
    visits: 1,
    adm0: 'JPN',
    isBase: false,
  },
  {
    id: 'jp-kyoto',
    name: 'Kyoto',
    lat: 35.02,
    lng: 135.75,
    days: 4,
    visits: 1,
    adm0: 'JPN',
    isBase: false,
  },
  {
    id: 'jp-osaka',
    name: 'Osaka',
    lat: 34.69,
    lng: 135.5,
    days: 4,
    visits: 1,
    adm0: 'JPN',
    isBase: false,
  },
  {
    id: 'es-madrid',
    name: 'Madrid',
    lat: 40.42,
    lng: -3.7,
    days: 179,
    visits: 19,
    adm0: 'ESP',
    isBase: true,
  },
];

const flights: GlobeFlight[] = [
  {
    id: 'fl-1',
    fromLat: 40.49,
    fromLng: -3.57,
    toLat: 35.55,
    toLng: 139.79,
    fromAdm0: 'ESP',
    toAdm0: 'JPN',
    fromCityId: 'es-barajas',
    toCityId: 'jp-tokyo',
  },
];

const ground: GlobeGroundLeg[] = [
  {
    id: 'gr-1',
    mode: 'train',
    fromLat: 35.69,
    fromLng: 139.69,
    toLat: 35.02,
    toLng: 135.75,
    fromAdm0: 'JPN',
    toAdm0: 'JPN',
    fromCityId: 'jp-tokyo',
    toCityId: 'jp-kyoto',
  },
];

describe('globe/layers.ts', () => {
  it('agrupa ciudades cercanas de lejos y las separa al acercar', () => {
    expect(zoomLodBucket(2.6)).toBe(0);
    expect(zoomLodBucket(0.8)).toBe(2);

    const far = clusterCities(cities, 2.6);
    expect(far).toHaveLength(2);
    const jpCluster = far.find((m) => m.adm0 === 'JPN')!;
    expect(jpCluster.kind).toBe('cluster');
    expect(jpCluster.count).toBe(3);
    expect(jpCluster.label).toBe('Tokyo +2');

    const close = clusterCities(cities, 0.8);
    expect(close).toHaveLength(4);
    expect(close.every((m) => m.kind === 'city')).toBe(true);
  });

  it('interpola por el camino más corto al cruzar el antimeridiano y eleva el arco en t=0.5', () => {
    const mid = slerpArcPoint(175, 0, -175, 0, 0.5, 1.15);
    expect(Math.hypot(mid[0], mid[1], mid[2])).toBeCloseTo(1.15, 2);
    expect(mid[0]).toBeLessThan(-1.0); // ±180° lies on -X axis
  });

  it('construye malla de rutas según visibilidad y énfasis de selección', () => {
    const hidden = buildRouteMesh(flights, ground, false, false, null);
    expect(hidden.indexCount).toBe(0);
    expect(hidden.routeCount).toBe(0);

    const flightsOnly = buildRouteMesh(flights, ground, true, false, null);
    expect(flightsOnly.routeCount).toBe(1);
    expect(flightsOnly.indexCount).toBe(32 * 6);

    const dimmed = buildRouteMesh(flights, ground, true, true, {
      kind: 'country',
      code: 'MEX',
    });
    expect(dimmed.routeCount).toBe(2);
    // emph is offset 10 in each ROUTE_STRIDE vertex
    expect(dimmed.vertices[10]).toBeCloseTo(0.26, 2);

    const focused = buildRouteMesh(flights, ground, true, true, {
      kind: 'country',
      code: 'JPN',
    });
    expect(focused.vertices[10]).toBeCloseTo(1.35, 2);
    expect(focused.vertices.length % ROUTE_STRIDE).toBe(0);
  });

  it('empaqueta marcadores y resuelve picking en pantalla para la cara visible', () => {
    const markers = clusterCities(cities, 0.8);
    const verts = packMarkerVertices(
      markers,
      { kind: 'city', id: 'es-madrid' },
      null,
    );
    expect(verts.length).toBe(markers.length * 8);

    const pose = cameraPose({
      longitude: -3.7,
      latitude: 40.42,
      range: 2.0,
      tilt: 0,
    });
    const proj = new Float32Array(16);
    const view = new Float32Array(16);
    const mvp = new Float32Array(16);
    perspective(proj, 1, 0.1, 5);
    lookAt(view, pose.eye, pose.target, pose.up);
    multiply(mvp, proj, view);

    // Madrid sits right at the center of the viewport when centered there.
    const hit = pickMarkerScreen(
      markers,
      mvp,
      pose.eye,
      500,
      500,
      { left: 0, top: 0, width: 1000, height: 1000 },
      null,
      null,
    );
    expect(hit?.id).toBe('es-madrid');

    // Empty corner misses all markers.
    const miss = pickMarkerScreen(
      markers,
      mvp,
      pose.eye,
      10,
      10,
      { left: 0, top: 0, width: 1000, height: 1000 },
      null,
      null,
    );
    expect(miss).toBeNull();
  });
});
