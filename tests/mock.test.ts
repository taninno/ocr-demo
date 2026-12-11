import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockJudge, mockOcr } from "@/lib/mock";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(10_000);
  return p;
}

describe("mockJudge", () => {
  it("割り当てに応じて A / B の採点と勝者を入れ替える", async () => {
    const a = await settle(mockJudge({ A: "sarashina", B: "vision" }, "table"));
    const b = await settle(mockJudge({ A: "vision", B: "sarashina" }, "table"));
    expect(a.winner).toBe("A");
    expect(b.winner).toBe("B");
    expect(a.engineA.comment).toBe(b.engineB.comment);
    expect(a.engineA.layout).toBeGreaterThan(a.engineB.layout);
  });

  it("中断できる", async () => {
    const c = new AbortController();
    const p = mockJudge({ A: "sarashina", B: "vision" }, "auto", c.signal).catch((e) => e);
    c.abort();
    expect((await p).name).toBe("AbortError");
  });
});

describe("mockOcr", () => {
  it("Google Cloud Vision の擬似データは Raw と構造の件数が一致する", async () => {
    const r = await settle(mockOcr("vision", "receipt"));
    expect(r.text.endsWith("\n")).toBe(true);
    expect(r.structure?.lines).toBe(r.text.split("\n").filter((l) => l.trim()).length);
    expect(r.structure?.blocks).toBe(r.blockText?.split(/\n{2,}/).length);
  });

  it("Sarashina の擬似データは推論過程つき", async () => {
    const r = await settle(mockOcr("sarashina", "vertical"));
    expect(r.reasoning).toContain("縦書き");
    expect(r.latencyMs).toBeGreaterThan(0);
  });
});
