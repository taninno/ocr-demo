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

/** Vercel が実行時に設定するリージョンID（例: hnd1）。ローカル実行では未設定 */
function runtimeRegion(): string {
  const r = process.env.VERCEL_REGION;
  return r && /^[a-z0-9-]{2,16}$/.test(r) ? r : "不明";
}

export async function POST(req: Request): Promise<Response> {
  try {
    const apiKey = readApiKey(req);
    const body = await readOcrBody(req);
    const { url, init } = buildSarashinaRequest(body, apiKey);
    const res = await timedFetch(url, init, SERVICE);
    if (!res.ok) {
      throw upstreamError(SERVICE, res.status, res.bodyText, apiKey, {
        // 公式仕様：403 は日本国外からのアクセス等を検知した場合に返る
        403: `${SERVICE}へのアクセスが拒否されました。Sarashina API は日本国外からのアクセスや、不審と判断した接続元からのアクセスを拒否します（サーバーの実行リージョン：${runtimeRegion()}）`,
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
