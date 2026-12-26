import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--check'))
  throw new Error('Uso: node scripts/prepare-map.mjs [--check]');

const SAMPLES = 2;
const LAND_SPREAD = 0.72;
const LAND_LEVELS = 5;
const BLEED_PASSES = 2;
const OCEAN_GRID = 64;
const PAD = 6;
const INF = 1e12;
const DEMO_COUNTRIES = ['ESP', 'MEX', 'JPN'];
const DETAIL_SOURCE = 'ne-50m-countries.json';
const variants = [
  {
    source: 'ne-110m-countries.json',
    sourceHash:
      '575780ac48578f66f4eefe661b6b7dd3ae1166c8e7e7984239a9835f0c261206',
    format: 'ATLAS-NE110M',
    featureCount: 177,
    mapFile: 'atlas-map.png',
    idsFile: 'atlas-ids.png',
    width: 1024,
    height: 512,
    budget: 24 * 1024,
  },
  {
    source: DETAIL_SOURCE,
    sourceHash:
      '4e7768a3f63f471573274f44acb48bf0e0cdccfa108adac79b8094690e03ace7',
    format: 'ATLAS-NE50M',
    featureCount: 242,
    mapFile: 'atlas-map-detail.png',
    idsFile: 'atlas-ids-detail.png',
    width: 2048,
    height: 1024,
    budget: 64 * 1024,
  },
];

function edt1d(f, d, v, z, n) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q += 1) {
    const fq = f[q];
    if (fq >= INF) continue;
    let s;
    for (;;) {
      const vk = v[k];
      s = (fq + q * q - (f[vk] + vk * vk)) / (2 * q - 2 * vk);
      if (s <= z[k] && k > 0) {
        k -= 1;
      } else {
        break;
      }
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1] < q) k += 1;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

/**
 * Exact 2D Euclidean Distance Transform with horizontal wrap-around across the
 * antimeridian (±180°). Returns squared distance to the nearest pixel where
 * `mask[i] === target`.
 */
function edt2dWrapped(mask, width, height, target) {
  const grid = new Float32Array(width * height);
  const maxDim = Math.max(width + PAD * 2, height);
  const f = new Float64Array(maxDim);
  const d = new Float64Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float64Array(maxDim + 1);

  for (let x = 0; x < width; x += 1) {
    let any = false;
    for (let y = 0; y < height; y += 1) {
      const hit = mask[y * width + x] === target;
      f[y] = hit ? 0 : INF;
      if (hit) any = true;
    }
    if (!any) {
      for (let y = 0; y < height; y += 1) grid[y * width + x] = INF;
      continue;
    }
    edt1d(f, d, v, z, height);
    for (let y = 0; y < height; y += 1) grid[y * width + x] = d[y];
  }

  const paddedWidth = width + PAD * 2;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let any = false;
    for (let p = 0; p < PAD; p += 1) {
      const leftVal = grid[row + width - PAD + p];
      const rightVal = grid[row + p];
      f[p] = leftVal;
      f[PAD + width + p] = rightVal;
      if (leftVal < INF || rightVal < INF) any = true;
    }
    for (let x = 0; x < width; x += 1) {
      const val = grid[row + x];
      f[PAD + x] = val;
      if (val < INF) any = true;
    }
    if (!any) continue;
    edt1d(f, d, v, z, paddedWidth);
    for (let x = 0; x < width; x += 1) grid[row + x] = d[PAD + x];
  }
  return grid;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function chunk(type, data) {
  const result = Buffer.alloc(data.byteLength + 12);
  result.writeUInt32BE(data.byteLength, 0);
  result.write(type, 4, 'ascii');
  data.copy(result, 8);
  let crc = 0xffffffff;
  for (const byte of result.subarray(4, -4))
    crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.byteLength - 4);
  return result;
}

function encodePngIndexed4(levels, width, height) {
  const palette = Buffer.alloc((LAND_LEVELS + 1) * 3);
  for (let i = 0; i <= LAND_LEVELS; i += 1) {
    const shade = Math.round((i * 255) / LAND_LEVELS);
    palette[i * 3] = shade;
    palette[i * 3 + 1] = shade;
    palette[i * 3 + 2] = shade;
  }
  const stride = (width >> 1) + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const outRow = y * stride + 1;
    const inRow = y * width;
    for (let x = 0; x < width; x += 2) {
      rows[outRow + (x >> 1)] =
        (levels[inRow + x] << 4) | levels[inRow + x + 1];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 4;
  header[9] = 3;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('PLTE', palette),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodePngGray8(values, width, height) {
  const stride = width + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    rows.set(values.subarray(y * width, (y + 1) * width), y * stride + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Dilate coastal IDs into adjacent ocean texels so 2×2 shader lookups on any
 * pixel with land > 0 always observe the exact country ID. Prioritizes the
 * 4-connected neighbors before diagonals to stay symmetric across straits.
 */
function bleedCoastalIds(src, width, height, passes) {
  let cur = new Uint8Array(src);
  let next = new Uint8Array(src);
  for (let pass = 0; pass < passes; pass += 1) {
    next.set(cur);
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      const up = y > 0 ? (y - 1) * width : -1;
      const down = y < height - 1 ? (y + 1) * width : -1;
      for (let x = 0; x < width; x += 1) {
        if (cur[row + x] !== 0) continue;
        const xm = x === 0 ? width - 1 : x - 1;
        const xp = x === width - 1 ? 0 : x + 1;
        const value =
          cur[row + xm] ||
          cur[row + xp] ||
          (up >= 0 ? cur[up + x] : 0) ||
          (down >= 0 ? cur[down + x] : 0) ||
          (up >= 0 ? cur[up + xm] : 0) ||
          (up >= 0 ? cur[up + xp] : 0) ||
          (down >= 0 ? cur[down + xm] : 0) ||
          (down >= 0 ? cur[down + xp] : 0);
        if (value) next[row + x] = value;
      }
    }
    [cur, next] = [next, cur];
  }
  return cur;
}

/**
 * Fill remaining deep-ocean zeros (already > 2 texels away from any coast and
 * masked out by land SDF) with deterministic horizontal runs aligned to the
 * previous row or a coarse column grid for better DEFLATE compression.
 */
function straightOceanFill(bled, width, height) {
  const out = new Uint8Array(bled);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let firstNz = -1;
    for (let x = 0; x < width; x += 1) {
      if (out[row + x] !== 0) {
        firstNz = x;
        break;
      }
    }
    if (firstNz === -1) {
      if (y > 0) out.set(out.subarray((y - 1) * width, row), row);
      continue;
    }
    let x = 0;
    while (x < width) {
      if (out[row + x] !== 0) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < width && out[row + x] === 0) x += 1;
      const end = x;
      const leftId = start > 0 ? out[row + start - 1] : 0;
      const rightId = end < width ? out[row + end] : 0;
      if (leftId === rightId && leftId !== 0) {
        out.fill(leftId, row + start, row + end);
      } else if (leftId === 0) {
        out.fill(rightId, row + start, row + end);
      } else if (rightId === 0) {
        out.fill(leftId, row + start, row + end);
      } else {
        let split = -1;
        if (y > 0) {
          const prev = (y - 1) * width;
          for (let k = start; k < end; k += 1) {
            if (
              out[prev + k] === rightId &&
              (k === start || out[prev + k - 1] === leftId)
            ) {
              split = k;
              break;
            }
          }
        }
        if (split === -1) {
          const snapped = Math.ceil(start / OCEAN_GRID) * OCEAN_GRID;
          split = snapped <= end ? snapped : (start + end) >> 1;
        }
        out.fill(leftId, row + start, row + split);
        out.fill(rightId, row + split, row + end);
      }
    }
  }
  return out;
}

function render(
  { width: WIDTH, height: HEIGHT },
  { scale, features },
  canonicalIds,
) {
  const SCAN_WIDTH = WIDTH * SAMPLES;
  const SCAN_HEIGHT = HEIGHT * SAMPLES;
  const countries = new Uint16Array(SCAN_WIDTH * SCAN_HEIGHT);

  function rasterize(polygon, country) {
    const edges = [];
    let top = SCAN_HEIGHT;
    let bottom = 0;
    for (const ring of polygon) {
      let longitude = 0;
      let latitude = 0;
      const points = [];
      for (let index = 0; index < ring.length; index += 2) {
        longitude += ring[index];
        latitude += ring[index + 1];
        points.push([
          (longitude / scale + 180) * (SCAN_WIDTH / 360),
          (90 - latitude / scale) * (SCAN_HEIGHT / 180),
        ]);
      }
      for (let index = 0; index < points.length; index += 1) {
        let [x, y] = points[index];
        let [endX, endY] = points[(index + 1) % points.length];
        if (y === endY) continue;
        if (y > endY) {
          [x, endX] = [endX, x];
          [y, endY] = [endY, y];
        }
        top = Math.min(top, Math.ceil(y - 0.5));
        bottom = Math.max(bottom, Math.ceil(endY - 0.5));
        edges.push({ x, y, endY, slope: (endX - x) / (endY - y) });
      }
    }

    const crossings = [];
    for (let row = top; row < bottom; row += 1) {
      const center = row + 0.5;
      crossings.length = 0;
      for (const edge of edges) {
        if (edge.y <= center && center < edge.endY)
          crossings.push(edge.x + (center - edge.y) * edge.slope);
      }
      crossings.sort((a, b) => a - b);
      const offset = row * SCAN_WIDTH;
      for (let index = 0; index < crossings.length; index += 2) {
        const start = Math.max(0, Math.ceil(crossings[index] - 0.5));
        const end = Math.min(SCAN_WIDTH, Math.ceil(crossings[index + 1] - 0.5));
        countries.fill(country, offset + start, offset + end);
      }
    }
  }

  for (const feature of features) {
    const id = canonicalIds.get(feature.id);
    if (!id) throw new Error(`Entidad sin ID canónico: ${feature.id}`);
    for (const polygon of feature.polygons) rasterize(polygon, id);
  }

  const totalScan = SCAN_WIDTH * SCAN_HEIGHT;
  const landMask = new Uint8Array(totalScan);
  for (let i = 0; i < totalScan; i += 1) {
    if (countries[i] !== 0) landMask[i] = 1;
  }

  const landDistIn = edt2dWrapped(landMask, SCAN_WIDTH, SCAN_HEIGHT, 0);
  const landDistOut = edt2dWrapped(landMask, SCAN_WIDTH, SCAN_HEIGHT, 1);

  const invSamples = 1 / SAMPLES;
  const invSamplesSq = 1 / (SAMPLES * SAMPLES);
  const levels = new Uint8Array(WIDTH * HEIGHT);
  const ids = new Uint8Array(WIDTH * HEIGHT);

  for (let y = 0; y < HEIGHT; y += 1) {
    const scanY0 = y * SAMPLES * SCAN_WIDTH;
    const scanY1 = (y * SAMPLES + 1) * SCAN_WIDTH;
    for (let x = 0; x < WIDTH; x += 1) {
      let landSdSum = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        const scanRow = (y * SAMPLES + sy) * SCAN_WIDTH + x * SAMPLES;
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const i = scanRow + sx;
          landSdSum += landMask[i]
            ? Math.sqrt(landDistIn[i]) - 0.5
            : -(Math.sqrt(landDistOut[i]) - 0.5);
        }
      }
      const landSd = landSdSum * invSamplesSq * invSamples;
      levels[y * WIDTH + x] = Math.max(
        0,
        Math.min(
          LAND_LEVELS,
          Math.round((0.5 + (landSd / LAND_SPREAD) * 0.5) * LAND_LEVELS),
        ),
      );

      // 2×2 mode of non-zero IDs so small islands survive downsampling.
      const sx0 = x * SAMPLES;
      const a = countries[scanY0 + sx0];
      const b = countries[scanY0 + sx0 + 1];
      const c = countries[scanY1 + sx0];
      const d = countries[scanY1 + sx0 + 1];
      let chosen;
      if (a && (a === b || a === c || a === d)) chosen = a;
      else if (b && (b === c || b === d)) chosen = b;
      else if (c && c === d) chosen = c;
      else chosen = a || b || c || d;
      ids[y * WIDTH + x] = chosen;
    }
  }

  const bled = bleedCoastalIds(ids, WIDTH, HEIGHT, BLEED_PASSES);
  const packedIds = straightOceanFill(bled, WIDTH, HEIGHT);

  return {
    mapPng: encodePngIndexed4(levels, WIDTH, HEIGHT),
    idsPng: encodePngGray8(packedIds, WIDTH, HEIGHT),
  };
}

async function loadVariant(variant) {
  const source = await readFile(
    new URL(`./geo/${variant.source}`, import.meta.url),
  );
  if (createHash('sha256').update(source).digest('hex') !== variant.sourceHash)
    throw new Error(`La fuente ${variant.source} no coincide con su SHA-256.`);
  const geometry = JSON.parse(source.toString('utf8'));
  if (
    geometry.format !== variant.format ||
    geometry.version !== 1 ||
    geometry.scale !== 10_000 ||
    geometry.features?.length !== variant.featureCount ||
    geometry.features.length >= 256
  )
    throw new Error('Fuente Natural Earth incompatible.');
  return geometry;
}

const geometries = new Map();
for (const variant of variants) {
  geometries.set(variant.source, await loadVariant(variant));
}

const detailGeometry = geometries.get(DETAIL_SOURCE);
const detailCodes = detailGeometry.features.map((feature) => feature.id);
const sortedCodes = [...new Set(detailCodes)].sort();
if (sortedCodes.length !== detailCodes.length || sortedCodes.length > 255)
  throw new Error('IDs de Natural Earth duplicados o fuera de rango uint8.');

const canonicalIds = new Map(
  sortedCodes.map((code, index) => [code, index + 1]),
);
for (const variant of variants) {
  const codes = geometries.get(variant.source).features.map((f) => f.id);
  if (new Set(codes).size !== codes.length)
    throw new Error(`IDs duplicados en ${variant.source}.`);
  for (const code of codes) {
    if (!canonicalIds.has(code))
      throw new Error(`Falta ${code} en la tabla canónica.`);
  }
}
for (const code of DEMO_COUNTRIES) {
  if (!canonicalIds.has(code))
    throw new Error(`Falta el país de ejemplo ${code}.`);
}
process.stdout.write(
  `ATLAS canonical IDs (${canonicalIds.size}): ${DEMO_COUNTRIES.map((code) => `${code}=${canonicalIds.get(code)}`).join(', ')}\n`,
);

for (const variant of variants) {
  const geometry = geometries.get(variant.source);
  const { mapPng, idsPng } = render(variant, geometry, canonicalIds);
  const combined = mapPng.byteLength + idsPng.byteLength;
  const outputs = [
    { file: variant.mapFile, png: mapPng },
    { file: variant.idsFile, png: idsPng },
  ];
  for (const { file, png } of outputs) {
    process.stdout.write(
      `ATLAS ${file}: ${variant.width}×${variant.height}, ${png.byteLength} bytes, SHA-256 ${createHash('sha256').update(png).digest('hex')}\n`,
    );
  }
  if (combined > variant.budget)
    throw new Error(
      `Las capas de ${variant.mapFile} superan su presupuesto combinado (${combined} > ${variant.budget}).`,
    );
  for (const { file, png } of outputs) {
    const output = new URL(`../public/maps/${file}`, import.meta.url);
    if (args[0] === '--check') {
      if (!(await readFile(output)).equals(png))
        throw new Error('Regenera los PNG con node scripts/prepare-map.mjs.');
    } else {
      await writeFile(output, png);
    }
  }
}
