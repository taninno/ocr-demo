"use client";

import { costLabel } from "@/lib/cost";
import type { EngineScore } from "@/lib/scoring";
import {
  ENGINE_LABELS,
  type EngineId,
  type JudgeState,
  type OcrResult,
  type Settings,
} from "@/lib/types";
import { ENGINE_COLORS } from "./ScoreRadar";

export function SummaryCards({
  results,
  scores,
  judge,
  settings,
}: {
  results: Record<EngineId, OcrResult>;
  scores: Record<EngineId, EngineScore>;
  judge: JudgeState;
  settings: Settings;
}) {
  const winner = judge.status === "success" ? judge.result.winner : null;
  return (
    <div className="space-y-2">
      <div className="grid gap-3 md:grid-cols-2">
        {(["sarashina", "vision"] as EngineId[]).map((e) => {
          const r = results[e];
          const s = scores[e];
          const cost = costLabel(e, settings);
          const comment =
            judge.status === "success" ? judge.result.scores[e].comment : null;
          return (
            <article
              key={e}
              className="rounded-xl border-2 bg-white p-4 dark:bg-slate-900"
              style={{ borderColor: ENGINE_COLORS[e] }}
              aria-label={`${ENGINE_LABELS[e]}のサマリー`}
            >
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-bold" style={{ color: ENGINE_COLORS[e] }}>
                  {ENGINE_LABELS[e]}
                </h3>
                {winner === e && (
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                    🏆 AI判定：勝者
                  </span>
                )}
                {winner === "draw" && (
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                    AI判定：引き分け
                  </span>
                )}
              </header>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <dt className="text-xs text-slate-500">総合スコア</dt>
                  <dd className="text-2xl font-bold tabular-nums">
                    {r.status === "success" && s.overall != null
                      ? Math.round(s.overall)
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">応答時間※</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {r.latencyMs != null
                      ? `${(r.latencyMs / 1000).toFixed(2)}秒`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">文字数</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {r.charCount != null
                      ? r.charCount.toLocaleString("ja-JP")
                      : "—"}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800">
                <p className="font-medium" title={cost.tooltip}>
                  コスト：{cost.main}
                  {cost.tooltip && (
                    <span
                      className="ml-1 cursor-help text-slate-400"
                      aria-label={cost.tooltip}
                    >
                      ⓘ
                    </span>
                  )}
                </p>
                {cost.sub && <p className="text-slate-500">{cost.sub}</p>}
              </div>
              {r.status === "error" && (
                <p
                  role="alert"
                  className="mt-3 whitespace-pre-line break-words text-sm text-red-600"
                >
                  {r.error}
                </p>
              )}
              {comment && (
                <div className="mt-3">
                  <p className="text-xs font-semibold text-slate-500">AI講評</p>
                  <p className="text-sm leading-relaxed">{comment}</p>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {winner && (
        <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
          ※「AI判定」はAI審判（Gemini）が2つの出力を見比べた総合判断です。総合スコア（5軸の重み付き平均）の大小とは一致しないことがあります。
        </p>
      )}
    </div>
  );
}
