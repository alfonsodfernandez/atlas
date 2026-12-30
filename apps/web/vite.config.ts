import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const base = process.env.ATLAS_BASE_PATH ?? '/atlas/';
const publicDir = fileURLToPath(new URL('../../public', import.meta.url));

function mapHash(file: string): string {
  const content = readFileSync(resolve(publicDir, 'maps', file));
  return createHash('sha256').update(content).digest('hex').slice(0, 8);
}

const mapVersion = mapHash('atlas-map.png');
const idsVersion = mapHash('atlas-ids.png');
const detailVersion = mapHash('atlas-map-detail.png');
const detailIdsVersion = mapHash('atlas-ids-detail.png');
const dataVersion = createHash('sha256')
  .update(readFileSync(resolve(publicDir, 'data', 'atlas.json')))
  .digest('hex')
  .slice(0, 8);

const cspContent =
  "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; connect-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";

const glslIds: Record<string, string> = {
  aPosition: 'a',
  aNormal: 'b',
  aUv: 'c',
  vUv: 'd',
  vNormal: 'e',
  vFacing: 'f',
  outColor: 'o',
  fcPair: 'H',
  mask: 'm',
  landAa: 'h',
  land: 'l',
  coast: 'k',
  idSize: 'z',
  tc: 't',
  p0: 'p',
  fc: 'Z',
  cornerIds: 'i',
  weights: 'u',
  groupSums: 'q',
  idx: 'I',
  maxW: 'W',
  fillAa: 'F',
  blendWeights: 'v',
  fillSum: 'D',
  countryRgb: 'R',
  normal: 'n',
  texelsPerPixel: 'N',
  fineBorder: 'E',
  coarseBorder: 'O',
  interiorBorder: 'J',
  borders: 'B',
  lat: 'A',
  sinGrid: 'S',
  gridLine: 'M',
  graticule: 'G',
  color: 'C',
  aPos: 'a',
  aTan: 'b',
  aSide: 'c',
  aProg: 'e',
  aPhase: 'f',
  aKind: 'g',
  aEmph: 'h',
  vSide: 'S',
  vProg: 'P',
  vPhase: 'H',
  vKind: 'K',
  vEmph: 'E',
  clip: 'C',
  clipNext: 'n',
  ndcA: 'A',
  ndcB: 'B',
  scrDir: 'D',
  scrLen: 'L',
  perp: 'Q',
  widthPx: 'W',
  ofsNdc: 'O',
  edge: 'e',
  fadeEnds: 'F',
  alpha: 'a',
  dash: 'd',
  baseA: 'b',
  trail: 't',
  beam: 'm',
  glow: 'G',
  aNorm: 'b',
  aRad: 'c',
  aFlag: 'e',
  vis: 'v',
  boxPx: 'x',
  vFlag: 'F',
  vBoxPx: 'B',
  bits: 'i',
  isCluster: 'C',
  isBase: 'U',
  isHot: 'H',
  isDim: 'D',
  outerR: 'O',
  coreR: 'R',
  halo: 'h',
  accent: 'c',
  paper: 'p',
  ring: 'n',
  innerGap: 'g',
  center: 'k',
  core: 'm',
};
const glslIdPattern = new RegExp(
  `(?<![.\\w])(${Object.keys(glslIds).join('|')})(?![\\w])`,
  'g',
);

function compactGlsl(source: string): string {
  const withoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  const lines = withoutComments
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const compacted: string[] = [];
  let body = '';
  for (const line of lines) {
    if (line.startsWith('#')) {
      if (body) {
        compacted.push(body);
        body = '';
      }
      compacted.push(line);
    } else {
      body = body ? `${body} ${line}` : line;
    }
  }
  if (body) compacted.push(body);
  return compacted
    .map((part) =>
      part.startsWith('#')
        ? part
        : part
            .replace(glslIdPattern, (name) => glslIds[name] ?? name)
            .replace(/\b(\d+)\.0(?![\d])/g, '$1.')
            .replace(/(?<![\w.])0\.(\d+)/g, '.$1')
            .replace(/\s*([{}()[\];,=+\-*/%<>!&|?:])\s*/g, '$1')
            .replace(/\s+/g, ' '),
    )
    .join('\n');
}

function atlasBuildPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'atlas-build',
    enforce: 'pre',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html, ctx) {
      let result = html
        .replace('maps/atlas-map.png"', `maps/atlas-map.png?v=${mapVersion}"`)
        .replace('maps/atlas-ids.png"', `maps/atlas-ids.png?v=${idsVersion}"`)
        .replace('data/atlas.json"', `data/atlas.json?v=${dataVersion}"`);
      if (ctx.bundle) {
        result = result.replace(
          '</head>',
          `    <meta http-equiv="Content-Security-Policy" content="${cspContent}" />\n  </head>`,
        );
      }
      return result;
    },
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/globe/shaders.ts')) return null;
      const transformed = code.replace(
        /`(#version 300 es[\s\S]*?)`/g,
        (_, shader: string) => `\`${compactGlsl(shader)}\``,
      );
      if (transformed === code) return null;
      return { code: transformed, map: null };
    },
    closeBundle() {
      if (!outDir) return;
      const dataDir = resolve(outDir, 'data');
      const readme = resolve(dataDir, 'README.md');
      if (existsSync(readme)) rmSync(readme);
      if (existsSync(dataDir) && readdirSync(dataDir).length === 0) {
        rmSync(dataDir, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base,
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  publicDir,
  define: {
    __ATLAS_MAP_V__: JSON.stringify(mapVersion),
    __ATLAS_IDS_V__: JSON.stringify(idsVersion),
    __ATLAS_DETAIL_V__: JSON.stringify(detailVersion),
    __ATLAS_DETAIL_IDS_V__: JSON.stringify(detailIdsVersion),
    __ATLAS_DATA_V__: JSON.stringify(dataVersion),
  },
  plugins: [atlasBuildPlugin()],
  build: {
    target: 'es2022',
    modulePreload: { polyfill: false },
  },
  server: { strictPort: true },
  preview: { strictPort: true },
});
