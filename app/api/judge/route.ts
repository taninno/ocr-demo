/**
 * Gemini（AI審判）への中継プロキシ（ステートレス）。
 * ブラインド方式：エンジン名は受け取らず、Engine A / B のテキストだけを渡す。
 * キー・画像・結果をログ出力・保存しない。
 */
import {
  buildGeminiJudgeRequest,
  extractGeminiText,
  GeminiResponseError,
} from "@/lib/adapters/gemini";
import { JudgeParseError, parseJudgeJson } from "@/lib/judgeParse";
import {
  HttpError,
  jsonOk,
  readApiKey,
  readJudgeBody,
  timedFetch,
  toErrorResponse,
  upstreamError,
} from "@/lib/server/proxy";

export const maxDuration = 60;

const SERVICE = "Gemini";
/** クライアントが1回だけ再試行する対象であることを示すコード */
const PARSE_ERROR = "PARSE_ERROR";

export async function POST(req: Request): Promise<Response> {
  try {
    const apiKey = readApiKey(req);
    const body = await readJudgeBody(req);
    const { url, init } = buildGeminiJudgeRequest(body, apiKey);
    const res = await timedFetch(url, init, SERVICE);
    if (!res.ok) throw upstreamError(SERVICE, res.status, res.bodyText, apiKey);
    let json: unknown;
    try {
      json = JSON.parse(res.bodyText);
    } catch {
      throw new HttpError(502, `${SERVICE}から不正な応答がありました`, PARSE_ERROR);
    }
    try {
      const result = parseJudgeJson(extractGeminiText(json));
      return jsonOk({ ...result, latencyMs: res.latencyMs });
    } catch (e) {
      if (e instanceof JudgeParseError) {
        throw new HttpError(502, `採点結果を読み取れませんでした（${e.message}）`, PARSE_ERROR);
      }
      if (e instanceof GeminiResponseError) {
        throw new HttpError(502, `${SERVICE}：${e.message}`, e.retryable ? PARSE_ERROR : undefined);
      }
      throw e;
    }
  } catch (e) {
    return toErrorResponse(e);
  }
}
