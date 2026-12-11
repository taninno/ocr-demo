/**
 * Sarashina API アダプタ。
 * 公式仕様: https://docs.sarashina.ai/api-reference/chat-completions
 *  - POST https://api.sarashina.ai/v1/chat/completions（OpenAI 互換の Chat Completions 形式）
 *  - 認証: Authorization: Bearer <API_KEY>
 *  - 画像: user メッセージの content 配列に image_url（base64 の data URL、PNG / JPEG、1枚まで）
 *  - 思考モデルの message.reasoning は「暗号化された思考データ（base64）」で、人が読める推論過程ではない
 *  - 日本国外からのアクセスは 403 になる（サーバーの実行リージョンに注意）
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
    max_completion_tokens: SARASHINA.maxCompletionTokens,
    stream: false,
  };
  if (SARASHINA.temperature != null) body.temperature = SARASHINA.temperature;
  if (SARASHINA.reasoningEffort != null) body.reasoning_effort = SARASHINA.reasoningEffort;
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

export const ENCRYPTED_REASONING_NOTE =
  "（Sarashina API は思考データを暗号化して返すため、推論過程の内容は表示できません）";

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
  // message.reasoning は暗号化された思考データなので表示に使わない。
  // 人が読める形式（reasoning_content や <think> タグ）で返った場合だけ推論過程として扱う。
  const readable = typeof message.reasoning_content === "string" ? message.reasoning_content : undefined;
  const split = splitThinking(content, readable);
  if (!split.text && choice.finish_reason === "length") {
    throw new SarashinaParseError(
      "出力が最大トークン数（max_completion_tokens）に達し、思考の途中で打ち切られました",
    );
  }
  if (!split.reasoning && typeof message.reasoning === "string" && message.reasoning) {
    return { ...split, reasoning: ENCRYPTED_REASONING_NOTE };
  }
  return split;
}
