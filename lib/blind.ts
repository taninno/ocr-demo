import type {
  BlindJudgeResponse,
  BlindLabel,
  EngineId,
  JudgeResult,
} from "./types";

export type BlindAssignment = Record<BlindLabel, EngineId>;

/** ランダムに Engine A / B を割り当てる。rand は [0,1) を返す関数 */
export function createBlindAssignment(rand: () => number = Math.random): BlindAssignment {
  return rand() < 0.5
    ? { A: "sarashina", B: "vision" }
    : { A: "vision", B: "sarashina" };
}

/** ブラインド採点結果を元のエンジン名に戻す */
export function unblindJudge(
  res: BlindJudgeResponse,
  assignment: BlindAssignment,
): JudgeResult {
  const scores = {
    [assignment.A]: res.engineA,
    [assignment.B]: res.engineB,
  } as JudgeResult["scores"];
  const winner = res.winner === "draw" ? "draw" : assignment[res.winner];
  return { scores, winner };
}
