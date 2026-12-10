/** 空白・改行を除いた文字数 */
export function countChars(text: string): number {
  return text.replace(/\s/gu, "").length;
}

/**
 * Markdownプレビューで OCR の改行を保持するため、単独の改行をハード改行（行末スペース2つ）にする。
 * 表の行・空行・コードブロック内・見出し行・リスト行の直前は変更しない。
 */
export function preserveLineBreaks(text: string): string {
  const lines = text.split("\n");
  let inCode = false;
  return lines
    .map((line, i) => {
      if (/^\s*```/.test(line)) {
        inCode = !inCode;
        return line;
      }
      const next = lines[i + 1];
      if (
        inCode ||
        next === undefined ||
        line.trim() === "" ||
        next.trim() === "" ||
        /^\s*\|/.test(line) ||
        /^\s*\|/.test(next) ||
        /^\s*#/.test(line) ||
        /  $/.test(line)
      ) {
        return line;
      }
      return `${line}  `;
    })
    .join("\n");
}
