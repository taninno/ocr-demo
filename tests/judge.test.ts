import { describe, expect, it } from "vitest";
import { createBlindAssignment, replaceBlindLabels, unblindJudge } from "@/lib/blind";
import { JudgeParseError, parseJudgeJson } from "@/lib/judgeParse";
import { judgePrompt, sarashinaSystemPrompt } from "@/lib/prompts";

const valid = {
  engineA: { accuracy: 90, layout: 80, readingOrder: 70, comment: "A講評" },
  engineB: { accuracy: 60, layout: 50, readingOrder: 40, comment: "B講評" },
  winner: "A",
};

describe("parseJudgeJson", () => {
  it("正しいJSONを読む", () => {
    expect(parseJudgeJson(JSON.stringify(valid))).toEqual(valid);
  });
  it("コードフェンス付きでも読む", () => {
    expect(parseJudgeJson("```json\n" + JSON.stringify(valid) + "\n```").winner).toBe("A");
  });
  it("点数を0〜100の整数に丸める", () => {
    const r = parseJudgeJson(
      JSON.stringify({ ...valid, engineA: { ...valid.engineA, accuracy: 120.4, layout: "-3" } }),
    );
    expect(r.engineA.accuracy).toBe(100);
    expect(r.engineA.layout).toBe(0);
  });
  it("draw を受け付ける", () => {
    expect(parseJudgeJson(JSON.stringify({ ...valid, winner: "DRAW" })).winner).toBe("draw");
  });
  it("不正な形式は JudgeParseError", () => {
    expect(() => parseJudgeJson("{not json")).toThrow(JudgeParseError);
    expect(() => parseJudgeJson(JSON.stringify({ ...valid, winner: "C" }))).toThrow(JudgeParseError);
    expect(() => parseJudgeJson(JSON.stringify({ ...valid, engineB: null }))).toThrow(JudgeParseError);
    expect(() =>
      parseJudgeJson(JSON.stringify({ ...valid, engineA: { ...valid.engineA, accuracy: "高い" } })),
    ).toThrow(JudgeParseError);
  });
});

describe("ブラインド割当", () => {
  it("割当をもとに元のエンジン名へ戻す", () => {
    const a = createBlindAssignment(() => 0.9); // A=vision, B=sarashina
    expect(a).toEqual({ A: "vision", B: "sarashina" });
    const r = unblindJudge(parseJudgeJson(JSON.stringify(valid)), a);
    expect(r.scores.vision.comment).toBe("A講評");
    expect(r.scores.sarashina.comment).toBe("B講評");
    expect(r.winner).toBe("vision");
    expect(r.assignment).toEqual({ A: "vision", B: "sarashina" });
    expect(r.blindWinner).toBe("A");
  });
  it("引き分けはそのまま", () => {
    const r = unblindJudge(parseJudgeJson(JSON.stringify({ ...valid, winner: "draw" })), createBlindAssignment(() => 0.1));
    expect(r.winner).toBe("draw");
  });
});

describe("プロンプト", () => {
  it("審判プロンプトにエンジン名が含まれない", () => {
    const p = judgePrompt("auto", "出力1", "出力2");
    expect(p).not.toMatch(/sarashina|vision|google/i);
    expect(p).toContain("出力1");
  });
  it("文書タイプ別の指示が入る", () => {
    expect(sarashinaSystemPrompt("vertical")).toContain("右端の列から左へ");
    expect(judgePrompt("receipt", "", "")).toContain("品名と金額の対応を最重視");
  });
});

describe("replaceBlindLabels（講評の伏せ字を実名に戻す）", () => {
  const a = { A: "vision", B: "sarashina" } as const;
  it("エンジンA / Engine B / engineA などを置き換える", () => {
    expect(replaceBlindLabels("エンジンAは正確だが、エンジンBより表が崩れる", a)).toBe(
      "Google Cloud Visionは正確だが、Sarashinaより表が崩れる",
    );
    expect(replaceBlindLabels("Engine B is better than engineA. エンジン Aも良い", a)).toBe(
      "Sarashina is better than Google Cloud Vision. Google Cloud Visionも良い",
    );
  });
  it("無関係な英字（ABC、Engine Alpha など）は置き換えない", () => {
    expect(replaceBlindLabels("ABC社の請求書。Engine Alpha", a)).toBe("ABC社の請求書。Engine Alpha");
  });
  it("unblindJudge は講評中のラベルも置き換える", () => {
    const r = unblindJudge(
      {
        engineA: { accuracy: 1, layout: 1, readingOrder: 1, comment: "エンジンAの方が正確" },
        engineB: { accuracy: 1, layout: 1, readingOrder: 1, comment: "エンジンBは表を再現" },
        winner: "draw",
      },
      a,
    );
    expect(r.scores.vision.comment).toBe("Google Cloud Visionの方が正確");
    expect(r.scores.sarashina.comment).toBe("Sarashinaは表を再現");
  });
});
