import { describe, expect, it } from "vitest";
import { countChars, preserveLineBreaks } from "@/lib/text";

describe("countChars", () => {
  it("空白・改行を除く", () => {
    expect(countChars("あい う\nえ　お\t")).toBe(5);
  });
});

describe("preserveLineBreaks", () => {
  it("単独の改行をハード改行にする", () => {
    expect(preserveLineBreaks("a\nb\nc")).toBe("a  \nb  \nc");
  });
  it("表・空行・見出しは変更しない", () => {
    const md = "# 見出し\n本文\n\n| a | b |\n| - | - |\n| 1 | 2 |\n後";
    expect(preserveLineBreaks(md)).toBe(md);
  });
  it("コードブロック内は変更しない", () => {
    const md = "```\nx\ny\n```";
    expect(preserveLineBreaks(md)).toBe(md);
  });
});
