import { VISION } from "./config";
import { usdToJpy } from "./scoring";
import type { EngineId } from "./types";

export type CostLabel = { main: string; sub?: string; tooltip?: string };

function yen(n: number): string {
  // 小数点以下2桁まで、末尾の0は落とす
  return `¥${Number(n.toFixed(2)).toLocaleString("ja-JP")}`;
}

function usd(n: number): string {
  return "$" + String(n);
}

export function costLabel(
  engine: EngineId,
  opts: { jpyPerUsd: number; sarashinaProvisionalJpy: number | null },
): CostLabel {
  if (engine === "vision") {
    const jpy = usdToJpy(VISION.unitPriceUsd, opts.jpyPerUsd);
    return {
      main: `${usd(VISION.unitPriceUsd)} / 件（約 ${yen(jpy)}）`,
      sub: "※無料枠内のため実請求 ¥0",
      tooltip: `理論単価 ${usd(VISION.unitPriceUsd * 1000)} / 1,000件、為替 ${opts.jpyPerUsd}円/$ で換算`,
    };
  }
  return {
    main: "¥0（無償ベータ版・料金非公開）",
    sub:
      opts.sarashinaProvisionalJpy != null
        ? `仮単価 ${yen(opts.sarashinaProvisionalJpy)} / 件（試算）`
        : undefined,
    tooltip: "無償ベータ版につき理論単価は非公開",
  };
}
