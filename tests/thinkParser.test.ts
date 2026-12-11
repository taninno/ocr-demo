import { describe, expect, it } from "vitest";
import { splitThinking, stripWrappingFence } from "@/lib/thinkParser";

describe("splitThinking", () => {
  it("<think> タグを分離する", () => {
    expect(splitThinking("<think>表だと判断</think>\n\n| a | b |")).toEqual({
      text: "| a | b |",
      reasoning: "表だと判断",
    });
  });
  it("reasoning_content フィールドを使う", () => {
    expect(splitThinking("本文です", "考え中")).toEqual({ text: "本文です", reasoning: "考え中" });
  });
  it("フィールドとタグの両方があれば両方を推論過程にまとめる", () => {
    expect(splitThinking("<think>B</think>本文", "A")).toEqual({ text: "本文", reasoning: "A\n\nB" });
  });
  it("開始タグが省略され終了タグだけある形式", () => {
    expect(splitThinking("まず読み順を確認。\n</think>\n吾輩は猫である。")).toEqual({
      text: "吾輩は猫である。",
      reasoning: "まず読み順を確認。",
    });
  });
  it("終了タグが無い（途中で切れた）場合は全体を推論過程にする", () => {
    expect(splitThinking("<think>考えている途中で")).toEqual({
      text: "",
      reasoning: "考えている途中で",
    });
  });
  it("<thinking> 表記にも対応", () => {
    expect(splitThinking("<thinking>x</thinking>y")).toEqual({ text: "y", reasoning: "x" });
  });
  it("複数の think ブロック", () => {
    expect(splitThinking("<think>1</think>前<think>2</think>後")).toEqual({
      text: "前後",
      reasoning: "1\n\n2",
    });
  });
  it("推論が無ければ reasoning を持たない", () => {
    expect(splitThinking("  本文のみ  ")).toEqual({ text: "本文のみ" });
    expect(splitThinking("本文", "  ")).toEqual({ text: "本文" });
  });
  it("全体を囲むコードフェンスを外す", () => {
    expect(splitThinking("<think>t</think>\n```markdown\n# 見出し\n本文\n```")).toEqual({
      text: "# 見出し\n本文",
      reasoning: "t",
    });
  });
});

describe("stripWrappingFence", () => {
  it("途中のコードブロックは外さない", () => {
    const s = "前\n```\ncode\n```";
    expect(stripWrappingFence(s)).toBe(s);
  });
});
