/** Small GIF decoder used only to check `encodeGif` output (global palette, full frames). */
export interface DecodedGif {
  width: number;
  height: number;
  palette: Uint8Array;
  loops: boolean;
  frames: { delayCs: number; indices: Uint8Array }[];
}

export function decodeGif(bytes: Uint8Array): DecodedGif {
  let pos = 0;
  const u8 = () => bytes[pos++] as number;
  const u16 = () => u8() | (u8() << 8);
  const header = String.fromCharCode(...bytes.subarray(0, 6));
  if (header !== "GIF89a") throw new Error(`bad header ${header}`);
  pos = 6;
  const width = u16();
  const height = u16();
  const packed = u8();
  u8();
  u8();
  const size = 2 << (packed & 7);
  const palette = bytes.slice(pos, pos + size * 3);
  pos += size * 3;
  const frames: DecodedGif["frames"] = [];
  let loops = false;
  let delayCs = 0;
  const readBlocks = (): Uint8Array => {
    const parts: number[] = [];
    for (let n = u8(); n !== 0; n = u8()) {
      for (let i = 0; i < n; i += 1) parts.push(u8());
    }
    return Uint8Array.from(parts);
  };
  for (;;) {
    const id = u8();
    if (id === 0x3b) break;
    if (id === 0x21) {
      const label = u8();
      const block = readBlocks();
      if (label === 0xf9) delayCs = (block[1] as number) | ((block[2] as number) << 8);
      if (label === 0xff && String.fromCharCode(...block.subarray(0, 11)) === "NETSCAPE2.0") loops = true;
      continue;
    }
    if (id !== 0x2c) throw new Error(`unexpected block 0x${id.toString(16)}`);
    pos += 8;
    u8();
    const minCodeSize = u8();
    frames.push({ delayCs, indices: lzwDecode(readBlocks(), minCodeSize, width * height) });
  }
  return { width, height, palette, loops, frames };
}

function lzwDecode(data: Uint8Array, minCodeSize: number, pixels: number): Uint8Array {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const out = new Uint8Array(pixels);
  let outPos = 0;
  let codeSize = minCodeSize + 1;
  let dict: number[][] = [];
  const reset = () => {
    dict = [];
    for (let i = 0; i < clear; i += 1) dict[i] = [i];
    dict[clear] = [];
    dict[end] = [];
    codeSize = minCodeSize + 1;
  };
  reset();
  let bitPos = 0;
  const read = (): number => {
    let code = 0;
    for (let i = 0; i < codeSize; i += 1) {
      const bit = ((data[bitPos >> 3] as number) >> (bitPos & 7)) & 1;
      code |= bit << i;
      bitPos += 1;
    }
    return code;
  };
  let prev: number[] | null = null;
  while (bitPos + codeSize <= data.length * 8) {
    const code = read();
    if (code === clear) {
      reset();
      prev = null;
      continue;
    }
    if (code === end) break;
    let entry: number[];
    if (code < dict.length) entry = dict[code] as number[];
    else if (prev && code === dict.length) entry = [...prev, prev[0] as number];
    else throw new Error(`bad code ${code}`);
    for (const v of entry) out[outPos++] = v;
    if (prev) dict.push([...prev, entry[0] as number]);
    if (dict.length === 1 << codeSize && codeSize < 12) codeSize += 1;
    prev = entry;
  }
  if (outPos !== pixels) throw new Error(`decoded ${outPos} pixels, expected ${pixels}`);
  return out;
}
