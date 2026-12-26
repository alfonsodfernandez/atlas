import { describe, expect, it } from 'vitest';
import {
  buildMapLayers,
  packCountryPalette,
  PALETTE_SIZE,
  pickCountryId,
} from './textures';

const rgba = (values: number[]) => {
  const out = new Uint8Array(values.length * 4);
  for (let i = 0; i < values.length; i += 1) {
    out[i * 4] = values[i]!;
    out[i * 4 + 3] = 255;
  }
  return out;
};

describe('capas de textura e IDs de país', () => {
  it('deriva fronteras interiores simétricas con envoltura en ±180° y excluye océano', () => {
    const width = 4;
    const height = 2;
    // Row 0: [country 1 (land), country 2 (land), ocean (bled 2), country 1 (land)]
    // Row 1: [country 1 (land), country 1 (land), ocean (bled 1), ocean (bled 1)]
    const land = rgba([255, 255, 0, 255, 255, 255, 0, 0]);
    const ids = rgba([1, 2, 2, 1, 1, 1, 1, 1]);
    const layers = buildMapLayers(land, ids, width, height);

    expect([...layers.ids]).toEqual([1, 2, 2, 1, 1, 1, 1, 1]);
    expect([...layers.pick]).toEqual([1, 2, 0, 1, 1, 1, 0, 0]);
    // (0,0) touches (1,0)=2; (1,0) touches (0,0)=1 and (1,1)=1; (2,0) ocean -> 0; (3,0) wraps to (0,0)=1 -> 0
    // (1,1) touches (1,0)=2 -> 255; ocean cells stay 0.
    expect([
      layers.rg[1],
      layers.rg[3],
      layers.rg[5],
      layers.rg[7],
      layers.rg[9],
      layers.rg[11],
      layers.rg[13],
      layers.rg[15],
    ]).toEqual([255, 255, 0, 0, 0, 255, 0, 0]);

    // Check antimeridian border when wrapped neighbors differ.
    const wrapIds = rgba([1, 1, 1, 2, 1, 1, 1, 2]);
    const wrapLand = rgba([255, 255, 255, 255, 255, 255, 255, 255]);
    const wrapLayers = buildMapLayers(wrapLand, wrapIds, width, height, layers);
    expect(wrapLayers.rg).toBe(layers.rg);
    expect(wrapLayers.rg[1]).toBe(255); // x=0 touches x=3 across ±180°
    expect(wrapLayers.rg[7]).toBe(255); // x=3 touches x=0 across ±180°
  });

  it('valida dimensiones y límites antes de reservar buffers', () => {
    const empty = new Uint8Array(0);
    expect(() => buildMapLayers(empty, empty, 0, 1)).toThrow();
    expect(() =>
      buildMapLayers(new Uint8Array(12), new Uint8Array(16), 2, 2),
    ).toThrow();
    expect(() => buildMapLayers(empty, empty, 4096, 4096)).toThrow();
  });

  it('empaqueta la LUT 256×1 limpiando entradas previas y aplicando hover', () => {
    const lut = new Uint8Array(PALETTE_SIZE * 4);
    lut.fill(99);
    packCountryPalette(
      lut,
      [
        { id: 0, color: [10, 20, 30] },
        { id: 256, color: [10, 20, 30] },
        { id: 67, color: [197, 95, 62] },
        { id: 140, color: [100, 150, 200], alpha: 0.5 },
      ],
      67,
      true,
    );
    expect([...lut.subarray(0, 4)]).toEqual([237, 232, 221, 255]);
    expect([...lut.subarray(67 * 4, 67 * 4 + 4)]).toEqual([172, 73, 43, 255]);
    expect([...lut.subarray(140 * 4, 140 * 4 + 4)]).toEqual([
      169, 191, 211, 255,
    ]);
    expect([...lut.subarray(10 * 4, 10 * 4 + 4)]).toEqual([237, 232, 221, 255]);

    packCountryPalette(lut, [{ id: 67, color: [100, 100, 100] }], 67, false);
    expect([...lut.subarray(67 * 4, 67 * 4 + 4)]).toEqual([84, 84, 84, 255]);
    expect([...lut.subarray(140 * 4, 140 * 4 + 4)]).toEqual([
      237, 232, 221, 255,
    ]);
    expect(() => packCountryPalette(new Uint8Array(4), [], 0)).toThrow();
  });

  it('consulta pickCountryId con envoltura de longitud y acotamiento polar', () => {
    const pick = new Uint8Array([10, 20, 30, 40]);
    expect(pickCountryId(pick, 2, 2, -90, 45)).toBe(10);
    expect(pickCountryId(pick, 2, 2, 270, 45)).toBe(10); // wraps -90 == 270
    expect(pickCountryId(pick, 2, 2, 90, -90)).toBe(40); // clamped south pole
    expect(pickCountryId(pick, 2, 2, 0, 0)).toBe(40);
    expect(pickCountryId(new Uint8Array(2), 2, 2, 0, 0)).toBe(0);
  });
});
