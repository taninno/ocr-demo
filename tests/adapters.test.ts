import { describe, expect, it } from "vitest";
import {
  ENCRYPTED_REASONING_NOTE,
  SarashinaParseError,
  buildSarashinaRequest,
  parseSarashinaResponse,
} from "@/lib/adapters/sarashina";
import { VisionResponseError, buildVisionRequest, parseVisionResponse } from "@/lib/adapters/vision";
import { GeminiResponseError, buildGeminiJudgeRequest, extractGeminiText } from "@/lib/adapters/gemini";
import { GEMINI, SARASHINA, VISION } from "@/lib/config";

const IMG = { imageBase64: "QUJD", mimeType: "image/jpeg", docType: "table" as const };

describe("Sarashina アダプタ", () => {
  it("公式仕様どおりのリクエストを組み立てる", () => {
    const { url, init } = buildSarashinaRequest(IMG, "sk-test");
    expect(url).toBe("https://api.sarashina.ai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe(SARASHINA.model);
    expect(body.max_completion_tokens).toBe(SARASHINA.maxCompletionTokens);
    expect(body.stream).toBe(false);
    expect(body).not.toHaveProperty("temperature");
    expect(body.messages[1].content[0].image_url.url).toBe("data:image/jpeg;base64,QUJD");
    // キーは本文に含めない
    expect(init.body).not.toContain("sk-test");
  });

  it("本文と <think> の推論過程を分ける", () => {
    const r = parseSarashinaResponse({
      choices: [{ message: { content: "<think>表を確認</think>\n| a | b |" } }],
    });
    expect(r.text).toBe("| a | b |");
    expect(r.reasoning).toBe("表を確認");
  });

  it("content がパーツ配列でも本文を取り出す", () => {
    const r = parseSarashinaResponse({
      choices: [{ message: { content: [{ type: "text", text: "前半" }, { type: "text", text: "後半" }] } }],
    });
    expect(r.text).toBe("前半後半");
  });

  it("reasoning_content は推論過程として扱う", () => {
    const r = parseSarashinaResponse({
      choices: [{ message: { content: "本文", reasoning_content: "考え中" } }],
    });
    expect(r).toEqual({ text: "本文", reasoning: "考え中" });
  });

  it("暗号化された reasoning は中身を出さず注記に置き換える", () => {
    const r = parseSarashinaResponse({
      choices: [{ message: { content: "本文", reasoning: "ZW5jcnlwdGVk" } }],
    });
    expect(r.reasoning).toBe(ENCRYPTED_REASONING_NOTE);
    expect(JSON.stringify(r)).not.toContain("ZW5jcnlwdGVk");
  });

  it("思考の途中で打ち切られたら日本語のエラー", () => {
    expect(() =>
      parseSarashinaResponse({ choices: [{ message: { content: "<think>途中" }, finish_reason: "length" }] }),
    ).toThrow(/最大トークン数/);
  });

  it("choices が無ければエラー", () => {
    expect(() => parseSarashinaResponse({})).toThrow(SarashinaParseError);
    expect(() => parseSarashinaResponse(null)).toThrow(SarashinaParseError);
  });
});

describe("Google Cloud Vision アダプタ", () => {
  it("DOCUMENT_TEXT_DETECTION の1件だけを送る。キーはURLエンコードする", () => {
    const { url, init } = buildVisionRequest("QUJD", "a+b/c");
    expect(url).toBe(`${VISION.endpoint}?key=a%2Bb%2Fc`);
    const body = JSON.parse(init.body as string);
    expect(body.requests).toHaveLength(1);
    expect(body.requests[0].features).toEqual([{ type: "DOCUMENT_TEXT_DETECTION" }]);
    expect(body.requests[0].imageContext.languageHints).toEqual(["ja"]);
  });

  it("fullTextAnnotation.text を加工せずに返す", () => {
    const text = "  現金出納帳\n\n科目 入金 \n";
    const r = parseVisionResponse({ responses: [{ fullTextAnnotation: { text, pages: [] } }] });
    expect(r.text).toBe(text);
  });

  it("文字が無い画像は空文字", () => {
    const r = parseVisionResponse({ responses: [{}] });
    expect(r.text).toBe("");
    expect(r.structure.blocks).toBe(0);
  });

  it("画像単位のエラーは詳細つきの日本語メッセージ", () => {
    expect(() =>
      parseVisionResponse({ responses: [{ error: { code: 3, message: "Bad image data." } }] }),
    ).toThrow(/画像を処理できませんでした[\s\S]*Bad image data/);
  });

  it("想定外の形式はエラー", () => {
    expect(() => parseVisionResponse({ responses: [] })).toThrow(VisionResponseError);
  });
});

describe("Gemini アダプタ", () => {
  it("JSON モードのリクエスト。キーはヘッダで送り、temperature は送らない", () => {
    const { url, init } = buildGeminiJudgeRequest({ ...IMG, engineA: "A出力", engineB: "B出力" }, "g-key");
    expect(url).toBe(`${GEMINI.baseUrl}/models/${GEMINI.model}:generateContent`);
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("g-key");
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toBeTruthy();
    expect(body.generationConfig).not.toHaveProperty("temperature");
    expect(init.body).not.toContain("g-key");
  });

  it("思考パートを除いて本文をつなげる", () => {
    const text = extractGeminiText({
      candidates: [{ content: { parts: [{ text: "考え", thought: true }, { text: '{"a":' }, { text: "1}" }] } }],
    });
    expect(text).toBe('{"a":1}');
  });

  it("入力のブロックは再試行しない", () => {
    try {
      extractGeminiText({ promptFeedback: { blockReason: "SAFETY" } });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(GeminiResponseError);
      expect((e as GeminiResponseError).retryable).toBe(false);
      expect((e as Error).message).toContain("ブロック");
    }
  });

  it("空の応答は再試行の対象、安全性による中断は対象外", () => {
    const empty = () => extractGeminiText({ candidates: [{ finishReason: "STOP", content: { parts: [] } }] });
    expect(empty).toThrow(GeminiResponseError);
    try {
      empty();
    } catch (e) {
      expect((e as GeminiResponseError).retryable).toBe(true);
    }
    try {
      extractGeminiText({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] });
    } catch (e) {
      expect((e as GeminiResponseError).retryable).toBe(false);
    }
  });
});
