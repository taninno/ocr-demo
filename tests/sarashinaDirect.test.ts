import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientError } from "@/lib/clientError";
import { SARASHINA } from "@/lib/config";
import { callSarashinaDirect } from "@/lib/sarashinaDirect";

const KEY = "sk-sarashina-TESTKEY-1234567890";
const IMAGE = "QUJD"; // "ABC"
const input = { imageBase64: IMAGE, mimeType: "image/jpeg", docType: "table" as const };

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

const call = () => callSarashinaDirect(input, KEY, new AbortController().signal);

async function errorOf(p: Promise<unknown>): Promise<ClientError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ClientError) return e;
    throw e;
  }
  throw new Error("エラーになりませんでした");
}

beforeEach(() => {
  vi.spyOn(console, "log");
  vi.spyOn(console, "error");
});
afterEach(() => {
  // キー・画像・結果をログに出さないこと
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Sarashina（ブラウザから直接呼び出し）", () => {
  it("公式エンドポイントへ Bearer 認証と直接接続用ヘッダ付きで送り、<think> を分離する", async () => {
    const fetchMock = mockFetch(200, {
      choices: [{ message: { content: "<think>表と判断</think>| a |" }, finish_reason: "stop" }],
    });
    const r = await call();
    expect(r).toMatchObject({ text: "| a |", reasoning: "表と判断" });
    expect(typeof r.latencyMs).toBe("number");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.sarashina.ai/v1/chat/completions");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(headers["sarashina-dangerous-direct-browser-access"]).toBe("true");
    expect(init?.credentials).toBe("omit");
    const sent = JSON.parse(String(init?.body));
    expect(sent.model).toBe(SARASHINA.model);
    expect(sent.messages[0].content).toContain("表組み");
    expect(sent.messages[1].content[0].image_url.url).toBe(`data:image/jpeg;base64,${IMAGE}`);
    expect(sent.max_completion_tokens).toBe(SARASHINA.maxCompletionTokens);
    expect(sent).not.toHaveProperty("max_tokens");
  });

  it("暗号化された message.reasoning は表示せず、その旨を返す", async () => {
    mockFetch(200, {
      choices: [{ message: { content: "本文", reasoning: "ZW5jcnlwdGVkLXRoaW5raW5n" }, finish_reason: "stop" }],
    });
    const r = await call();
    expect(r.text).toBe("本文");
    expect(r.reasoning).toContain("暗号化");
    expect(r.reasoning).not.toContain("ZW5jcnlwdGVk");
  });

  it("reasoning_content フィールドにも対応", async () => {
    mockFetch(200, { choices: [{ message: { content: "本文", reasoning_content: "推論" } }] });
    expect(await call()).toMatchObject({ text: "本文", reasoning: "推論" });
  });

  it("推論の途中で打ち切られたらエラー", async () => {
    mockFetch(200, { choices: [{ message: { content: "<think>長い推論" }, finish_reason: "length" }] });
    expect((await errorOf(call())).message).toContain("最大トークン数");
  });

  it("403 は日本国外・不審な接続元の拒否を案内し、詳細を1回だけ表示する", async () => {
    mockFetch(403, "<html><head><title>403 Forbidden</title></head><body><center><h1>403 Forbidden</h1></center></body></html>");
    const e = await errorOf(call());
    expect(e.kind).toBe("http");
    expect(e.message).toContain("日本国外");
    expect(e.message).toContain("VPN");
    expect(e.message).toMatch(/詳細：403 Forbidden$/);
  });

  it("エラー本文にキーや画像データが含まれていても伏せる", async () => {
    const longB64 = "QUJD".repeat(40);
    mockFetch(400, { message: `bad key ${KEY} image ${longB64}` });
    const e = await errorOf(call());
    expect(e.message).toContain("詳細：");
    expect(e.message).not.toContain(KEY);
    expect(e.message).not.toContain(longB64);
  });

  it("429 はレート制限として表示する", async () => {
    mockFetch(429, { message: "Too Many Requests" });
    expect((await errorOf(call())).message).toContain("レート制限");
  });

  it("接続できない（CORS拒否を含む）場合は例外の中身を出さない", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError(`Failed to fetch with key ${KEY}`);
      }),
    );
    const e = await errorOf(call());
    expect(e.kind).toBe("network");
    expect(e.message).toContain("直接接続");
    expect(e.message).not.toContain(KEY);
  });
});
