import { describe, expect, it } from "vitest";
import {
  buildAxisScores,
  computeEngineScores,
  costScore,
  engineUnitPriceUsd,
  overallScore,
  speedScore,
} from "@/lib/scoring";
import { DEFAULT_WEIGHTS } from "@/lib/config";

describe("speedScore", () => {
  it("2秒以下は100点", () => {
    expect(speedScore(0)).toBe(100);
    expect(speedScore(2000)).toBe(100);
  });
  it("30秒以上は0点", () => {
    expect(speedScore(30000)).toBe(0);
    expect(speedScore(99999)).toBe(0);
  });
  it("間は線形補間", () => {
    expect(speedScore(16000)).toBeCloseTo(50);
  });
});

describe("costScore", () => {
  it("$0 で100点", () => expect(costScore(0)).toBe(100));
  it("$0.005 以上で0点", () => {
    expect(costScore(0.005)).toBe(0);
    expect(costScore(0.01)).toBe(0);
  });
  it("Vision $0.0015 は70点", () => expect(costScore(0.0015)).toBeCloseTo(70));
});

describe("engineUnitPriceUsd", () => {
  it("Sarashina は仮単価未入力で0", () => {
    expect(
      engineUnitPriceUsd("sarashina", { jpyPerUsd: 155, sarashinaProvisionalJpy: null }),
    ).toBe(0);
  });
  it("Sarashina の仮単価は為替で換算", () => {
    expect(
      engineUnitPriceUsd("sarashina", { jpyPerUsd: 100, sarashinaProvisionalJpy: 0.25 }),
    ).toBeCloseTo(0.0025);
  });
  it("Vision は固定単価", () => {
    expect(
      engineUnitPriceUsd("vision", { jpyPerUsd: 155, sarashinaProvisionalJpy: 1 }),
    ).toBe(0.0015);
  });
});

describe("overallScore", () => {
  it("均等重みの平均", () => {
    expect(
      overallScore(
        { accuracy: 80, layout: 60, readingOrder: 40, speed: 100, cost: 70 },
        DEFAULT_WEIGHTS,
      ),
    ).toBeCloseTo(70);
  });
  it("未評価軸は除外", () => {
    expect(
      overallScore(
        { accuracy: null, layout: null, readingOrder: null, speed: 100, cost: 70 },
        DEFAULT_WEIGHTS,
      ),
    ).toBeCloseTo(85);
  });
  it("重みを反映", () => {
    expect(
      overallScore(
        { accuracy: 100, layout: 0, readingOrder: 0, speed: 0, cost: 0 },
        { accuracy: 4, layout: 0, readingOrder: 0, speed: 1, cost: 0 },
      ),
    ).toBeCloseTo(80);
  });
  it("有効な重みが無ければ null", () => {
    expect(
      overallScore(
        { accuracy: null, layout: null, readingOrder: null, speed: null, cost: null },
        DEFAULT_WEIGHTS,
      ),
    ).toBeNull();
  });
});

describe("buildAxisScores", () => {
  it("judge が無ければ精度系3軸は null", () => {
    const s = buildAxisScores({ latencyMs: 2000, unitPriceUsd: 0, judge: null });
    expect(s.accuracy).toBeNull();
    expect(s.speed).toBe(100);
    expect(s.cost).toBe(100);
  });
  it("judge の値は0〜100に丸める", () => {
    const s = buildAxisScores({
      latencyMs: undefined,
      unitPriceUsd: 0,
      judge: { accuracy: 120, layout: -5, readingOrder: 50, comment: "" },
    });
    expect(s).toMatchObject({ accuracy: 100, layout: 0, readingOrder: 50, speed: null });
  });
});

describe("computeEngineScores", () => {
  const base = {
    latency: { sarashina: 4000, vision: 1200 },
    judge: null,
    weights: DEFAULT_WEIGHTS,
    jpyPerUsd: 155,
    sarashinaProvisionalJpy: null,
  };
  it("失敗したエンジンは全軸未評価・総合なし", () => {
    const s = computeEngineScores({ ...base, succeeded: { sarashina: false, vision: true } });
    expect(Object.values(s.sarashina.axes).every((v) => v === null)).toBe(true);
    expect(s.sarashina.overall).toBeNull();
    expect(s.vision.axes.cost).toBeCloseTo(70);
    expect(s.vision.overall).toBeCloseTo(85);
  });
});
