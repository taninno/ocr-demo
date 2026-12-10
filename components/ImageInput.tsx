"use client";

import { useRef, useState, type DragEvent } from "react";

export function ImageInput({
  onFile,
  disabled,
}: {
  onFile: (file: File) => void;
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
