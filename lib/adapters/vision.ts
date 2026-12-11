/**
 * Google Cloud Vision API アダプタ。
 * features は DOCUMENT_TEXT_DETECTION の1種類のみ（1画像＝1ユニット消費に固定）。
 */
import { describeErrorObject } from "../apiError";
import { VISION } from "../config";
import { buildVisionText, countVisionStructure, type FullTextAnnotation, type VisionStructure } from "../visionText";

export function buildVisionRequest(imageBase64: string, apiKey: string) {
  return {
    url: `${VISION.endpoint}?key=${encodeURIComponent(apiKey)}`,
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requests: [
          {
            image: { content: imageBase64 },
            features: [{ type: VISION.feature }],
            imageContext: { languageHints: VISION.languageHints },
          },
        ],
      }),
    } satisfies RequestInit,
  };
}

export class VisionResponseError extends Error {}

/**
 * text: fullTextAnnotation.text をそのまま（アプリ側で一切加工しない）。表示・採点・AI審判に使う。
 * blockText: ブロック／段落単位で組み立てた参考テキスト（見比べ用の表示のみ）。
 */
export function parseVisionResponse(json: unknown): {
  text: string;
  blockText: string;
  structure: VisionStructure;
} {
  const responses = (json as { responses?: unknown } | null)?.responses;
  if (!Array.isArray(responses) || responses.length === 0) {
    throw new VisionResponseError("応答の形式が想定と異なります");
  }
  const r = responses[0] as { error?: unknown; fullTextAnnotation?: FullTextAnnotation };
  if (r.error) {
    // 画像単位のエラー（HTTP 200 で返る）。status・details[].reason・message を表示する
    const detail = describeErrorObject(r.error);
    throw new VisionResponseError(`画像を処理できませんでした${detail ? `\n詳細：${detail}` : ""}`);
  }
  // 文字が無い画像では fullTextAnnotation 自体が省略される
  const fta = r.fullTextAnnotation;
  return {
    text: typeof fta?.text === "string" ? fta.text : "",
    blockText: buildVisionText(fta),
    structure: countVisionStructure(fta),
  };
}
