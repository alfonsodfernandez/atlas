import type { InputFile } from './types';

export interface ZipExtractOptions {
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
}

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

export function isZipBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

async function inflateRawWithLimit(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este entorno no soporta descompresión DEFLATE nativa.');
  }
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const inputCopy = new Uint8Array(compressed.byteLength);
  inputCopy.set(compressed);
  const writePromise = writer.write(inputCopy).then(() => writer.close());

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(
          `Una entrada ZIP supera el límite permitido de ${maxBytes} bytes.`,
        );
      }
      chunks.push(value);
    }
    await writePromise;
  } catch (error) {
    await writePromise.catch(() => {});
    throw error;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/** Isomorphic ZIP reader extracting only .json files via Web Streams DEFLATE. */
export async function extractZipJsonFiles(
  bytes: Uint8Array,
  options?: ZipExtractOptions,
): Promise<InputFile[]> {
  const maxEntries = options?.maxEntries ?? 500;
  const maxEntryBytes = options?.maxEntryBytes ?? 256 * 1024 * 1024;
  const maxTotalBytes = options?.maxTotalBytes ?? 512 * 1024 * 1024;

  if (bytes.byteLength < 22) {
    throw new Error('El archivo ZIP está truncado o no es válido.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.byteLength - 65_557);
  for (let i = bytes.byteLength - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('No se encontró el directorio central del archivo ZIP.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  if (totalEntries > maxEntries) {
    throw new Error(
      `El ZIP contiene demasiadas entradas (${totalEntries} > ${maxEntries}).`,
    );
  }
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const results: InputFile[] = [];
  let totalBytes = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (
      cdOffset + 46 > bytes.byteLength ||
      view.getUint32(cdOffset, true) !== CD_SIG
    ) {
      throw new Error('Entrada del directorio central ZIP no válida.');
    }
    const flags = view.getUint16(cdOffset + 8, true);
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const uncompressedSize = view.getUint32(cdOffset + 24, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const nameEnd = cdOffset + 46 + nameLen;
    if (nameEnd + extraLen + commentLen > bytes.byteLength) {
      throw new Error('Cabecera ZIP fuera de límites.');
    }
    const name = decoder.decode(bytes.subarray(cdOffset + 46, nameEnd));
    cdOffset = nameEnd + extraLen + commentLen;

    if (
      name.endsWith('/') ||
      name.startsWith('__MACOSX/') ||
      !name.toLowerCase().endsWith('.json')
    ) {
      continue;
    }
    if ((flags & 1) !== 0) {
      throw new Error(`La entrada ZIP ${name} está cifrada.`);
    }
    if (uncompressedSize > maxEntryBytes) {
      throw new Error(
        `La entrada ZIP ${name} excede el límite de tamaño individual.`,
      );
    }
    if (
      localOffset + 30 > bytes.byteLength ||
      view.getUint32(localOffset, true) !== LOCAL_SIG
    ) {
      throw new Error(`Cabecera local ZIP no válida para ${name}.`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error(`Datos truncados en la entrada ZIP ${name}.`);
    }
    const slice = bytes.subarray(dataStart, dataEnd);
    let content: Uint8Array;
    if (method === 0) {
      if (slice.byteLength > maxEntryBytes) {
        throw new Error(`La entrada ZIP ${name} excede el límite permitido.`);
      }
      content = slice.slice();
    } else if (method === 8) {
      content = await inflateRawWithLimit(slice, maxEntryBytes);
    } else {
      throw new Error(
        `Método de compresión ZIP no soportado (${method}) en ${name}.`,
      );
    }
    totalBytes += content.byteLength;
    if (totalBytes > maxTotalBytes) {
      throw new Error(
        `El tamaño descomprimido total del ZIP excede ${maxTotalBytes} bytes.`,
      );
    }
    results.push({ name, bytes: content });
  }
  return results;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Builds an uncompressed (method 0) ZIP buffer in memory for synthetic tests. */
export function createZipBytes(entries: readonly InputFile[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.bytes;
    const sum = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOCAL_SIG, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    localParts.push(local, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, CD_SIG, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length + data.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, EOCD_SIG, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}
