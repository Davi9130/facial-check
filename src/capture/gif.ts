/**
 * Minimal animated GIF (GIF89a) encoder, with no dependency.
 *
 * Every frame shares one global 256-color palette built with median cut over
 * a sample of all frames, so faces keep their tones across frames. Pixels are
 * mapped to the nearest palette color (no dithering) and compressed with LZW.
 */

/** RGBA pixels of one frame (an `ImageData` satisfies it). */
export interface GifFrameData {
  readonly width: number;
  readonly height: number;
  /** RGBA, 4 bytes per pixel, row by row. Alpha is ignored. */
  readonly data: Uint8ClampedArray | Uint8Array;
}

export interface GifEncodeOptions {
  /** Time each frame stays on screen, in ms (rounded to 10 ms, minimum 20 ms). Default: `600`. */
  delayMs?: number;
  /** Loop forever. Default: `true`. When `false`, the animation plays once. */
  loop?: boolean;
  /** Palette size, 2–256. Fewer colors make a smaller file with more banding. Default: `256`. */
  colors?: number;
}

/** At most this many pixels are sampled to build the palette. */
const MAX_PALETTE_SAMPLES = 40_000;
const MAX_CODES = 4096;

/**
 * Encodes `frames` as an animated GIF. Every frame must have the size of the
 * first one.
 *
 * @throws {RangeError} when there is no frame, a size is invalid or frames differ in size.
 */
export function encodeGif(frames: readonly GifFrameData[], options: GifEncodeOptions = {}): Uint8Array {
  const first = frames[0];
  if (first === undefined) throw new RangeError("encodeGif: at least one frame is required.");
  const { width, height } = first;
  if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width <= 0xffff && height <= 0xffff)) {
    throw new RangeError(`encodeGif: invalid frame size ${width}x${height}.`);
  }
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new RangeError("encodeGif: every frame must have the size of the first one.");
    }
    if (frame.data.length < width * height * 4) throw new RangeError("encodeGif: frame data is too short.");
  }

  const delayCs = Math.max(2, Math.round((options.delayMs ?? 600) / 10));
  const colors = options.colors ?? 256;
  if (!(Number.isInteger(colors) && colors >= 2 && colors <= 256)) throw new RangeError(`encodeGif: colors must be an integer from 2 to 256 (got ${colors}).`);
  // The color table holds 2^bits entries; LZW codes start at max(2, bits).
  const bits = Math.max(1, Math.ceil(Math.log2(colors)));
  const minCodeSize = Math.max(2, bits);
  const palette = buildPalette(frames, colors, 1 << bits);
  const mapper = createMapper(palette, colors);
  const out = new ByteWriter();

  // Header + logical screen descriptor (global color table of 256 entries).
  out.ascii("GIF89a");
  out.u16(width);
  out.u16(height);
  out.byte(0xf0 | (bits - 1)); // global table, 8-bit color resolution, 2^bits entries
  out.byte(0); // background color index
  out.byte(0); // pixel aspect ratio
  out.bytes(palette);

  if (options.loop !== false) {
    // NETSCAPE2.0 application extension: loop forever.
    out.bytes([0x21, 0xff, 0x0b]);
    out.ascii("NETSCAPE2.0");
    out.bytes([0x03, 0x01, 0x00, 0x00, 0x00]);
  }

  const pixels = width * height;
  const indices = new Uint8Array(pixels);
  for (const frame of frames) {
    const { data } = frame;
    for (let p = 0, i = 0; p < pixels; p += 1, i += 4) {
      indices[p] = mapper(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    }
    // Graphic control extension: delay, disposal "do not dispose", no transparency.
    out.bytes([0x21, 0xf9, 0x04, 0x04]);
    out.u16(delayCs);
    out.bytes([0x00, 0x00]);
    // Image descriptor: full frame, no local color table.
    out.byte(0x2c);
    out.u16(0);
    out.u16(0);
    out.u16(width);
    out.u16(height);
    out.byte(0);
    out.byte(minCodeSize);
    writeSubBlocks(out, lzwEncode(indices, minCodeSize));
  }
  out.byte(0x3b); // trailer
  return out.toUint8Array();
}

// ---------------------------------------------------------------- palette

/** Median cut into `colors` boxes: returns `tableSize` RGB triplets. Unused entries are black. */
function buildPalette(frames: readonly GifFrameData[], colors: number, tableSize: number): Uint8Array {
  let total = 0;
  for (const f of frames) total += f.width * f.height;
  const step = Math.max(1, Math.ceil(total / MAX_PALETTE_SAMPLES));

  const samples: number[] = [];
  for (const f of frames) {
    const pixels = f.width * f.height;
    for (let p = 0; p < pixels; p += step) {
      const i = p * 4;
      samples.push(((f.data[i] ?? 0) << 16) | ((f.data[i + 1] ?? 0) << 8) | (f.data[i + 2] ?? 0));
    }
  }

  let boxes: number[][] = [samples];
  while (boxes.length < colors) {
    let target = -1;
    let targetRange = 0;
    let targetChannel = 0;
    for (let b = 0; b < boxes.length; b += 1) {
      const box = boxes[b] as number[];
      if (box.length < 2) continue;
      const [channel, range] = widestChannel(box);
      // Weigh by population so large, smooth areas (skin) get more colors.
      const score = range * Math.sqrt(box.length);
      if (score > targetRange) {
        targetRange = score;
        target = b;
        targetChannel = channel;
      }
    }
    if (target === -1) break; // nothing left to split
    const box = boxes[target] as number[];
    const shift = 16 - targetChannel * 8;
    box.sort((a, b) => ((a >> shift) & 0xff) - ((b >> shift) & 0xff));
    const mid = box.length >> 1;
    boxes = [...boxes.slice(0, target), box.slice(0, mid), box.slice(mid), ...boxes.slice(target + 1)];
  }

  const palette = new Uint8Array(tableSize * 3);
  boxes.forEach((box, b) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    for (const c of box) {
      r += (c >> 16) & 0xff;
      g += (c >> 8) & 0xff;
      bl += c & 0xff;
    }
    const n = Math.max(1, box.length);
    palette[b * 3] = Math.round(r / n);
    palette[b * 3 + 1] = Math.round(g / n);
    palette[b * 3 + 2] = Math.round(bl / n);
  });
  return palette;
}

/** Channel (0 = R, 1 = G, 2 = B) with the widest value range in `box`, and that range. */
function widestChannel(box: readonly number[]): [number, number] {
  let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
  for (const c of box) {
    const r = (c >> 16) & 0xff;
    const g = (c >> 8) & 0xff;
    const b = c & 0xff;
    if (r < rMin) rMin = r;
    if (r > rMax) rMax = r;
    if (g < gMin) gMin = g;
    if (g > gMax) gMax = g;
    if (b < bMin) bMin = b;
    if (b > bMax) bMax = b;
  }
  const r = rMax - rMin;
  const g = gMax - gMin;
  const b = bMax - bMin;
  if (r >= g && r >= b) return [0, r];
  return g >= b ? [1, g] : [2, b];
}

/** Nearest palette index, cached on 5 bits per channel. */
function createMapper(palette: Uint8Array, colors: number): (r: number, g: number, b: number) => number {
  const cache = new Int16Array(1 << 15).fill(-1);
  return (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const cached = cache[key] as number;
    if (cached >= 0) return cached;
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < colors; i += 1) {
      const dr = (palette[i * 3] as number) - r;
      const dg = (palette[i * 3 + 1] as number) - g;
      const db = (palette[i * 3 + 2] as number) - b;
      const distance = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    cache[key] = best;
    return best;
  };
}

// ---------------------------------------------------------------- LZW

/** GIF-flavoured LZW of 8-bit indices (variable code size, LSB-first). */
function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const out = new ByteWriter();
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let bitBuffer = 0;
  let bitCount = 0;
  const table = new Map<number, number>();

  const emit = (code: number): void => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.byte(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i += 1) {
    const k = indices[i] as number;
    const key = prefix * 4096 + k;
    const code = table.get(key);
    if (code !== undefined) {
      prefix = code;
      continue;
    }
    emit(prefix);
    if (nextCode === MAX_CODES) {
      emit(clearCode);
      table.clear();
      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
    } else {
      if (nextCode >= 1 << codeSize) codeSize += 1;
      table.set(key, nextCode);
      nextCode += 1;
    }
    prefix = k;
  }
  emit(prefix);
  emit(endCode);
  if (bitCount > 0) out.byte(bitBuffer & 0xff);
  return out.toUint8Array();
}

function writeSubBlocks(out: ByteWriter, data: Uint8Array): void {
  for (let i = 0; i < data.length; i += 255) {
    const chunk = data.subarray(i, Math.min(i + 255, data.length));
    out.byte(chunk.length);
    out.bytes(chunk);
  }
  out.byte(0); // block terminator
}

// ---------------------------------------------------------------- bytes

class ByteWriter {
  private buffer = new Uint8Array(1 << 16);
  private length = 0;

  byte(value: number): void {
    this.reserve(1);
    this.buffer[this.length++] = value & 0xff;
  }

  u16(value: number): void {
    this.byte(value & 0xff);
    this.byte((value >> 8) & 0xff);
  }

  bytes(values: ArrayLike<number>): void {
    this.reserve(values.length);
    this.buffer.set(values, this.length);
    this.length += values.length;
  }

  ascii(text: string): void {
    for (let i = 0; i < text.length; i += 1) this.byte(text.charCodeAt(i));
  }

  toUint8Array(): Uint8Array {
    return this.buffer.slice(0, this.length);
  }

  private reserve(extra: number): void {
    if (this.length + extra <= this.buffer.length) return;
    let size = this.buffer.length * 2;
    while (size < this.length + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buffer.subarray(0, this.length));
    this.buffer = next;
  }
}
