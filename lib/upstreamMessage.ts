/**
 * 外部APIのエラー（HTTPステータス＋本文）から日本語のメッセージを作る。
 * サーバー経由（Route Handler）とブラウザ直接呼び出しの両方で使う。
 * 本文の詳細（status・details[].reason・message）は含めるが、APIキーと長い英数字列（画像のBase64など）は伏せる。
 */
import { describeErrorBody } from "./apiError";

export function upstreamMessage(
  serviceName: string,
  status: number,
  bodyText: string,
  secrets: string[],
  /** サービス固有のステータス別メッセージ（既定の文言を置き換える） */
  overrides: Partial<Record<number, string>> = {},
): string {
  const detail = describeErrorBody(bodyText, secrets);
  const suffix = detail ? `\n詳細：${detail}` : "";
  let message: string;
  if (status === 400) message = `${serviceName}がリクエストを受け付けませんでした`;
  else if (status === 401) message = `${serviceName}のAPIキーが無効です`;
  else if (status === 403)
    message = `${serviceName}へのアクセスが拒否されました（キーの権限・APIの有効化・キーの制限設定を確認してください）`;
  else if (status === 404) message = `${serviceName}のエンドポイントまたはモデルが見つかりません`;
  else if (status === 413) message = `${serviceName}に送った画像が大きすぎます`;
  else if (status === 429) message = `${serviceName}の利用上限（レート制限・割り当て）に達しました。時間をおいて再試行してください`;
  else if (status >= 500) message = `${serviceName}側でエラーが発生しました`;
  else message = `${serviceName}でエラーが発生しました`;
  if (overrides[status]) message = overrides[status];
  return `${message}（HTTP ${status}）${suffix}`;
}
