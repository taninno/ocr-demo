/**
 * Sarashina API をブラウザから直接呼び出す。
 *
 * 理由：Sarashina API は日本国外や不審と判断した接続元（データセンター等）からのアクセスを 403 で拒否し、
 * Vercel Functions（東京リージョン）経由の呼び出しも拒否されたため。公式に CORS が提供されており、
 * 専用ヘッダ sarashina-dangerous-direct-browser-access: true を付ければブラウザから呼び出せる。
 * https://docs.sarashina.ai/introduction
 *
 * - APIキーはこのアプリのサーバーを経由しない（ブラウザ → Sarashina API）
 * - 処理時間はブラウザで計測するため、利用者の回線の往復時間を含む
 * - キー・画像・結果をログ出力・保存しない
 */
import { buildSarashinaRequest, parseSarashinaResponse, SarashinaParseError } from "./adapters/sarashina";
import { ClientError } from "./clientError";
import { SARASHINA } from "./config";
import { upstreamMessage } from "./upstreamMessage";
import type { DocType } from "./types";

const SERVICE = "Sarashina";

const FORBIDDEN_MESSAGE =
  `${SERVICE}へのアクセスが拒否されました。Sarashina API は日本国外からのアクセスや、不審と判断した接続元（VPN・プロキシ等）からのアクセスを拒否します。VPN やプロキシを使っている場合は無効にするか、別の回線でお試しください`;

export type SarashinaDirectResult = { text: string; reasoning?: string; latencyMs: number };

export async function callSarashinaDirect(
  input: { imageBase64: string; mimeType: string; docType: DocType },
  apiKey: string,
  signal: AbortSignal,
): Promise<SarashinaDirectResult> {
  const { url, init } = buildSarashinaRequest(input, apiKey);
  const headers = { ...(init.headers as Record<string, string>), [SARASHINA.directBrowserHeader]: "true" };

  const t0 = performance.now();
  let status: number;
  let ok: boolean;
  let bodyText: string;
  try {
    const res = await fetch(url, { ...init, headers, signal, cache: "no-store", credentials: "omit" });
    status = res.status;
    ok = res.ok;
    bodyText = await res.text();
  } catch (e) {
    // 中断・タイムアウトは呼び出し側（withTimeout）が判定する
    if (signal.aborted) throw e;
    // CORS で拒否された場合もここに来る（ブラウザは理由を読ませない）。例外の中身は表示しない
    throw new ClientError(
      `${SERVICE} API に接続できませんでした（ネットワーク、またはブラウザからの直接接続が拒否された可能性があります）`,
      "network",
    );
  }
  const latencyMs = Math.round(performance.now() - t0);

  if (!ok) {
    throw new ClientError(
      upstreamMessage(SERVICE, status, bodyText, [apiKey, input.imageBase64], { 403: FORBIDDEN_MESSAGE }),
      "http",
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(bodyText);
  } catch {
    throw new ClientError(`${SERVICE}から不正な応答がありました`, "http");
  }
  try {
    const { text, reasoning } = parseSarashinaResponse(json);
    return { text, reasoning, latencyMs };
  } catch (e) {
    if (e instanceof SarashinaParseError) throw new ClientError(`${SERVICE}：${e.message}`, "http");
    throw e;
  }
}
