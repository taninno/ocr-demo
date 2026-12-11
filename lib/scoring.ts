import { AXES, COST, SCORING, VISION, type Axis } from "./config";
import type { AxisScores, BlindJudgeScore, EngineId } from "./types";

export type SpeedParams = { bestMs: number; worstMs: number };
export type CostParams = { zeroScoreUsd: number };

const DEFAULT_SPEED: SpeedParams = {
  bestMs: SCORING.speedBestMs,
  worstMs: SCORING.speedWorstMs,
};
const DEFAULT_COST: CostParams = { zeroScoreUsd: COST.zeroScoreUsdPerItem };

export function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/** latencyMs が bestMs 以下で100点、worstMs 以上で0点、間は線形補間 */
export function speedScore(
  latencyMs: number,
  params: SpeedParams = DEFAULT_SPEED,
): number {
  const { bestMs, worstMs } = params;
  if (latencyMs <= bestMs) return 100;
  if (latencyMs >= worstMs) return 0;
  return clampScore((100 * (worstMs - latencyMs)) / (worstMs - bestMs));
}

/** 1件あたりの単価（USD）が $0 で100点、zeroScoreUsd 以上で0点の線形 */
export function costScore(
  usdPerItem: number,
  params: CostParams = DEFAULT_COST,
): number {
  if (usdPerItem <= 0) return 100;
  return clampScore(100 * (1 - usdPerItem / params.zeroScoreUsd));
}

export function jpyToUsd(jpy: number, jpyPerUsd: number): number {
  if (jpyPerUsd <= 0) return 0;
  return jpy / jpyPerUsd;
}

export function usdToJpy(usd: number, jpyPerUsd: number): number {
  return usd * jpyPerUsd;
}

/** エンジンごとの理論単価（USD / 件） */
export function engineUnitPriceUsd(
  engine: EngineId,
  opts: { jpyPerUsd: number; sarashinaProvisionalJpy: number | null },
): number {
  if (engine === "vision") return VISION.unitPriceUsd;
  if (opts.sarashinaProvisionalJpy == null) return 0;
  return jpyToUsd(opts.sarashinaProvisionalJpy, opts.jpyPerUsd);
}

/**
 * 5軸の加重平均。null（未評価）の軸は分母から除外する。
 * 評価済みの軸の重みが全て0なら null を返す。
 */
export function overallScore(
  scores: AxisScores,
  weights: Record<Axis, number>,
): number | null {
  let sum = 0;
  let wsum = 0;
  for (const axis of AXES) {
    const s = scores[axis];
    const w = Math.max(0, weights[axis] ?? 0);
    if (s == null || w === 0) continue;
    sum += clampScore(s) * w;
    wsum += w;
  }
  if (wsum === 0) return null;
  return sum / wsum;
}

export function buildAxisScores(input: {
  latencyMs: number | undefined;
  unitPriceUsd: number;
  judge: BlindJudgeScore | null;
}): AxisScores {
  return {
    accuracy: input.judge ? clampScore(input.judge.accuracy) : null,
    layout: input.judge ? clampScore(input.judge.layout) : null,
    readingOrder: input.judge ? clampScore(input.judge.readingOrder) : null,
    speed: input.latencyMs == null ? null : speedScore(input.latencyMs),
    cost: costScore(input.unitPriceUsd),
  };
}

export type EngineScore = {
  axes: AxisScores;
  overall: number | null;
  unitPriceUsd: number;
};

const NOT_EVALUATED: AxisScores = {
  accuracy: null,
  layout: null,
  readingOrder: null,
  speed: null,
  cost: null,
};

/** 両エンジンの軸スコアと総合スコアを算出する。OCRが成功していないエンジンは全軸「未評価」 */
export function computeEngineScores(input: {
  succeeded: Record<EngineId, boolean>;
  latency: Record<EngineId, number | undefined>;
  judge: Record<EngineId, BlindJudgeScore> | null;
  weights: Record<Axis, number>;
  jpyPerUsd: number;
  sarashinaProvisionalJpy: number | null;
}): Record<EngineId, EngineScore> {
  const engines: EngineId[] = ["sarashina", "vision"];
  const out = {} as Record<EngineId, EngineScore>;
  for (const e of engines) {
    const unitPriceUsd = engineUnitPriceUsd(e, input);
    if (!input.succeeded[e]) {
      out[e] = { axes: NOT_EVALUATED, overall: null, unitPriceUsd };
      continue;
    }
    const axes = buildAxisScores({
      latencyMs: input.latency[e],
      unitPriceUsd,
      judge: input.judge ? input.judge[e] : null,
    });
    out[e] = { axes, overall: overallScore(axes, input.weights), unitPriceUsd };
  }
  return out;
}
