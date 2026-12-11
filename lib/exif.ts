/**
 * JPEG の EXIF から Orientation タグ（0x0112）だけを読む最小パーサー。
 * 外部ライブラリを使わず、APP1 セグメントの TIFF ヘッダを直接たどる。
 */

/** 1〜8 の Orientation を返す。読めない場合は 1（回転なし） */
export function readJpegOrientation(buf: ArrayBuffer): number {
  const view = new DataView(buf);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1;
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset);
    if ((marker & 0xff00) !== 0xff00) return 1;
    // SOS 以降は画像データなので打ち切る
    if (marker === 0xffda) return 1;
    const size = view.getUint16(offset + 2);
    if (marker === 0xffe1) {
      return parseExifSegment(view, offset + 4, size - 2);
    }
    offset += 2 + size;
  }
  return 1;
}

function parseExifSegment(view: DataView, start: number, length: number): number {
  const end = Math.min(view.byteLength, start + length);
  // "Exif\0\0"
  if (start + 6 > end || view.getUint32(start) !== 0x45786966 || view.getUint16(start + 4) !== 0) {
    return 1;
  }
  const tiff = start + 6;
  if (tiff + 8 > end) return 1;
  const byteOrder = view.getUint16(tiff);
  const little = byteOrder === 0x4949;
  if (!little && byteOrder !== 0x4d4d) return 1;
  if (view.getUint16(tiff + 2, little) !== 0x002a) return 1;
  const ifd0 = tiff + view.getUint32(tiff + 4, little);
  if (ifd0 + 2 > end) return 1;
  const entries = view.getUint16(ifd0, little);
  for (let i = 0; i < entries; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > end) return 1;
    if (view.getUint16(entry, little) === 0x0112) {
      const v = view.getUint16(entry + 8, little);
      return v >= 1 && v <= 8 ? v : 1;
    }
  }
  return 1;
}

/** Orientation 5〜8 は縦横が入れ替わる */
export function swapsDimensions(orientation: number): boolean {
  return orientation >= 5 && orientation <= 8;
}

/**
 * 生の画素（幅 w, 高さ h）を正しい向きで描くための Canvas 変換行列。
 * ctx.setTransform(a, b, c, d, e, f) にそのまま渡す。
 */
export function orientationTransform(
  orientation: number,
  w: number,
  h: number,
): [number, number, number, number, number, number] {
  switch (orientation) {
    case 2:
      return [-1, 0, 0, 1, w, 0]; // 左右反転
    case 3:
      return [-1, 0, 0, -1, w, h]; // 180度
    case 4:
      return [1, 0, 0, -1, 0, h]; // 上下反転
    case 5:
      return [0, 1, 1, 0, 0, 0]; // 転置
    case 6:
      return [0, 1, -1, 0, h, 0]; // 時計回り90度
    case 7:
      return [0, -1, -1, 0, h, w]; // 反転転置
    case 8:
      return [0, -1, 1, 0, 0, w]; // 反時計回り90度
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}
