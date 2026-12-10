"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { IMAGE } from "@/lib/config";
import { initialQuad, isConvexQuad } from "@/lib/homography";
import type { Point, Quad } from "@/lib/types";

const LOUPE_SIZE = 128; // CSS px
const LOUPE_ZOOM = 2.5; // 表示倍率に対する拡大率
const CORNER_LABELS = ["左上", "右上", "右下", "左下"];

type Props = {
  source: HTMLCanvasElement;
  busy?: boolean;
  /** 回転後などに引き継ぐ四隅の位置。未指定なら四隅から少し内側 */
  initialQuad?: Quad;
  /** 現在の四隅を渡す（回転後も同じ範囲を保つため） */
  onRotate: (quad: Quad) => void;
  onApply: (quad: Quad) => void;
  onSkip: () => void;
  onCancel: () => void;
};

export function PerspectiveEditor({
  source,
  busy,
  initialQuad: givenQuad,
  onRotate,
  onApply,
  onSkip,
  onCancel,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const [quad, setQuad] = useState<Quad>(
    () => givenQuad ?? initialQuad(source.width, source.height, IMAGE.initialInsetRatio),
  );
  const [scale, setScale] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);

  // コンテナ幅と画面高さから表示倍率を決める
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const update = () => {
      const maxW = box.clientWidth;
      const maxH = Math.max(240, window.innerHeight * 0.6);
      setScale(Math.min(maxW / source.width, maxH / source.height));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(box);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [source]);

  // 表示用 Canvas に画像を描く
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || scale === 0) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(source.width * scale * dpr);
    c.height = Math.round(source.height * scale * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, c.width, c.height);
  }, [source, scale]);

  // ドラッグ中のルーペ描画
  useEffect(() => {
    if (dragging == null) return;
    const c = loupeRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = LOUPE_SIZE * dpr;
    c.height = LOUPE_SIZE * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const p = quad[dragging];
    // 元画像上でのルーペの視野（px）
    const srcSpan = LOUPE_SIZE / (scale * LOUPE_ZOOM);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(
      source,
      p.x - srcSpan / 2,
      p.y - srcSpan / 2,
      srcSpan,
      srcSpan,
      0,
      0,
      c.width,
      c.height,
    );
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(c.width / 2, 0);
    ctx.lineTo(c.width / 2, c.height);
    ctx.moveTo(0, c.height / 2);
    ctx.lineTo(c.width, c.height / 2);
    ctx.stroke();
  }, [dragging, quad, scale, source]);

  const toImagePoint = (clientX: number, clientY: number): Point | null => {
    const c = canvasRef.current;
    if (!c || scale === 0) return null;
    const rect = c.getBoundingClientRect();
    const x = (clientX - rect.left) / scale;
    const y = (clientY - rect.top) / scale;
    return {
      x: Math.min(source.width, Math.max(0, x)),
      y: Math.min(source.height, Math.max(0, y)),
    };
  };

  const onPointerDown = (i: number) => (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(i);
  };
  const onPointerMove = (i: number) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging !== i) return;
    const p = toImagePoint(e.clientX, e.clientY);
    if (!p) return;
    setQuad((q) => {
      const next = [...q] as Quad;
      next[i] = p;
      return next;
    });
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(null);
  };

  // キーボード操作（アクセシビリティ）：矢印キーで移動
  const onKeyDown = (i: number) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = (e.shiftKey ? 20 : 4) / (scale || 1);
    const d: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const delta = d[e.key];
    if (!delta) return;
    e.preventDefault();
    setQuad((q) => {
      const next = [...q] as Quad;
      next[i] = {
        x: Math.min(source.width, Math.max(0, q[i].x + delta.x)),
        y: Math.min(source.height, Math.max(0, q[i].y + delta.y)),
      };
      return next;
    });
  };

  const valid = isConvexQuad(quad);
  const dispW = source.width * scale;
  const dispH = source.height * scale;
  const pts = quad.map((p) => `${p.x * scale},${p.y * scale}`).join(" ");
  // ルーペは指と反対側の上隅に出す
  const loupeLeft = dragging != null && quad[dragging].x * scale < dispW / 2;

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        四隅の丸を書類の角に合わせてください。斜めから撮った書類も長方形に補正します。
      </p>
      <div ref={boxRef} className="w-full">
        <div
          className="relative mx-auto touch-none select-none"
          style={{ width: dispW || "100%", height: dispH || 240 }}
        >
          <canvas
            ref={canvasRef}
            style={{ width: dispW, height: dispH }}
            className="block rounded-md"
            aria-label="補正対象の画像"
            role="img"
          />
          {scale > 0 && (
            <svg
              className="pointer-events-none absolute inset-0"
              width={dispW}
              height={dispH}
              aria-hidden
            >
              <path
                d={`M0,0H${dispW}V${dispH}H0Z M${pts.split(" ").join(" L")}Z`}
                fill="rgba(15,23,42,0.45)"
                fillRule="evenodd"
              />
              <polygon
                points={pts}
                fill="none"
                stroke={valid ? "#6366f1" : "#ef4444"}
                strokeWidth={2}
              />
            </svg>
          )}
          {scale > 0 &&
            quad.map((p, i) => (
              <div
                key={i}
                role="slider"
                tabIndex={0}
                aria-label={`${CORNER_LABELS[i]}の角`}
                aria-valuetext={`x ${Math.round(p.x)}, y ${Math.round(p.y)}`}
                aria-valuenow={Math.round(p.x)}
                onPointerDown={onPointerDown(i)}
                onPointerMove={onPointerMove(i)}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={onKeyDown(i)}
                className="absolute flex cursor-grab items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 active:cursor-grabbing"
                style={{
                  width: IMAGE.handleHitPx,
                  height: IMAGE.handleHitPx,
                  left: p.x * scale - IMAGE.handleHitPx / 2,
                  top: p.y * scale - IMAGE.handleHitPx / 2,
                }}
              >
                <span
                  className={`block h-6 w-6 rounded-full border-[3px] border-white shadow-md ${
                    dragging === i ? "bg-rose-500" : "bg-indigo-500/80"
                  }`}
                />
              </div>
            ))}
          {dragging != null && (
            <canvas
              ref={loupeRef}
              aria-hidden
              className="pointer-events-none absolute top-2 rounded-full border-4 border-white shadow-xl"
              style={{
                width: LOUPE_SIZE,
                height: LOUPE_SIZE,
                ...(loupeLeft ? { right: 8 } : { left: 8 }),
              }}
            />
          )}
        </div>
      </div>
      {!valid && (
        <p role="alert" className="text-sm text-red-600">
          四隅の順序が交差しています。各角を正しい位置に戻してください。
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button type="button" className="btn-secondary" onClick={() => onRotate(quad)} disabled={busy}>
          ↻ 90度回転
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setQuad(initialQuad(source.width, source.height, IMAGE.initialInsetRatio))}
          disabled={busy}
        >
          四隅をリセット
        </button>
        <button type="button" className="btn-secondary" onClick={onSkip} disabled={busy}>
          補正スキップ
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
          画像を選び直す
        </button>
        <button
          type="button"
          className="btn-primary col-span-2 sm:ml-auto"
          onClick={() => onApply(quad)}
          disabled={!valid || busy}
        >
          {busy ? "処理中…" : "この範囲で補正"}
        </button>
      </div>
    </div>
  );
}
