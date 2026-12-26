import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  createZipBytes,
  detectFormat,
  extractZipJsonFiles,
  parseLatLngString,
  parseTimelineBytes,
  parseTimelineJson,
} from '../src/index';

const enc = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

/** Helper to build a method-8 (Deflate) ZIP buffer purely in tests. */
function createDeflatedZip(
  entries: Array<{ name: string; content: string }>,
): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    const raw = new TextEncoder().encode(entry.content);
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
    localParts.push(local, deflated);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(20, deflated.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length + deflated.length;
  }
  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + eocd.length);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

describe('parsers de Timeline @atlas/timeline-parser', () => {
  it('tolera grados Unicode, mojibake Â° y URIs geo:', () => {
    expect(parseLatLngString('40.4168°, -3.7038°')).toEqual({
      lat: 40.4168,
      lng: -3.7038,
    });
    expect(parseLatLngString('40.4168Â°, -3.7038Â°')).toEqual({
      lat: 40.4168,
      lng: -3.7038,
    });
    expect(parseLatLngString('geo:35.676200,139.650300')).toEqual({
      lat: 35.6762,
      lng: 139.6503,
    });
    expect(parseLatLngString('95.0, 0.0')).toBeNull();
  });

  it('autodetecta y parsea Android con BOM, wifiScan descartado y frequentPlaces', () => {
    const doc = {
      semanticSegments: [
        {
          startTime: '2025-04-04T09:00:00.000+09:00',
          endTime: '2025-04-04T15:00:00.000+09:00',
          startTimeTimezoneUtcOffsetMinutes: 540,
          endTimeTimezoneUtcOffsetMinutes: 540,
          visit: {
            probability: 0.9,
            topCandidate: {
              placeId: 'SYN-1',
              semanticType: 'HOME',
              probability: 0.95,
              placeLocation: { latLng: '35.6762Â°, 139.6503Â°' },
            },
          },
        },
        {
          startTime: '2025-04-04T15:00:00.000+09:00',
          endTime: '2025-04-04T18:00:00.000+09:00',
          activity: {
            start: { latLng: '35.6762°, 139.6503°' },
            end: { latLng: '35.0116°, 135.7681°' },
            distanceMeters: 450000,
            topCandidate: { type: 'IN_TRAIN', probability: 0.9 },
          },
        },
      ],
      rawSignals: [
        {
          wifiScan: {
            deliveryTime: '2025-04-04T10:00:00.000+09:00',
            devicesRecords: [{ mac: 1, rawRssi: -60 }],
          },
        },
      ],
      userLocationProfile: {
        frequentPlaces: [
          { placeLocation: '40.4485°, -3.6582°', label: 'HOME' },
        ],
      },
    };
    const withBom = new TextEncoder().encode(`\uFEFF${JSON.stringify(doc)}`);
    const res = parseTimelineBytes({ name: 'export.json', bytes: withBom });
    expect(res.kind).toBe('android-timeline');
    expect(res.visits).toHaveLength(1);
    expect(res.visits[0]?.semanticRole).toBe('home');
    expect(res.activities).toHaveLength(1);
    expect(res.activities[0]?.mode).toBe('train');
    expect(res.discardedWifiScans).toBe(1);
    expect(res.profileHints).toHaveLength(1);
  });

  it('autodetecta y parsea iOS con números en string, placeID y tipos en minúscula', () => {
    const doc = [
      {
        startTime: '2025-07-08T09:00:00.000+02:00',
        endTime: '2025-07-08T12:00:00.000+02:00',
        activity: {
          start: 'geo:40.4936,-3.5668',
          end: 'geo:41.8003,12.2389',
          distanceMeters: '1360000.5',
          topCandidate: { type: 'flying', probability: '0.94' },
        },
      },
      {
        startTime: '2025-07-08T12:00:00.000+02:00',
        endTime: '2025-07-09T10:00:00.000+02:00',
        visit: {
          probability: '0.88',
          topCandidate: {
            placeID: 'IOS-PLACE-1',
            semanticType: 'Work',
            probability: '0.87',
            placeLocation: 'geo:41.9028,12.4964',
          },
        },
      },
    ];
    const res = parseTimelineJson(doc, 'renamed.json');
    expect(res.kind).toBe('ios-location-history');
    expect(res.activities[0]?.mode).toBe('flight');
    expect(res.activities[0]?.distanceMeters).toBeCloseTo(1360000.5);
    expect(res.visits[0]?.placeId).toBe('IOS-PLACE-1');
    expect(res.visits[0]?.semanticRole).toBe('work');
  });

  it('parsea Takeout semántico con timestampMs y respaldo otherCandidateLocations', () => {
    const startMs = Date.UTC(2024, 5, 10, 10, 0, 0);
    const endMs = Date.UTC(2024, 5, 10, 14, 0, 0);
    const doc = {
      timelineObjects: [
        {
          placeVisit: {
            duration: {
              startTimestampMs: String(startMs),
              endTimestampMs: String(endMs),
            },
            location: {},
            otherCandidateLocations: [
              {
                latitudeE7: 387223000,
                longitudeE7: -91393000,
                placeId: 'ALT-1',
                semanticType: 'TYPE_HOME',
              },
            ],
            visitConfidence: 85,
          },
        },
        {
          activitySegment: {
            startLocation: { latitudeE7: 404168000, longitudeE7: -37038000 },
            endLocation: { latitudeE7: 387223000, longitudeE7: -91393000 },
            duration: {
              startTimestamp: '2024-06-09T08:00:00Z',
              endTimestamp: '2024-06-09T14:00:00Z',
            },
            distance: 625000,
            activityType: 'IN_PASSENGER_VEHICLE',
            waypointPath: {
              waypoints: [{ latE7: 395000000, lngE7: -65000000 }],
            },
          },
        },
      ],
    };
    const res = parseTimelineJson(doc, 'monthly.json');
    expect(res.kind).toBe('takeout-semantic');
    expect(res.visits[0]?.placeId).toBe('ALT-1');
    expect(res.visits[0]?.semanticRole).toBe('home');
    expect(res.visits[0]?.confidence).toBeCloseTo(0.85);
    expect(res.activities[0]?.mode).toBe('car');
    expect(res.activities[0]?.waypoints).toHaveLength(1);
  });

  it('segmenta Records.json ignorando pings muy imprecisos y detectando vuelo', () => {
    const doc = {
      locations: [
        {
          latitudeE7: 404936000,
          longitudeE7: -35668000,
          accuracy: 25,
          deviceTag: 1,
          timestamp: '2024-08-01T08:00:00Z',
        },
        {
          latitudeE7: 404936500,
          longitudeE7: -35667500,
          accuracy: 30,
          deviceTag: 1,
          timestamp: '2024-08-01T09:00:00Z',
        },
        {
          latitudeE7: 413888000,
          longitudeE7: 21590000,
          accuracy: 15000, // descartado por baja precisión
          deviceTag: 1,
          timestamp: '2024-08-01T09:30:00Z',
        },
        {
          latitudeE7: 490097000,
          longitudeE7: 25479000,
          accuracy: 20,
          deviceTag: 1,
          timestampMs: String(Date.UTC(2024, 7, 1, 11, 15, 0)),
        },
        {
          latitudeE7: 490098000,
          longitudeE7: 25479500,
          accuracy: 20,
          deviceTag: 1,
          timestampMs: String(Date.UTC(2024, 7, 1, 12, 0, 0)),
        },
      ],
    };
    const res = parseTimelineJson(doc, 'pings.json');
    expect(res.kind).toBe('takeout-records');
    expect(res.discardedRecords).toBe(1);
    expect(res.visits).toHaveLength(2);
    expect(res.activities).toHaveLength(1);
    expect(res.activities[0]?.mode).toBe('flight');
  });

  it('omite Settings.json y Timeline Edits.json limpiamente', () => {
    expect(
      detectFormat({ deviceSettings: [], hasSetRetention: true }, 'x.json'),
    ).toBe('settings');
    expect(detectFormat({ timelineEdits: [] }, 'y.json')).toBe(
      'timeline-edits',
    );
    const res = parseTimelineJson({ timelineEdits: [] }, 'edits.json');
    expect(res.kind).toBe('timeline-edits');
    expect(res.warnings).toHaveLength(0);
  });

  it('lee archivos ZIP Stored (método 0) y Deflate (método 8) y aplica límites', async () => {
    const storedZip = createZipBytes([
      {
        name: 'Takeout/Location History/Semantic Location History/2024/2024_MARCH.json',
        bytes: enc({ timelineObjects: [] }),
      },
      { name: '__MACOSX/._skip.json', bytes: enc({}) },
      { name: 'Takeout/readme.txt', bytes: new TextEncoder().encode('skip') },
    ]);
    const storedEntries = await extractZipJsonFiles(storedZip);
    expect(storedEntries).toHaveLength(1);
    expect(storedEntries[0]?.name).toContain('2024_MARCH.json');

    const deflatedZip = createDeflatedZip([
      { name: 'a.json', content: JSON.stringify({ timelineObjects: [] }) },
    ]);
    const deflatedEntries = await extractZipJsonFiles(deflatedZip);
    expect(deflatedEntries).toHaveLength(1);
    expect(parseTimelineBytes(deflatedEntries[0]!).kind).toBe(
      'takeout-semantic',
    );

    await expect(
      extractZipJsonFiles(deflatedZip, { maxEntryBytes: 5 }),
    ).rejects.toThrow(/límite/i);
  });
});
