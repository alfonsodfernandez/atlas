import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

function readPng(name: string) {
  const bytes = readFileSync(
    new URL(`../public/maps/${name}`, import.meta.url),
  );
  const chunks = new Map<string, Buffer>();
  for (let offset = 8; offset < bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const dataEnd = offset + 8 + size;
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (
      dataEnd + 4 > bytes.length ||
      chunks.has(type) ||
      crc32(bytes.subarray(offset + 4, dataEnd)) !== bytes.readUInt32BE(dataEnd)
    )
      throw new Error(`Chunk PNG no válido: ${name}/${type}`);
    chunks.set(type, bytes.subarray(offset + 8, dataEnd));
    offset = dataEnd + 4;
  }
  const header = chunks.get('IHDR')!;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const bitDepth = header[8]!;
  const rowBytes = Math.ceil((width * bitDepth) / 8);
  const stride = rowBytes + 1;
  const pixels = inflateSync(chunks.get('IDAT')!, {
    maxOutputLength: height * stride,
  });
  const palette = chunks.get('PLTE');

  const position = (longitude: number, latitude: number) =>
    [
      Math.floor((((((longitude + 180) % 360) + 360) % 360) * width) / 360),
      Math.max(
        0,
        Math.min(height - 1, Math.floor(((90 - latitude) * height) / 180)),
      ),
    ] as const;

  const at = (x: number, y: number) => {
    const row = y * stride + 1;
    if (bitDepth === 4) {
      const byte = pixels[row + (x >> 1)]!;
      const index = (x & 1) === 0 ? byte >> 4 : byte & 0x0f;
      return palette![index * 3]!;
    }
    return pixels[row + x]!;
  };

  const sample = (longitude: number, latitude: number) => {
    const [x, y] = position(longitude, latitude);
    return at(x, y);
  };

  const peak = (longitude: number, latitude: number) => {
    const [centerX, centerY] = position(longitude, latitude);
    let maximum = 0;
    for (
      let y = Math.max(0, centerY - 2);
      y <= Math.min(height - 1, centerY + 2);
      y += 1
    ) {
      for (let x = centerX - 2; x <= centerX + 2; x += 1) {
        maximum = Math.max(maximum, at((x + width) % width, y));
      }
    }
    return maximum;
  };

  return {
    name,
    bytes,
    chunks,
    header,
    palette,
    width,
    height,
    stride,
    pixels,
    at,
    sample,
    peak,
  };
}

const levels = [
  {
    label: 'base',
    map: readPng('atlas-map.png'),
    ids: readPng('atlas-ids.png'),
    width: 1024,
    height: 512,
    budget: 24 * 1024,
  },
  {
    label: 'detail',
    map: readPng('atlas-map-detail.png'),
    ids: readPng('atlas-ids-detail.png'),
    width: 2048,
    height: 1024,
    budget: 64 * 1024,
  },
];

describe('capas cartográficas de ATLAS', () => {
  it.each(levels)(
    '$label cumple formato 4-bit SDF + R8 IDs y presupuesto combinado',
    ({ map, ids, width, height, budget }) => {
      for (const png of [map, ids]) {
        expect([...png.bytes.subarray(0, 8)]).toEqual([
          137, 80, 78, 71, 13, 10, 26, 10,
        ]);
        expect(png.width).toBe(width);
        expect(png.height).toBe(height);
        expect(png.pixels.length).toBe(png.stride * height);
        for (let y = 0; y < height; y += 1) {
          expect(png.pixels[y * png.stride]).toBe(0);
        }
      }
      expect([...map.chunks.keys()]).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
      expect([...map.header.subarray(8)]).toEqual([4, 3, 0, 0, 0]);
      expect(map.palette!.length).toBe(6 * 3);
      expect([...map.palette!]).toEqual([
        0, 0, 0, 51, 51, 51, 102, 102, 102, 153, 153, 153, 204, 204, 204, 255,
        255, 255,
      ]);

      expect([...ids.chunks.keys()]).toEqual(['IHDR', 'IDAT', 'IEND']);
      expect([...ids.header.subarray(8)]).toEqual([8, 0, 0, 0, 0]);
      let invalidId = 0;
      for (let y = 0; y < height; y += 1) {
        const row = y * ids.stride + 1;
        for (let x = 0; x < width; x += 1) {
          if (ids.pixels[row + x]! > 242) invalidId += 1;
        }
      }
      expect(invalidId).toBe(0);
      expect(map.bytes.length + ids.bytes.length).toBeLessThanOrEqual(budget);
    },
  );

  it.each(levels)(
    '$label distingue tierra, océano, antimeridiano e IDs canónicos consistentes',
    ({ map, ids }) => {
      const atlas = JSON.parse(
        readFileSync(
          new URL('../public/data/atlas.json', import.meta.url),
          'utf8',
        ),
      ) as { countries: Array<{ iso2: string; mapId: number }> };
      const sampleIds = Object.fromEntries(
        atlas.countries
          .filter((c) => ['ES', 'MX', 'JP'].includes(c.iso2))
          .map((c) => [c.iso2, c.mapId]),
      );
      expect(sampleIds).toEqual({ ES: 67, MX: 140, JP: 111 });

      for (const [longitude, latitude, expectedId] of [
        [-3.7, 40.42, 67], // Madrid (ESP)
        [-99.13, 19.43, 140], // Ciudad de México (MEX)
        [138.2, 36.3, 111], // Japón (JPN)
        [2.35, 48.85, 73], // París (FRA)
        [-8.2, 39.6, 178], // Portugal interior (PRT)
      ] as const) {
        expect(map.sample(longitude, latitude)).toBeGreaterThanOrEqual(170);
        expect(ids.sample(longitude, latitude)).toBe(expectedId);
      }
      expect(ids.sample(-9.14, 38.72)).toBe(178); // Lisboa (PRT)

      for (const [longitude, latitude] of [
        [20, 0],
        [-60, -6],
        [135, -25],
        [-179.9, -89.9],
        [179.9, -89.9],
      ] as const) {
        expect(map.sample(longitude, latitude)).toBe(255);
        expect(ids.sample(longitude, latitude)).toBeGreaterThan(0);
      }

      for (const [longitude, latitude] of [
        [-35, 0],
        [-140, 0],
        [0, 89.9],
        [-179.9, 0],
        [179.9, 0],
      ] as const) {
        expect(map.sample(longitude, latitude)).toBe(0);
      }
    },
  );

  it('el detalle conserva islas pequeñas con el ID canónico de España', () => {
    const base = levels[0]!;
    const detail = levels[1]!;
    expect(base.map.sample(-16.6, 28.3)).toBe(0); // Tenerife omitido en 110m.
    for (const [longitude, latitude, minLand] of [
      [-16.6, 28.3, 170], // Tenerife
      [-15.6, 27.95, 170], // Gran Canaria
      [1.43, 38.98, 128], // Ibiza (> 0.5 coastline threshold)
    ] as const) {
      expect(detail.map.peak(longitude, latitude)).toBeGreaterThanOrEqual(
        minLand,
      );
      expect(detail.ids.sample(longitude, latitude)).toBe(67);
    }
  });

  it('se regeneran las cuatro imágenes byte a byte sin peticiones de red', () => {
    const script = fileURLToPath(new URL('./prepare-map.mjs', import.meta.url));
    const result = execFileSync(process.execPath, [script, '--check'], {
      encoding: 'utf8',
    });
    expect(result).toContain(
      'ATLAS canonical IDs (242): ESP=67, MEX=140, JPN=111',
    );
    for (const { map, ids, width, height } of levels) {
      expect(result).toContain(
        `${map.name}: ${width}×${height}, ${map.bytes.length} bytes`,
      );
      expect(result).toContain(
        `${ids.name}: ${width}×${height}, ${ids.bytes.length} bytes`,
      );
    }
  }, 20_000);
});
