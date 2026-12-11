"use client";

import { useSyncExternalStore } from "react";
import { GEMINI, QUOTA } from "@/lib/config";
import {
  ClientQuotaGuard,
  browserStorage,
  quotaMessage,
  type QuotaApi,
  type QuotaLimits,
} from "@/lib/quota";

// ---------------------------------------------------------------------------
// ブラウザ内で1つだけの ClientQuotaGuard と、その変更通知
// ---------------------------------------------------------------------------

let guard: ClientQuotaGuard | null = null;
export function quotaGuard(): ClientQuotaGuard {
  if (!guard) guard = new ClientQuotaGuard(browserStorage());
  return guard;
}

const listeners = new Set<() => void>();
function notify() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // 別タブでの利用も反映する
  const onStorage = (e: StorageEvent) => {
    if (e.key === QUOTA.storageKey) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** 保存済みのクォータ（生の文字列）。サーバー描画時は null */
export function useQuotaRaw(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => quotaGuard().raw() ?? "",
    () => null,
  );
}

export function geminiLimits(visionMonthly: number): QuotaLimits {
  return { visionMonthly, geminiRpm: GEMINI.rpmLimit, geminiRpd: GEMINI.rpdLimit };
}

export type ConsumeResult = true | string | { waitMs: number; message: string };

/** 送信直前に呼ぶ。上限内なら加算して true、上限なら理由（分間上限は待ち時間）を返す */
export function consumeQuota(api: QuotaApi, limits: QuotaLimits): ConsumeResult {
  const d = quotaGuard().tryConsume(api, limits, Date.now());
  notify();
  if (d.ok) return true;
  if (d.reason === "gemini-rpm") return { waitMs: d.retryAfterMs, message: quotaMessage(d) };
  return quotaMessage(d);
}

export function setVisionUsed(used: number): void {
  quotaGuard().setVisionUsed(used, Date.now());
  notify();
}

// ---------------------------------------------------------------------------
// 時計（残り時間・期間の切り替えの表示用）
// ---------------------------------------------------------------------------

let clock = 0;
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(cb: () => void) {
  clockListeners.add(cb);
  if (!clockTimer) {
    clock = Date.now();
    clockTimer = setInterval(() => {
      clock = Date.now();
      // 期間の切り替え・古いタイムスタンプの削除を定期的に保存へ反映する
      quotaGuard().compact(clock);
      for (const l of clockListeners) l();
    }, 1000);
  }
  return () => {
    clockListeners.delete(cb);
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  };
}

/** 1秒ごとに更新される現在時刻。サーバー描画時・購読前は 0 */
export function useNow(): number {
  return useSyncExternalStore(
    subscribeClock,
    () => clock,
    () => 0,
  );
}
