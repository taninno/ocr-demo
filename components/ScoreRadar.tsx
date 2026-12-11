"use client";

import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { AXES, AXIS_LABELS, type Axis } from "@/lib/config";
import type { EngineScore } from "@/lib/scoring";
import { ENGINE_LABELS, type EngineId } from "@/lib/types";

export const ENGINE_COLORS: Record<EngineId, string> = {
  sarashina: "#4f46e5",
  vision: "#ea580c",
};

/** 文字に使う色（白背景でコントラスト比 4.5:1 以上。図形の色より濃くしている） */
export const ENGINE_TEXT_COLORS: Record<EngineId, string> = {
  sarashina: "#4338ca",
  vision: "#c2410c",
};

/**
 * 評価済みの軸のみでレーダーチャートを描く。
 * 評価済みの軸が3本未満（AI採点OFFなど）の場合はレーダーが成立しないため、横棒で比較表示する。
 */
export function ScoreRadar({ scores }: { scores: Record<EngineId, EngineScore> }) {
  const axes: Axis[] = AXES.filter(
    (a) => scores.sarashina.axes[a] != null || scores.vision.axes[a] != null,
  );
  const data = axes.map((a) => ({
    axis: AXIS_LABELS[a],
    sarashina: round(scores.sarashina.axes[a]),
    vision: round(scores.vision.axes[a]),
  }));

  if (axes.length < 3) {
    return (
      <div className="space-y-3" role="group" aria-label="スコア比較">
        {data.map((d) => (
          <div key={d.axis}>
            <p className="mb-1 text-sm font-medium">{d.axis}</p>
            {(["sarashina", "vision"] as EngineId[]).map((e) => (
              <div key={e} className="mb-1 flex items-center gap-2 text-xs">
                <span className="w-24 shrink-0">{ENGINE_LABELS[e]}</span>
                <div className="h-3 flex-1 overflow-hidden rounded bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded"
                    style={{ width: `${d[e] ?? 0}%`, background: ENGINE_COLORS[e] }}
                  />
                </div>
                <span className="w-10 text-right tabular-nums">{d[e] ?? "—"}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="h-72 w-full sm:h-80" role="img" aria-label={describe(data)}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="68%" margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
          <PolarGrid />
          <PolarAngleAxis dataKey="axis" tick={renderTick} />
          <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} tickCount={6} />
          {(["sarashina", "vision"] as EngineId[]).map((e) => (
            <Radar
              key={e}
              name={ENGINE_LABELS[e]}
              dataKey={e}
              stroke={ENGINE_COLORS[e]}
              fill={ENGINE_COLORS[e]}
              fillOpacity={0.2}
              strokeWidth={2}
              isAnimationActive={false}
            />
          ))}
          <Tooltip formatter={(v) => (v == null ? "未評価" : `${v}点`)} />
          {/* 凡例は描画順（Sarashina → Google Cloud Vision）。既定の名前順ソートを無効にする */}
          <Legend
            wrapperStyle={{ fontSize: 12 }}
            itemSorter={null}
            formatter={(value: string, entry) => (
              <span style={{ color: ENGINE_TEXT_COLORS[entry.dataKey as EngineId] ?? undefined }}>
                {value}
              </span>
            )}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 軸ラベルを2行に分けて表示する（スマホ幅での見切れ対策） */
const LABEL_LINES: Record<string, string[]> = {
  文字認識精度: ["文字認識", "精度"],
  "レイアウト・表再現": ["レイアウト・", "表再現"],
  "縦書き・読み順": ["縦書き・", "読み順"],
  レスポンス速度: ["レスポンス", "速度"],
};

function splitLabel(label: string): string[] {
  return LABEL_LINES[label] ?? [label];
}

type TickProps = {
  x?: number | string;
  y?: number | string;
  textAnchor?: string;
  payload?: { value?: string };
};

function renderTick(props: TickProps) {
  const { x = 0, y = 0, textAnchor = "middle", payload } = props;
  const lines = splitLabel(String(payload?.value ?? ""));
  const ny = Number(y);
  // 2行のときは中心を合わせるため半行分上にずらす
  const dy = lines.length > 1 ? -4 : 4;
  return (
    <text
      x={Number(x)}
      y={ny + dy}
      textAnchor={textAnchor as "start" | "middle" | "end"}
      fontSize={11}
      fill="currentColor"
    >
      {lines.map((l, i) => (
        <tspan key={i} x={Number(x)} dy={i === 0 ? 0 : 13}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

function round(n: number | null): number | null {
  return n == null ? null : Math.round(n);
}

function describe(data: { axis: string; sarashina: number | null; vision: number | null }[]): string {
  return (
    "レーダーチャート：" +
    data
      .map((d) => `${d.axis} Sarashina ${d.sarashina ?? "未評価"}点、Google Cloud Vision ${d.vision ?? "未評価"}点`)
      .join("／")
  );
}
