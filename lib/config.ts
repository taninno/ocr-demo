/**
 * 外部APIのモデル名・エンドポイント・単価・為替・上限値・スコア係数をここに集約する。
 * マジックナンバーを他のファイルに散らさないこと。
 */

// ---------------------------------------------------------------------------
// Sarashina
// ---------------------------------------------------------------------------
export const SARASHINA = {
  // TODO(要確認): 公式ドキュメント（docs.sarashina.ai）でベースURLを確認する。
  // 現在の値は二次情報（OpenAI互換で api.sarashina.ai/v1/chat/completions）に基づく仮置き。
  baseUrl: "https://api.sarashina.ai/v1",
  // TODO(要確認): OpenAI互換の chat/completions パスか確認する。
  chatPath: "/chat/completions",
  model: "sarashina3.2v-nano-thinking",
  // TODO(要確認): 認証ヘッダ形式（Authorization: Bearer か否か）。
  authHeader: "Authorization",
  authScheme: "Bearer",
  // TODO(要確認): 推論過程を含めた最大出力トークン数の上限
  maxTokens: 8192,
  // TODO(要確認): Thinking モデルで temperature を指定できるか。null なら送らない
  temperature: null as number | null,
} as const;

// ---------------------------------------------------------------------------
// Google Cloud Vision
// ---------------------------------------------------------------------------
export const VISION = {
  endpoint: "https://vision.googleapis.com/v1/images:annotate",
  feature: "DOCUMENT_TEXT_DETECTION",
  languageHints: ["ja"],
  /** 理論単価（USD / 件） */
  unitPriceUsd: 0.0015,
  /** 公式の月間無料枠 */
  officialFreeTierPerMonth: 1000,
  /** クライアント側のデフォルト月間ハードリミット（安全マージン100件） */
  defaultMonthlyLimit: 900,
} as const;

// ---------------------------------------------------------------------------
// Gemini（AI審判）
// ---------------------------------------------------------------------------
export const GEMINI = {
  baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  model: "gemini-2.5-flash",
  // TODO(要確認): 公式の無料枠（モデルごと）を確認し、約80%に設定する。
  // 仮置き: 無料枠 RPM 10 / RPD 250 の約80%
  rpmLimit: 8,
  rpdLimit: 200,
  temperature: 0,
} as const;

// ---------------------------------------------------------------------------
// 通信・タイムアウト
// ---------------------------------------------------------------------------
export const NETWORK = {
  /** クライアント側 fetch のタイムアウト */
  clientTimeoutMs: 65_000,
  /** Route Handler の maxDuration（秒）。各 route.ts ではリテラルで 60 を書く必要がある */
  routeMaxDurationSec: 60,
  /** サーバー側で外部APIを打ち切る時間（maxDuration より前に整ったエラーを返すため） */
  upstreamTimeoutMs: 55_000,
  /** JSONパース失敗時の再試行回数 */
  judgeRetry: 1,
} as const;

// ---------------------------------------------------------------------------
// 画像前処理
// ---------------------------------------------------------------------------
export const IMAGE = {
  maxLongEdgePx: 1800,
  jpegQuality: 0.85,
  /** 目標サイズ（バイト）。超える場合は品質を下げて再エンコード */
  targetBytes: 1_000_000,
  minJpegQuality: 0.6,
  /** 最低品質でも targetBytes × この倍率を超える場合は解像度を下げる */
  targetToleranceRatio: 1.2,
  /** 縮小の下限（これより小さくすると文字が潰れるため） */
  minLongEdgePx: 1200,
  /** 台形補正ハンドルの初期位置（四隅から内側へ、短辺に対する割合） */
  initialInsetRatio: 0.08,
  /** ハンドルのタッチ領域（CSS px） */
  handleHitPx: 44,
} as const;

// ---------------------------------------------------------------------------
// コスト・為替
// ---------------------------------------------------------------------------
export const COST = {
  defaultJpyPerUsd: 155,
  /** この単価（USD / 件）以上で0点、$0で100点 */
  zeroScoreUsdPerItem: 0.005,
} as const;

// ---------------------------------------------------------------------------
// スコア
// ---------------------------------------------------------------------------
export const SCORING = {
  /** この秒数以下で100点 */
  speedBestMs: 2_000,
  /** この秒数以上で0点 */
  speedWorstMs: 30_000,
} as const;

export const AXES = [
  "accuracy",
  "layout",
  "readingOrder",
  "speed",
  "cost",
] as const;
export type Axis = (typeof AXES)[number];

export const AXIS_LABELS: Record<Axis, string> = {
  accuracy: "文字認識精度",
  layout: "レイアウト・表再現",
  readingOrder: "縦書き・読み順",
  speed: "レスポンス速度",
  cost: "コスパ",
};

export const DEFAULT_WEIGHTS: Record<Axis, number> = {
  accuracy: 1,
  layout: 1,
  readingOrder: 1,
  speed: 1,
  cost: 1,
};

// ---------------------------------------------------------------------------
// クォータ
// ---------------------------------------------------------------------------
export const QUOTA = {
  timeZone: "America/Los_Angeles",
  storageKey: "ocr-compare:quota:v1",
  rpmWindowMs: 60_000,
} as const;

// ---------------------------------------------------------------------------
// モック
// ---------------------------------------------------------------------------
export const MOCK = {
  sarashinaDelayMs: [2500, 6000] as [number, number],
  visionDelayMs: [800, 2000] as [number, number],
  judgeDelayMs: [1200, 2500] as [number, number],
} as const;
