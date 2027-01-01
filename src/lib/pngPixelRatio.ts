import { crc32 } from 'node:zlib';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const IHDR_CHUNK_TYPE = 0x49484452;
const PHYS_CHUNK_TYPE = 0x70485973;
const PHYS_CHUNK_DATA_LENGTH = 9;
const INCHES_PER_METER = 39.3701;
// signature(8) + length(4) + type(4) + IHDRのdata(13) + CRC(4)
const IHDR_CHUNK_END = 33;

// pHYsが持つのは解像度だけで、倍率は等倍のスクリーンショットにOSが書き込む解像度との比で求める。macOSは72dpi、WindowsとLinuxは96dpi
export const getBaseDpi = (): number =>
  process.platform === 'darwin' ? 72 : 96;

const toPixelsPerMeter = (baseDpi: number): number =>
  Math.round(baseDpi * INCHES_PER_METER);

const toDataView = (png: Uint8Array): DataView =>
  new DataView(png.buffer, png.byteOffset, png.byteLength);

const hasPngSignature = (png: Uint8Array): boolean =>
  png.length >= PNG_SIGNATURE.length &&
  PNG_SIGNATURE.every((byte, i) => png[i] === byte);

const findPhysChunk = (
  data: DataView
): { start: number; end: number } | null => {
  let offset = PNG_SIGNATURE.length;
  while (offset + 12 <= data.byteLength) {
    const chunkLength = data.getUint32(offset);
    if (
      data.getUint32(offset + 4) === PHYS_CHUNK_TYPE &&
      chunkLength === PHYS_CHUNK_DATA_LENGTH
    ) {
      return { start: offset, end: offset + 12 + chunkLength };
    }
    // length(4) + type(4) + data + CRC(4)
    offset += 12 + chunkLength;
  }
  return null;
};

export const parsePngPixelRatio = (
  png: Uint8Array,
  baseDpi: number
): number | null => {
  if (!hasPngSignature(png)) return null;
  const data = toDataView(png);
  const chunk = findPhysChunk(data);
  if (!chunk || chunk.end > png.length) return null; // ファイルがpHYsの途中で切れている
  const pixelsPerUnitX = data.getUint32(chunk.start + 8);
  const unitSpecifier = data.getUint8(chunk.start + 16);
  if (unitSpecifier !== 1 || pixelsPerUnitX <= 0) return null; // 1はmeter。0は単位が不明で、縦横比しか表さない
  const ratio =
    Math.round((pixelsPerUnitX / toPixelsPerMeter(baseDpi)) * 100) / 100;
  return Math.max(ratio, 1);
};

const buildPhysChunk = (pixelRatio: number, baseDpi: number): Uint8Array => {
  const pixelsPerMeter = Math.round(toPixelsPerMeter(baseDpi) * pixelRatio);
  const chunk = new Uint8Array(4 + 4 + PHYS_CHUNK_DATA_LENGTH + 4);
  const data = toDataView(chunk);
  data.setUint32(0, PHYS_CHUNK_DATA_LENGTH);
  data.setUint32(4, PHYS_CHUNK_TYPE);
  data.setUint32(8, pixelsPerMeter);
  data.setUint32(12, pixelsPerMeter);
  data.setUint8(16, 1);
  data.setUint32(17, crc32(chunk.subarray(4, 17))); // CRCの対象はtypeとdataで、lengthは含まない
  return chunk;
};

export const insertPngPixelRatio = (
  png: Uint8Array,
  pixelRatio: number,
  baseDpi: number
): Uint8Array => {
  const data = toDataView(png);
  if (
    png.length < IHDR_CHUNK_END ||
    !hasPngSignature(png) ||
    data.getUint32(12) !== IHDR_CHUNK_TYPE
  ) {
    throw new Error('invalid PNG.');
  }
  // PNGが持てるpHYsは1つで、最初のIDATより前に置く
  const existing = findPhysChunk(data);
  const rest = existing
    ? [png.subarray(IHDR_CHUNK_END, existing.start), png.subarray(existing.end)]
    : [png.subarray(IHDR_CHUNK_END)];
  return Buffer.concat([
    png.subarray(0, IHDR_CHUNK_END),
    buildPhysChunk(pixelRatio, baseDpi),
    ...rest
  ]);
};
