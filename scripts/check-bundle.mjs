import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const build = new URL('../apps/web/dist/', import.meta.url);
const assets = new URL('assets/', build);
const javascript = [];
const styles = [];
for (const name of await readdir(assets)) {
  if (!/\.(?:js|css)$/.test(name)) continue;
  const bytes = await readFile(new URL(name, assets));
  const entry = {
    name,
    bytes: bytes.byteLength,
    gzipBytes: gzipSync(bytes).byteLength,
  };
  if (name.endsWith('.js')) javascript.push(entry);
  else styles.push(entry);
}
const sum = (entries, key) =>
  entries.reduce((total, entry) => total + entry[key], 0);
const mapDirectory = new URL('maps/', build);
const mapFile = 'atlas-map.png';
const idsFile = 'atlas-ids.png';
const detailMapFile = 'atlas-map-detail.png';
const detailIdsFile = 'atlas-ids-detail.png';
const expectedMaps = [mapFile, idsFile, detailMapFile, detailIdsFile];
const mapFiles = await readdir(mapDirectory);
if (
  mapFiles.length !== expectedMaps.length ||
  expectedMaps.some((name) => !mapFiles.includes(name))
)
  throw new Error(
    'maps/ debe contener las máscaras de tierra e IDs general y de detalle.',
  );
const [mapBytes, idsBytes, detailLandBytes, detailIdsBytes] = await Promise.all(
  expectedMaps.map(async (name) => {
    const file = await stat(new URL(name, mapDirectory));
    if (!file.isFile() || file.size === 0)
      throw new Error(`Máscara no válida: ${name}`);
    return file.size;
  }),
);
const dataDirectory = new URL('data/', build);
const dataFile = 'atlas.json';
const dataRaw = await readFile(new URL(dataFile, dataDirectory));
if (dataRaw.byteLength === 0) throw new Error(`Datos no válidos: ${dataFile}`);
const dataGzipBytes = gzipSync(dataRaw).byteLength;

const report = {
  javascript,
  styles,
  javascriptBytes: sum(javascript, 'bytes'),
  javascriptGzipBytes: sum(javascript, 'gzipBytes'),
  cssGzipBytes: sum(styles, 'gzipBytes'),
  data: {
    [dataFile]: {
      bytes: dataRaw.byteLength,
      gzipBytes: dataGzipBytes,
    },
  },
  maps: {
    [mapFile]: mapBytes,
    [idsFile]: idsBytes,
    [detailMapFile]: detailLandBytes,
    [detailIdsFile]: detailIdsBytes,
  },
  detailMapBytes: detailLandBytes + detailIdsBytes,
  initialPayloadGzipEstimateBytes:
    sum(javascript, 'gzipBytes') +
    sum(styles, 'gzipBytes') +
    dataGzipBytes +
    mapBytes +
    idsBytes,
  budgets: {
    javascriptBytes: 98_304,
    javascriptGzipBytes: 32_768,
    initialPayloadGzipEstimateBytes: 69_632,
    detailMapBytes: 65_536,
  },
};
if (javascript.length === 0)
  throw new Error('El build no contiene JavaScript.');
for (const [metric, limit] of Object.entries(report.budgets)) {
  if (report[metric] > limit)
    throw new Error(
      `Presupuesto de ${metric} excedido: ${report[metric]} > ${limit}`,
    );
}
try {
  await stat(new URL('cesium/', build));
  throw new Error('El build conserva archivos de Cesium.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
try {
  await stat(new URL('data/README.md', build));
  throw new Error('El build publica data/README.md.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const args = process.argv.slice(2);
if (args.length > 0) {
  if (args[0] !== '--report' || args.length !== 2)
    throw new Error('Uso: node scripts/check-bundle.mjs [--report <archivo>]');
  await writeFile(args[1], `${JSON.stringify(report, null, 2)}\n`);
}
process.stdout.write(
  `${JSON.stringify({ ...report, directory: fileURLToPath(build) })}\n`,
);
