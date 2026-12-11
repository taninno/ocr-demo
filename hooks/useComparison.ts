"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createBlindAssignment, unblindJudge, type BlindAssignment } from "@/lib/blind";
import { ClientError, requestJudge, requestOcr, type OcrRequest } from "@/lib/client";
import { NETWORK } from "@/lib/config";
import { countChars } from "@/lib/text";
import type { ApiKeys, EngineId, JudgeState, OcrResult } from "@/lib/types";

export const ENGINES: EngineId[] = ["sarashina", "vision"];

const idle = (engine: EngineId): OcrResult => ({ engine, status: "idle", text: "" });

export type RunOptions = {
  request: OcrRequest;
  keys: ApiKeys;
  mock: boolean;
  judgeEnabled: boolean;
  /**
   * 送信直前に呼ばれる。false を返すとその送信は行わない（クォータ超過など）。
   * 返す文字列はエラーメッセージとして表示する。
   */
  beforeSend?: (target: EngineId | "gemini") => true | string;
};

export function useComparison() {
  const [results, setResults] = useState<Record<EngineId, OcrResult>>({
    sarashina: idle("sarashina"),
    vision: idle("vision"),
  });
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [judge, setJudge] = useState<JudgeState>({ status: "idle" });
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const setResult = useCallback((engine: EngineId, r: OcrResult) => {
    setResults((prev) => ({ ...prev, [engine]: r }));
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResults({ sarashina: idle("sarashina"), vision: idle("vision") });
    setJudge({ status: "idle" });
    setStartedAt(null);
    setRunning(false);
  }, []);

  const run = useCallback(
    async (opts: RunOptions) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      setJudge(opts.judgeEnabled ? { status: "idle" } : { status: "disabled" });
      setStartedAt(Date.now());

      const runEngine = async (engine: EngineId): Promise<OcrResult> => {
        const missingKey = !opts.mock && !opts.keys[engine];
        if (missingKey) {
          const r: OcrResult = {
            engine,
            status: "error",
            text: "",
            error: "APIキーが入力されていません",
          };
          setResult(engine, r);
          return r;
        }
        if (!opts.mock && opts.beforeSend) {
          const ok = opts.beforeSend(engine);
          if (ok !== true) {
            const r: OcrResult = { engine, status: "error", text: "", error: ok };
            setResult(engine, r);
            return r;
          }
        }
        setResult(engine, { engine, status: "loading", text: "" });
        try {
          const res = await requestOcr(engine, opts.request, {
            mock: opts.mock,
            apiKey: opts.keys[engine],
            signal: controller.signal,
          });
          const r: OcrResult = {
            engine,
            status: "success",
            text: res.text,
            blockText: res.blockText,
            structure: res.structure,
            reasoning: res.reasoning,
            latencyMs: res.latencyMs,
            charCount: countChars(res.text),
          };
          if (!controller.signal.aborted) setResult(engine, r);
          return r;
        } catch (e) {
          const r: OcrResult = {
            engine,
            status: "error",
            text: "",
            error: e instanceof Error ? e.message : "不明なエラーが発生しました",
          };
          if (!controller.signal.aborted) setResult(engine, r);
          return r;
        }
      };

      // 2エンジンは別々の fetch で並列発行し、完了した方から state を更新する
      const settled = await Promise.all(ENGINES.map(runEngine));
      if (controller.signal.aborted) return;
      const byEngine = Object.fromEntries(settled.map((r) => [r.engine, r])) as Record<
        EngineId,
        OcrResult
      >;

      if (opts.judgeEnabled) {
        await runJudge(byEngine, opts, controller.signal, setJudge);
      }
      if (!controller.signal.aborted) setRunning(false);
    },
    [setResult],
  );

  return { results, judge, running, startedAt, run, reset };
}

async function runJudge(
  byEngine: Record<EngineId, OcrResult>,
  opts: RunOptions,
  signal: AbortSignal,
  setJudge: (s: JudgeState) => void,
): Promise<void> {
  const failed = ENGINES.filter((e) => byEngine[e].status !== "success");
  if (failed.length > 0) {
    setJudge({
      status: "skipped",
      reason: "OCRが失敗したエンジンがあるため、AI採点は行いませんでした",
    });
    return;
  }
  if (!opts.mock && !opts.keys.gemini) {
    setJudge({ status: "error", error: "Gemini APIキーが入力されていません" });
    return;
  }
  const assignment: BlindAssignment = createBlindAssignment();
  setJudge({ status: "loading" });

  for (let attempt = 0; attempt <= NETWORK.judgeRetry; attempt++) {
    if (!opts.mock && opts.beforeSend) {
      const ok = opts.beforeSend("gemini");
      if (ok !== true) {
        setJudge({ status: "error", error: ok });
        return;
      }
    }
    try {
      const res = await requestJudge(
        {
          ...opts.request,
          engineA: byEngine[assignment.A].text,
          engineB: byEngine[assignment.B].text,
        },
        { mock: opts.mock, apiKey: opts.keys.gemini, assignment, signal },
      );
      if (signal.aborted) return;
      setJudge({ status: "success", result: unblindJudge(res, assignment) });
      return;
    } catch (e) {
      if (signal.aborted) return;
      const retryable = e instanceof ClientError && e.kind === "parse";
      if (retryable && attempt < NETWORK.judgeRetry) continue;
      setJudge({
        status: "error",
        error: e instanceof Error ? e.message : "AI採点に失敗しました",
      });
      return;
    }
  }
}
