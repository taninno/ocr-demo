import { describe, expect, it } from "vitest";
import { costLabel } from "@/lib/cost";

describe("costLabel", () => {
  it("Vision は円換算を表示", () => {
    const l = costLabel("vision", { jpyPerUsd: 155, sarashinaProvisionalJpy: null });
    expect(l.main).toBe("$0.0015 / 件（約 ¥0.23）");
    expect(l.sub).toBe("※無料枠内のため実請求 ¥0");
  });
  it("Sarashina は仮単価を併記", () => {
    expect(
      costLabel("sarashina", { jpyPerUsd: 155, sarashinaProvisionalJpy: null }).sub,
    ).toBeUndefined();
    expect(
      costLabel("sarashina", { jpyPerUsd: 155, sarashinaProvisionalJpy: 0.5 }).sub,
    ).toBe("仮単価 ¥0.5 / 件（試算）");
  });
});
