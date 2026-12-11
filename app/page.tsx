"use client";

import { useMemo, useState } from "react";
import { ApiKeyPanel } from "@/components/ApiKeyPanel";
import { DocTypeSelect } from "@/components/DocTypeSelect";
import { ImageInput } from "@/components/ImageInput";
import { PerspectiveEditor } from "@/components/PerspectiveEditor";
import { QuotaRunNotice, QuotaStatus } from "@/components/QuotaStatus";
import { ResultView } from "@/components/ResultView";
import { ScoreRadar } from "@/components/ScoreRadar";
import { DEFAULT_SETTINGS, SettingsPanel } from "@/components/SettingsPanel";
import { SummaryCards } from "@/components/SummaryCards";
import { Toggle } from "@/components/Toggle";
import { useComparison } from "@/hooks/useComparison";
import { consumeQuota, geminiLimits, useNow } from "@/hooks/useQuota";
import {
  compressCanvas,
  fitToMaxEdge,
  formatBytes,
  loadImageToCanvas,
  perspectiveCrop,
  rotate90,
  type CompressedImage,
} from "@/lib/image";
import { rotateQuadClockwise } from "@/lib/homography";
import { computeEngineScores } from "@/lib/scoring";
import type { ApiKeys, DocType, Quad, Settings } from "@/lib/types";

type Prepared = CompressedImage & { previewUrl: string };

export default function Home() {
  // すべてメモリ上の state のみ。リロードで破棄される。
  const [keys, setKeys] = useState<ApiKeys>({ sarashina: "", vision: "", gemini: "" });
  const [mock, setMock] = useState(true);
  const [judgeEnabled, setJudgeEnabled] = useState(true);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [sourceRev, setSourceRev] = useState(0);
  const [editorQuad, setEditorQuad] = useState<Quad | undefined>(undefined);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [docType, setDocType] = useState<DocType>("auto");
  const [processing, setProcessing] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const { results, judge, running, startedAt, run, reset } = useComparison();
  const hasRun = results.sarashina.status !== "idle" || results.vision.status !== "idle";

  const scores = useMemo(
    () =>
      computeEngineScores({
        succeeded: {
          sarashina: results.sarashina.status === "success",
          vision: results.vision.status === "success",
        },
        latency: { sarashina: results.sarashina.latencyMs, vision: results.vision.latencyMs },
        judge: judge.status === "success" ? judge.result.scores : null,
        weights: settings.weights,
        jpyPerUsd: settings.jpyPerUsd,
        sarashinaProvisionalJpy: settings.sarashinaProvisionalJpy,
      }),
    [results, judge, settings],
  );

  const replacePrepared = (next: Prepared | null) => {
    setPrepared((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return next;
    });
  };

  const onFile = async (file: File, docTypeHint?: DocType) => {
    setImageError(null);
    if (docTypeHint) setDocType(docTypeHint);
    setProcessing(true);
    reset();
    replacePrepared(null);
    try {
      const c = await loadImageToCanvas(file);
      setSource(c);
      setEditorQuad(undefined);
      setSourceRev((r) => r + 1);
    } catch (e) {
      setImageError(e instanceof Error ? e.message : "画像を読み込めませんでした");
    } finally {
      setProcessing(false);
    }
  };

  const finalize = async (canvas: HTMLCanvasElement) => {
    const compressed = await compressCanvas(canvas);
    replacePrepared({ ...compressed, previewUrl: URL.createObjectURL(compressed.blob) });
  };

  const withProcessing = async (fn: () => Promise<void> | void) => {
    setProcessing(true);
    setImageError(null);
    // ボタンの「処理中」表示を描画させてから重い処理を行う
    await new Promise((r) => setTimeout(r, 30));
    try {
      await fn();
    } catch (e) {
      setImageError(e instanceof Error ? e.message : "画像処理に失敗しました");
    } finally {
      setProcessing(false);
    }
  };

  const onApply = (quad: Quad) =>
    withProcessing(async () => {
      if (!source) return;
      // 「補正をやり直す」で同じ四隅から再開できるよう覚えておく
      setEditorQuad(quad);
      await finalize(perspectiveCrop(source, quad));
    });

  const onSkip = () =>
    withProcessing(async () => {
      if (!source) return;
      await finalize(fitToMaxEdge(source));
    });

  const onRotate = (quad: Quad) =>
    withProcessing(() => {
      if (!source) return;
      setEditorQuad(rotateQuadClockwise(quad, source.height));
      setSource(rotate90(source));
      setSourceRev((r) => r + 1);
    });

  const startOver = () => {
    reset();
    replacePrepared(null);
    setSource(null);
    setImageError(null);
  };

  const backToCrop = () => {
    reset();
    replacePrepared(null);
  };

  const onRun = () => {
    if (!prepared || running) return;
    run({
      request: { imageBase64: prepared.base64, mimeType: prepared.mimeType, docType },
      keys,
      mock,
      judgeEnabled,
      // 送信直前にクォータを確認・加算する（上限なら送信しない）。モックモードでは呼ばれない
      beforeSend: (target) => consumeQuota(target, geminiLimits(settings.visionMonthlyLimit)),
    });
  };

  const missingKeys =
    !mock &&
    [
      !keys.sarashina && "Sarashina",
      !keys.vision && "Google Cloud Vision",
      judgeEnabled && !keys.gemini && "Gemini",
    ].filter(Boolean);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-4 sm:px-6">
      <header>
        <h1 className="text-xl font-bold sm:text-2xl">日本語OCR 比較評価</h1>
        <p className="text-sm text-slate-500">
          Sarashina と Google Cloud Vision を同時実行し、精度・速度・コスト・レイアウト再現度を比較します
        </p>
      </header>

      <QuotaStatus visionMonthlyLimit={settings.visionMonthlyLimit} mock={mock} />

      <ApiKeyPanel keys={keys} onChange={setKeys} mock={mock} />

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <Toggle
          checked={mock}
          onChange={setMock}
          disabled={running}
          label="モックモード"
          description="APIキー無しで、擬似データにより全フローを試せます"
        />
        <Toggle
          checked={judgeEnabled}
          onChange={setJudgeEnabled}
          disabled={running}
          label="AI採点（Gemini）"
          description={
            judgeEnabled
              ? "精度・レイアウト・読み順の3軸をAIがブラインド採点します"
              : "OFF：精度系3軸は未評価。総合スコアは速度・コスパのみで算出します"
          }
        />
      </section>

      <SettingsPanel settings={settings} onChange={setSettings} disabled={running} />

      <section
        aria-labelledby="step-image"
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
      >
        <h2 id="step-image" className="font-semibold">
          1. 画像を用意
        </h2>
        {!source && <ImageInput onFile={onFile} disabled={processing} />}
        {source && !prepared && (
          <PerspectiveEditor
            key={sourceRev}
            source={source}
            initialQuad={editorQuad}
            busy={processing}
            onRotate={onRotate}
            onApply={onApply}
            onSkip={onSkip}
            onCancel={startOver}
          />
        )}
        {prepared && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- Blob URL のプレビューのため next/image は使わない */}
            <img
              src={prepared.previewUrl}
              alt="補正済みの画像"
              className="mx-auto max-h-80 rounded-md border border-slate-200 dark:border-slate-700"
            />
            <p className="text-center text-xs text-slate-500">
              {prepared.width}×{prepared.height}px ・ {formatBytes(prepared.bytes)} ・ JPEG品質{" "}
              {prepared.quality.toFixed(2)}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn-secondary" onClick={backToCrop} disabled={running}>
                補正をやり直す
              </button>
              <button type="button" className="btn-secondary" onClick={startOver} disabled={running}>
                別の画像にする
              </button>
            </div>
          </div>
        )}
        {processing && !source && (
          <p role="status" className="text-sm text-slate-500">
            画像を読み込んでいます…
          </p>
        )}
        {imageError && (
          <p role="alert" className="text-sm text-red-600">
            {imageError}
          </p>
        )}
      </section>

      {prepared && (
        <section
          aria-labelledby="step-run"
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
        >
          <h2 id="step-run" className="font-semibold">
            2. 文書タイプを選んで比較
          </h2>
          <DocTypeSelect value={docType} onChange={setDocType} disabled={running} />
          {missingKeys && missingKeys.length > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              未入力のAPIキー：{missingKeys.join("、")}
              （該当するエンジンはエラーになります）
            </p>
          )}
          {!mock && (
            <QuotaRunNotice
              visionMonthlyLimit={settings.visionMonthlyLimit}
              judgeEnabled={judgeEnabled}
            />
          )}
          <button
            type="button"
            className="btn-primary w-full min-h-12 text-base"
            onClick={onRun}
            disabled={running}
          >
            {running ? "実行中…" : mock ? "比較を実行（モック）" : "比較を実行"}
          </button>
        </section>
      )}

      {hasRun && (
        <section aria-labelledby="step-result" className="space-y-4">
          <h2 id="step-result" className="px-1 font-semibold">
            3. 比較結果
          </h2>
          <ResultView results={results} startedAt={startedAt} />
          <JudgeStatus judge={judge} />
          {(results.sarashina.status === "success" || results.vision.status === "success") && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 className="mb-2 text-sm font-semibold">スコア比較</h3>
                <ScoreRadar scores={scores} />
                {judge.status !== "success" && (
                  <p className="mt-2 text-xs text-slate-500">
                    ※精度系3軸（文字認識精度／レイアウト・表再現／縦書き・読み順）は未評価のため表示していません。
                    総合スコアは速度・コスパのみで算出しています。
                  </p>
                )}
              </div>
              <SummaryCards results={results} scores={scores} judge={judge} settings={settings} />
            </>
          )}
          <CallModeNote />
        </section>
      )}
    </main>
  );
}

/** 技術検証のため、エンジンごとに呼び出し方式が異なることを明記する */
function CallModeNote() {
  return (
    <aside
      aria-labelledby="call-mode-note"
      className="rounded-xl border border-dashed border-slate-300 p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-600 dark:text-slate-300"
    >
      <h3 id="call-mode-note" className="mb-1 font-semibold">
        技術検証メモ：呼び出し方式の違い
      </h3>
      <ul className="list-disc space-y-1 pl-4">
        <li>
          <b>Sarashina</b>：ブラウザから Sarashina API を直接呼び出しています。Sarashina API
          は日本国外や不審と判断した接続元からのアクセスを拒否しており、サーバー（Vercel Functions・東京リージョン）経由の呼び出しが
          403 で拒否されたためです（公式に提供されているブラウザ直接接続を利用）。
        </li>
        <li>
          <b>Google Cloud Vision・AI採点（Gemini）</b>：サーバー（Vercel Functions）を経由して呼び出しています。
        </li>
        <li>
          ※応答時間の計測位置が異なります。Sarashina はブラウザで計測するため利用者の回線の往復時間を含み、Google Cloud Vision
          はサーバーで計測した外部APIの往復時間です。速度スコアの比較ではこの差に注意してください。
        </li>
      </ul>
    </aside>
  );
}

function JudgeStatus({ judge }: { judge: ReturnType<typeof useComparison>["judge"] }) {
  if (judge.status === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700" aria-hidden />
        AIがブラインド採点しています…
      </p>
    );
  }
  if (judge.status === "waiting") {
    return <JudgeWaiting until={judge.until} />;
  }
  if (judge.status === "error") {
    return (
      <p role="alert" className="whitespace-pre-line break-words rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        AI採点エラー：{judge.error}（OCR結果はそのまま表示しています）
      </p>
    );
  }
  if (judge.status === "skipped") {
    return <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">{judge.reason}</p>;
  }
  if (judge.status === "disabled") {
    return (
      <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        AI採点はOFFです。精度系3軸は「未評価」として扱います。
      </p>
    );
  }
  return null;
}

/** Gemini の分間上限で待機中のカウントダウン */
function JudgeWaiting({ until }: { until: number }) {
  const now = useNow();
  const sec = now === 0 ? null : Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      AI採点（Gemini）の1分あたりの上限に達したため待機しています。
      {sec != null && <b className="tabular-nums">あと{sec}秒</b>}で採点を開始します。
    </p>
  );
}
