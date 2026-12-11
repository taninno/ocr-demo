import { describe, expect, it } from "vitest";
import { htmlTablesToMarkdown } from "@/lib/htmlTable";

describe("htmlTablesToMarkdown", () => {
  it("見出しの無い表は空の表頭にして、全行をデータ行にする", () => {
    const src =
      "領収書\n<table> <tr> <td>日替わり定食</td> <td>2点</td> <td>¥1,900</td> </tr> <tr> <td>小鉢（ひじき）</td> <td>1点</td> <td>¥220</td> </tr> </table>\n合計";
    expect(htmlTablesToMarkdown(src)).toBe(
      "領収書\n\n\n|  |  |  |\n| --- | --- | --- |\n| 日替わり定食 | 2点 | ¥1,900 |\n| 小鉢（ひじき） | 1点 | ¥220 |\n\n\n合計",
    );
  });

  it("<th> の行は表頭にし、列数の違いは空セルで埋める", () => {
    const md = htmlTablesToMarkdown(
      "<table><thead><tr><th>日</th><th>科目</th><th>金額</th></tr></thead><tbody><tr><td>18</td><td>通信費</td></tr></tbody></table>",
    );
    expect(md).toContain("| 日 | 科目 | 金額 |\n| --- | --- | --- |\n| 18 | 通信費 |  |");
  });

  it("セル内のタグ・実体参照・縦棒を処理し、HTML を残さない", () => {
    const md = htmlTablesToMarkdown('<table><tr><td><b>A&amp;B</b><br>x|y</td><td onclick="x()">1</td></tr></table>');
    expect(md).toContain("| A&B x\\|y | 1 |");
    expect(md).not.toMatch(/<[a-z]/i);
  });

  it("閉じタグの省略にも対応し、表が無ければそのまま返す", () => {
    expect(htmlTablesToMarkdown("<table><tr><td>a<td>b<tr><td>c<td>d</table>")).toContain("| a | b |\n| c | d |");
    expect(htmlTablesToMarkdown("| a | b |\n| - | - |")).toBe("| a | b |\n| - | - |");
  });
});
