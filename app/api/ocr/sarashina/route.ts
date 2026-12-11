/**
 * Sarashina API への中継プロキシ（ステートレス）。
 * キー・画像・結果をログ出力・保存しない。
 */
import {
  buildSarashinaRequest,
  parseSarashinaResponse,
  SarashinaParseError,
} from "@/lib/adapters/sarashina";
import {
  HttpError,
  jsonOk,
  readApiKey,
  readOcrBody,
  timedFetch,
  toErrorResponse,
  upstreamError,
} from "@/lib/server/proxy";

export const maxDuration = 60;

const SERVICE = "Sarashina";

export async function POST(req: Request): Promise<Response> {
  try {
    const apiKey = readApiKey(req);
    const body = await readOcrBody(req);
    const { url, init } = buildSarashinaRequest(body, apiKey);
    const res = await timedFetch(url, init, SERVICE);
    if (!res.ok) {
      throw upstreamError(SERVICE, res.status, res.bodyText, apiKey, {
        // 公式仕様：403 は日本国外からのアクセス等を検知した場合に返る
        403: `${SERVICE}へのアクセスが拒否されました。Sarashina API は日本国外からのアクセスを拒否するため、サーバー（Vercel Functions）の実行リージョンが東京（hnd1）か確認してください`,
      });
    }
    let json: unknown;
    try {
      json = JSON.parse(res.bodyText);
    } catch {
      throw new HttpError(502, `${SERVICE}から不正な応答がありました`);
    }
    try {
      const { text, reasoning } = parseSarashinaResponse(json);
      return jsonOk({ text, reasoning, latencyMs: res.latencyMs });
    } catch (e) {
      if (e instanceof SarashinaParseError) throw new HttpError(502, `${SERVICE}：${e.message}`);
      throw e;
    }
  } catch (e) {
    return toErrorResponse(e);
  }
}
