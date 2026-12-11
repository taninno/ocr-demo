/**
 * 無料枠保護（ClientQuotaGuard）。
 *
 * localStorage に保存するのは「API別の利用回数」と「Gemini の直近リクエスト時刻（RPM判定用）」のみ。
 * 期間の区切りは太平洋時間（America/Los_Angeles、夏時間を考慮）：
 *   - Google Cloud Vision / Sarashina：暦月
 *   - Gemini：日（0時）
 * カウントは送信直前に加算し、失敗しても減算しない（外部APIで消費されている可能性があるため）。
 */
import { QUOTA } from "./config";

export type QuotaApi = "vision" | "sarashina" | "gemini";

export type QuotaData = {
  v: 1;
  vision: { month: string; count: number };
  sarashina: { month: string; count: number };
  gemini: { day: string; count: number; recent: number[] };
};

export type QuotaLimits = {
  visionMonthly: number;
  geminiRpm: number;
  geminiRpd: number;
};

export type QuotaDecision =
  | { ok: true }
  | { ok: false; reason: "vision-monthly"; limit: number }
  | { ok: false; reason: "gemini-rpd"; limit: number }
  | { ok: false; reason: "gemini-rpm"; limit: number; retryAfterMs: number };

/** localStorage 互換の最小インターフェース（テストで差し替える） */
export type QuotaStorage = Pick<Storage, "getItem" | "setItem">;

// ---------------------------------------------------------------------------
// 太平洋時間の暦
// ---------------------------------------------------------------------------

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(timeZone: string, ms: number) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(f.formatToParts(ms).find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 太平洋時間での暦月（例 "2026-12"） */
export function pacificMonthKey(now: number, timeZone: string = QUOTA.timeZone): string {
  const p = partsIn(timeZone, now);
  return `${p.year}-${pad(p.month)}`;
}

/** 太平洋時間での日付（例 "2026-12-10"） */
export function pacificDayKey(now: number, timeZone: string = QUOTA.timeZone): string {
  const p = partsIn(timeZone, now);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** その時刻における UTC からのずれ（ミリ秒。太平洋標準時なら -8時間） */
function offsetMs(timeZone: string, ms: number): number {
  const p = partsIn(timeZone, ms);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wall - Math.floor(ms / 1000) * 1000;
}

/** 指定タイムゾーンの壁時計時刻を UTC のミリ秒へ（夏時間の切り替えを考慮） */
function zonedToUtc(
  timeZone: string,
  y: number,
  m: number,
  d: number,
): number {
  const wall = Date.UTC(y, m - 1, d, 0, 0, 0);
  let guess = wall - offsetMs(timeZone, wall);
  // 切り替え日をまたぐ場合に備えて、推定時刻のずれで1回補正する
  guess = wall - offsetMs(timeZone, guess);
  return guess;
}

/** 次の太平洋時間0時（Gemini の日次リセット） */
export function nextPacificMidnight(now: number, timeZone: string = QUOTA.timeZone): number {
  const p = partsIn(timeZone, now);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return zonedToUtc(timeZone, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** 次の太平洋時間の月初0時（Google Cloud Vision の月次リセット） */
export function nextPacificMonthStart(now: number, timeZone: string = QUOTA.timeZone): number {
  const p = partsIn(timeZone, now);
  const next = new Date(Date.UTC(p.year, p.month, 1));
  return zonedToUtc(timeZone, next.getUTCFullYear(), next.getUTCMonth() + 1, 1);
}

// ---------------------------------------------------------------------------
// データの正規化・期間の切り替え
// ---------------------------------------------------------------------------

export function emptyQuota(now: number): QuotaData {
  const month = pacificMonthKey(now);
  return {
    v: 1,
    vision: { month, count: 0 },
    sarashina: { month, count: 0 },
    gemini: { day: pacificDayKey(now), count: 0, recent: [] },
  };
}

const count = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

/**
 * 保存済みの文字列を読み、期間が変わっていればリセットし、古いタイムスタンプを削除する。
 * 壊れたデータや未知の形式は空として扱う（数値以外は一切取り込まない）。
 */
export function normalizeQuota(raw: string | null | undefined, now: number): QuotaData {
  const base = emptyQuota(now);
  if (!raw) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!parsed || typeof parsed !== "object") return base;
  const o = parsed as Record<string, Record<string, unknown> | undefined>;

  if (o.vision?.month === base.vision.month) base.vision.count = count(o.vision.count);
  if (o.sarashina?.month === base.sarashina.month) {
    base.sarashina.count = count(o.sarashina.count);
  }
  if (o.gemini?.day === base.gemini.day) base.gemini.count = count(o.gemini.count);
  if (Array.isArray(o.gemini?.recent)) {
    base.gemini.recent = pruneRecent(
      (o.gemini.recent as unknown[]).filter((t): t is number => typeof t === "number"),
      now,
    );
  }
  return base;
}

/** RPM 判定の窓（直近1分）より古い時刻を捨てる。未来の時刻（時計の巻き戻り等）も捨てる */
export function pruneRecent(recent: number[], now: number): number[] {
  return recent.filter((t) => t > now - QUOTA.rpmWindowMs && t <= now).sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// 判定（純粋関数）
// ---------------------------------------------------------------------------

export function checkQuota(
  data: QuotaData,
  api: QuotaApi,
  limits: QuotaLimits,
  now: number,
): QuotaDecision {
  if (api === "vision") {
    return data.vision.count >= limits.visionMonthly
      ? { ok: false, reason: "vision-monthly", limit: limits.visionMonthly }
      : { ok: true };
  }
  if (api === "gemini") {
    if (data.gemini.count >= limits.geminiRpd) {
      return { ok: false, reason: "gemini-rpd", limit: limits.geminiRpd };
    }
    const recent = pruneRecent(data.gemini.recent, now);
    if (recent.length >= limits.geminiRpm) {
      // 窓の中で最も古いリクエストが窓から外れるまで待つ
      const oldest = recent[recent.length - limits.geminiRpm];
      return {
        ok: false,
        reason: "gemini-rpm",
        limit: limits.geminiRpm,
        retryAfterMs: Math.max(0, oldest + QUOTA.rpmWindowMs - now),
      };
    }
  }
  // Sarashina はハードブロックなし（回数の表示のみ）
  return { ok: true };
}

/** 1回分を加算した新しいデータを返す */
export function recordUse(data: QuotaData, api: QuotaApi, now: number): QuotaData {
  if (api === "vision") return { ...data, vision: { ...data.vision, count: data.vision.count + 1 } };
  if (api === "sarashina") {
    return { ...data, sarashina: { ...data.sarashina, count: data.sarashina.count + 1 } };
  }
  return {
    ...data,
    gemini: {
      ...data.gemini,
      count: data.gemini.count + 1,
      recent: [...pruneRecent(data.gemini.recent, now), now],
    },
  };
}

export type QuotaView = {
  vision: { used: number; limit: number; remaining: number; resetsAt: number };
  sarashina: { used: number; resetsAt: number };
  gemini: {
    usedToday: number;
    rpd: number;
    remainingToday: number;
    usedLastMinute: number;
    rpm: number;
    remainingThisMinute: number;
    /** 分間上限に達しているとき、次に送れるまでのミリ秒 */
    retryAfterMs: number;
    resetsAt: number;
  };
};

/** 残枠表示用にまとめる */
export function quotaView(data: QuotaData, limits: QuotaLimits, now: number): QuotaView {
  const recent = pruneRecent(data.gemini.recent, now);
  const rpm = checkQuota({ ...data, gemini: { ...data.gemini, count: 0 } }, "gemini", limits, now);
  return {
    vision: {
      used: data.vision.count,
      limit: limits.visionMonthly,
      remaining: Math.max(0, limits.visionMonthly - data.vision.count),
      resetsAt: nextPacificMonthStart(now),
    },
    sarashina: { used: data.sarashina.count, resetsAt: nextPacificMonthStart(now) },
    gemini: {
      usedToday: data.gemini.count,
      rpd: limits.geminiRpd,
      remainingToday: Math.max(0, limits.geminiRpd - data.gemini.count),
      usedLastMinute: recent.length,
      rpm: limits.geminiRpm,
      remainingThisMinute: Math.max(0, limits.geminiRpm - recent.length),
      retryAfterMs: !rpm.ok && rpm.reason === "gemini-rpm" ? rpm.retryAfterMs : 0,
      resetsAt: nextPacificMidnight(now),
    },
  };
}

// ---------------------------------------------------------------------------
// ClientQuotaGuard（localStorage への読み書き）
// ---------------------------------------------------------------------------

export class ClientQuotaGuard {
  constructor(
    private readonly storage: QuotaStorage | null,
    private readonly key: string = QUOTA.storageKey,
  ) {}

  /** localStorage が使えるか（シークレットモード等で使えない場合はカウントを保持できない） */
  get persistent(): boolean {
    return this.storage != null;
  }

  private memory: string | null = null;

  raw(): string | null {
    if (!this.storage) return this.memory;
    try {
      return this.storage.getItem(this.key);
    } catch {
      return this.memory;
    }
  }

  read(now: number): QuotaData {
    return normalizeQuota(this.raw(), now);
  }

  private write(data: QuotaData): void {
    const s = JSON.stringify(data);
    this.memory = s;
    if (!this.storage) return;
    try {
      this.storage.setItem(this.key, s);
    } catch {
      // 容量超過・書き込み禁止時はメモリ上の値で続行する
    }
  }

  /**
   * 送信直前に呼ぶ。上限内なら加算して保存し ok を返す。上限に達していれば加算せずに理由を返す。
   */
  tryConsume(api: QuotaApi, limits: QuotaLimits, now: number): QuotaDecision {
    const data = this.read(now);
    const decision = checkQuota(data, api, limits, now);
    if (decision.ok) this.write(recordUse(data, api, now));
    return decision;
  }

  /** 設定画面からの手動補正（当月の Google Cloud Vision 使用数） */
  setVisionUsed(used: number, now: number): void {
    const data = this.read(now);
    this.write({ ...data, vision: { ...data.vision, count: count(used) } });
  }

  /** 古いタイムスタンプの削除・期間切り替えを反映して保存し直す */
  compact(now: number): void {
    const raw = this.raw();
    const data = normalizeQuota(raw, now);
    const s = JSON.stringify(data);
    if (s !== raw) this.write(data);
  }
}

/** ブラウザの localStorage を取得する。使えない環境では null */
export function browserStorage(): QuotaStorage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const probe = `${QUOTA.storageKey}:probe`;
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 表示用メッセージ
// ---------------------------------------------------------------------------

export function quotaMessage(d: Exclude<QuotaDecision, { ok: true }>): string {
  switch (d.reason) {
    case "vision-monthly":
      return `Google Cloud Vision の今月の上限（${d.limit.toLocaleString("ja-JP")}件）に達したため、送信しませんでした。上限は太平洋時間の月初にリセットされます（設定で変更できます）。`;
    case "gemini-rpd":
      return `AI採点（Gemini）の本日の上限（${d.limit}件）に達したため、本日のAI採点は停止しています。太平洋時間0時にリセットされます。`;
    case "gemini-rpm":
      return `AI採点（Gemini）の1分あたりの上限（${d.limit}件）に達しました。あと${Math.ceil(d.retryAfterMs / 1000)}秒お待ちください。`;
  }
}
