/**
 * 外部APIのエラーレスポンスから、画面に表示する詳細を取り出す。
 *
 * 対応する形式：
 *  - Google API（Vision / Gemini）: { error: { code, message, status, details: [{ reason, ... }] } }
 *  - OpenAI 互換（Sarashina 想定）: { error: { message, type, code } }
 *  - JSON 以外（ゲートウェイの HTML や平文）: タグを除いた先頭部分
 *
 * APIキーと Base64 らしき長い文字列は必ず伏せる。
 */

const MAX_MESSAGE = 200;
const MAX_TEXT_BODY = 120;

/** キーと長い Base64 らしき文字列を伏せる */
export function redact(s: string, secrets: string[] = []): string {
  let out = s;
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("***");
  }
  return out.replace(/[A-Za-z0-9+/=_-]{80,}/g, "…");
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function str(v: unknown): string | undefined {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return undefined;
}

/** エラーオブジェクト（error の中身）から「ステータス・理由：メッセージ」を組み立てる */
export function describeErrorObject(obj: unknown, secrets: string[] = []): string | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  let o = obj as Record<string, unknown>;
  if (o.error && typeof o.error === "object" && !Array.isArray(o.error)) {
    o = o.error as Record<string, unknown>;
  } else if (typeof o.error === "string" && !o.message) {
    o = { ...o, message: o.error };
  }

  const labels: string[] = [];
  // Google: error.status（例 PERMISSION_DENIED）
  const status = str(o.status);
  if (status) labels.push(status);
  // OpenAI 互換: error.type / error.code（数値の HTTP コードは重複するので除く）
  const type = str(o.type);
  if (type && type !== status) labels.push(type);
  if (typeof o.code === "string" && o.code.trim() && o.code !== status && o.code !== type) {
    labels.push(o.code.trim());
  }
  // Google: error.details[].reason（例 API_KEY_SERVICE_BLOCKED, SERVICE_DISABLED）
  if (Array.isArray(o.details)) {
    for (const d of o.details) {
      const reason = d && typeof d === "object" ? str((d as Record<string, unknown>).reason) : undefined;
      if (reason && !labels.includes(reason)) labels.push(reason);
    }
  }

  const message = str(o.message) ?? str(o.detail);
  if (labels.length === 0 && !message) return undefined;
  const head = labels.join("・");
  const body = message ? truncate(message, MAX_MESSAGE) : "";
  return redact(head && body ? `${head}：${body}` : head || body, secrets);
}

/** レスポンス本文（JSON でなくてもよい）から詳細を取り出す */
export function describeErrorBody(bodyText: string, secrets: string[] = []): string | undefined {
  const trimmed = bodyText.trim();
  if (!trimmed) return undefined;
  try {
    const j = JSON.parse(trimmed) as unknown;
    return describeErrorObject(Array.isArray(j) ? j[0] : j, secrets);
  } catch {
    // HTML や平文：タグを除き、空白を詰めて先頭だけを返す
    const text = trimmed
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      // <title> と <h1> が同じ文言のゲートウェイページ（例: "403 Forbidden 403 Forbidden"）を1回にまとめる
      .replace(/^(.+?)(?: \1)+(?= |$)/, "$1");
    return text ? redact(truncate(text, MAX_TEXT_BODY), secrets) : undefined;
  }
}
