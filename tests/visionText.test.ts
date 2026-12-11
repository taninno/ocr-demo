import { describe, expect, it } from "vitest";
import { buildVisionText, countVisionStructure, type FullTextAnnotation, type VisionSymbol } from "@/lib/visionText";

/** 文字列から symbols を作る。"|" の位置に指定の break を付ける */
function word(text: string, lastBreak?: string): { symbols: VisionSymbol[] } {
  const chars = [...text];
  return {
    symbols: chars.map((c, i) => ({
      text: c,
      ...(i === chars.length - 1 && lastBreak
        ? { property: { detectedBreak: { type: lastBreak as never } } }
        : {}),
    })),
  };
}

describe("buildVisionText", () => {
  it("段落内の改行とブロック間の空行を復元する", () => {
    const fta: FullTextAnnotation = {
      text: "領収書\nおにぎり ¥300\n合計 ¥300\n",
      pages: [
        {
          blocks: [
            { paragraphs: [{ words: [word("領収書", "LINE_BREAK")] }] },
            {
              paragraphs: [
                { words: [word("おにぎり", "SPACE"), word("¥300", "EOL_SURE_SPACE")] },
                { words: [word("合計", "SPACE"), word("¥300", "LINE_BREAK")] },
              ],
            },
          ],
        },
      ],
    };
    expect(buildVisionText(fta)).toBe("領収書\n\nおにぎり ¥300\n合計 ¥300");
  });
  it("空白を残す", () => {
    const fta: FullTextAnnotation = {
      pages: [{ blocks: [{ paragraphs: [{ words: [word("Total", "SPACE"), word("100", "LINE_BREAK")] }] }] }],
    };
    expect(buildVisionText(fta)).toBe("Total 100");
  });
  it("ハイフン改行", () => {
    const fta: FullTextAnnotation = {
      pages: [{ blocks: [{ paragraphs: [{ words: [word("inter", "HYPHEN"), word("national")] }] }] }],
    };
    expect(buildVisionText(fta)).toBe("inter-\nnational");
  });
  it("構造が無ければ text を使う", () => {
    expect(buildVisionText({ text: " 本文\n二行目 \n" })).toBe("本文\n二行目");
  });
  it("空・未定義", () => {
    expect(buildVisionText(undefined)).toBe("");
    expect(buildVisionText({ pages: [] })).toBe("");
  });
});

describe("countVisionStructure", () => {
  it("文字のあるブロック・段落だけを数え、Raw の空行は行数に含めない", () => {
    const s = (t: string) => ({ text: t });
    expect(
      countVisionStructure({
        text: "a\n\nb\nc\n",
        pages: [
          {
            blocks: [
              { paragraphs: [{ words: [{ symbols: [s("a")] }] }] },
              { paragraphs: [{ words: [{ symbols: [s("b")] }] }, { words: [{ symbols: [s("c")] }] }] },
              { paragraphs: [{ words: [] }] },
            ],
          },
        ],
      }),
    ).toEqual({ pages: 1, blocks: 2, paragraphs: 3, lines: 3 });
    expect(countVisionStructure(undefined)).toEqual({ pages: 0, blocks: 0, paragraphs: 0, lines: 0 });
  });
});
