/**
 * Route Handler 共通の処理。
 * 方針：キー・画像・結果を一切ログ出力・保存しない。エラーメッセージにキーや画像データを含めない。
 */
import { NETWORK } from "../config";
import type { DocType } from "../types";

export const DOC_TYPES: DocType[] = ["auto", "table", "receipt", "vertical", "handwriting"];
const MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Vercel のリクエスト上限（4.5MB）を超えない範囲の Base64 長 */
const MAX_BASE64_LENGTH = 4_400_000;
const MAX_ENGINE_TEXT_LENGTH = 60_000;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export function jsonError(status: number, message: string, code?: string): Response {
  return Response.json(
    code ? { error: message, code } : { error: message },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export function jsonOk(body: unknown): Response {
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}

/** 例外を安全なレスポンスに変換する。想定外の例外の中身は返さない */
export function toErrorResponse(e: unknown): Response {
  if (e instanceof HttpError) return jsonError(e.status, e.message, e.code);
  return jsonError(500, "サーバー内部でエラーが発生しました");
}

export function readApiKey(req: Request): string {
  const key = req.headers.get("x-api-key")?.trim() ?? "";
  if (!key) throw new HttpError(400, "APIキーが入力されていません");
  // ヘッダに載せられない文字や極端に長い値を弾く（内容はエラーに含めない）
  if (key.length > 512 || !/^[\x21-\x7e]+$/.test(key)) {
    throw new HttpError(400, "APIキーの形式が正しくありません");
  }
  return key;
}

export type OcrBody = { imageBase64: string; mimeType: string; docType: DocType };
export type JudgeBody = OcrBody & { engineA: string; engineB: string };

async function readJson(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "リクエストの形式が正しくありません");
  }
  if (!body || typeof body !== "object") throw new HttpError(400, "リクエストの形式が正しくありません");
  return body as Record<string, unknown>;
}

function validateImage(b: Record<string, unknown>): OcrBody {
  const { imageBase64, mimeType, docType } = b;
  if (typeof imageBase64 !== "string" || imageBase64.length === 0) {
    throw new HttpError(400, "画像データがありません");
  }
  if (imageBase64.length > MAX_BASE64_LENGTH) {
    throw new HttpError(413, "画像サイズが大きすぎます");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
    throw new HttpError(400, "画像データの形式が正しくありません");
  }
  if (typeof mimeType !== "string" || !MIME_TYPES.includes(mimeType)) {
    throw new HttpError(400, "対応していない画像形式です");
  }
  const dt = typeof docType === "string" && (DOC_TYPES as string[]).includes(docType) ? (docType as DocType) : "auto";
  return { imageBase64, mimeType, docType: dt };
}

export async function readOcrBody(req: Request): Promise<OcrBody> {
  return validateImage(await readJson(req));
}

export async function readJudgeBody(req: Request): Promise<JudgeBody> {
  const b = await readJson(req);
  const base = validateImage(b);
  const { engineA, engineB } = b;
  if (typeof engineA !== "string" || typeof engineB !== "string") {
    throw new HttpError(400, "採点対象のOCR結果がありません");
  }
  if (engineA.length > MAX_ENGINE_TEXT_LENGTH || engineB.length > MAX_ENGINE_TEXT_LENGTH) {
    throw new HttpError(413, "OCR結果が長すぎるため採点できません");
  }
  return { ...base, engineA, engineB };
}

export type TimedResponse = { status: number; ok: boolean; bodyText: string; latencyMs: number };

/**
 * 外部APIを呼び、レスポンス本文の受信完了までの所要時間を計測する。
 * maxDuration より前に打ち切り、クライアントへ整ったエラーを返せるようにする。
 */
export async function timedFetch(
  url: string,
  init: RequestInit,
  serviceName: string,
): Promise<TimedResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK.upstreamTimeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    const bodyText = await res.text();
    const latencyMs = Math.round(performance.now() - t0);
    return { status: res.status, ok: res.ok, bodyText, latencyMs };
  } catch {
    if (controller.signal.aborted) {
      throw new HttpError(
        504,
        `${serviceName}の応答が${Math.round(NETWORK.upstreamTimeoutMs / 1000)}秒以内に返りませんでした`,
      );
    }
    // fetch の例外メッセージには URL（キーを含む場合がある）が入りうるため、中身は返さない
    throw new HttpError(502, `${serviceName}に接続できませんでした`);
  } finally {
    clearTimeout(timer);
  }
}

/** 上流のエラー本文から、キーを伏せた短いメッセージを取り出す */
export function upstreamDetail(bodyText: string, apiKey: string): string | undefined {
  let msg: string | undefined;
  try {
    const j = JSON.parse(bodyText) as unknown;
    const pick = (o: unknown): string | undefined => {
      if (!o || typeof o !== "object") return undefined;
      const r = o as Record<string, unknown>;
      if (typeof r.message === "string") return r.message;
      if (typeof r.error === "string") return r.error;
      if (r.error && typeof r.error === "object") return pick(r.error);
      if (typeof r.detail === "string") return r.detail;
      return undefined;
    };
    msg = Array.isArray(j) ? pick(j[0]) : pick(j);
  } catch {
    msg = undefined;
  }
  if (!msg) return undefined;
  if (apiKey) msg = msg.split(apiKey).join("***");
  // Base64 らしき長い文字列は伏せる
  msg = msg.replace(/[A-Za-z0-9+/=]{80,}/g, "…");
  return msg.length > 200 ? `${msg.slice(0, 200)}…` : msg;
}

/** HTTP ステータスから日本語のエラーメッセージを作る */
export function upstreamError(
  serviceName: string,
  status: number,
  bodyText: string,
  apiKey: string,
): HttpError {
  const detail = upstreamDetail(bodyText, apiKey);
  const suffix = detail ? `（${detail}）` : "";
  let message: string;
  if (status === 400) message = `${serviceName}がリクエストを受け付けませんでした`;
  else if (status === 401 || status === 403) message = `${serviceName}のAPIキーが無効か、権限がありません`;
  else if (status === 404) message = `${serviceName}のエンドポイントまたはモデルが見つかりません`;
  else if (status === 413) message = `${serviceName}に送った画像が大きすぎます`;
  else if (status === 429) message = `${serviceName}の利用上限（レート制限・割り当て）に達しました。時間をおいて再試行してください`;
  else if (status >= 500) message = `${serviceName}側でエラーが発生しました`;
  else message = `${serviceName}でエラーが発生しました`;
  // クライアントには 502（上流エラー）として返し、元のステータスは文中に含める
  return new HttpError(status === 429 ? 429 : 502, `${message}（HTTP ${status}）${suffix}`);
}
