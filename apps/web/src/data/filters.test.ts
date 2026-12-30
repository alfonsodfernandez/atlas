import { describe, expect, it } from 'vitest';
import syntheticAtlas from '../../../../public/data/atlas.json';
import { buildAtlasIndex, parseAtlasData } from './atlas';
import {
  applyAtlasFilters,
  buildTimelineMonths,
  DEFAULT_FILTERS,
  extractFilterOptions,
  getTripConnections,
  hasActiveFilters,
  parseUrlState,
  searchAtlas,
  serializeUrlState,
} from './filters';

const index = buildAtlasIndex(parseAtlasData(syntheticAtlas));
const months = buildTimelineMonths(
  index.data.summary.dateRange.start ?? '2024-01',
  index.data.summary.dateRange.end ?? '2026-06',
);

describe('data/filters.ts', () => {
  it('genera meses inclusivos de la línea de tiempo y opciones de filtro', () => {
    expect(months).toHaveLength(30);
    expect(months[0]).toBe('2024-01');
    expect(months[29]).toBe('2026-06');

    const opts = extractFilterOptions(index);
    expect(opts.years).toEqual(['2024', '2025', '2026']);
    expect(opts.continents).toEqual(['AS', 'EU', 'NA']);
    expect(opts.modes).toContain('flight');
    expect(opts.modes).toContain('train');
    expect(opts.placeTypes).toEqual(['all', 'destination', 'base']);
  });

  it('filtra acumulativamente con la línea de tiempo (hasta 2024-06 solo ESP y PRT sin vuelos)', () => {
    const view = applyAtlasFilters(index, {
      ...DEFAULT_FILTERS,
      untilMonth: '2024-06',
    });
    expect(view.activeFilterCount).toBe(1);
    expect(view.countries.map((c) => c.adm0).sort()).toEqual(['ESP', 'PRT']);
    expect(view.cities.map((c) => c.id).sort()).toEqual([
      'es-barcelona',
      'es-madrid',
      'pt-lisbon',
    ]);
    expect(view.flights).toHaveLength(0);
    expect(view.groundLegs.length).toBeGreaterThan(0);
  });

  it('filtra por año, continente, transporte y tipo de lugar', () => {
    const jp2025 = applyAtlasFilters(index, {
      ...DEFAULT_FILTERS,
      year: '2025',
      continent: 'AS',
    });
    expect(jp2025.countries.map((c) => c.adm0)).toEqual(['JPN']);
    expect(jp2025.cities).toHaveLength(3);
    expect(jp2025.trips.map((t) => t.id)).toEqual(['trip-4-tokyo']);

    const trainOnly = applyAtlasFilters(index, {
      ...DEFAULT_FILTERS,
      mode: 'train',
    });
    expect(trainOnly.flights).toHaveLength(0);
    expect(trainOnly.groundLegs.every((g) => g.mode === 'train')).toBe(true);
    expect(trainOnly.trips.every((t) => t.modes.includes('train'))).toBe(true);

    const baseOnly = applyAtlasFilters(index, {
      ...DEFAULT_FILTERS,
      placeType: 'base',
    });
    expect(baseOnly.cities.map((c) => c.id)).toEqual(['es-madrid']);
    expect(baseOnly.trips).toHaveLength(0);

    const destOnly = applyAtlasFilters(index, {
      ...DEFAULT_FILTERS,
      placeType: 'destination',
    });
    expect(destOnly.cities).toHaveLength(12);
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
  });

  it('conecta vuelos y trayectos terrestres a un viaje (Tokyo – Osaka)', () => {
    const tokyoTrip = index.data.trips.find((t) => t.id === 'trip-4-tokyo')!;
    const conn = getTripConnections(tokyoTrip, index);
    expect(conn.flights.map((f) => f.id).sort()).toEqual(['fl-3', 'fl-4']);
    expect(conn.groundLegs).toHaveLength(2);
    // resolvedFlights links airport suburbs to visited cities
    const fl3 = index.resolvedFlights.find((f) => f.id === 'fl-3')!;
    expect(fl3.fromCityId).toBe('es-madrid');
    expect(fl3.toCityId).toBe('jp-tokyo');
  });

  it('busca sin distinguir acentos ni mayúsculas', () => {
    expect(searchAtlas('japon', index)[0]).toMatchObject({
      kind: 'country',
      id: 'JPN',
    });
    expect(searchAtlas('mexico', index).some((r) => r.id === 'MEX')).toBe(true);
    expect(
      searchAtlas('tokyo', index).some(
        (r) => r.kind === 'city' && r.id === 'jp-tokyo',
      ),
    ).toBe(true);
    expect(
      searchAtlas('osaka', index).some(
        (r) => r.kind === 'trip' && r.id === 'trip-4-tokyo',
      ),
    ).toBe(true);
    expect(searchAtlas('   ', index)).toEqual([]);
  });

  it('serializa y parsea estado de URL de forma segura e ignora valores inválidos', () => {
    const qs = serializeUrlState(
      { kind: 'trip', id: 'trip-4-tokyo' },
      {
        year: '2025',
        continent: 'AS',
        mode: 'train',
        placeType: 'destination',
        untilMonth: '2025-12',
      },
      '2026-06',
    );
    const parsed = parseUrlState(qs, index, months);
    expect(parsed.trip).toBe('trip-4-tokyo');
    expect(parsed.filters).toEqual({
      year: '2025',
      continent: 'AS',
      mode: 'train',
      placeType: 'destination',
      untilMonth: '2025-12',
    });

    // ISO2 fallback accepted for country
    expect(parseUrlState('?pais=es', index, months).country).toBe('ESP');

    // Default / invalid values ignored cleanly
    expect(
      serializeUrlState(
        null,
        { ...DEFAULT_FILTERS, untilMonth: '2026-06' },
        '2026-06',
      ),
    ).toBe('');
    const invalid = parseUrlState(
      '?pais=INVALIDO&anio=1999&continente=ZZ&transporte=cohete&tipo=secreto&hasta=2030-01',
      index,
      months,
    );
    expect(invalid.country).toBeUndefined();
    expect(invalid.filters).toEqual(DEFAULT_FILTERS);
  });
});
