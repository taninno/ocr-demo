import type { BlindJudgeResponse, BlindJudgeScore, Winner } from "./types";

export class JudgeParseError extends Error {}

function toScore(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) throw new JudgeParseError("点数が数値ではありません");
  return Math.min(100, Math.max(0, Math.round(n)));
}

function toEngine(v: unknown): BlindJudgeScore {
  if (!v || typeof v !== "object") throw new JudgeParseError("エンジンの採点がありません");
  const o = v as Record<string, unknown>;
  return {
    accuracy: toScore(o.accuracy),
    layout: toScore(o.layout),
    readingOrder: toScore(o.readingOrder),
    comment: typeof o.comment === "string" ? o.comment.trim() : "",
  };
}

/**
 * Gemini の JSON テキストを検証して BlindJudgeResponse にする。
 * 形式が不正なら JudgeParseError を投げる（呼び出し側で1回だけ再試行する）。
 */
export function parseJudgeJson(text: string): BlindJudgeResponse {
  let raw = text.trim();
  // 念のためコードフェンスを外す
  const fence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i.exec(raw);
  if (fence) raw = fence[1];
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw new JudgeParseError("JSONとして解釈できません");
  }
  if (!obj || typeof obj !== "object") throw new JudgeParseError("JSONがオブジェクトではありません");
  const o = obj as Record<string, unknown>;
  const w = typeof o.winner === "string" ? o.winner.trim() : "";
  const winner: Winner | null =
    w === "A" || w === "B" ? w : w.toLowerCase() === "draw" || w === "引き分け" ? "draw" : null;
  if (!winner) throw new JudgeParseError("勝者の値が不正です");
  return { engineA: toEngine(o.engineA), engineB: toEngine(o.engineB), winner };
}
