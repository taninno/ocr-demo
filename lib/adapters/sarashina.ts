/**
 * Sarashina API アダプタ。
 *
 * TODO(要確認): 公式ドキュメント（docs.sarashina.ai）で次を確認すること。
 *   - OpenAI 互換の chat/completions 形式であること
 *   - 画像を image_url の data URI（Base64）で渡せること
 *   - 推論過程が reasoning_content / reasoning フィールドで返るか、<think> タグで返るか
 * 現在は二次情報に基づく仮の実装。形式が異なる場合はこのファイルだけを差し替える。
 */
import { SARASHINA } from "../config";
import { SARASHINA_USER_PROMPT, sarashinaSystemPrompt } from "../prompts";
import { splitThinking } from "../thinkParser";
import type { DocType } from "../types";

export type SarashinaInput = { imageBase64: string; mimeType: string; docType: DocType };

export function buildSarashinaRequest(input: SarashinaInput, apiKey: string) {
  const body: Record<string, unknown> = {
    model: SARASHINA.model,
    messages: [
      { role: "system", content: sarashinaSystemPrompt(input.docType) },
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: `data:${input.mimeType};base64,${input.imageBase64}` },
          },
          { type: "text", text: SARASHINA_USER_PROMPT },
        ],
      },
    ],
    max_tokens: SARASHINA.maxTokens,
    stream: false,
  };
  if (SARASHINA.temperature != null) body.temperature = SARASHINA.temperature;
  return {
    url: `${SARASHINA.baseUrl}${SARASHINA.chatPath}`,
    init: {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [SARASHINA.authHeader]: `${SARASHINA.authScheme} ${apiKey}`,
      },
      body: JSON.stringify(body),
    } satisfies RequestInit,
  };
}

export class SarashinaParseError extends Error {}

/** message.content が文字列でもパーツ配列でも本文を取り出す */
function contentToString(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : ""))
      .join("");
  }
  return "";
}

export function parseSarashinaResponse(json: unknown): { text: string; reasoning?: string } {
  if (!json || typeof json !== "object") throw new SarashinaParseError("応答の形式が想定と異なります");
  const choices = (json as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new SarashinaParseError("応答に結果（choices）が含まれていません");
  }
  const choice = choices[0] as { message?: Record<string, unknown>; finish_reason?: unknown };
  const message = choice.message ?? {};
  const content = contentToString(message.content);
  const reasoningField =
    typeof message.reasoning_content === "string"
      ? message.reasoning_content
      : typeof message.reasoning === "string"
        ? message.reasoning
        : undefined;
  const split = splitThinking(content, reasoningField);
  if (!split.text && choice.finish_reason === "length") {
    throw new SarashinaParseError("出力が最大トークン数に達し、推論の途中で打ち切られました");
  }
  return split;
}
