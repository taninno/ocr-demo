import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError, readApiKey, readJudgeBody, readOcrBody, timedFetch, toErrorResponse } from "@/lib/server/proxy";

afterEach(() => vi.unstubAllGlobals());

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const IMG = { imageBase64: "QUJD", mimeType: "image/jpeg", docType: "table" };

describe("readApiKey", () => {
  it("ヘッダのキーを返す", () => {
    expect(readApiKey(req({}, { "x-api-key": " k-1 " }))).toBe("k-1");
  });
  it("未入力・不正な形式は 400。キーの中身はメッセージに含めない", () => {
    expect(() => readApiKey(req({}))).toThrow("APIキーが入力されていません");
    const long = "x".repeat(600);
    try {
      readApiKey(req({}, { "x-api-key": long }));
      expect.unreachable();
    } catch (e) {
      expect((e as HttpError).status).toBe(400);
      expect((e as Error).message).not.toContain(long);
    }
  });
});

describe("リクエスト本文の検証", () => {
  it("正しい本文を受け付け、未知の文書タイプは auto にする", async () => {
    expect(await readOcrBody(req(IMG))).toEqual(IMG);
    expect((await readOcrBody(req({ ...IMG, docType: "x" }))).docType).toBe("auto");
  });

  it.each([
    ["JSONでない", "{", "リクエストの形式が正しくありません"],
    ["画像なし", { ...IMG, imageBase64: "" }, "画像データがありません"],
    ["Base64でない", { ...IMG, imageBase64: "<script>" }, "画像データの形式が正しくありません"],
    ["未対応の形式", { ...IMG, mimeType: "image/gif" }, "対応していない画像形式です"],
  ])("%s は日本語のエラー", async (_, body, message) => {
    await expect(readOcrBody(req(body))).rejects.toThrow(message);
  });

  it("大きすぎる画像は 413", async () => {
    await expect(readOcrBody(req({ ...IMG, imageBase64: "A".repeat(4_400_004) }))).rejects.toMatchObject({
      status: 413,
    });
  });

  it("採点はOCR結果が必要", async () => {
    await expect(readJudgeBody(req(IMG))).rejects.toThrow("採点対象のOCR結果がありません");
    await expect(readJudgeBody(req({ ...IMG, engineA: "a", engineB: "b" }))).resolves.toMatchObject({
      engineA: "a",
      engineB: "b",
    });
  });
});

describe("toErrorResponse / timedFetch", () => {
  it("想定外の例外の中身は返さない", async () => {
    const res = toErrorResponse(new Error("secret internal detail"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("サーバー内部でエラーが発生しました");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("接続できないときは URL（キーを含みうる）を返さない", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed: https://example.com/?key=SECRET");
    });
    const e = await timedFetch("https://example.com/?key=SECRET", {}, "Google Cloud Vision").catch((x) => x);
    expect(e).toBeInstanceOf(HttpError);
    expect(e.status).toBe(502);
    expect(e.message).toBe("Google Cloud Visionに接続できませんでした");
  });
});
