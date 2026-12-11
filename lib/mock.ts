/**
 * モックモード用の擬似OCR・擬似AI採点。APIキー無しで全フローを確認するためのもの。
 */
import { MOCK } from "./config";
import type { BlindJudgeResponse, DocType, EngineId } from "./types";

type MockOcrPayload = {
  text: string;
  blockText?: string;
  structure?: { pages: number; blocks: number; paragraphs: number; lines: number };
  reasoning?: string;
  latencyMs: number;
};

const SARASHINA_TEXT: Record<"table" | "receipt" | "vertical" | "handwriting", string> = {
  vertical: `吾輩は猫である。名前はまだ無い。
どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。
吾輩はここで始めて人間というものを見た。

（注）本文は縦書き三段組の原稿を右列から左列へ読み下したもの。`,
  table: `## 令和八年度 第3四半期 営業実績表

| 支店 | 十月 | 十一月 | 十二月 | 合計 |
| --- | ---: | ---: | ---: | ---: |
| 札幌 | 1,240 | 1,315 | 1,502 | 4,057 |
| 仙台 | 980 | 1,020 | 1,188 | 3,188 |
| 名古屋 | 1,610 | 1,577 | 1,820 | 5,007 |
| 福岡 | 1,105 | 1,230 | 1,344 | 3,679 |

※単位：千円　※十二月は速報値`,
  receipt: `## 領収書

株式会社サンプル商店　渋谷店
2026年12月10日(木) 12:34

| 品名 | 数量 | 金額 |
| --- | ---: | ---: |
| おにぎり 鮭 | 2 | ¥300 |
| 緑茶 500ml | 1 | ¥150 |
| からあげ弁当 | 1 | ¥598 |

小計 ¥1,048
消費税(8%) ¥83
**合計 ¥1,131**
お預り ¥2,000
お釣り ¥869`,
  handwriting: `買い物メモ
・牛乳 1本
・たまご（10個入り）
・食パン 6枚切り
・洗剤（詰め替え）

※金曜までに郵便局で書留を出す`,
};

const VISION_TEXT: Record<keyof typeof SARASHINA_TEXT, string> = {
  vertical: `吾輩は猫で
ある。名前は
まだ無い。
どこで生れた
かとんと見当
がつかぬ。
何でも薄暗い
じめじめした所で
ニャーニャー泣いていた事
だけは記憶している。
吾輩はここで始めて人間
というものを見た。
(注)`,
  table: `令和八年度 第3四半期 営業実績表
支店
十月
十一月
十二月
合計
札幌 1,240 1,315 1,502 4,057
仙台 980 1,020 1,188 3,188
名古屋 1,610 1,577 1,820 5,007
福岡 1,105 1,230 1,344 3,679
※単位:千円 ※十二月は速報値`,
  receipt: `領収書
株式会社サンプル商店 渋谷店
2026年12月10日(木) 12:34
おにぎり 鮭
2
¥300
緑茶 500ml
1
¥150
からあげ弁当
1
¥598
小計
¥1,048
消費税(8%)
¥83
合計
¥1,131
お預り
¥2,000
お釣り
¥869`,
  handwriting: `買い物メモ
・牛乳 1本
・たまこ(10個入り)
・食パソ 6枚切り
・洗剤(詰め替え)
※金曜までに郵使局で書留を出す`,
};

function resolveKind(docType: DocType): keyof typeof SARASHINA_TEXT {
  return docType === "auto" ? "table" : docType;
}

function randBetween([min, max]: readonly [number, number]): number {
  return Math.round(min + Math.random() * (max - min));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export async function mockOcr(
  engine: EngineId,
  docType: DocType,
  signal?: AbortSignal,
): Promise<MockOcrPayload> {
  const kind = resolveKind(docType);
  const delay = randBetween(engine === "sarashina" ? MOCK.sarashinaDelayMs : MOCK.visionDelayMs);
  await sleep(delay, signal);
  // 擬似的なサーバー計測値（クライアント往復より少し短い）
  const latencyMs = Math.max(100, delay - randBetween([50, 200]));
  if (engine === "sarashina") {
    // Thinking モデルの出力を模して <think> を含めた生出力にする
    const reasoning = `画像は「${kind === "vertical" ? "縦書き" : kind === "table" ? "表組み" : kind === "receipt" ? "レシート" : "手書きメモ"}」の文書と判断。\n右上から読み順を確認し、表の罫線から列数を推定。かすれた文字は推測で補わず、判読できた範囲のみ出力する。`;
    return { text: SARASHINA_TEXT[kind], reasoning, latencyMs };
  }
  // 実APIと同じく、Raw は行ごとの改行、ブロック単位（参考）は空行区切りの組み立て
  const blockText = VISION_TEXT[kind];
  const text = blockText.replace(/\n{2,}/g, "\n") + "\n";
  const blocks = blockText.split(/\n{2,}/);
  const structure = {
    pages: 1,
    blocks: blocks.length,
    paragraphs: blocks.reduce((n, b) => n + b.split("\n").length, 0),
    lines: text.split("\n").filter((l) => l.trim() !== "").length,
  };
  return { text, blockText, structure, latencyMs };
}

/** モックの採点。Sarashina がレイアウトで優位、Vision が速度で優位、という想定 */
export async function mockJudge(
  assignment: { A: EngineId; B: EngineId },
  docType: DocType,
  signal?: AbortSignal,
): Promise<BlindJudgeResponse> {
  await sleep(randBetween(MOCK.judgeDelayMs), signal);
  const kind = resolveKind(docType);
  const jitter = () => randBetween([-3, 3]);
  const sarashina = {
    accuracy: 90 + jitter(),
    layout: 92 + jitter(),
    readingOrder: kind === "vertical" ? 88 + jitter() : 90 + jitter(),
    comment:
      "表をMarkdownで正しく再構成し、列と金額の対応も保たれている。縦書きの読み順も自然で、ハルシネーションは見られない。ただし注釈の位置づけがやや曖昧で、原文の改行位置は一部省略されている。",
  };
  const vision = {
    accuracy: 84 + jitter(),
    layout: 55 + jitter(),
    readingOrder: kind === "vertical" ? 48 + jitter() : 70 + jitter(),
    comment:
      "文字単位の認識はおおむね正確だが、表の行と列が分解され品名と金額の対応が崩れている。縦書きでは行ごとの細切れになり読み順の再構成が必要。手書きでは「ご」「ン」などの誤認が見られる。",
  };
  const byEngine = { sarashina, vision };
  const engineA = byEngine[assignment.A];
  const engineB = byEngine[assignment.B];
  const winner = assignment.A === "sarashina" ? "A" : "B";
  return { engineA, engineB, winner };
}
