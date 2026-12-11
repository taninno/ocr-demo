"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { htmlTablesToMarkdown } from "@/lib/htmlTable";
import { preserveLineBreaks } from "@/lib/text";
import { ENGINE_CALL_MODE_LABELS, ENGINE_LABELS, type EngineId, type OcrResult } from "@/lib/types";
import { ElapsedTimer } from "./ElapsedTimer";
import { ENGINE_COLORS } from "./ScoreRadar";

const ENGINES: EngineId[] = ["sarashina", "vision"];

export function ResultView({
  results,
  startedAt,
}: {
  results: Record<EngineId, OcrResult>;
  startedAt: number | null;
}) {
  const [tab, setTab] = useState<EngineId>("sarashina");

  return (
    <div>
      {/* スマホ：タブ切り替え */}
      <div role="tablist" aria-label="OCR結果" className="mb-3 flex gap-1 rounded-lg bg-slate-100 p-1 md:hidden dark:bg-slate-800">
        {ENGINES.map((e) => (
          <button
            key={e}
            role="tab"
            id={`tab-${e}`}
            aria-selected={tab === e}
            aria-controls={`panel-${e}`}
            tabIndex={tab === e ? 0 : -1}
            onClick={() => setTab(e)}
            onKeyDown={(ev) => {
              // タブの標準的なキーボード操作：左右キー・Home・End で移動する
              const i = ENGINES.indexOf(e);
              const next =
                ev.key === "ArrowRight"
                  ? ENGINES[(i + 1) % ENGINES.length]
                  : ev.key === "ArrowLeft"
                    ? ENGINES[(i - 1 + ENGINES.length) % ENGINES.length]
                    : ev.key === "Home"
                      ? ENGINES[0]
                      : ev.key === "End"
                        ? ENGINES[ENGINES.length - 1]
                        : null;
              if (!next) return;
              ev.preventDefault();
              setTab(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
            className={`flex-1 whitespace-nowrap rounded-md px-2 py-2 text-sm font-medium ${
              tab === e ? "bg-white shadow dark:bg-slate-900" : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <StatusDot status={results[e].status} />
            {ENGINE_LABELS[e]}
          </button>
        ))}
      </div>
      {/* PC（md以上）：2カラム並列 */}
      <div className="grid gap-4 md:grid-cols-2">
        {ENGINES.map((e) => (
          <div
            key={e}
            id={`panel-${e}`}
            role="tabpanel"
            aria-labelledby={`tab-${e}`}
            className={tab === e ? "block" : "hidden md:block"}
          >
            <ResultPane result={results[e]} startedAt={startedAt} />
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: OcrResult["status"] }) {
  const color =
    status === "success"
      ? "bg-emerald-500"
      : status === "error"
        ? "bg-red-500"
        : status === "loading"
          ? "bg-amber-400 animate-pulse"
          : "bg-slate-300";
  return <span aria-hidden className={`mr-1.5 inline-block h-2 w-2 rounded-full align-middle ${color}`} />;
}

type ViewMode = "raw" | "markdown" | "blocks";

const MODE_LABELS: Record<ViewMode, string> = {
  raw: "Raw テキスト",
  markdown: "Markdown",
  blocks: "ブロック（参考）",
};

function ResultPane({ result, startedAt }: { result: OcrResult; startedAt: number | null }) {
  const [mode, setMode] = useState<ViewMode>("markdown");
  const modes: ViewMode[] = result.blockText != null ? ["raw", "markdown", "blocks"] : ["raw", "markdown"];
  const shownText = mode === "blocks" ? (result.blockText ?? "") : result.text;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shownText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      className="flex h-full flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
      aria-label={`${ENGINE_LABELS[result.engine]}の結果`}
    >
      <header
        className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700"
        style={{ borderTop: `4px solid ${ENGINE_COLORS[result.engine]}`, borderTopLeftRadius: 12, borderTopRightRadius: 12 }}
      >
        <div>
          <h3 className="font-semibold">{ENGINE_LABELS[result.engine]}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{ENGINE_CALL_MODE_LABELS[result.engine]}</p>
        </div>
        {result.status === "success" && (
          <div className="flex items-center gap-1">
            <div role="group" aria-label="表示形式" className="flex rounded-md border border-slate-300 text-xs dark:border-slate-600">
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`whitespace-nowrap px-2.5 py-1.5 ${mode === m ? "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900" : ""}`}
                >
                  {MODE_LABELS[m]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={copy}
              className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-600"
              aria-live="polite"
            >
              {copied ? "コピー済" : "コピー"}
            </button>
          </div>
        )}
      </header>
      <div className="min-h-40 flex-1 p-3">
        {result.status === "idle" && <p className="text-sm text-slate-400">未実行</p>}
        {result.status === "loading" && (
          <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300" role="status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" aria-hidden />
            認識中… {startedAt != null && <ElapsedTimer startedAt={startedAt} />}
          </div>
        )}
        {result.status === "error" && (
          <p role="alert" className="whitespace-pre-line break-words text-sm text-red-600">
            ⚠ {result.error}
          </p>
        )}
        {result.status === "success" && (
          <>
            {result.reasoning && (
              <details className="mb-3 rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800">
                <summary className="cursor-pointer font-medium text-slate-600 dark:text-slate-300">
                  推論過程を表示
                </summary>
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-slate-600 dark:text-slate-400">
                  {result.reasoning}
                </pre>
              </details>
            )}
            {result.text.trim() === "" ? (
              <p className="text-sm text-slate-400">文字が検出されませんでした</p>
            ) : mode === "raw" ? (
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-sm">{result.text}</pre>
            ) : mode === "blocks" ? (
              <>
                <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                  ブロック・段落の区切りからアプリが組み立てた参考表示です（ブロック間は空行、段落間は改行）。採点とAI審判には「Raw テキスト」（APIの返却値そのまま）を使います。
                </p>
                {result.structure && (
                  <p className="mb-2 rounded bg-slate-100 px-2 py-1 text-xs tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    Google Cloud Vision の認識構造：ブロック {result.structure.blocks}・段落 {result.structure.paragraphs}
                    （Raw の行数 {result.structure.lines}
                    {result.structure.pages > 1 ? `・ページ ${result.structure.pages}` : ""}）
                  </p>
                )}
                <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-sm">{result.blockText}</pre>
              </>
            ) : (
              <div className="markdown max-h-[60vh] overflow-auto text-sm">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{preserveLineBreaks(htmlTablesToMarkdown(result.text))}</ReactMarkdown>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
