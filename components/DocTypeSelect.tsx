"use client";

import { DOC_TYPE_LABELS, type DocType } from "@/lib/types";

const ORDER: DocType[] = ["auto", "table", "receipt", "vertical", "handwriting"];

export function DocTypeSelect({
  value,
  onChange,
  disabled,
}: {
  value: DocType;
  onChange: (v: DocType) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">文書タイプ</legend>
      <div className="flex flex-wrap gap-2">
        {ORDER.map((t) => (
          <label
            key={t}
            className={`cursor-pointer rounded-full border px-3 py-2 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-500 ${
              value === t
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
            }`}
          >
            <input
              type="radio"
              name="doc-type"
              value={t}
              checked={value === t}
              onChange={() => onChange(t)}
              className="sr-only"
            />
            {DOC_TYPE_LABELS[t]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
