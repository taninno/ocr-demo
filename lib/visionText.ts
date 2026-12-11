/**
 * Google Cloud Vision の fullTextAnnotation から「参考表示用」のテキストを組み立てる。
 * 比較の公平性のため、採点・AI審判には fullTextAnnotation.text をそのまま使い、これは使わない。
 *
 * fullTextAnnotation.text は行単位の改行しか持たず、段落・ブロックの境界が失われる。
 * ここでは pages → blocks → paragraphs → words → symbols をたどり、
 * symbol の detectedBreak で空白・改行を復元し、ブロック間は空行で区切る。
 */

type BreakType =
  | "UNKNOWN"
  | "SPACE"
  | "SURE_SPACE"
  | "EOL_SURE_SPACE"
  | "HYPHEN"
  | "LINE_BREAK";

export type VisionSymbol = {
  text?: string;
  property?: { detectedBreak?: { type?: BreakType; isPrefix?: boolean } };
};
export type VisionWord = { symbols?: VisionSymbol[] };
export type VisionParagraph = { words?: VisionWord[] };
export type VisionBlock = { blockType?: string; paragraphs?: VisionParagraph[] };
export type VisionPage = { blocks?: VisionBlock[] };
export type FullTextAnnotation = { text?: string; pages?: VisionPage[] };

function breakToString(type: BreakType | undefined): string {
  switch (type) {
    case "SPACE":
    case "SURE_SPACE":
      // レシートの品名と金額の間などの空白はレイアウト情報なので残す
      return " ";
    case "EOL_SURE_SPACE":
    case "LINE_BREAK":
      return "\n";
    case "HYPHEN":
      return "-\n";
    default:
      return "";
  }
}

function paragraphText(p: VisionParagraph): string {
  const symbols: VisionSymbol[] = [];
  for (const w of p.words ?? []) symbols.push(...(w.symbols ?? []));
  let out = "";
  for (const s of symbols) {
    out += s.text ?? "";
    out += breakToString(s.property?.detectedBreak?.type);
  }
  return out.replace(/[ \t]+\n/g, "\n").trim();
}

/** 構造（ブロック＝空行、段落＝改行）を保ったテキスト。構造が無い場合は text を返す */
export type VisionStructure = { pages: number; blocks: number; paragraphs: number; lines: number };

/**
 * Vision が返した構造の件数（文字のあるブロック・段落のみ数える）。
 * lines は fullTextAnnotation.text の行数（空行を除く）。
 */
export function countVisionStructure(fta: FullTextAnnotation | undefined | null): VisionStructure {
  let blocks = 0;
  let paragraphs = 0;
  const pages = fta?.pages ?? [];
  for (const page of pages) {
    for (const block of page.blocks ?? []) {
      const n = (block.paragraphs ?? []).map(paragraphText).filter(Boolean).length;
      if (n > 0) {
        blocks += 1;
        paragraphs += n;
      }
    }
  }
  const lines = (fta?.text ?? "").split("\n").filter((l) => l.trim() !== "").length;
  return { pages: pages.length, blocks, paragraphs, lines };
}

export function buildVisionText(fta: FullTextAnnotation | undefined | null): string {
  if (!fta) return "";
  const pages = fta.pages ?? [];
  const blocks: string[] = [];
  for (const page of pages) {
    for (const block of page.blocks ?? []) {
      const paras = (block.paragraphs ?? []).map(paragraphText).filter(Boolean);
      if (paras.length > 0) blocks.push(paras.join("\n"));
    }
  }
  if (blocks.length === 0) return (fta.text ?? "").trim();
  return blocks.join("\n\n");
}
