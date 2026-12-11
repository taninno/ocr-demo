/**
 * フロントエンドから Route Handler（または モック）を呼び出すクライアント。
 * APIキーはヘッダ x-api-key で送り、ボディには含めない。
 * 例外：Sarashina はブラウザから Sarashina API を直接呼び出す（lib/sarashinaDirect.ts）。
 */
import { ClientError } from "./clientError";
import { NETWORK, SARASHINA } from "./config";
import { callSarashinaDirect } from "./sarashinaDirect";
import { mockJudge, mockOcr } from "./mock";
import type { BlindJudgeResponse, DocType, EngineId, OcrResult } from "./types";

export type OcrRequest = {
  imageBase64: string;
  mimeType: string;
  docType: DocType;
};

export type OcrResponse = {
  text: string;
  blockText?: string;
  structure?: OcrResult["structure"];
  reasoning?: string;
  latencyMs: number;
};
export type JudgeRequest = OcrRequest & { engineA: string; engineB: string };
export type JudgeResponse = BlindJudgeResponse & { latencyMs: number };

export { ClientError };

/**
 * 外部の AbortSignal（ユーザー操作によるキャンセル）とタイムアウトを組み合わせて実行する。
 */
async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  outer?: AbortSignal,
  timeoutMs: number = NETWORK.clientTimeoutMs,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onOuterAbort = () => controller.abort();
  outer?.addEventListener("abort", onOuterAbort, { once: true });
  try {
    return await fn(controller.signal);
  } catch (e) {
    if (timedOut) {
      throw new ClientError(
        `タイムアウトしました（${Math.round(timeoutMs / 1000)}秒）`,
        "timeout",
      );
    }
    if (outer?.aborted) throw new ClientError("中断しました", "aborted");
    if (e instanceof ClientError) throw e;
    throw new ClientError("通信に失敗しました。ネットワーク接続を確認してください", "network");
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuterAbort);
  }
}

async function postJson<T>(path: string, apiKey: string, body: unknown, signal: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify(body),
    signal,
  });
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ClientError(`サーバーから不正な応答がありました（HTTP ${res.status}）`, "parse");
  }
  if (!res.ok) {
    const code =
      json && typeof json === "object" && "code" in json ? String(json.code) : undefined;
    const msg =
      json && typeof json === "object" && "error" in json && typeof json.error === "string"
        ? json.error
        : `エラーが発生しました（HTTP ${res.status}）`;
    throw new ClientError(msg, code === "PARSE_ERROR" ? "parse" : "http");
  }
  return json as T;
}

export function requestOcr(
  engine: EngineId,
  req: OcrRequest,
  opts: { mock: boolean; apiKey: string; signal?: AbortSignal },
): Promise<OcrResponse> {
  return withTimeout(
    (signal) =>
      opts.mock
        ? mockOcr(engine, req.docType, signal)
        : engine === "sarashina" && SARASHINA.callMode === "browser-direct"
          ? callSarashinaDirect(req, opts.apiKey, signal)
          : postJson<OcrResponse>(`/api/ocr/${engine}`, opts.apiKey, req, signal),
    opts.signal,
  );
}

export function requestJudge(
  req: JudgeRequest,
  opts: {
    mock: boolean;
    apiKey: string;
    assignment: { A: EngineId; B: EngineId };
    signal?: AbortSignal;
  },
): Promise<JudgeResponse> {
  return withTimeout(async (signal) => {
    if (opts.mock) {
      const t0 = performance.now();
      const r = await mockJudge(opts.assignment, req.docType, signal);
      return { ...r, latencyMs: Math.round(performance.now() - t0) };
    }
    return postJson<JudgeResponse>("/api/judge", opts.apiKey, req, signal);
  }, opts.signal);
}
