/**
 * Markdown プレビュー用：OCR 出力に含まれる HTML の <table> を GFM の表に変換する。
 * （react-markdown は安全のため HTML を描画せず文字列として表示するので、表として読めるようにする）
 * Raw 表示・採点・AI審判には使わない（API の返却値をそのまま使う）。
 * HTML は描画しない。セルの中のタグは取り除き、文字だけを残す。
 */

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

function cellText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\|/g, "\\|");
}

function tableToMarkdown(tableHtml: string): string | null {
  const rows: { cells: string[]; header: boolean }[] = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/table>|<\/tbody>|<\/thead>|$)/gi;
  for (const m of tableHtml.matchAll(rowRe)) {
    const cells: string[] = [];
    let header = false;
    for (const c of m[1].matchAll(/<(td|th)\b[^>]*>([\s\S]*?)(?=<\/?(?:td|th|tr)\b|$)/gi)) {
      if (c[1].toLowerCase() === "th") header = true;
      cells.push(cellText(c[2]));
    }
    if (cells.length > 0) rows.push({ cells, header });
  }
  if (rows.length === 0) return null;
  const width = Math.max(...rows.map((r) => r.cells.length));
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  // 見出し行（<th>）があればそれを表頭に、無ければ空の表頭にする（データ行を見出し扱いにしない）
  const [first, ...rest] = rows;
  const head = first.header ? first.cells : [];
  const body = first.header ? rest : rows;
  return [line(head), `| ${Array(width).fill("---").join(" | ")} |`, ...body.map((r) => line(r.cells))].join("\n");
}

export function htmlTablesToMarkdown(text: string): string {
  if (!/<table\b/i.test(text)) return text;
  return text.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (t) => {
    const md = tableToMarkdown(t);
    // GFM の表として認識させるため前後に空行を入れる
    return md ? `\n\n${md}\n\n` : t;
  });
}
