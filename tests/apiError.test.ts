import { describe, expect, it } from "vitest";
import { describeErrorBody, describeErrorObject, redact } from "@/lib/apiError";

describe("describeErrorBody", () => {
  it("Google形式：status と details[].reason と message", () => {
    const body = JSON.stringify({
      error: {
        code: 403,
        message: "API has not been used in project 123 before or it is disabled.",
        status: "PERMISSION_DENIED",
        details: [{ reason: "SERVICE_DISABLED" }, { "@type": "type.googleapis.com/google.rpc.Help" }],
      },
    });
    expect(describeErrorBody(body)).toBe(
      "PERMISSION_DENIED・SERVICE_DISABLED：API has not been used in project 123 before or it is disabled.",
    );
  });
  it("OpenAI互換形式：type と code", () => {
    expect(describeErrorBody(JSON.stringify({ error: { message: "m", type: "t", code: "c" } }))).toBe("t・c：m");
  });
  it("error が文字列の形式", () => {
    expect(describeErrorBody(JSON.stringify({ error: "Forbidden" }))).toBe("Forbidden");
  });
  it("JSONでない本文はタグを除いて先頭だけ", () => {
    expect(describeErrorBody("<html><body><p>Access   denied</p></body></html>")).toBe("Access denied");
    expect(describeErrorBody("あ".repeat(500))!.length).toBe(121);
  });
  it("空・情報なし", () => {
    expect(describeErrorBody("")).toBeUndefined();
    expect(describeErrorBody("{}")).toBeUndefined();
  });
  it("キーと長いBase64を伏せ、メッセージを200字に切る", () => {
    const body = JSON.stringify({ error: { message: `key SECRETKEY img ${"A".repeat(100)}` } });
    expect(describeErrorBody(body, ["SECRETKEY"])).toBe("key *** img …");
    expect(describeErrorObject({ message: "あ".repeat(300) })!.length).toBe(201);
  });
});

describe("redact", () => {
  it("空のシークレットは無視する", () => {
    expect(redact("abc", [""])).toBe("abc");
  });
});
