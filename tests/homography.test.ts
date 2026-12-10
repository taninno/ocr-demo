import { describe, expect, it } from "vitest";
import {
  applyHomography,
  computeHomography,
  estimateOutputSize,
  initialQuad,
  rotateQuadClockwise,
  isConvexQuad,
  solveLinear,
  warpPerspective,
} from "@/lib/homography";
import type { Quad } from "@/lib/types";

describe("solveLinear", () => {
  it("2元連立方程式を解く", () => {
    const x = solveLinear([[2, 1], [1, 3]], [5, 10]);
    expect(x![0]).toBeCloseTo(1);
    expect(x![1]).toBeCloseTo(3);
  });
  it("特異行列は null", () => {
    expect(solveLinear([[1, 2], [2, 4]], [1, 2])).toBeNull();
  });
});

describe("computeHomography", () => {
  const src: Quad = [
    { x: 10, y: 20 },
    { x: 200, y: 5 },
    { x: 230, y: 300 },
    { x: 0, y: 280 },
  ];
  const dst: Quad = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 150 },
    { x: 0, y: 150 },
  ];
  it("4点を正しく写す", () => {
    const H = computeHomography(src, dst)!;
    for (let i = 0; i < 4; i++) {
      const p = applyHomography(H, src[i]);
      expect(p.x).toBeCloseTo(dst[i].x, 6);
      expect(p.y).toBeCloseTo(dst[i].y, 6);
    }
  });
  it("恒等変換", () => {
    const H = computeHomography(dst, dst)!;
    expect(H.map((v) => +v.toFixed(9))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
});

describe("estimateOutputSize", () => {
  it("対辺の平均から縦横比を推定", () => {
    const q: Quad = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 200 },
      { x: 0, y: 200 },
    ];
    expect(estimateOutputSize(q, 1800)).toEqual({ width: 100, height: 200 });
  });
  it("長辺を上限に縮小", () => {
    const q: Quad = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 2000 },
      { x: 0, y: 2000 },
    ];
    expect(estimateOutputSize(q, 1800)).toEqual({ width: 1800, height: 900 });
  });
});

describe("warpPerspective", () => {
  it("矩形全体を指定すると同じ画像になる", () => {
    const w = 4;
    const h = 3;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 7) % 256;
    const quad: Quad = [
      { x: 0, y: 0 },
      { x: w - 1, y: 0 },
      { x: w - 1, y: h - 1 },
      { x: 0, y: h - 1 },
    ];
    const out = warpPerspective({ data, width: w, height: h }, quad, w, h)!;
    expect(Array.from(out)).toEqual(Array.from(data));
  });
});

describe("quad helpers", () => {
  it("初期位置は内側", () => {
    const q = initialQuad(1000, 500, 0.1);
    expect(q[0]).toEqual({ x: 50, y: 50 });
    expect(q[2]).toEqual({ x: 950, y: 450 });
  });
  it("凸判定", () => {
    expect(isConvexQuad(initialQuad(100, 100, 0.1))).toBe(true);
    const bow: Quad = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(isConvexQuad(bow)).toBe(false);
  });
});

describe("rotateQuadClockwise", () => {
  it("回転後も TL, TR, BR, BL の順で、座標が正しく移る", () => {
    // 幅200, 高さ100 の画像上の四角形
    const q: Quad = [
      { x: 10, y: 20 },
      { x: 190, y: 20 },
      { x: 190, y: 90 },
      { x: 10, y: 90 },
    ];
    expect(rotateQuadClockwise(q, 100)).toEqual([
      { x: 10, y: 10 },
      { x: 80, y: 10 },
      { x: 80, y: 190 },
      { x: 10, y: 190 },
    ]);
  });
  it("4回で元に戻る", () => {
    const q = initialQuad(300, 200, 0.1);
    let r = q;
    let w = 300;
    let h = 200;
    for (let i = 0; i < 4; i++) {
      r = rotateQuadClockwise(r, h);
      [w, h] = [h, w];
    }
    expect(r).toEqual(q);
  });
});
