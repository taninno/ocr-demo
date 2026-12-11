"use client";

import { useId, useState, type FormEvent } from "react";
import type { ApiKeys } from "@/lib/types";

type KeyField = {
  id: keyof ApiKeys;
  label: string;
  username: string;
  note?: string;
};

const FIELDS: KeyField[] = [
  { id: "sarashina", label: "Sarashina APIキー（OCR用）", username: "sarashina" },
  { id: "vision", label: "Google Cloud Vision APIキー（OCR用）", username: "google-cloud-vision" },
  {
    id: "gemini",
    label: "Gemini APIキー（AI審判用）",
    username: "gemini",
    note: "AI採点OFF時は未入力で構いません",
  },
];

/**
 * パスワードマネージャーに保存させるため、キーごとに独立した <form> にし、
 * 非表示の username フィールドと type="password" を対にする。
 * 「保存」ボタンの submit で保存提案を促し、preventDefault で画面遷移させない。
 */
function KeyForm({
  field,
  value,
  onChange,
}: {
  field: KeyField;
  value: string;
  onChange: (v: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  /** 「保存」を押した時点のキー（キーを変更したら表示を戻す）。キー自体は親の state にのみ保持 */
  const [offeredFor, setOfferedFor] = useState<string | null>(null);
  const [emptyWarning, setEmptyWarning] = useState(false);
  const inputId = `${field.id}-api-key`;
  const noteId = useId();
  const statusId = useId();
  const filled = value.trim() !== "";
  const offered = filled && offeredFor === value;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!filled) {
      setEmptyWarning(true);
      return;
    }
    setEmptyWarning(false);
    setOfferedFor(value);
  };

  return (
    <form
      onSubmit={onSubmit}
      action="#"
      method="post"
      autoComplete="on"
      className="flex flex-col gap-1"
    >
      {/* パスワードマネージャーがキーを識別するための username（画面には出さない） */}
      <input
        type="text"
        name={`${field.id}-username`}
        id={`${field.id}-username`}
        autoComplete="username"
        value={field.username}
        readOnly
        hidden
      />
      <label htmlFor={inputId} className="text-sm font-medium">
        {field.label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            id={inputId}
            name={inputId}
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={value}
            onChange={(e) => {
              setEmptyWarning(false);
              onChange(e.target.value);
            }}
            aria-describedby={[statusId, field.note ? noteId : ""].filter(Boolean).join(" ")}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 pr-11 font-mono text-sm dark:border-slate-600 dark:bg-slate-900"
            placeholder="未入力"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "キーを隠す" : "キーを表示"}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
        <button
          type="submit"
          className={`shrink-0 rounded-lg border px-3 text-sm ${
            offered
              ? "border-emerald-500 text-emerald-700 dark:text-emerald-300"
              : "border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
          }`}
        >
          {offered ? "✓ 提案済" : "保存"}
        </button>
      </div>
      <p id={statusId} role="status" className="text-xs">
        {emptyWarning ? (
          <span className="text-amber-700 dark:text-amber-400">キーを入力してから「保存」を押してください</span>
        ) : filled ? (
          <span className="text-emerald-700 dark:text-emerald-400">
            ✓ 設定済み：このタブで使用します（再読み込みすると消えます）
            {offered && (
              <>
                <br />
                ブラウザのパスワードマネージャーに保存を提案しました。保存されたかはブラウザの表示で確認してください
              </>
            )}
          </span>
        ) : (
          <span className="text-slate-500">未設定</span>
        )}
      </p>
      {field.note && (
        <p id={noteId} className="text-xs text-slate-500">
          {field.note}
        </p>
      )}
    </form>
  );
}

export function ApiKeyPanel({
  keys,
  onChange,
  mock,
}: {
  keys: ApiKeys;
  onChange: (keys: ApiKeys) => void;
  mock: boolean;
}) {
  const [open, setOpen] = useState(true);
  const panelId = useId();
  const filled = FIELDS.filter((f) => keys[f.id]).length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between px-4 py-3 text-left font-semibold"
        >
          <span>
            APIキー
            <span className="ml-2 text-xs font-normal text-slate-500">
              {mock ? "モックモード中（キー不要）" : `${filled} / 3 入力済`}
            </span>
          </span>
          <span aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}>
            ▾
          </span>
        </button>
      </h2>
      <div id={panelId} hidden={!open} className="space-y-4 border-t border-slate-200 px-4 py-4 dark:border-slate-700">
        {FIELDS.map((f) => (
          <KeyForm
            key={f.id}
            field={f}
            value={keys[f.id]}
            onChange={(v) => onChange({ ...keys, [f.id]: v })}
          />
        ))}
        <p className="text-xs leading-relaxed text-slate-500">
          キーはこのアプリでは保存しません（メモリ上のみ）。「保存」を押すとブラウザのパスワードマネージャーに保存を提案させます。
          Google Cloud Vision・Gemini のキーは中継サーバーを経由して各APIへ転送されるだけで、記録されません。
          Sarashina のキーはブラウザから Sarashina API へ直接送られ、このアプリのサーバーを通りません。
        </p>
      </div>
    </section>
  );
}

function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-7 0-11-7-11-7a18.5 18.5 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M1 1l22 22" />
    </svg>
  );
}
