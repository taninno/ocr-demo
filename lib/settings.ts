export type Bounds = { min: number; max: number; step: number };

/**
 * 設定画面の入力文字列を範囲内の数値として読む。
 * 空欄は null、範囲外・数値以外（integer 指定時は整数以外も）は undefined。
 */
export function parseBounded(
  text: string,
  b: Pick<Bounds, "min" | "max">,
  integer = false,
): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < b.min || n > b.max) return undefined;
  if (integer && !Number.isInteger(n)) return undefined;
  return n;
}
