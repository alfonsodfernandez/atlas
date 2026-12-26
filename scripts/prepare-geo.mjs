import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const RETRIEVED_AT = '2026-12-26';
const NE_COMMIT = 'f1890d9f152c896d250a77557a5751a93d494776';
const OURAIRPORTS_COMMIT = '2dcbf5ce719c477e73aaa4b1c6013bbd73fa0bc4';

const SOURCES = {
  neAdmin0: {
    url: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_COMMIT}/geojson/ne_50m_admin_0_countries.geojson`,
    expectedSha256:
      '3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb',
    license: 'Public domain',
    licenseUrl: 'https://www.naturalearthdata.com/about/terms-of-use/',
  },
  neAdmin1: {
    url: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_COMMIT}/geojson/ne_50m_admin_1_states_provinces.geojson`,
    license: 'Public domain',
    licenseUrl: 'https://www.naturalearthdata.com/about/terms-of-use/',
  },
  geonamesCities: {
    url: 'https://download.geonames.org/export/dump/cities15000.zip',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  },
  geonamesAdmin1: {
    url: 'https://download.geonames.org/export/dump/admin1CodesASCII.txt',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  },
  ourAirports: {
    url: `https://raw.githubusercontent.com/davidmegginson/ourairports-data/${OURAIRPORTS_COMMIT}/airports.csv`,
    license: 'Public domain',
    licenseUrl:
      'https://github.com/davidmegginson/ourairports-data/blob/main/LICENSE',
  },
};

const OUT_DIR = fileURLToPath(
  new URL('../packages/geo/data/', import.meta.url),
);
const FILES = {
  countriesMeta: 'countries-meta.json',
  neAdmin1: 'ne-50m-admin1.json',
  admin1Names: 'admin1-names.json',
  cities: 'cities.json',
  airports: 'airports.json',
};

const ISO2_FALLBACK = {
  ALD: 'AX',
  ATC: 'XU',
  CSI: 'CS',
  CYN: 'XC',
  KOS: 'XK',
  SOL: 'XS',
  IOA: 'IO',
  KAS: 'KS',
  SDS: 'SS',
  SAH: 'EH',
  ESB: 'XB',
  KAB: 'KB',
  PSX: 'PS',
  SER: 'RS',
  WSB: 'WS',
};

const CONTINENT_MAP = {
  Europe: 'EU',
  Asia: 'AS',
  'North America': 'NA',
  'South America': 'SA',
  Africa: 'AF',
  Oceania: 'OC',
  Antarctica: 'AN',
};

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function resolveIso2(props) {
  const candidates = [props.ISO_A2, props.ISO_A2_EH];
  for (const raw of candidates) {
    if (typeof raw === 'string' && /^[A-Z]{2}$/.test(raw)) return raw;
  }
  const adm0 = props.ADM0_A3;
  if (ISO2_FALLBACK[adm0]) return ISO2_FALLBACK[adm0];
  return adm0.slice(0, 2);
}

function resolveIso3(props) {
  const candidates = [props.ISO_A3, props.ISO_A3_EH, props.ADM0_A3];
  for (const raw of candidates) {
    if (typeof raw === 'string' && /^[A-Z]{3}$/.test(raw)) return raw;
  }
  return props.ADM0_A3;
}

function resolveContinent(props, centroid) {
  const mapped = CONTINENT_MAP[props.CONTINENT];
  if (mapped) return mapped;
  const sub = String(props.SUBREGION ?? '');
  if (sub.includes('South America')) return 'SA';
  if (sub.includes('North America') || sub.includes('Caribbean')) return 'NA';
  if (sub.includes('Europe')) return 'EU';
  if (sub.includes('Asia')) return 'AS';
  if (sub.includes('Africa')) return 'AF';
  if (sub.includes('Antarctic')) return 'AN';
  const [lat, lng] = centroid;
  if (lat < -60) return 'AN';
  if (lng < -30) return lat >= 12 ? 'NA' : 'SA';
  if (lng >= 110 && lat < -10) return 'OC';
  if (lng >= -25 && lng < 60 && lat < 35) return 'AF';
  if (lng >= -25 && lng < 45 && lat >= 35) return 'EU';
  return 'AS';
}

function ringBBoxArea(ring) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return {
    area: Math.max(0, maxLng - minLng) * Math.max(0, maxLat - minLat),
    centerLat: (minLat + maxLat) / 2,
    centerLng: (minLng + maxLng) / 2,
  };
}

function geometryPolygons(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function computeCentroid(geometry) {
  const polygons = geometryPolygons(geometry);
  let best = { area: -1, centerLat: 0, centerLng: 0 };
  for (const poly of polygons) {
    const outer = poly[0];
    if (!Array.isArray(outer) || outer.length < 3) continue;
    const stats = ringBBoxArea(outer);
    if (stats.area > best.area) best = stats;
  }
  return [
    Math.round(best.centerLat * 1000) / 1000,
    Math.round(best.centerLng * 1000) / 1000,
  ];
}

function encodeRingDelta(ring, scale) {
  const out = [];
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const x = Math.round(ring[i][0] * scale);
    const y = Math.round(ring[i][1] * scale);
    if (i === 0) {
      out.push(x, y);
    } else if (x !== prevX || y !== prevY) {
      out.push(x - prevX, y - prevY);
    }
    prevX = x;
    prevY = y;
  }
  // Ensure closed ring when possible.
  if (out.length >= 4 && (prevX !== out[0] || prevY !== out[1])) {
    out.push(out[0] - prevX, out[1] - prevY);
  }
  return out;
}

function encodePolygonsDelta(geometry, scale) {
  const encoded = [];
  for (const poly of geometryPolygons(geometry)) {
    const rings = [];
    for (const ring of poly) {
      const delta = encodeRingDelta(ring, scale);
      if (delta.length >= 8) rings.push(delta);
    }
    if (rings.length > 0) encoded.push(rings);
  }
  return encoded;
}

function extractZipEntry(bytes, targetName) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('No se encontró cabecera EOCD en ZIP.');
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let offset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50)
      throw new Error('Entrada del directorio central ZIP no válida.');
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(
      bytes.subarray(offset + 46, offset + 46 + nameLen),
    );
    offset += 46 + nameLen + extraLen + commentLen;
    if (name !== targetName) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50)
      throw new Error('Cabecera local ZIP no válida.');
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const raw = bytes.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) return raw;
    if (method === 8) return inflateRawSync(raw);
    throw new Error(`Método ZIP no soportado: ${method}`);
  }
  throw new Error(`Falta ${targetName} dentro del archivo ZIP.`);
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} al descargar ${url}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function buildDatasets() {
  await mkdir(OUT_DIR, { recursive: true });
  const decoder = new TextDecoder('utf-8');

  process.stdout.write('Descargando Natural Earth 1:50m Admin 0...\n');
  const ne0Bytes = await fetchBytes(SOURCES.neAdmin0.url);
  const ne0Sha = sha256Hex(ne0Bytes);
  if (ne0Sha !== SOURCES.neAdmin0.expectedSha256) {
    throw new Error(
      `SHA-256 inesperado en Natural Earth 50m Admin 0: ${ne0Sha}`,
    );
  }
  const ne0 = JSON.parse(decoder.decode(ne0Bytes));
  const sortedCodes = [
    ...new Set(ne0.features.map((f) => f.properties.ADM0_A3)),
  ].sort();
  if (
    sortedCodes.length !== ne0.features.length ||
    sortedCodes.length !== 242
  ) {
    throw new Error(
      `Número inesperado de países Natural Earth 50m: ${sortedCodes.length}`,
    );
  }
  const mapIds = new Map(sortedCodes.map((code, i) => [code, i + 1]));
  if (
    mapIds.get('ESP') !== 67 ||
    mapIds.get('MEX') !== 140 ||
    mapIds.get('JPN') !== 111
  ) {
    throw new Error('IDs canónicos incompatibles con prepare-map.mjs.');
  }
  const countries = ne0.features
    .map((feature) => {
      const p = feature.properties;
      const centroid = computeCentroid(feature.geometry);
      return {
        mapId: mapIds.get(p.ADM0_A3),
        adm0: p.ADM0_A3,
        iso2: resolveIso2(p),
        iso3: resolveIso3(p),
        name: String(p.NAME || p.ADMIN || p.ADM0_A3),
        nameEs: String(p.NAME_ES || p.NAME || p.ADMIN || p.ADM0_A3),
        continent: resolveContinent(p, centroid),
        subregion: String(p.SUBREGION || ''),
        centroid,
      };
    })
    .sort((a, b) => a.mapId - b.mapId);

  const countriesMetaDoc = {
    format: 'ATLAS-COUNTRIES-META',
    version: 1,
    source: {
      url: SOURCES.neAdmin0.url,
      sha256: ne0Sha,
      license: SOURCES.neAdmin0.license,
      licenseUrl: SOURCES.neAdmin0.licenseUrl,
    },
    countries,
  };

  process.stdout.write('Descargando Natural Earth 1:50m Admin 1...\n');
  const ne1Bytes = await fetchBytes(SOURCES.neAdmin1.url);
  const ne1Sha = sha256Hex(ne1Bytes);
  const ne1 = JSON.parse(decoder.decode(ne1Bytes));
  const admin1Features = ne1.features
    .map((feature) => {
      const p = feature.properties;
      return {
        code: String(p.iso_3166_2 || p.adm1_code || p.name),
        name: String(p.name || p.name_alt || p.adm1_code),
        adm0: String(p.adm0_a3 || ''),
        iso2: String(p.iso_a2 || ''),
        polygons: encodePolygonsDelta(feature.geometry, 1000),
      };
    })
    .filter((f) => f.polygons.length > 0)
    .sort((a, b) =>
      a.adm0 === b.adm0
        ? a.code.localeCompare(b.code)
        : a.adm0.localeCompare(b.adm0),
    );

  const neAdmin1Doc = {
    format: 'ATLAS-NE50M-ADMIN1',
    version: 1,
    scale: 1000,
    source: {
      url: SOURCES.neAdmin1.url,
      sha256: ne1Sha,
      license: SOURCES.neAdmin1.license,
      licenseUrl: SOURCES.neAdmin1.licenseUrl,
    },
    features: admin1Features,
  };

  process.stdout.write('Descargando GeoNames admin1CodesASCII.txt...\n');
  const gnAdmin1Bytes = await fetchBytes(SOURCES.geonamesAdmin1.url);
  const gnAdmin1Sha = sha256Hex(gnAdmin1Bytes);
  const admin1Names = {};
  for (const line of decoder.decode(gnAdmin1Bytes).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    const key = cols[0]?.trim();
    const label = cols[1]?.trim() || cols[2]?.trim();
    if (key && label) admin1Names[key] = label;
  }
  const sortedAdmin1Names = Object.fromEntries(
    Object.entries(admin1Names).sort(([a], [b]) => a.localeCompare(b)),
  );
  const admin1NamesDoc = {
    format: 'ATLAS-GEONAMES-ADMIN1',
    version: 1,
    source: {
      url: SOURCES.geonamesAdmin1.url,
      sha256: gnAdmin1Sha,
      retrievedAt: RETRIEVED_AT,
      license: SOURCES.geonamesAdmin1.license,
      licenseUrl: SOURCES.geonamesAdmin1.licenseUrl,
    },
    names: sortedAdmin1Names,
  };

  process.stdout.write('Descargando GeoNames cities15000.zip...\n');
  const gnCitiesZip = await fetchBytes(SOURCES.geonamesCities.url);
  const gnCitiesSha = sha256Hex(gnCitiesZip);
  const citiesTxt = decoder.decode(
    extractZipEntry(gnCitiesZip, 'cities15000.txt'),
  );
  const cityRows = [];
  for (const line of citiesTxt.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    const id = Number.parseInt(cols[0] ?? '', 10);
    const name = (cols[1] ?? '').trim();
    const lat = Number.parseFloat(cols[4] ?? '');
    const lng = Number.parseFloat(cols[5] ?? '');
    const iso2 = (cols[8] ?? '').trim();
    const admin1 = (cols[10] ?? '').trim();
    const pop = Number.parseInt(cols[14] ?? '0', 10);
    if (
      !Number.isFinite(id) ||
      !name ||
      !iso2 ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      continue;
    }
    cityRows.push([
      id,
      name,
      iso2,
      admin1,
      Math.round(lat * 1e4),
      Math.round(lng * 1e4),
      Number.isFinite(pop) ? pop : 0,
    ]);
  }
  cityRows.sort((a, b) => (b[6] !== a[6] ? b[6] - a[6] : a[0] - b[0]));

  const citiesDoc = {
    format: 'ATLAS-GEONAMES-CITIES',
    version: 1,
    source: {
      url: SOURCES.geonamesCities.url,
      sha256: gnCitiesSha,
      retrievedAt: RETRIEVED_AT,
      license: SOURCES.geonamesCities.license,
      licenseUrl: SOURCES.geonamesCities.licenseUrl,
    },
    columns: ['id', 'name', 'iso2', 'admin1', 'latE4', 'lngE4', 'pop'],
    rows: cityRows,
  };

  process.stdout.write('Descargando OurAirports airports.csv...\n');
  const apBytes = await fetchBytes(SOURCES.ourAirports.url);
  const apSha = sha256Hex(apBytes);
  const apLines = decoder.decode(apBytes).split(/\r?\n/);
  const header = parseCsvLine(apLines[0] ?? '');
  const col = (name) => {
    const idx = header.indexOf(name);
    if (idx < 0) throw new Error(`Falta columna ${name} en airports.csv`);
    return idx;
  };
  const iType = col('type');
  const iName = col('name');
  const iLat = col('latitude_deg');
  const iLng = col('longitude_deg');
  const iCountry = col('iso_country');
  const iMunicipality = col('municipality');
  const iScheduled = col('scheduled_service');
  const iIcao = col('icao_code');
  const iIata = col('iata_code');

  const sizeRank = { L: 0, M: 1, S: 2 };
  const airportRows = [];
  for (let i = 1; i < apLines.length; i += 1) {
    const line = apLines[i];
    if (!line || !line.trim()) continue;
    const fields = parseCsvLine(line);
    const type = fields[iType];
    const scheduled = fields[iScheduled];
    const iata = (fields[iIata] ?? '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(iata)) continue;
    let size;
    if (type === 'large_airport') size = 'L';
    else if (type === 'medium_airport') size = 'M';
    else if (type === 'small_airport' && scheduled === 'yes') size = 'S';
    else continue;
    const lat = Number.parseFloat(fields[iLat] ?? '');
    const lng = Number.parseFloat(fields[iLng] ?? '');
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    airportRows.push([
      iata,
      (fields[iIcao] ?? '').trim().toUpperCase(),
      (fields[iName] ?? '').trim(),
      (fields[iCountry] ?? '').trim().toUpperCase(),
      (fields[iMunicipality] ?? '').trim(),
      Math.round(lat * 1e4),
      Math.round(lng * 1e4),
      size,
    ]);
  }
  airportRows.sort((a, b) => {
    if (a[0] !== b[0]) return a[0].localeCompare(b[0]);
    if (sizeRank[a[7]] !== sizeRank[b[7]])
      return sizeRank[a[7]] - sizeRank[b[7]];
    return a[1].localeCompare(b[1]);
  });

  const airportsDoc = {
    format: 'ATLAS-OURAIRPORTS',
    version: 1,
    source: {
      url: SOURCES.ourAirports.url,
      sha256: apSha,
      license: SOURCES.ourAirports.license,
      licenseUrl: SOURCES.ourAirports.licenseUrl,
    },
    columns: [
      'iata',
      'icao',
      'name',
      'iso2',
      'municipality',
      'latE4',
      'lngE4',
      'size',
    ],
    rows: airportRows,
  };

  const outputs = [
    [FILES.countriesMeta, JSON.stringify(countriesMetaDoc)],
    [FILES.neAdmin1, JSON.stringify(neAdmin1Doc)],
    [FILES.admin1Names, JSON.stringify(admin1NamesDoc)],
    [FILES.cities, JSON.stringify(citiesDoc)],
    [FILES.airports, JSON.stringify(airportsDoc)],
  ];
  for (const [name, content] of outputs) {
    await writeFile(resolve(OUT_DIR, name), `${content}\n`, 'utf8');
    process.stdout.write(
      `Escrito ${name}: ${Buffer.byteLength(content, 'utf8')} B\n`,
    );
  }
  await checkDatasets();
}

async function readDataset(name) {
  const raw = await readFile(resolve(OUT_DIR, name), 'utf8');
  return { raw, data: JSON.parse(raw) };
}

function assertSource(doc, expectedFormat, label) {
  if (doc.format !== expectedFormat || doc.version !== 1) {
    throw new Error(`Formato o versión no válidos en ${label}`);
  }
  if (
    !doc.source ||
    typeof doc.source.url !== 'string' ||
    !/^[0-9a-f]{64}$/.test(doc.source.sha256) ||
    typeof doc.source.license !== 'string'
  ) {
    throw new Error(
      `Metadatos de procedencia/licencia incompletos en ${label}`,
    );
  }
}

async function checkDatasets() {
  const countriesMeta = (await readDataset(FILES.countriesMeta)).data;
  assertSource(countriesMeta, 'ATLAS-COUNTRIES-META', FILES.countriesMeta);
  if (countriesMeta.source.sha256 !== SOURCES.neAdmin0.expectedSha256) {
    throw new Error('SHA-256 de countries-meta.json no coincide con NE 50m.');
  }
  if (countriesMeta.countries.length !== 242) {
    throw new Error(
      `Se esperaban 242 países y hay ${countriesMeta.countries.length}.`,
    );
  }
  const byAdm0 = new Map(countriesMeta.countries.map((c) => [c.adm0, c]));
  if (
    byAdm0.get('ESP')?.mapId !== 67 ||
    byAdm0.get('MEX')?.mapId !== 140 ||
    byAdm0.get('JPN')?.mapId !== 111
  ) {
    throw new Error('IDs canónicos ESP/MEX/JPN no coinciden con 67/140/111.');
  }
  if (
    byAdm0.get('FRA')?.iso2 !== 'FR' ||
    byAdm0.get('NOR')?.iso2 !== 'NO' ||
    byAdm0.get('KOS')?.iso2 !== 'XK'
  ) {
    throw new Error('Corrección ISO_A2_EH para FRA/NOR/KOS incorrecta.');
  }

  const neAdmin1 = (await readDataset(FILES.neAdmin1)).data;
  assertSource(neAdmin1, 'ATLAS-NE50M-ADMIN1', FILES.neAdmin1);
  if (neAdmin1.features.length < 290) {
    throw new Error(
      `Se esperaban >= 290 regiones NE Admin 1 y hay ${neAdmin1.features.length}.`,
    );
  }

  const admin1Names = (await readDataset(FILES.admin1Names)).data;
  assertSource(admin1Names, 'ATLAS-GEONAMES-ADMIN1', FILES.admin1Names);
  const admin1Count = Object.keys(admin1Names.names).length;
  if (admin1Count < 3500) {
    throw new Error(
      `Se esperaban >= 3500 nombres GeoNames admin1 y hay ${admin1Count}.`,
    );
  }

  const cities = (await readDataset(FILES.cities)).data;
  assertSource(cities, 'ATLAS-GEONAMES-CITIES', FILES.cities);
  if (cities.rows.length < 25000) {
    throw new Error(
      `Se esperaban >= 25000 ciudades y hay ${cities.rows.length}.`,
    );
  }

  const airports = (await readDataset(FILES.airports)).data;
  assertSource(airports, 'ATLAS-OURAIRPORTS', FILES.airports);
  if (airports.rows.length < 4000) {
    throw new Error(
      `Se esperaban >= 4000 aeropuertos y hay ${airports.rows.length}.`,
    );
  }
  const iatas = new Set(airports.rows.map((r) => r[0]));
  for (const required of [
    'MAD',
    'BCN',
    'LIS',
    'CDG',
    'LHR',
    'FCO',
    'HND',
    'NRT',
    'KIX',
    'MEX',
    'JFK',
  ]) {
    if (!iatas.has(required)) {
      throw new Error(`Falta el aeropuerto requerido ${required}.`);
    }
  }

  process.stdout.write(
    `Geo OK: ${countriesMeta.countries.length} países, ${neAdmin1.features.length} regiones NE Admin1, ${admin1Count} nombres admin1 GeoNames, ${cities.rows.length} ciudades, ${airports.rows.length} aeropuertos.\n`,
  );
  process.stdout.write(
    `Hashes fuente: ne0=${countriesMeta.source.sha256}, ne1=${neAdmin1.source.sha256}, gnAdmin1=${admin1Names.source.sha256}, gnCities=${cities.source.sha256}, airports=${airports.source.sha256}\n`,
  );
}

const args = process.argv.slice(2);
if (args.length !== 1 || (args[0] !== '--fetch' && args[0] !== '--check')) {
  throw new Error('Uso: node scripts/prepare-geo.mjs <--fetch|--check>');
}
if (args[0] === '--fetch') await buildDatasets();
else await checkDatasets();
