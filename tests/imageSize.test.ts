import { describe, expect, it } from "vitest";
import { IMAGE } from "@/lib/config";
import { computeFitSize } from "@/lib/imageSize";

const limits = { maxEdge: IMAGE.maxLongEdgePx, maxPixels: IMAGE.maxPixels, minPixels: IMAGE.minPixels };

describe("computeFitSize", () => {
  it("1800×1350 は総ピクセル数の上限で縮小する", () => {
    const s = computeFitSize(1800, 1350, limits);
    expect(s.width * s.height).toBeLessThanOrEqual(2_304_000);
    expect(s.width).toBeLessThanOrEqual(1800);
    expect(s.width / s.height).toBeCloseTo(4 / 3, 2);
  });
  it("4032×3024 の写真も両方の制約を満たす", () => {
    const s = computeFitSize(4032, 3024, limits);
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(1800);
    expect(s.width * s.height).toBeLessThanOrEqual(2_304_000);
  });
  it("縦長の A4（1800 長辺）は長辺の制約だけで収まる", () => {
    expect(computeFitSize(2480, 3508, limits)).toEqual({ width: 1272, height: 1800 });
  });
  it("小さい画像は拡大しない", () => {
    expect(computeFitSize(800, 600, limits)).toEqual({ width: 800, height: 600 });
  });
  it("下限未満の極小画像は下限まで拡大する", () => {
    const s = computeFitSize(100, 100, limits);
    expect(s.width * s.height).toBeGreaterThanOrEqual(50_176);
    expect(s.width).toBe(s.height);
  });
});
