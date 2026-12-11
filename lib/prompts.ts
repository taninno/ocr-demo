import type { DocType } from "./types";

// ---------------------------------------------------------------------------
// Sarashina（OCR）
// ---------------------------------------------------------------------------

const SARASHINA_BASE = `あなたは日本語文書の文字起こし（OCR）専用アシスタントです。画像内の文字を忠実に書き起こしてください。
厳守事項：
- 画像に書かれている文字だけを出力する。推測で文字を補ったり、要約・翻訳・説明を加えたりしない。
- 判読できない文字は「〓」で示す。
- 表はMarkdownの表にする。結合セルは内容を該当する各セルに入れるか、空欄にする。
- 縦書きは自然な読み順（右の列から左の列へ、各列は上から下へ）で横書きに直して出力する。
- 見出しは「#」、箇条書きは「-」を使ってよい。それ以外の装飾はしない。
- 出力は書き起こしたテキストのみとし、前置きや後書きを付けない。`;

const SARASHINA_BY_TYPE: Record<DocType, string> = {
  auto: "文書の種類（表組み・レシート・縦書き・手書きなど）を自分で判断し、その種類に適した形で書き起こしてください。",
  table:
    "この画像は表組み・帳票です。罫線から行と列の構造を正確に読み取り、Markdownの表として再現してください。表の外にある標題・注記・日付も漏らさず書き起こしてください。",
  receipt:
    "この画像はレシート・領収書です。店名・日時・品名・数量・金額・小計・税・合計を漏らさず書き起こし、品目は「品名 | 数量 | 金額」のMarkdownの表にして、品名と金額の対応が崩れないようにしてください。金額の数字は特に正確に。",
  vertical:
    "この画像は縦書き文書です。右端の列から左へ順に読み、各列は上から下へ読んでください。段組みがある場合は上段から下段の順に読み、ルビ（ふりがな）は省略してください。割注・傍注は本文の該当位置に（注：…）として入れてください。",
  handwriting:
    "この画像は手書きメモです。崩し字やかすれた文字も丁寧に判読してください。ただし判読できない文字は推測せず「〓」にしてください。箇条書きや改行の位置は原文に合わせてください。",
};

export function sarashinaSystemPrompt(docType: DocType): string {
  return `${SARASHINA_BASE}\n\n${SARASHINA_BY_TYPE[docType]}`;
}

export const SARASHINA_USER_PROMPT = "この画像の文字をすべて書き起こしてください。";

// ---------------------------------------------------------------------------
// AI審判（Gemini）
// ---------------------------------------------------------------------------

const JUDGE_FOCUS: Record<DocType, string> = {
  auto: "文書の種類を画像から判断し、その種類で重要な観点を重視してください。横書きの一般文書であれば、「縦書き・読み順」軸は段落・段組みの読み順の正確性で評価してください。",
  table:
    "表組み・帳票です。「レイアウト・表組み再現度」を最も重視し、行・列の対応、セルの値の欠落・ずれを厳しく見てください。縦書きが無ければ「縦書き・読み順」軸は表の読み順（行→列）の正確性で評価してください。",
  receipt:
    "レシート・領収書です。「レイアウト・表組み再現度」では品名と金額の対応を最重視し、「文字認識精度」では金額・数量の数字の誤りを特に厳しく減点してください。「縦書き・読み順」軸は上から下への項目順の正確性で評価してください。",
  vertical:
    "縦書き文書です。「縦書き・読み順」を最も重視し、右の列から左へ、各列を上から下へ読めているか、段組み・注釈の位置が正しいかを厳しく見てください。",
  handwriting:
    "手書きメモです。「文字認識精度」を最も重視し、崩し字・かすれ文字の判読の正確さと、推測による文字の補完（ハルシネーション）を厳しく見てください。「縦書き・読み順」軸は行・箇条書きの順序で評価してください。",
};

export function judgePrompt(docType: DocType, engineA: string, engineB: string): string {
  return `あなたは日本語OCRの品質を評価する厳格な審査員です。添付画像（補正済みの文書画像）を正解として、2つのOCRエンジン（Engine A / Engine B）の出力を比較評価してください。エンジンの正体は伏せられています。出力の長さや書式の好みではなく、画像との一致度だけで評価してください。

## 採点ルール（各軸 0〜100 点の減点方式。完全に正しければ100点から始め、誤りごとに減点）
1. accuracy（文字認識精度）：誤字・脱字・余計な文字・ハルシネーション（画像に無い文字の補完）、手書き・かすれ文字の判読。
2. layout（レイアウト・表組み再現度）：表構造・段組みの維持、行と列の対応、レシートの品名と金額の対応。Markdownの表でなくても、構造が読み取れれば評価してよい。
3. readingOrder（縦書き・読み順の正確性）：縦書き・複数列・注釈を正しい順序で読めているか。

## この文書での重視点
${JUDGE_FOCUS[docType]}

## 出力
- 各エンジンの3軸の点数（整数）
- 各エンジンの講評（日本語で100〜150字。具体的な誤りの例を挙げる）
- 勝者：総合的に優れている方を "A" または "B"、差がほぼ無ければ "draw"

=== Engine A の出力 ===
${engineA || "（出力なし）"}
=== Engine A ここまで ===

=== Engine B の出力 ===
${engineB || "（出力なし）"}
=== Engine B ここまで ===`;
}

/** Gemini の responseSchema（OpenAPI 3.0 のサブセット） */
const ENGINE_SCORE_SCHEMA = {
  type: "OBJECT",
  properties: {
    accuracy: { type: "INTEGER", description: "文字認識精度 0-100" },
    layout: { type: "INTEGER", description: "レイアウト・表組み再現度 0-100" },
    readingOrder: { type: "INTEGER", description: "縦書き・読み順の正確性 0-100" },
    comment: { type: "STRING", description: "講評（100〜150字）" },
  },
  required: ["accuracy", "layout", "readingOrder", "comment"],
  propertyOrdering: ["accuracy", "layout", "readingOrder", "comment"],
} as const;

export const JUDGE_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    engineA: ENGINE_SCORE_SCHEMA,
    engineB: ENGINE_SCORE_SCHEMA,
    winner: { type: "STRING", enum: ["A", "B", "draw"] },
  },
  required: ["engineA", "engineB", "winner"],
  propertyOrdering: ["engineA", "engineB", "winner"],
} as const;
