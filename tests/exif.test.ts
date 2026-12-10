import { describe, expect, it } from "vitest";
import { orientationTransform, readJpegOrientation, swapsDimensions } from "@/lib/exif";

/** Orientation タグ1件だけを持つ最小の JPEG 先頭部（SOI + APP1 + SOS）を作る */
function jpegWithOrientation(orientation: number, little: boolean): ArrayBuffer {
  const tiff: number[] = [];
  const u16 = (v: number) => (little ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff]);
  const u32 = (v: number) =>
    little
      ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24]
      : [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(0x2a), ...u32(8));
  // IFD0: 2 entries（無関係なタグ + Orientation）
  tiff.push(...u16(2));
  tiff.push(...u16(0x010f), ...u16(2), ...u32(4), ...u32(0)); // Make
  tiff.push(...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0);
  tiff.push(...u32(0));
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = exif.length + 2;
  const bytes = [
    0xff, 0xd8,
    // APP0 (JFIF) を先に置いて、セグメント読み飛ばしも確認する
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
    0xff, 0xe1, len >> 8, len & 0xff, ...exif,
    0xff, 0xda, 0x00, 0x02,
  ];
  return new Uint8Array(bytes).buffer;
}

describe("readJpegOrientation", () => {
  for (const little of [false, true]) {
    for (const o of [1, 3, 6, 8]) {
      it(`${little ? "リトル" : "ビッグ"}エンディアン Orientation=${o}`, () => {
        expect(readJpegOrientation(jpegWithOrientation(o, little))).toBe(o);
      });
    }
  }
  it("JPEG以外は1", () => {
    expect(readJpegOrientation(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBe(1);
  });
  it("EXIFが無ければ1", () => {
    expect(readJpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer)).toBe(1);
  });
  it("壊れたデータでも例外にならない", () => {
    const buf = jpegWithOrientation(6, false).slice(0, 20);
    expect(readJpegOrientation(buf)).toBe(1);
  });
});

describe("orientationTransform", () => {
  const apply = (t: number[], x: number, y: number) => [
    t[0] * x + t[2] * y + t[4],
    t[1] * x + t[3] * y + t[5],
  ];
  const w = 40;
  const h = 30;
  it("6（時計回り90度）：元の左上が右上へ", () => {
    const t = orientationTransform(6, w, h);
    expect(apply(t, 0, 0)).toEqual([h, 0]);
    expect(apply(t, w, 0)).toEqual([h, w]);
  });
  it("8（反時計回り90度）：元の左上が左下へ", () => {
    expect(apply(orientationTransform(8, w, h), 0, 0)).toEqual([0, w]);
  });
  it("3（180度）：元の左上が右下へ", () => {
    expect(apply(orientationTransform(3, w, h), 0, 0)).toEqual([w, h]);
  });
  it("縦横入れ替えの判定", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(swapsDimensions)).toEqual([
      false, false, false, false, true, true, true, true,
    ]);
  });
});
