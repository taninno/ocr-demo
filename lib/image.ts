/**
 * ブラウザ専用の画像処理ユーティリティ。
 * 画像データはメモリ上（Canvas / Blob）のみで扱い、保存しない。
 */
import { IMAGE } from "./config";
import { estimateOutputSize, warpPerspective } from "./homography";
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
 * ファイルを読み込み、EXIFの向きを反映した Canvas を返す。
 * createImageBitmap の imageOrientation: "from-image" で向きを補正する。
 */
export async function loadImageToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("画像を読み込めませんでした。対応していない形式の可能性があります");
  }
  const scale = Math.min(1, WORKING_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = createCanvas(w, h);
  const ctx = ctx2d(canvas);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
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

/** 長辺を maxLongEdgePx 以下に縮小した Canvas を返す（補正スキップ時用） */
export function fitToMaxEdge(src: HTMLCanvasElement, maxEdge = IMAGE.maxLongEdgePx): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(src.width, src.height));
  if (scale === 1) return src;
  const out = createCanvas(Math.round(src.width * scale), Math.round(src.height * scale));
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
 */
export async function compressCanvas(canvas: HTMLCanvasElement): Promise<CompressedImage> {
  const fitted = fitToMaxEdge(canvas);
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
