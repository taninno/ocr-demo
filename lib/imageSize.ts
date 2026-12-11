/**
 * 長辺と総ピクセル数の制約を満たす出力サイズを求める（純粋関数）。
 * - 長辺 ≤ maxEdge、幅×高さ ≤ maxPixels を満たすよう縮小する（拡大はしない）
 * - 幅×高さ < minPixels なら、minPixels を満たすまで拡大する
 */
export function computeFitSize(
  width: number,
  height: number,
  limits: { maxEdge: number; maxPixels: number; minPixels: number },
): { width: number; height: number } {
  const w0 = Math.max(1, width);
  const h0 = Math.max(1, height);
  const area = w0 * h0;
  let scale = Math.min(1, limits.maxEdge / Math.max(w0, h0), Math.sqrt(limits.maxPixels / area));
  if (area * scale * scale < limits.minPixels) {
    scale = Math.sqrt(limits.minPixels / area);
    let w = Math.ceil(w0 * scale);
    let h = Math.ceil(h0 * scale);
    // 丸めで下限を割らないよう、足りなければ短辺を1pxずつ増やす
    while (w * h < limits.minPixels) {
      if (w <= h) w++;
      else h++;
    }
    return { width: w, height: h };
  }
  let w = Math.max(1, Math.floor(w0 * scale));
  let h = Math.max(1, Math.floor(h0 * scale));
  // 丸めで上限を超えないよう念のため調整
  while (w * h > limits.maxPixels) {
    if (w >= h) w--;
    else h--;
  }
  return { width: w, height: h };
}
