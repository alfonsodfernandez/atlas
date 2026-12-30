import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { haversineKm } from '@atlas/geo';
import {
  AtlasDataSchema,
  SYNTHETIC_HOME,
  SYNTHETIC_WORK,
} from '@atlas/timeline-parser';
import { inspectFile } from './check-privacy';
import { runIngestCli } from './ingest';

const root = fileURLToPath(new URL('../', import.meta.url));
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-ingest-'));
  tempDirs.push(dir);
  return dir;
}

function makeDeflatedZip(name: string, content: string): Uint8Array {
  const nameBytes = new TextEncoder().encode(name);
  const raw = new TextEncoder().encode(content);
  const deflated = deflateRawSync(raw);

  const local = new Uint8Array(30 + nameBytes.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(8, 8, true);
  lv.setUint32(18, deflated.length, true);
  lv.setUint32(22, raw.length, true);
  lv.setUint16(26, nameBytes.length, true);
  local.set(nameBytes, 30);

  const cd = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(cd.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(10, 8, true);
  cv.setUint32(20, deflated.length, true);
  cv.setUint32(24, raw.length, true);
  cv.setUint16(28, nameBytes.length, true);
  cv.setUint32(42, 0, true);
  cd.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cd.length, true);
  ev.setUint32(16, local.length + deflated.length, true);

  const out = new Uint8Array(
    local.length + deflated.length + cd.length + eocd.length,
  );
  let pos = 0;
  for (const part of [local, deflated, cd, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('CLI npm run ingest', () => {
  it('genera atlas.json sintético válido e imprime informe de privacidad', async () => {
    const dir = makeTempDir();
    const outPath = join(dir, 'atlas.json');
    const lines: string[] = [];

    const result = await runIngestCli(['--synthetic', '--out', outPath], {
      write: (line) => lines.push(line),
    });
    expect(result).not.toBeNull();

    const parsed = AtlasDataSchema.parse(
      JSON.parse(readFileSync(outPath, 'utf8')) as unknown,
    );
    expect(parsed.synthetic).toBe(true);
    expect(parsed.countries).toHaveLength(9);
    expect(parsed.trips).toHaveLength(8);
    expect(lines.join('\n')).toContain('Informe de privacidad local:');
    expect(lines.join('\n')).toContain('0 sin zona de exclusión');
    for (const city of parsed.cities) {
      expect(haversineKm(city, SYNTHETIC_HOME)).toBeGreaterThan(0.6);
      expect(haversineKm(city, SYNTHETIC_WORK)).toBeGreaterThan(0.5);
    }
  });

  it('procesa un directorio con JSON, ZIP Deflate y Settings.json respetando exclusiones', async () => {
    const dir = makeTempDir();
    const outPath = join(dir, 'salida.json');
    const configPath = join(dir, 'cfg.json');
    const inputDir = join(dir, 'entrada');
    const fs = await import('node:fs');
    fs.mkdirSync(inputDir, { recursive: true });

    const privatePin = { lat: 40.451, lng: -3.655 };
    writeFileSync(
      configPath,
      JSON.stringify({
        precision: 'city',
        datePrecision: 'month',
        base: 'Madrid',
        exclusionZones: [
          { lat: privatePin.lat, lng: privatePin.lng, radiusKm: 1.0 },
        ],
      }),
    );

    // JSON suelto (iOS) + ZIP Deflate (Takeout) + Settings.json ignorado.
    writeFileSync(
      join(inputDir, 'a.json'),
      JSON.stringify([
        {
          startTime: '2025-03-01T22:00:00.000+01:00',
          endTime: '2025-03-02T07:00:00.000+01:00',
          visit: {
            probability: '0.9',
            topCandidate: {
              placeLocation: `geo:${privatePin.lat},${privatePin.lng}`,
              semanticType: 'Home',
            },
          },
        },
        {
          startTime: '2025-03-02T10:00:00.000+01:00',
          endTime: '2025-03-05T18:00:00.000+01:00',
          visit: {
            probability: '0.9',
            topCandidate: { placeLocation: 'geo:40.4155,-3.7074' },
          },
        },
      ]),
    );
    writeFileSync(
      join(inputDir, 'settings.json'),
      JSON.stringify({ deviceSettings: [], hasSetRetention: true }),
    );
    writeFileSync(
      join(inputDir, 'archivo.zip'),
      makeDeflatedZip(
        'Takeout/2025_APRIL.json',
        JSON.stringify({
          timelineObjects: [
            {
              placeVisit: {
                location: { latitudeE7: 387223000, longitudeE7: -91393000 },
                duration: {
                  startTimestamp: '2025-04-10T10:00:00Z',
                  endTimestamp: '2025-04-13T18:00:00Z',
                },
              },
            },
          ],
        }),
      ),
    );

    const result = await runIngestCli(
      [inputDir, '--config', configPath, '--out', outPath],
      { write: () => {} },
    );
    expect(result?.stats.filesProcessed).toBe(2);
    expect(result?.stats.filesIgnored).toBe(1);
    expect(result?.report.excludedVisitsCount).toBe(1);
    const data = AtlasDataSchema.parse(
      JSON.parse(readFileSync(outPath, 'utf8')) as unknown,
    );
    expect(data.countries.map((c) => c.adm0).sort()).toEqual(['ESP', 'PRT']);
    expect(data.trips).toHaveLength(1);
    for (const city of data.cities) {
      expect(haversineKm(city, privatePin)).toBeGreaterThan(1.0);
    }
  });

  it('el public/data/atlas.json versionado es válido, sintético y pasa privacidad', () => {
    const target = resolve(root, 'public/data/atlas.json');
    const bytes = readFileSync(target);
    expect(inspectFile('public/data/atlas.json', bytes)).toBeUndefined();
    const data = AtlasDataSchema.parse(
      JSON.parse(bytes.toString('utf8')) as unknown,
    );
    expect(data.synthetic).toBe(true);
    expect(data.countries.find((c) => c.adm0 === 'ESP')?.mapId).toBe(67);
    expect(data.countries.find((c) => c.adm0 === 'MEX')?.mapId).toBe(140);
    expect(data.countries.find((c) => c.adm0 === 'JPN')?.mapId).toBe(111);
  });
});
