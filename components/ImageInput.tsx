"use client";

import { useRef, useState, type DragEvent } from "react";
import { SAMPLE_IMAGES, type SampleImage } from "@/lib/samples";
import type { DocType } from "@/lib/types";

export function ImageInput({
  onFile,
  disabled,
}: {
  /** docTypeHint：サンプル画像を選んだときに設定する文書タイプ */
  onFile: (file: File, docTypeHint?: DocType) => void;
  disabled?: boolean;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/") && f.type !== "") {
      setError("画像ファイルを選択してください");
      return;
    }
    setError(null);
    onFile(f);
  };

  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const pickSample = async (s: SampleImage) => {
    setError(null);
    setLoadingSample(s.id);
    try {
      const res = await fetch(s.src);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      onFile(new File([blob], s.src.split("/").pop() ?? "sample.jpg", { type: blob.type || "image/jpeg" }), s.docType);
    } catch {
      setError("サンプル画像を読み込めませんでした");
    } finally {
      setLoadingSample(null);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    handle(e.dataTransfer.files);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
        dragging
          ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950"
          : "border-slate-300 dark:border-slate-600"
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => cameraRef.current?.click()}
          className="btn-primary min-h-12"
        >
          📷 カメラで撮影
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => albumRef.current?.click()}
          className="btn-secondary min-h-12"
        >
          🖼️ アルバムから選択
        </button>
      </div>
      <p className="mt-3 hidden text-sm text-slate-500 md:block">
        またはここに画像ファイルをドラッグ＆ドロップ
      </p>
      <div className="mt-5 border-t border-slate-200 pt-4 text-left dark:border-slate-700">
        <p className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">サンプル画像で試す</p>
        <ul className="grid grid-cols-3 gap-2">
          {SAMPLE_IMAGES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={disabled || loadingSample != null}
                onClick={() => pickSample(s)}
                className="flex w-full flex-col items-center gap-1 rounded-lg border border-slate-200 p-1.5 text-xs hover:border-indigo-400 disabled:opacity-50 dark:border-slate-700"
              >
                {/* サンプルのサムネイル（静的ファイル。next/image の最適化は不要） */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.src} alt="" loading="lazy" className="aspect-[3/4] w-full rounded object-cover" />
                <span className="font-medium">{loadingSample === s.id ? "読み込み中…" : s.label}</span>
                <span className="text-slate-500 dark:text-slate-400">{s.note}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="カメラで撮影"
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={albumRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="アルバムから選択"
        onChange={(e) => {
          handle(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
