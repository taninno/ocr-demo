/**
 * ブラウザ専用の画像処理ユーティリティ。
 * 画像データはメモリ上（Canvas / Blob）のみで扱い、保存しない。
 */
import { IMAGE } from "./config";
import { orientationTransform, readJpegOrientation, swapsDimensions } from "./exif";
import { estimateOutputSize, warpPerspective } from "./homography";
import { computeFitSize } from "./imageSize";
import type { Quad } from "./types";

/** 編集用に保持する元画像の長辺上限（台形補正の計算量とメモリを抑えるため） */
const WORKING_MAX_EDGE = 3200;

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvasを初期化できませんでした");
  return ctx;
}

/**
 * EXIF Orientation=6（時計回り90度）の 2×1px JPEG。
 * ブラウザが EXIF の向きを自動で反映するなら 1×2px として読み込まれる。
 */
const ORIENTATION_PROBE =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwC7RRRQB//Z";

let autoOrientPromise: Promise<boolean> | null = null;

/** このブラウザの createImageBitmap が EXIF の向きを自動で反映するか（結果はキャッシュ） */
function browserAutoOrients(): Promise<boolean> {
  autoOrientPromise ??= (async () => {
    try {
      const bin = atob(ORIENTATION_PROBE);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }), {
        imageOrientation: "from-image",
      });
      const rotated = bmp.width === 1 && bmp.height === 2;
      bmp.close();
      return rotated;
    } catch {
      // 判定できない場合は自動反映されるものとみなす（二重回転を避ける）
      return true;
    }
  })();
  return autoOrientPromise;
}

async function readOrientation(file: Blob): Promise<number> {
  if (file.type && file.type !== "image/jpeg") return 1;
  try {
    // EXIF は先頭 64KB 以内にある
    return readJpegOrientation(await file.slice(0, 64 * 1024).arrayBuffer());
  } catch {
    return 1;
  }
}

/**
 * ファイルを読み込み、EXIFの向きを反映した Canvas を返す。
 * 基本は createImageBitmap の imageOrientation: "from-image" に任せ、
 * それが効かないブラウザでは EXIF の Orientation を自前で読んで回転する。
 */
export async function loadImageToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("画像を読み込めませんでした。対応していない形式の可能性があります");
  }
  const orientation = (await browserAutoOrients()) ? 1 : await readOrientation(file);
  const rawW = bitmap.width;
  const rawH = bitmap.height;
  const swap = swapsDimensions(orientation);
  const fullW = swap ? rawH : rawW;
  const fullH = swap ? rawW : rawH;
  const scale = Math.min(1, WORKING_MAX_EDGE / Math.max(fullW, fullH));
  const canvas = createCanvas(Math.round(fullW * scale), Math.round(fullH * scale));
  const ctx = ctx2d(canvas);
  ctx.imageSmoothingQuality = "high";
  ctx.scale(scale, scale);
  ctx.transform(...orientationTransform(orientation, rawW, rawH));
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

/** 時計回りに90度回転した新しい Canvas を返す */
export function rotate90(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = createCanvas(src.height, src.width);
  const ctx = ctx2d(out);
  ctx.translate(out.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return out;
}

/** 4点で指定した領域を台形補正して長方形の Canvas にする */
export function perspectiveCrop(src: HTMLCanvasElement, quad: Quad): HTMLCanvasElement {
  const { width, height } = estimateOutputSize(quad, IMAGE.maxLongEdgePx);
  const srcData = ctx2d(src).getImageData(0, 0, src.width, src.height);
  const out = warpPerspective(
    { data: srcData.data, width: src.width, height: src.height },
    quad,
    width,
    height,
  );
  if (!out) throw new Error("台形補正に失敗しました。四隅の位置を見直してください");
  const canvas = createCanvas(width, height);
  ctx2d(canvas).putImageData(new ImageData(out, width, height), 0, 0);
  return canvas;
}

/** 長辺と総ピクセル数の上限に収まるよう縮小（極小なら下限まで拡大）した Canvas を返す */
export function fitToMaxEdge(
  src: HTMLCanvasElement,
  maxEdge: number = IMAGE.maxLongEdgePx,
): HTMLCanvasElement {
  // 長辺に加えて総ピクセル数（Sarashina の入力仕様）も満たすサイズにする
  const { width, height } = computeFitSize(src.width, src.height, {
    maxEdge,
    maxPixels: IMAGE.maxPixels,
    minPixels: IMAGE.minPixels,
  });
  if (width === src.width && height === src.height) return src;
  const out = createCanvas(width, height);
  const ctx = ctx2d(out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, out.width, out.height);
  return out;
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("画像の圧縮に失敗しました"))),
      "image/jpeg",
      quality,
    );
  });
}

export type CompressedImage = {
  blob: Blob;
  base64: string; // data: プレフィックスなし
  mimeType: "image/jpeg";
  width: number;
  height: number;
  bytes: number;
  quality: number;
};

/**
 * JPEG 圧縮。まず既定品質で圧縮し、目標サイズを超える場合は品質を段階的に下げる。
 * 最低品質でも目標の許容範囲を超える場合は長辺を縮めて再試行する。
 */
export async function compressCanvas(canvas: HTMLCanvasElement): Promise<CompressedImage> {
  let maxEdge: number = IMAGE.maxLongEdgePx;
  for (;;) {
    const result = await compressAtMaxEdge(canvas, maxEdge);
    // 最低品質でも目標を大きく超える場合は解像度を下げて再試行する
    if (result.bytes <= IMAGE.targetBytes * IMAGE.targetToleranceRatio || maxEdge <= IMAGE.minLongEdgePx) {
      return result;
    }
    maxEdge = Math.max(IMAGE.minLongEdgePx, Math.round(maxEdge * 0.85));
  }
}

async function compressAtMaxEdge(canvas: HTMLCanvasElement, maxEdge: number): Promise<CompressedImage> {
  const fitted = fitToMaxEdge(canvas, maxEdge);
  // 透過部分が黒くならないよう白背景で合成
  const flat = createCanvas(fitted.width, fitted.height);
  const fctx = ctx2d(flat);
  fctx.fillStyle = "#ffffff";
  fctx.fillRect(0, 0, flat.width, flat.height);
  fctx.drawImage(fitted, 0, 0);

  let quality: number = IMAGE.jpegQuality;
  let blob = await toBlob(flat, quality);
  while (blob.size > IMAGE.targetBytes && quality - 0.05 >= IMAGE.minJpegQuality - 1e-9) {
    quality = Math.round((quality - 0.05) * 100) / 100;
    blob = await toBlob(flat, quality);
  }
  const base64 = await blobToBase64(blob);
  return {
    blob,
    base64,
    mimeType: "image/jpeg",
    width: flat.width,
    height: flat.height,
    bytes: blob.size,
    quality,
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("画像の読み込みに失敗しました"));
    reader.readAsDataURL(blob);
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
