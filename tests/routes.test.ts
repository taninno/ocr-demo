import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as judgePOST } from "@/app/api/judge/route";
import { POST as sarashinaPOST } from "@/app/api/ocr/sarashina/route";
import { POST as visionPOST } from "@/app/api/ocr/vision/route";
import { NETWORK, SARASHINA, VISION } from "@/lib/config";
import { upstreamDetail } from "@/lib/server/proxy";

const KEY = "AIzaSyTESTKEY-1234567890";
const IMAGE = "QUJD"; // "ABC"

function req(path: string, body: unknown, key: string | null = KEY): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key != null) headers["x-api-key"] = key;
  return new Request(`http://localhost${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

const ocrBody = { imageBase64: IMAGE, mimeType: "image/jpeg", docType: "table" };

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => {
  vi.spyOn(console, "log");
  vi.spyOn(console, "error");
});
afterEach(() => {
  // サーバー側でログを一切出さないこと
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("POST /api/ocr/vision", () => {
  it("DOCUMENT_TEXT_DETECTION の1種類だけを ja ヒント付きで送り、latencyMs を返す", async () => {
    const fetchMock = mockFetch(200, {
      responses: [{ fullTextAnnotation: { text: "合計 ¥300\n" } }],
    });
    const res = await visionPOST(req("/api/ocr/vision", ocrBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.text).toBe("合計 ¥300");
    expect(typeof json.latencyMs).toBe("number");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${VISION.endpoint}?key=${encodeURIComponent(KEY)}`);
    const sent = JSON.parse(String(init?.body));
    expect(sent.requests[0].features).toEqual([{ type: "DOCUMENT_TEXT_DETECTION" }]);
    expect(sent.requests[0].imageContext.languageHints).toEqual(["ja"]);
    expect(sent.requests[0].image.content).toBe(IMAGE);
  });

  it("上流エラーのメッセージからキーを伏せる", async () => {
    mockFetch(400, { error: { message: `API key not valid: ${KEY}` } });
    const res = await visionPOST(req("/api/ocr/vision", ocrBody));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("HTTP 400");
    expect(json.error).not.toContain(KEY);
    expect(json.error).toContain("***");
  });

  it("画像単位のエラーを返す", async () => {
    mockFetch(200, { responses: [{ error: { message: "Bad image data." } }] });
    const res = await visionPOST(req("/api/ocr/vision", ocrBody));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("Bad image data.");
  });

  it("キーが無ければ外部APIを呼ばない", async () => {
    const fetchMock = mockFetch(200, {});
    const res = await visionPOST(req("/api/ocr/vision", ocrBody, null));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("不正な画像データは外部APIを呼ばずに弾く", async () => {
    const fetchMock = mockFetch(200, {});
    const res = await visionPOST(req("/api/ocr/vision", { ...ocrBody, imageBase64: "<script>" }));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("上流が応答しなければ 504 で打ち切る", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
          }),
      ),
    );
    const p = visionPOST(req("/api/ocr/vision", ocrBody));
    await vi.advanceTimersByTimeAsync(NETWORK.upstreamTimeoutMs + 10);
    const res = await p;
    expect(res.status).toBe(504);
  });

  it("接続エラーの中身（URL＝キーを含む）を返さない", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        throw new TypeError(`fetch failed: ${url}`);
      }),
    );
    const res = await visionPOST(req("/api/ocr/vision", ocrBody));
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain(KEY);
  });
});

describe("POST /api/ocr/sarashina", () => {
  it("OpenAI互換形式で送り、<think> を分離して返す", async () => {
    const fetchMock = mockFetch(200, {
      choices: [{ message: { content: "<think>表と判断</think>| a |" }, finish_reason: "stop" }],
    });
    const res = await sarashinaPOST(req("/api/ocr/sarashina", ocrBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ text: "| a |", reasoning: "表と判断" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${SARASHINA.baseUrl}${SARASHINA.chatPath}`);
    expect((init?.headers as Record<string, string>)[SARASHINA.authHeader]).toBe(`Bearer ${KEY}`);
    const sent = JSON.parse(String(init?.body));
    expect(sent.model).toBe(SARASHINA.model);
    expect(sent.messages[0].content).toContain("表組み");
    expect(sent.messages[1].content[0].image_url.url).toBe(`data:image/jpeg;base64,${IMAGE}`);
  });

  it("reasoning_content フィールドにも対応", async () => {
    mockFetch(200, { choices: [{ message: { content: "本文", reasoning_content: "推論" } }] });
    const json = await (await sarashinaPOST(req("/api/ocr/sarashina", ocrBody))).json();
    expect(json).toMatchObject({ text: "本文", reasoning: "推論" });
  });

  it("推論の途中で打ち切られたらエラー", async () => {
    mockFetch(200, { choices: [{ message: { content: "<think>長い推論" }, finish_reason: "length" }] });
    const res = await sarashinaPOST(req("/api/ocr/sarashina", ocrBody));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("最大トークン数");
  });

  it("429 はそのまま 429 で返す", async () => {
    mockFetch(429, { error: { message: "rate limited" } });
    const res = await sarashinaPOST(req("/api/ocr/sarashina", ocrBody));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toContain("レート制限");
  });
});

describe("POST /api/judge", () => {
  const judgeBody = { ...ocrBody, engineA: "出力A", engineB: "出力B" };
  const judged = {
    engineA: { accuracy: 90, layout: 80, readingOrder: 70, comment: "A" },
    engineB: { accuracy: 50, layout: 40, readingOrder: 30, comment: "B" },
    winner: "A",
  };

  it("responseSchema 付きで送り、思考パートを除いて読む", async () => {
    const fetchMock = mockFetch(200, {
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: "考え中", thought: true }, { text: JSON.stringify(judged) }] },
        },
      ],
    });
    const res = await judgePOST(req("/api/judge", judgeBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject(judged);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(":generateContent");
    expect(String(url)).not.toContain(KEY);
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const sent = JSON.parse(String(init?.body));
    expect(sent.generationConfig.responseMimeType).toBe("application/json");
    expect(sent.generationConfig.responseSchema.required).toEqual(["engineA", "engineB", "winner"]);
    // ブラインド：エンジン名を送らない
    expect(String(init?.body)).not.toMatch(/sarashina|cloud vision/i);
  });

  it("JSON が壊れていれば PARSE_ERROR（再試行対象）", async () => {
    mockFetch(200, { candidates: [{ content: { parts: [{ text: "{broken" }] } }] });
    const res = await judgePOST(req("/api/judge", judgeBody));
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe("PARSE_ERROR");
  });

  it("安全性ブロックは再試行対象にしない", async () => {
    mockFetch(200, { promptFeedback: { blockReason: "SAFETY" } });
    const res = await judgePOST(req("/api/judge", judgeBody));
    expect((await res.json()).code).toBeUndefined();
  });
});

describe("upstreamDetail", () => {
  it("長い Base64 らしき文字列を伏せ、200字に切る", () => {
    const msg = upstreamDetail(JSON.stringify({ message: "不正な画像: " + "A".repeat(100) }), "k");
    expect(msg).toBe("不正な画像: …");
    expect(upstreamDetail(JSON.stringify({ message: "あ".repeat(300) }), "k")!.length).toBe(201);
    expect(upstreamDetail("not json", "k")).toBeUndefined();
  });
});
