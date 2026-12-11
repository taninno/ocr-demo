/**
 * Gemini API（AI審判）アダプタ。responseSchema による JSON モードで構造化出力を受け取る。
 */
import { GEMINI } from "../config";
import { JUDGE_RESPONSE_SCHEMA, judgePrompt } from "../prompts";
import type { DocType } from "../types";

export type GeminiJudgeInput = {
  imageBase64: string;
  mimeType: string;
  docType: DocType;
  engineA: string;
  engineB: string;
};

export function buildGeminiJudgeRequest(input: GeminiJudgeInput, apiKey: string) {
  return {
    url: `${GEMINI.baseUrl}/models/${encodeURIComponent(GEMINI.model)}:generateContent`,
    init: {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { inline_data: { mime_type: input.mimeType, data: input.imageBase64 } },
              { text: judgePrompt(input.docType, input.engineA, input.engineB) },
            ],
          },
        ],
        generationConfig: {
          temperature: GEMINI.temperature,
          responseMimeType: "application/json",
          responseSchema: JUDGE_RESPONSE_SCHEMA,
        },
      }),
    } satisfies RequestInit,
  };
}

export class GeminiResponseError extends Error {
  constructor(
    message: string,
    /** true なら JSON の形式不正（再試行の対象） */
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** 候補の本文（思考パートを除く）を取り出す */
export function extractGeminiText(json: unknown): string {
  const o = (json ?? {}) as {
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  if (o.promptFeedback?.blockReason) {
    throw new GeminiResponseError(`入力がブロックされました（${o.promptFeedback.blockReason}）`, false);
  }
  const cand = o.candidates?.[0];
  if (!cand) throw new GeminiResponseError("採点結果が返りませんでした", true);
  const text = (cand.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  if (!text) {
    const reason = cand.finishReason;
    if (reason && reason !== "STOP" && reason !== "MAX_TOKENS") {
      throw new GeminiResponseError(`採点が中断されました（${reason}）`, false);
    }
    throw new GeminiResponseError("採点結果が空でした", true);
  }
  return text;
}
