import { describe, expect, it } from 'vitest';
import syntheticAtlas from '../../../../public/data/atlas.json';
import {
  buildAtlasIndex,
  buildCountryStyles,
  computeCountryFocus,
  parseAtlasData,
} from './atlas';

describe('atlas.ts (carga, validación e índices)', () => {
  it('valida el atlas.json sintético versionado sin Zod', () => {
    const data = parseAtlasData(syntheticAtlas);
    expect(data.schemaVersion).toBe(1);
    expect(data.synthetic).toBe(true);
    expect(data.countries).toHaveLength(9);
    expect(data.cities).toHaveLength(13);
    expect(data.trips).toHaveLength(8);
  });

  it('rechaza versiones o esquemas inválidos', () => {
    expect(() => parseAtlasData(null)).toThrow();
    expect(() => parseAtlasData({ schemaVersion: 2 })).toThrow();
    expect(() =>
      parseAtlasData({
        schemaVersion: 1,
        summary: {},
        countries: [
          { adm0: 'ESP', iso2: 'ES', nameEs: 'España', mapId: 999, days: 1 },
        ],
        cities: [],
        trips: [],
        flights: [],
        groundLegs: [],
      }),
    ).toThrow();
  });

  it('calcula una rampa coroplética monótona cálida (FRA < JPN < ESP en oscuridad)', () => {
    const data = parseAtlasData(syntheticAtlas);
    const styles = buildCountryStyles(data.countries);
    const byId = new Map(styles.map((s) => [s.id, s]));
    const lum = (rgb: readonly [number, number, number]) =>
      rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;

    const fra = byId.get(73)!; // 4d
    const jpn = byId.get(111)!; // 12d
    const esp = byId.get(67)!; // 184d
    expect(lum(fra.color)).toBeGreaterThan(lum(jpn.color));
    expect(lum(jpn.color)).toBeGreaterThan(lum(esp.color));
    for (const s of styles) {
      expect(s.color[0]).toBeGreaterThan(s.color[1] * 1.08);
      expect(s.color[1]).toBeGreaterThan(s.color[2] * 1.1);
    }
  });

  it('calcula focos seguros y cruza viajes, vuelos y trayectos', () => {
    const data = parseAtlasData(syntheticAtlas);
    const index = buildAtlasIndex(data);
    expect(index.countriesByMapId.get(67)?.adm0).toBe('ESP');
    expect(index.citiesByAdm0.get('JPN')).toHaveLength(3);
    expect(index.tripsByAdm0.get('JPN')).toHaveLength(1);
    expect(index.flightsByAdm0.get('JPN')).toHaveLength(2);
    expect(index.flightsByCityId.get('jp-tokyo')?.map((f) => f.id)).toEqual([
      'fl-3',
    ]);
    expect(index.flightsByCityId.get('jp-osaka')?.map((f) => f.id)).toEqual([
      'fl-4',
    ]);
    expect(index.flightsByCityId.get('es-madrid')).toHaveLength(12);
    expect(index.groundByCityId.get('jp-kyoto')).toHaveLength(2);

    const antimeridianFocus = computeCountryFocus([
      { ...data.cities[0]!, lng: 178, lat: -17 },
      { ...data.cities[0]!, lng: -179, lat: -18 },
    ]);
    expect(Math.abs(antimeridianFocus.longitude)).toBeGreaterThan(175);
    expect(antimeridianFocus.span).toBeGreaterThanOrEqual(10);
  });
});
