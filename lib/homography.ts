import type { Point, Quad } from "./types";

/** 3x3 行列（行優先、h33 = 1） */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/**
 * n元連立一次方程式 A x = b をガウスの消去法（部分ピボット選択）で解く。
 * 特異な場合は null。
 */
export function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * src の4点を dst の4点へ写すホモグラフィ行列を求める（8元連立方程式）。
 *   u = (h11 x + h12 y + h13) / (h31 x + h32 y + 1)
 *   v = (h21 x + h22 y + h23) / (h31 x + h32 y + 1)
 */
export function computeHomography(src: Quad | Point[], dst: Quad | Point[]): Mat3 | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinear(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H: Mat3, p: Point): Point {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w,
  };
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * 4辺の長さから出力サイズ（縦横比）を推定する。
 * 対辺の平均を使い、長辺が maxLongEdge を超えないよう縮小する。
 */
export function estimateOutputSize(quad: Quad, maxLongEdge: number): { width: number; height: number } {
  const [tl, tr, br, bl] = quad;
  let w = (dist(tl, tr) + dist(bl, br)) / 2;
  let h = (dist(tl, bl) + dist(tr, br)) / 2;
  const scale = Math.min(1, maxLongEdge / Math.max(w, h, 1));
  w = Math.max(1, Math.round(w * scale));
  h = Math.max(1, Math.round(h * scale));
  return { width: w, height: h };
}

type PixelSource = { data: Uint8ClampedArray; width: number; height: number };

/**
 * 逆写像サンプリングで透視変換する（バイリニア補間）。
 * 出力画素 (u,v) → 元画像座標 (x,y) を H_inv で求めてサンプリング。
 */
export function warpPerspective(
  src: PixelSource,
  quad: Quad,
  outW: number,
  outH: number,
): Uint8ClampedArray<ArrayBuffer> | null {
  const dstRect: Point[] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];
  // 出力矩形 → 元の四角形 の行列を直接求める（逆写像）
  const H = computeHomography(dstRect, quad);
  if (!H) return null;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const { data, width: sw, height: sh } = src;
  const maxX = sw - 1;
  const maxY = sh - 1;
  for (let v = 0; v < outH; v++) {
    for (let u = 0; u < outW; u++) {
      const w = H[6] * u + H[7] * v + H[8];
      let x = (H[0] * u + H[1] * v + H[2]) / w;
      let y = (H[3] * u + H[4] * v + H[5]) / w;
      x = x < 0 ? 0 : x > maxX ? maxX : x;
      y = y < 0 ? 0 : y > maxY ? maxY : y;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = x0 < maxX ? x0 + 1 : x0;
      const y1 = y0 < maxY ? y0 + 1 : y0;
      const fx = x - x0;
      const fy = y - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = (v * outW + u) * 4;
      for (let c = 0; c < 4; c++) {
        const top = data[i00 + c] + (data[i10 + c] - data[i00 + c]) * fx;
        const bot = data[i01 + c] + (data[i11 + c] - data[i01 + c]) * fx;
        out[o + c] = top + (bot - top) * fy;
      }
    }
  }
  return out;
}

/** 画像サイズから、四隅より少し内側の初期四角形を作る */
export function initialQuad(width: number, height: number, insetRatio: number): Quad {
  const d = Math.min(width, height) * insetRatio;
  return [
    { x: d, y: d },
    { x: width - d, y: d },
    { x: width - d, y: height - d },
    { x: d, y: height - d },
  ];
}

/** 四角形が凸（自己交差なし）か */
export function isConvexQuad(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * 画像（幅 width, 高さ height）を時計回りに90度回転したときの四角形。
 * 座標 (x, y) → (height - y, x)。回転後も TL, TR, BR, BL の順になるよう並べ替える。
 */
export function rotateQuadClockwise(quad: Quad, height: number): Quad {
  const r = (p: Point): Point => ({ x: height - p.y, y: p.x });
  const [tl, tr, br, bl] = quad;
  return [r(bl), r(tl), r(tr), r(br)];
}
