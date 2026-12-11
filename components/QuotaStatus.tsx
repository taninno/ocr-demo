"use client";

import { geminiLimits, useNow, useQuotaRaw } from "@/hooks/useQuota";
import { QUOTA } from "@/lib/config";
import { normalizeQuota, quotaView } from "@/lib/quota";

/** リセット時刻を利用者の端末の時刻で表示する */
function formatReset(ms: number): string {
  return new Date(ms).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 無料枠の残り（常時表示）：Vision は月間バー、Gemini は日次／分間バッジ、Sarashina は回数のみ */
export function QuotaStatus({
  visionMonthlyLimit,
  mock,
}: {
  visionMonthlyLimit: number;
  mock: boolean;
}) {
  const raw = useQuotaRaw();
  const now = useNow();

  if (raw === null || now === 0) {
    return (
      <section
        aria-label="無料枠の残り"
        className="h-[118px] rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
      />
    );
  }

  const v = quotaView(normalizeQuota(raw, now), geminiLimits(visionMonthlyLimit), now);
  const usedRatio = v.vision.limit > 0 ? Math.min(1, v.vision.used / v.vision.limit) : 1;
  const visionLow = v.vision.remaining <= v.vision.limit * QUOTA.warnRemainingRatio;
  const visionOut = v.vision.remaining === 0;

  return (
    <section
      aria-labelledby="quota-title"
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="quota-title" className="text-sm font-semibold">
          無料枠の残り（この端末）
        </h2>
        {mock && <p className="text-xs text-slate-500">モックモードの実行はカウントしません</p>}
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">Google Cloud Vision（今月）</span>
          <span className="tabular-nums">
            残り <b className={visionOut ? "text-red-600" : visionLow ? "text-amber-600" : ""}>
              {v.vision.remaining.toLocaleString("ja-JP")}
            </b>{" "}
            / {v.vision.limit.toLocaleString("ja-JP")}件
          </span>
        </div>
        <div
          role="meter"
          aria-label="Google Cloud Vision の今月の使用数"
          aria-valuemin={0}
          aria-valuemax={v.vision.limit}
          aria-valuenow={Math.min(v.vision.used, v.vision.limit)}
          aria-valuetext={`${v.vision.used}件使用、残り${v.vision.remaining}件`}
          className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
        >
          <div
            className={`h-full rounded-full ${visionOut ? "bg-red-500" : visionLow ? "bg-amber-500" : "bg-sky-500"}`}
            style={{ width: `${usedRatio * 100}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {visionOut
            ? "上限に達したため、Google Cloud Vision には送信しません。"
            : `${v.vision.used.toLocaleString("ja-JP")}件使用。`}
          リセット：{formatReset(v.vision.resetsAt)}（太平洋時間の月初）
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-sm">AI採点（Gemini）</span>
        <Badge
          label="本日"
          remaining={v.gemini.remainingToday}
          limit={v.gemini.rpd}
          title={`リセット：${formatReset(v.gemini.resetsAt)}（太平洋時間0時）`}
        />
        <Badge
          label="1分"
          remaining={v.gemini.remainingThisMinute}
          limit={v.gemini.rpm}
          extra={
            v.gemini.retryAfterMs > 0 ? `あと${Math.ceil(v.gemini.retryAfterMs / 1000)}秒` : undefined
          }
        />
        <span className="text-slate-500">
          日次リセット：{formatReset(v.gemini.resetsAt)}
        </span>
      </div>

      <p className="text-xs text-slate-500">
        Sarashina：今月この端末で {v.sarashina.used.toLocaleString("ja-JP")}回実行（上限なし）
      </p>
    </section>
  );
}

function Badge({
  label,
  remaining,
  limit,
  extra,
  title,
}: {
  label: string;
  remaining: number;
  limit: number;
  extra?: string;
  title?: string;
}) {
  const tone =
    remaining === 0
      ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200"
      : remaining <= Math.max(1, limit * QUOTA.warnRemainingRatio)
        ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200";
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 tabular-nums ${tone}`} title={title}>
      {label} 残り {remaining}/{limit}
      {extra && <span className="ml-1 font-semibold">（{extra}）</span>}
    </span>
  );
}

/** 実行ボタンの前に、上限で送信されないエンジンがあることを知らせる */
export function QuotaRunNotice({
  visionMonthlyLimit,
  judgeEnabled,
}: {
  visionMonthlyLimit: number;
  judgeEnabled: boolean;
}) {
  const raw = useQuotaRaw();
  const now = useNow();
  if (raw === null || now === 0) return null;
  const v = quotaView(normalizeQuota(raw, now), geminiLimits(visionMonthlyLimit), now);
  const notes = [
    v.vision.remaining === 0 &&
      "Google Cloud Vision は今月の上限に達しているため送信しません（Sarashina のみ実行します）",
    judgeEnabled &&
      v.gemini.remainingToday === 0 &&
      "AI採点（Gemini）は本日の上限に達しているため実行しません",
  ].filter((n): n is string => Boolean(n));
  if (notes.length === 0) return null;
  return (
    <ul role="note" className="list-disc space-y-1 pl-5 text-sm text-amber-700 dark:text-amber-400">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}
