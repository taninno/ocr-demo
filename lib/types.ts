import type { Axis } from "./config";

export type EngineId = "sarashina" | "vision";

export const ENGINE_LABELS: Record<EngineId, string> = {
  sarashina: "Sarashina",
  vision: "Google Cloud Vision",
};

/** 呼び出し方式（技術検証のため画面に明記する） */
export const ENGINE_CALL_MODE_LABELS: Record<EngineId, string> = {
  sarashina: "ブラウザから直接呼び出し",
  vision: "サーバー経由（Vercel Functions）",
};

export type OcrStatus = "idle" | "loading" | "success" | "error";

export type OcrResult = {
  engine: EngineId;
  status: OcrStatus;
  /** 最終OCRテキスト */
  text: string;
  /**
   * Google Cloud Vision のみ：ブロック／段落単位で組み立てた参考テキスト（表示の見比べ用）。
   * 採点・文字数・AI審判には使わない（それらは text ＝ fullTextAnnotation.text をそのまま使う）
   */
  blockText?: string;
  /** Google Cloud Vision のみ：認識した構造の件数（ブロック・段落・行） */
  structure?: { pages: number; blocks: number; paragraphs: number; lines: number };
  /** Sarashinaの推論過程 */
  reasoning?: string;
  /** 外部API往復時間（サーバー計測） */
  latencyMs?: number;
  /** 空白・改行を除いた文字数 */
  charCount?: number;
  error?: string;
};

export type DocType = "auto" | "table" | "receipt" | "vertical" | "handwriting";

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  auto: "自動",
  table: "表組み・帳票",
  receipt: "レシート・領収書",
  vertical: "縦書き文書",
  handwriting: "手書きメモ",
};

export type BlindLabel = "A" | "B";
export type Winner = BlindLabel | "draw";

/** Geminiから返るブラインド採点結果（Engine A / B のまま） */
export type BlindJudgeScore = {
  accuracy: number;
  layout: number;
  readingOrder: number;
  comment: string;
};

export type BlindJudgeResponse = {
  engineA: BlindJudgeScore;
  engineB: BlindJudgeScore;
  winner: Winner;
};

/** 元のエンジン名に戻した採点結果 */
export type JudgeResult = {
  scores: Record<EngineId, BlindJudgeScore>;
  winner: EngineId | "draw";
  /** 審判に提示したときのラベル割り当て（検証用に画面へ表示する） */
  assignment: Record<BlindLabel, EngineId>;
  /** 審判が返した伏せ字のままの勝者 */
  blindWinner: Winner;
};

export type JudgeState =
  | { status: "idle" }
  | { status: "disabled" }
  | { status: "skipped"; reason: string }
  | { status: "loading" }
  /** Gemini の分間上限で待機中（until は送信を再試行する時刻） */
  | { status: "waiting"; until: number }
  | { status: "success"; result: JudgeResult }
  | { status: "error"; error: string };

export type AxisScores = Record<Axis, number | null>;

export type Settings = {
  jpyPerUsd: number;
  /** Sarashinaの仮単価（円/件）。null なら未入力 */
  sarashinaProvisionalJpy: number | null;
  weights: Record<Axis, number>;
  visionMonthlyLimit: number;
};

export type ApiKeys = {
  sarashina: string;
  vision: string;
  gemini: string;
};

export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point]; // TL, TR, BR, BL
