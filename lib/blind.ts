import {
  ENGINE_LABELS,
  type BlindJudgeResponse,
  type BlindLabel,
  type EngineId,
  type JudgeResult,
} from "./types";

export type BlindAssignment = Record<BlindLabel, EngineId>;

/** ランダムに Engine A / B を割り当てる。rand は [0,1) を返す関数 */
export function createBlindAssignment(rand: () => number = Math.random): BlindAssignment {
  return rand() < 0.5
    ? { A: "sarashina", B: "vision" }
    : { A: "vision", B: "sarashina" };
}

/**
 * 講評中の「エンジンA」「Engine B」「engineA」などの伏せ字を実際のエンジン名に置き換える。
 * 採点はブラインドのまま行い、表示の段階でだけ置き換える。
 */
export function replaceBlindLabels(text: string, assignment: BlindAssignment): string {
  return text.replace(
    /(?:エンジン|[Ee]ngine)[\s　]?([AB])(?![A-Za-z0-9])/g,
    (_, label: BlindLabel) => ENGINE_LABELS[assignment[label]],
  );
}

/** ブラインド採点結果を元のエンジン名に戻す */
export function unblindJudge(
  res: BlindJudgeResponse,
  assignment: BlindAssignment,
): JudgeResult {
  const reveal = (s: BlindJudgeResponse["engineA"]) => ({
    ...s,
    comment: replaceBlindLabels(s.comment, assignment),
  });
  const scores = {
    [assignment.A]: reveal(res.engineA),
    [assignment.B]: reveal(res.engineB),
  } as JudgeResult["scores"];
  const winner = res.winner === "draw" ? "draw" : assignment[res.winner];
  return { scores, winner, assignment: { ...assignment }, blindWinner: res.winner };
}
