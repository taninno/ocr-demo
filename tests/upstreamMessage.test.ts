import { describe, expect, it } from "vitest";
import { upstreamMessage } from "@/lib/upstreamMessage";

describe("upstreamMessage", () => {
  it("ステータスごとに日本語のメッセージを返す", () => {
    expect(upstreamMessage("X", 401, "", [])).toBe("XのAPIキーが無効です（HTTP 401）");
    expect(upstreamMessage("X", 403, "", [])).toContain("アクセスが拒否されました");
    expect(upstreamMessage("X", 404, "", [])).toContain("見つかりません");
    expect(upstreamMessage("X", 413, "", [])).toContain("大きすぎます");
    expect(upstreamMessage("X", 429, "", [])).toContain("利用上限");
    expect(upstreamMessage("X", 503, "", [])).toBe("X側でエラーが発生しました（HTTP 503）");
    expect(upstreamMessage("X", 418, "", [])).toBe("Xでエラーが発生しました（HTTP 418）");
  });

  it("サービス固有の文言で置き換えられる", () => {
    expect(upstreamMessage("X", 403, "", [], { 403: "国外からは使えません" })).toBe(
      "国外からは使えません（HTTP 403）",
    );
  });

  it("詳細を付けるが、APIキーと長い英数字列（画像データなど）は伏せる", () => {
    const key = "AIzaSyTESTKEY1234567890";
    const body = JSON.stringify({
      error: {
        status: "PERMISSION_DENIED",
        message: `API key ${key} is invalid. data=${"A".repeat(200)}`,
        details: [{ reason: "API_KEY_INVALID" }],
      },
    });
    const m = upstreamMessage("Google Cloud Vision", 400, body, [key]);
    expect(m).toContain("詳細：");
    expect(m).toContain("PERMISSION_DENIED");
    expect(m).toContain("API_KEY_INVALID");
    expect(m).not.toContain(key);
    expect(m).not.toContain("A".repeat(200));
  });
});
