/**
 * 外部APIのモデル名・エンドポイント・単価・為替・上限値・スコア係数をここに集約する。
 * マジックナンバーを他のファイルに散らさないこと。
 */

// ---------------------------------------------------------------------------
// Sarashina
// ---------------------------------------------------------------------------
// 公式仕様: https://docs.sarashina.ai/api-reference/chat-completions
export const SARASHINA = {
  baseUrl: "https://api.sarashina.ai/v1",
  chatPath: "/chat/completions",
  model: "sarashina3.2v-nano-thinking",
  /** 認証は Authorization: Bearer <API_KEY> */
  authHeader: "Authorization",
  authScheme: "Bearer",
  /**
   * max_completion_tokens（思考に使ったトークンも含む。思考モデルは 1〜32768）。
   * 入力（画像を含む）と合わせてコンテキスト長 32k 以内に収める必要がある。
   */
  maxCompletionTokens: 16_000,
  /** reasoning_effort: "low" | "medium" | "high"。null なら送らない（API既定値） */
  reasoningEffort: null as "low" | "medium" | "high" | null,
  /** temperature（0.0〜2.0、API既定値 0.7）。null なら送らない */
  temperature: null as number | null,
  /** 1リクエストの上限（Chat Completions は 4MiB） */
  maxRequestBytes: 4_194_304,
  /**
   * 呼び出し方式：ブラウザから直接呼び出す（他のAPIはサーバー経由）。
   * Sarashina API は日本国外や不審と判断した接続元（データセンター等）からのアクセスを 403 で拒否し、
   * Vercel Functions（東京リージョン）からの呼び出しも拒否されたため。公式に CORS が提供されている。
   */
  callMode: "browser-direct" as "browser-direct" | "server-proxy",
  /** ブラウザから直接呼ぶときに必須のヘッダ（公式仕様） */
  directBrowserHeader: "sarashina-dangerous-direct-browser-access",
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
// 公式: https://ai.google.dev/gemini-api/docs/deprecations#gemini-2.5-flash-models
//   gemini-2.5-flash は非推奨。後継として gemini-3.5-flash-lite（Stable）が案内されている。
// 公式: https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6#api-changes-and-parameter-updates
//   Gemini 3.5 Flash-Lite 以降は temperature / top_p / top_k が非推奨（無視され、将来は 400 エラー）のため送らない。
//   thinking_level は既定の "minimal" のまま（抽出・分類向けの推奨設定）。
export const GEMINI = {
  baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  model: "gemini-3.5-flash-lite",
  // TODO(要確認): モデルごとの無料枠（RPM / RPD）は公式ドキュメントに数値の記載がなく、
  // AI Studio の「Rate limits」画面（プロジェクト単位）で確認する必要がある。確認後に約80%へ設定する。
  // 仮置き（Phase 4 のクォータガードで使用）
  rpmLimit: 8,
  rpdLimit: 200,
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
  /** Gemini の分間上限で待機する最大回数（他タブでの利用で枠が埋まり続ける場合の打ち切り） */
  quotaWaitMaxRounds: 3,
} as const;

// ---------------------------------------------------------------------------
// 画像前処理
// ---------------------------------------------------------------------------
export const IMAGE = {
  maxLongEdgePx: 1800,
  /**
   * 総ピクセル数の上限・下限。Sarashina の画像入力仕様（50,176 以上 2,304,000 以下）に合わせる。
   * 1800×1350（2,430,000）は上限を超えるため、長辺だけでなく総ピクセル数でも縮小する。
   */
  maxPixels: 2_304_000,
  minPixels: 50_176,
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
  /** 残枠バーを警告色にする残り割合 */
  warnRemainingRatio: 0.1,
} as const;

// ---------------------------------------------------------------------------
// 設定画面の入力範囲
// ---------------------------------------------------------------------------
export const SETTINGS_BOUNDS = {
  jpyPerUsd: { min: 1, max: 1000, step: 0.01 },
  sarashinaProvisionalJpy: { min: 0, max: 1000, step: 0.01 },
  weight: { min: 0, max: 5, step: 1 },
  /** 公式の無料枠（1,000件）を超える値は設定できない */
  visionMonthlyLimit: { min: 0, max: VISION.officialFreeTierPerMonth, step: 1 },
  visionUsed: { min: 0, max: 100_000, step: 1 },
} as const;

// ---------------------------------------------------------------------------
// モック
// ---------------------------------------------------------------------------
export const MOCK = {
  sarashinaDelayMs: [2500, 6000] as [number, number],
  visionDelayMs: [800, 2000] as [number, number],
  judgeDelayMs: [1200, 2500] as [number, number],
} as const;
