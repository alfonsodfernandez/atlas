import { clamp } from './math';
import type { CountryStyle } from './types';

export const MAX_TEXTURE_PIXELS = 8_388_608;
export const PALETTE_SIZE = 256;
export const LAND_RGB: readonly [number, number, number] = [237, 232, 221];
const HOVER_DARKEN = 0.84;
const DEMO_HOVER_COLOR: readonly [number, number, number] = [172, 73, 43];

export interface MapPair {
  map: Blob;
  ids: Blob;
  detail: boolean;
}

export interface MapLayers {
  rg: Uint8Array;
  ids: Uint8Array;
  pick: Uint8Array;
}

export interface TextureTargets {
  map: WebGLTexture | null;
  ids: WebGLTexture | null;
  palette: WebGLTexture | null;
}

/**
 * Combine land SDF (RGBA red) and canonical Country-IDs (RGBA red) into RG8
 * (land + 4-connected interior border mask), R8 IDs, and CPU pick buffer.
 */
export function buildMapLayers(
  mapRgba: Uint8ClampedArray | Uint8Array,
  idsRgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  prev?: MapLayers | null,
): MapLayers {
  const total = width * height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    total > MAX_TEXTURE_PIXELS ||
    mapRgba.length !== total * 4 ||
    idsRgba.length !== total * 4
  )
    throw new Error();

  const rg =
    prev && prev.rg.length === total * 2 ? prev.rg : new Uint8Array(total * 2);
  const ids =
    prev && prev.ids.length === total ? prev.ids : new Uint8Array(total);
  const pick =
    prev && prev.pick.length === total ? prev.pick : new Uint8Array(total);

  for (let i = 0; i < total; i += 1) {
    const land = mapRgba[i * 4]!;
    const id = idsRgba[i * 4]!;
    rg[i * 2] = land;
    ids[i] = id;
    pick[i] = land >= 128 ? id : 0;
  }

  const diff = (j: number, id: number): boolean => {
    const other = pick[j]!;
    return other !== 0 && other !== id;
  };
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const up = y > 0 ? (y - 1) * width : -1;
    const down = y < height - 1 ? (y + 1) * width : -1;
    for (let x = 0; x < width; x += 1) {
      const i = row + x;
      const id = pick[i]!;
      rg[i * 2 + 1] =
        id !== 0 &&
        (diff(row + (x === 0 ? width - 1 : x - 1), id) ||
          diff(row + (x === width - 1 ? 0 : x + 1), id) ||
          (up >= 0 && diff(up + x, id)) ||
          (down >= 0 && diff(down + x, id)))
          ? 255
          : 0;
    }
  }

  return { rg, ids, pick };
}

/**
 * Fill a 256×1 RGBA8 GPU LUT indexed by canonical country ID (1..255),
 * pre-blended against LAND_RGB so the shader needs no per-corner mix().
 */
export function packCountryPalette(
  out: Uint8Array,
  styles: readonly CountryStyle[],
  hoveredId: number,
  useDemoHover = false,
): void {
  if (out.length < PALETTE_SIZE * 4) throw new Error();
  for (let i = 0; i < PALETTE_SIZE * 4; i += 4) {
    out[i] = LAND_RGB[0];
    out[i + 1] = LAND_RGB[1];
    out[i + 2] = LAND_RGB[2];
    out[i + 3] = 255;
  }
  for (const { id, color, alpha = 1 } of styles) {
    if (!Number.isInteger(id) || id < 1 || id >= PALETTE_SIZE) continue;
    const hovered = id === hoveredId;
    const src = hovered && useDemoHover ? DEMO_HOVER_COLOR : color;
    const scale = hovered && !useDemoHover ? HOVER_DARKEN : 1;
    const a = clamp(alpha, 0, 1);
    const offset = id * 4;
    for (let c = 0; c < 3; c += 1)
      out[offset + c] = clamp(
        Math.round(LAND_RGB[c]! * (1 - a) + src[c]! * scale * a),
        0,
        255,
      );
    out[offset + 3] = 255;
  }
}

export function pickCountryId(
  pick: Uint8Array,
  width: number,
  height: number,
  longitude: number,
  latitude: number,
): number {
  if (width <= 0 || height <= 0 || pick.length !== width * height) return 0;
  const x =
    Math.floor(((((longitude + 180) % 360) + 360) % 360) * (width / 360)) %
    width;
  const y = clamp(Math.floor(((90 - latitude) * height) / 180), 0, height - 1);
  return pick[y * width + x] ?? 0;
}

export function createTex2D(
  gl: WebGL2RenderingContext,
  unit: number,
  filter: number,
  minFilter: number,
  wrapS: number,
): WebGLTexture {
  const T = gl.TEXTURE_2D;
  const texture = gl.createTexture();
  if (!texture) throw new Error();
  gl.activeTexture(unit);
  gl.bindTexture(T, texture);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, minFilter);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, filter);
  return texture;
}

export function uploadPaletteTexture(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture | null,
  palette: Uint8Array,
  styles: readonly CountryStyle[],
  hoverId: number,
  useDemoHover: boolean,
): WebGLTexture {
  const T = gl.TEXTURE_2D;
  packCountryPalette(palette, styles, hoverId, useDemoHover);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  if (tex) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(T, tex);
  } else {
    tex = createTex2D(
      gl,
      gl.TEXTURE2,
      gl.NEAREST,
      gl.NEAREST,
      gl.CLAMP_TO_EDGE,
    );
  }
  gl.texImage2D(
    T,
    0,
    gl.RGBA8,
    PALETTE_SIZE,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    palette,
  );
  return tex;
}

export async function fetchMapPair(
  detail: boolean,
  signal: AbortSignal,
): Promise<MapPair> {
  const base = `${import.meta.env.BASE_URL}maps/`;
  const [mapRes, idsRes] = await Promise.all([
    fetch(
      `${base}${detail ? `atlas-map-detail.png?v=${__ATLAS_DETAIL_V__}` : `atlas-map.png?v=${__ATLAS_MAP_V__}`}`,
      { signal },
    ),
    fetch(
      `${base}${detail ? `atlas-ids-detail.png?v=${__ATLAS_DETAIL_IDS_V__}` : `atlas-ids.png?v=${__ATLAS_IDS_V__}`}`,
      { signal },
    ),
  ]);
  if (!mapRes.ok || !idsRes.ok) throw new Error();
  const [map, ids] = await Promise.all([mapRes.blob(), idsRes.blob()]);
  return { map, ids, detail };
}

function readBitmap(
  canvas: HTMLCanvasElement,
  bitmap: ImageBitmap,
  width: number,
  height: number,
): Uint8ClampedArray {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error();
  ctx.drawImage(bitmap, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

export async function uploadMapPair(
  gl: WebGL2RenderingContext,
  targets: TextureTargets,
  source: MapPair,
  scratch: HTMLCanvasElement,
  prev: MapLayers | null,
  isCurrent: () => boolean,
): Promise<{ layers: MapLayers; width: number; height: number } | null> {
  const T = gl.TEXTURE_2D;
  const opts: ImageBitmapOptions = { colorSpaceConversion: 'none' };
  const [mapBitmap, idsBitmap] = await Promise.all([
    createImageBitmap(source.map, opts),
    createImageBitmap(source.ids, opts),
  ]);
  try {
    if (!isCurrent() || gl.isContextLost()) return null;
    const width = mapBitmap.width;
    const height = mapBitmap.height;
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (
      width !== idsBitmap.width ||
      height !== idsBitmap.height ||
      width > limit ||
      height > limit ||
      width * height > MAX_TEXTURE_PIXELS
    )
      throw new Error();

    const layers = buildMapLayers(
      readBitmap(scratch, mapBitmap, width, height),
      readBitmap(scratch, idsBitmap, width, height),
      width,
      height,
      prev,
    );
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const upload = (
      unit: number,
      minF: number,
      magF: number,
      internal: number,
      format: number,
      data: Uint8Array,
      mip: boolean,
    ) => {
      const tex = createTex2D(gl, unit, magF, minF, gl.REPEAT);
      gl.texImage2D(
        T,
        0,
        internal,
        width,
        height,
        0,
        format,
        gl.UNSIGNED_BYTE,
        data,
      );
      if (mip) gl.generateMipmap(T);
      return tex;
    };
    const cleanup = (
      key: 'map' | 'ids',
      next: WebGLTexture | null,
      unit: number,
    ) => {
      if (next && targets[key] !== next) {
        gl.deleteTexture(next);
        gl.activeTexture(unit);
        gl.bindTexture(T, targets[key]);
      }
    };
    let nextMap: WebGLTexture | null = null;
    let nextIds: WebGLTexture | null = null;
    try {
      nextMap = upload(
        gl.TEXTURE0,
        gl.LINEAR_MIPMAP_LINEAR,
        gl.LINEAR,
        gl.RG8,
        gl.RG,
        layers.rg,
        true,
      );
      nextIds = upload(
        gl.TEXTURE1,
        gl.NEAREST,
        gl.NEAREST,
        gl.R8,
        gl.RED,
        layers.ids,
        false,
      );
      if (gl.isContextLost()) return null;
      if (gl.getError() !== gl.NO_ERROR) throw new Error();
      const oldMap = targets.map;
      const oldIds = targets.ids;
      targets.map = nextMap;
      targets.ids = nextIds;
      if (oldMap) gl.deleteTexture(oldMap);
      if (oldIds) gl.deleteTexture(oldIds);
    } finally {
      cleanup('map', nextMap, gl.TEXTURE0);
      cleanup('ids', nextIds, gl.TEXTURE1);
    }
    return { layers, width, height };
  } finally {
    mapBitmap.close();
    idsBitmap.close();
  }
}
