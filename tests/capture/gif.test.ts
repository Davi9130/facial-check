import { describe, expect, it } from "vitest";
import { encodeGif, type GifFrameData } from "../../src/capture/gif";
import { decodeGif } from "./gifDecoder";

function solid(width: number, height: number, [r, g, b]: [number, number, number]): GifFrameData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

/** Pseudo-random noise: many distinct colors, long LZW streams (forces table resets). */
function noise(width: number, height: number, seed: number): GifFrameData {
  const data = new Uint8ClampedArray(width * height * 4);
  let s = seed;
  for (let i = 0; i < data.length; i += 1) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    data[i] = i % 4 === 3 ? 255 : s & 0xff;
  }
  return { width, height, data };
}

function colorAt(gif: ReturnType<typeof decodeGif>, frame: number, pixel: number): number[] {
  const index = gif.frames[frame]?.indices[pixel] as number;
  return [...gif.palette.subarray(index * 3, index * 3 + 3)];
}

describe("encodeGif", () => {
  it("writes a looping animated GIF89a that decodes back to the frame colors", () => {
    const frames = [solid(8, 6, [255, 0, 0]), solid(8, 6, [0, 255, 0]), solid(8, 6, [0, 0, 255])];
    const gif = decodeGif(encodeGif(frames, { delayMs: 500 }));

    expect(gif).toMatchObject({ width: 8, height: 6, loops: true });
    expect(gif.frames).toHaveLength(3);
    expect(gif.frames.map((f) => f.delayCs)).toEqual([50, 50, 50]);
    expect(colorAt(gif, 0, 0)).toEqual([255, 0, 0]);
    expect(colorAt(gif, 1, 47)).toEqual([0, 255, 0]);
    expect(colorAt(gif, 2, 20)).toEqual([0, 0, 255]);
  });

  it("keeps a two-tone image exact pixel by pixel", () => {
    const frame = solid(10, 10, [0, 0, 0]);
    const data = frame.data as Uint8ClampedArray;
    for (let p = 0; p < 100; p += 3) data.set([250, 250, 250], p * 4);
    const gif = decodeGif(encodeGif([frame]));
    for (let p = 0; p < 100; p += 1) {
      expect(colorAt(gif, 0, p)).toEqual(p % 3 === 0 ? [250, 250, 250] : [0, 0, 0]);
    }
  });

  it("encodes large noisy frames (LZW table resets) that decode to the right size", () => {
    const frames = [noise(200, 150, 1), noise(200, 150, 2)];
    const gif = decodeGif(encodeGif(frames, { loop: false }));
    expect(gif.loops).toBe(false);
    expect(gif.frames).toHaveLength(2);
    expect(gif.frames[0]?.indices).toHaveLength(200 * 150);
    // Colors are quantized to 256 entries: each pixel stays close to the source.
    const src = frames[0]?.data as Uint8ClampedArray;
    let error = 0;
    for (let p = 0; p < 200 * 150; p += 97) {
      const [r, g, b] = colorAt(gif, 0, p) as [number, number, number];
      error += Math.abs(r - (src[p * 4] as number)) + Math.abs(g - (src[p * 4 + 1] as number)) + Math.abs(b - (src[p * 4 + 2] as number));
    }
    expect(error / Math.ceil((200 * 150) / 97) / 3).toBeLessThan(40);
  });

  it("rejects no frame, invalid sizes and frames of different sizes", () => {
    expect(() => encodeGif([])).toThrow(RangeError);
    expect(() => encodeGif([{ width: 0, height: 2, data: new Uint8Array(0) }])).toThrow(RangeError);
    expect(() => encodeGif([solid(2, 2, [0, 0, 0]), solid(3, 2, [0, 0, 0])])).toThrow(RangeError);
    expect(() => encodeGif([{ width: 2, height: 2, data: new Uint8Array(4) }])).toThrow(RangeError);
  });
});

describe("encodeGif — palette size", () => {
  it.each([2, 3, 16, 64, 255])("encodes with %i colors (smaller table, valid stream)", (colors) => {
    const frames = [noise(64, 48, 3), noise(64, 48, 4)];
    const bytes = encodeGif(frames, { colors });
    const gif = decodeGif(bytes);
    expect(gif.palette.length / 3).toBe(2 ** Math.max(1, Math.ceil(Math.log2(colors))));
    expect(gif.frames).toHaveLength(2);
    expect(Math.max(...(gif.frames[0]?.indices ?? []))).toBeLessThan(colors);
  });

  it("fewer colors give a smaller file", () => {
    const frames = [noise(120, 90, 5)];
    expect(encodeGif(frames, { colors: 16 }).length).toBeLessThan(encodeGif(frames, { colors: 256 }).length);
  });

  it("rejects an invalid palette size", () => {
    expect(() => encodeGif([solid(2, 2, [0, 0, 0])], { colors: 1 })).toThrow(RangeError);
    expect(() => encodeGif([solid(2, 2, [0, 0, 0])], { colors: 300 })).toThrow(RangeError);
  });
});
