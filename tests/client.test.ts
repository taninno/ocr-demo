import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientError, requestJudge, requestOcr } from "@/lib/client";
import { NETWORK } from "@/lib/config";

const REQ = { imageBase64: "QUJD", mimeType: "image/jpeg", docType: "auto" as const };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("requestOcr（サーバー経由）", () => {
  it("キーは x-api-key ヘッダで送り、本文には含めない", async () => {
    const fetch = stubFetch(async () => Response.json({ text: "OK", latencyMs: 10 }));
    const r = await requestOcr("vision", REQ, { mock: false, apiKey: "secret-key" });
    expect(r.text).toBe("OK");
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("/api/ocr/vision");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("secret-key");
    expect(init.body).not.toContain("secret-key");
  });

  it("サーバーのエラーメッセージをそのまま表示用に使う", async () => {
    stubFetch(async () => Response.json({ error: "キーが無効です" }, { status: 502 }));
    await expect(requestOcr("vision", REQ, { mock: false, apiKey: "k" })).rejects.toMatchObject({
      message: "キーが無効です",
      kind: "http",
    });
  });

  it("JSON でない応答は parse エラー", async () => {
    stubFetch(async () => new Response("<html>", { status: 504 }));
    await expect(requestOcr("vision", REQ, { mock: false, apiKey: "k" })).rejects.toMatchObject({
      kind: "parse",
      message: expect.stringContaining("HTTP 504"),
    });
  });

  it("通信失敗は日本語のネットワークエラー", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    const e = await requestOcr("vision", REQ, { mock: false, apiKey: "k" }).catch((x) => x);
    expect(e).toBeInstanceOf(ClientError);
    expect(e.kind).toBe("network");
    expect(e.message).toContain("通信に失敗しました");
  });

  it("タイムアウトすると秒数つきのエラー", async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
        ),
    );
    const p = requestOcr("vision", REQ, { mock: false, apiKey: "k" }).catch((x) => x);
    await vi.advanceTimersByTimeAsync(NETWORK.clientTimeoutMs + 1);
    const e = await p;
    expect(e.kind).toBe("timeout");
    expect(e.message).toBe(`タイムアウトしました（${Math.round(NETWORK.clientTimeoutMs / 1000)}秒）`);
  });

  it("利用者の中断は aborted", async () => {
    stubFetch(
      (_url, init) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
        ),
    );
    const c = new AbortController();
    const p = requestOcr("vision", REQ, { mock: false, apiKey: "k", signal: c.signal }).catch((x) => x);
    c.abort();
    expect((await p).kind).toBe("aborted");
  });
});

describe("requestJudge", () => {
  it("PARSE_ERROR は再試行対象の parse エラーになる", async () => {
    stubFetch(async () => Response.json({ error: "形式が不正", code: "PARSE_ERROR" }, { status: 502 }));
    await expect(
      requestJudge(
        { ...REQ, engineA: "a", engineB: "b" },
        { mock: false, apiKey: "k", assignment: { A: "vision", B: "sarashina" } },
      ),
    ).rejects.toMatchObject({ kind: "parse" });
  });

  it("モックモードでは通信しない", async () => {
    vi.useFakeTimers();
    const fetch = stubFetch(async () => Response.json({}));
    const p = requestJudge(
      { ...REQ, engineA: "a", engineB: "b" },
      { mock: true, apiKey: "", assignment: { A: "sarashina", B: "vision" } },
    );
    await vi.advanceTimersByTimeAsync(10_000);
    const r = await p;
    expect(fetch).not.toHaveBeenCalled();
    expect(r.winner).toBe("A");
  });
});
