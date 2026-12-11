/**
 * Google Cloud Vision への中継プロキシ（ステートレス）。
 * キー・画像・結果をログ出力・保存しない。
 */
import { buildVisionRequest, parseVisionResponse, VisionResponseError } from "@/lib/adapters/vision";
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

const SERVICE = "Google Cloud Vision";

export async function POST(req: Request): Promise<Response> {
  try {
    const apiKey = readApiKey(req);
    const body = await readOcrBody(req);
    const { url, init } = buildVisionRequest(body.imageBase64, apiKey);
    const res = await timedFetch(url, init, SERVICE);
    if (!res.ok) throw upstreamError(SERVICE, res.status, res.bodyText, apiKey);
    let json: unknown;
    try {
      json = JSON.parse(res.bodyText);
    } catch {
      throw new HttpError(502, `${SERVICE}から不正な応答がありました`);
    }
    try {
      const { text, blockText, structure } = parseVisionResponse(json);
      return jsonOk({ text, blockText, structure, latencyMs: res.latencyMs });
    } catch (e) {
      if (e instanceof VisionResponseError) throw new HttpError(502, `${SERVICE}：${e.message}`);
      throw e;
    }
  } catch (e) {
    return toErrorResponse(e);
  }
}
