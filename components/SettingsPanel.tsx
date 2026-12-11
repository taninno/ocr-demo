"use client";

import { useId, useState } from "react";
import { setVisionUsed, useNow, useQuotaRaw } from "@/hooks/useQuota";
import {
  AXES,
  AXIS_LABELS,
  COST,
  DEFAULT_WEIGHTS,
  SETTINGS_BOUNDS,
  VISION,
} from "@/lib/config";
import { normalizeQuota } from "@/lib/quota";
import { parseBounded, type Bounds } from "@/lib/settings";
import type { Settings } from "@/lib/types";

export const DEFAULT_SETTINGS: Settings = {
  jpyPerUsd: COST.defaultJpyPerUsd,
  sarashinaProvisionalJpy: null,
  weights: DEFAULT_WEIGHTS,
  visionMonthlyLimit: VISION.defaultMonthlyLimit,
};

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm tabular-nums dark:border-slate-600 dark:bg-slate-900 aria-[invalid=true]:border-red-500";

/** 入力中の文字列を保持し、有効な値になったときだけ反映する数値欄 */
function NumberField({
  label,
  value,
  onCommit,
  bounds,
  unit,
  integer,
  allowEmpty,
  placeholder,
  hint,
  disabled,
}: {
  label: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  bounds: Bounds;
  unit: string;
  integer?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value == null ? "" : String(value));
  const parsed = parseBounded(shown, bounds, integer);
  const invalid = parsed === undefined || (parsed === null && !allowEmpty);
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode={integer ? "numeric" : "decimal"}
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
          value={shown}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={invalid}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const n = parseBounded(text, bounds, integer);
            if (n !== undefined && (n !== null || allowEmpty)) onCommit(n);
          }}
          onBlur={() => setDraft(null)}
          className={inputClass}
        />
        <span className="shrink-0 text-sm text-slate-500">{unit}</span>
      </div>
      <p id={`${id}-hint`} className={`text-xs ${invalid ? "text-red-600" : "text-slate-500"}`}>
        {invalid
          ? `${bounds.min.toLocaleString("ja-JP")}〜${bounds.max.toLocaleString("ja-JP")}${integer ? "の整数" : ""}で入力してください（反映されていません）`
          : hint}
      </p>
    </div>
  );
}

export function SettingsPanel({
  settings,
  onChange,
  disabled,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  disabled?: boolean;
}) {
  const weightSum = AXES.reduce((s, a) => s + settings.weights[a], 0);
  return (
    <details className="group rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 font-semibold">
        <span>設定（為替・仮単価・重み・上限）</span>
        <span aria-hidden className="text-slate-400 transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="space-y-6 border-t border-slate-200 p-4 dark:border-slate-700">
        <p className="text-xs text-slate-500">
          設定はこのタブの中だけで使います（保存しません。再読み込みすると既定値に戻ります）。
        </p>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold">コスト</legend>
          <NumberField
            label="為替レート"
            unit="円 / $"
            value={settings.jpyPerUsd}
            bounds={SETTINGS_BOUNDS.jpyPerUsd}
            onCommit={(v) => v != null && onChange({ ...settings, jpyPerUsd: v })}
            hint={`Google Cloud Vision の円換算に使います（既定 ${COST.defaultJpyPerUsd}円/$）`}
            disabled={disabled}
          />
          <NumberField
            label="Sarashina の仮単価"
            unit="円 / 件"
            value={settings.sarashinaProvisionalJpy}
            bounds={SETTINGS_BOUNDS.sarashinaProvisionalJpy}
            allowEmpty
            placeholder="未入力（¥0 として扱う）"
            onCommit={(v) => onChange({ ...settings, sarashinaProvisionalJpy: v })}
            hint="入力するとコスパの点数をこの単価で試算します。空欄で無償ベータ版（¥0）として扱います"
            disabled={disabled}
          />
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold">総合スコアの重み</legend>
          {AXES.map((axis) => (
            <WeightSlider
              key={axis}
              label={AXIS_LABELS[axis]}
              value={settings.weights[axis]}
              disabled={disabled}
              onChange={(w) =>
                onChange({ ...settings, weights: { ...settings.weights, [axis]: w } })
              }
            />
          ))}
          <p className={`text-xs ${weightSum === 0 ? "text-red-600" : "text-slate-500"}`}>
            {weightSum === 0
              ? "すべて0のため総合スコアを計算できません"
              : "0 にした軸は総合スコアに含めません。未評価の軸（AI採点OFF時の精度系3軸）は自動で除きます"}
          </p>
          <button
            type="button"
            className="btn-secondary"
            disabled={disabled}
            onClick={() => onChange({ ...settings, weights: DEFAULT_WEIGHTS })}
          >
            重みを均等に戻す
          </button>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold">Google Cloud Vision の月間上限</legend>
          <NumberField
            label="月間上限"
            unit="件"
            integer
            value={settings.visionMonthlyLimit}
            bounds={SETTINGS_BOUNDS.visionMonthlyLimit}
            onCommit={(v) => v != null && onChange({ ...settings, visionMonthlyLimit: v })}
            hint={`公式の無料枠は月${VISION.officialFreeTierPerMonth.toLocaleString("ja-JP")}件。既定は安全マージンを取って${VISION.defaultMonthlyLimit}件`}
            disabled={disabled}
          />
          <VisionUsedField disabled={disabled} />
        </fieldset>

        <p
          role="note"
          className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          シークレットモードや閲覧履歴の削除、別の端末・ブラウザではカウントがリセットされます。確実な上限はGoogle
          Cloud側の割り当て設定で行ってください
        </p>

        <button
          type="button"
          className="btn-secondary"
          disabled={disabled}
          onClick={() => onChange(DEFAULT_SETTINGS)}
        >
          すべて既定値に戻す
        </button>
      </div>
    </details>
  );
}

function WeightSlider({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const b = SETTINGS_BOUNDS.weight;
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="w-36 shrink-0 text-sm">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={b.min}
        max={b.max}
        step={b.step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 flex-1 accent-indigo-600"
      />
      <output htmlFor={id} className="w-6 text-right text-sm font-semibold tabular-nums">
        {value}
      </output>
    </div>
  );
}

/** 当月の Google Cloud Vision 使用数の手動補正（localStorage のカウンターを書き換える） */
function VisionUsedField({ disabled }: { disabled?: boolean }) {
  const id = useId();
  const raw = useQuotaRaw();
  const now = useNow();
  const used = raw === null || now === 0 ? null : normalizeQuota(raw, now).vision.count;
  const [draft, setDraft] = useState("");
  const [done, setDone] = useState(false);
  const parsed = parseBounded(draft, SETTINGS_BOUNDS.visionUsed, true);
  const valid = typeof parsed === "number";

  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        setVisionUsed(parsed);
        setDraft("");
        setDone(true);
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        今月の使用数（この端末のカウント）：
        <span className="tabular-nums">{used == null ? "—" : `${used.toLocaleString("ja-JP")}件`}</span>
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={SETTINGS_BOUNDS.visionUsed.min}
          max={SETTINGS_BOUNDS.visionUsed.max}
          step={1}
          value={draft}
          placeholder="補正後の件数"
          disabled={disabled}
          aria-invalid={draft !== "" && !valid}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setDraft(e.target.value);
            setDone(false);
          }}
          className={inputClass}
        />
        <button type="submit" className="btn-secondary shrink-0 whitespace-nowrap" disabled={disabled || !valid}>
          反映
        </button>
      </div>
      <p id={`${id}-hint`} role="status" className="text-xs text-slate-500">
        {done
          ? "✓ 使用数を補正しました"
          : "Google Cloud コンソールの実績や、他の端末で使った分に合わせて補正できます"}
      </p>
    </form>
  );
}
