import { describe, expect, it } from "vitest";
import {
  ClientQuotaGuard,
  checkQuota,
  emptyQuota,
  nextPacificMidnight,
  nextPacificMonthStart,
  normalizeQuota,
  pacificDayKey,
  pacificMonthKey,
  quotaMessage,
  quotaView,
  recordUse,
  type QuotaLimits,
  type QuotaStorage,
} from "@/lib/quota";

const LIMITS: QuotaLimits = { visionMonthly: 3, geminiRpm: 2, geminiRpd: 5 };
const t = (iso: string) => Date.parse(iso);

function memoryStorage(): QuotaStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

describe("太平洋時間の暦", () => {
  it("UTC の月初でも太平洋時間ではまだ前月", () => {
    // 2026-12-01 05:00 UTC = 2026-11-30 21:00 PST
    expect(pacificMonthKey(t("2026-12-01T05:00:00Z"))).toBe("2026-11");
    expect(pacificMonthKey(t("2026-12-01T08:00:00Z"))).toBe("2026-12");
  });

  it("夏時間（PDT, UTC-7）と標準時（PST, UTC-8）で日付の境目が変わる", () => {
    // 7月は UTC-7：07:00 UTC が0時
    expect(pacificDayKey(t("2026-07-10T06:59:59Z"))).toBe("2026-07-09");
    expect(pacificDayKey(t("2026-07-10T07:00:00Z"))).toBe("2026-07-10");
    // 1月は UTC-8：08:00 UTC が0時
    expect(pacificDayKey(t("2026-01-10T07:59:59Z"))).toBe("2026-01-09");
    expect(pacificDayKey(t("2026-01-10T08:00:00Z"))).toBe("2026-01-10");
  });

  it("次の太平洋時間0時を返す", () => {
    expect(nextPacificMidnight(t("2026-07-10T12:00:00Z"))).toBe(t("2026-07-11T07:00:00Z"));
    expect(nextPacificMidnight(t("2026-01-10T12:00:00Z"))).toBe(t("2026-01-11T08:00:00Z"));
  });

  it("夏時間の切り替え日をまたいでも0時を返す", () => {
    // 2026-03-08 に PST→PDT。3/7 昼（PST）の次の0時は 3/8 00:00 PST = 08:00 UTC
    expect(nextPacificMidnight(t("2026-03-07T20:00:00Z"))).toBe(t("2026-03-08T08:00:00Z"));
    // 3/8 昼（PDT）の次の0時は 3/9 00:00 PDT = 07:00 UTC
    expect(nextPacificMidnight(t("2026-03-08T20:00:00Z"))).toBe(t("2026-03-09T07:00:00Z"));
    // 2026-11-01 に PDT→PST
    expect(nextPacificMidnight(t("2026-10-31T20:00:00Z"))).toBe(t("2026-11-01T07:00:00Z"));
    expect(nextPacificMidnight(t("2026-11-01T20:00:00Z"))).toBe(t("2026-11-02T08:00:00Z"));
  });

  it("次の月初（太平洋時間）を返す。年末もまたぐ", () => {
    expect(nextPacificMonthStart(t("2026-12-15T00:00:00Z"))).toBe(t("2027-01-01T08:00:00Z"));
    expect(nextPacificMonthStart(t("2026-06-15T00:00:00Z"))).toBe(t("2026-07-01T07:00:00Z"));
  });
});

describe("normalizeQuota", () => {
  const now = t("2026-12-10T20:00:00Z");

  it("壊れたデータや空は初期値", () => {
    expect(normalizeQuota(null, now)).toEqual(emptyQuota(now));
    expect(normalizeQuota("{", now)).toEqual(emptyQuota(now));
    expect(normalizeQuota('"x"', now)).toEqual(emptyQuota(now));
  });

  it("月・日が変わったらリセットする", () => {
    const raw = JSON.stringify({
      vision: { month: "2026-11", count: 500 },
      sarashina: { month: "2026-12", count: 7 },
      gemini: { day: "2026-12-09", count: 30, recent: [] },
    });
    const q = normalizeQuota(raw, now);
    expect(q.vision.count).toBe(0);
    expect(q.sarashina.count).toBe(7);
    expect(q.gemini.count).toBe(0);
  });

  it("1分より古いタイムスタンプ・数値以外は捨てる", () => {
    const raw = JSON.stringify({
      gemini: { day: "2026-12-10", count: 2, recent: [now - 61_000, now - 10_000, "x", now + 5_000] },
    });
    expect(normalizeQuota(raw, now).gemini.recent).toEqual([now - 10_000]);
  });

  it("負数や文字列の回数は0として扱う", () => {
    const raw = JSON.stringify({ vision: { month: "2026-12", count: -3 } });
    expect(normalizeQuota(raw, now).vision.count).toBe(0);
  });
});

describe("checkQuota / recordUse", () => {
  const now = t("2026-12-10T20:00:00Z");

  it("Vision は上限に達したらブロック", () => {
    let q = emptyQuota(now);
    for (let i = 0; i < 3; i++) {
      expect(checkQuota(q, "vision", LIMITS, now).ok).toBe(true);
      q = recordUse(q, "vision", now);
    }
    expect(checkQuota(q, "vision", LIMITS, now)).toEqual({
      ok: false,
      reason: "vision-monthly",
      limit: 3,
    });
  });

  it("Sarashina はブロックしない", () => {
    let q = emptyQuota(now);
    for (let i = 0; i < 100; i++) q = recordUse(q, "sarashina", now);
    expect(checkQuota(q, "sarashina", LIMITS, now).ok).toBe(true);
    expect(q.sarashina.count).toBe(100);
  });

  it("Gemini の分間上限では待ち時間を返し、1分経てば送れる", () => {
    let q = emptyQuota(now);
    q = recordUse(q, "gemini", now - 20_000);
    q = recordUse(q, "gemini", now - 5_000);
    const d = checkQuota(q, "gemini", LIMITS, now);
    expect(d).toEqual({ ok: false, reason: "gemini-rpm", limit: 2, retryAfterMs: 40_000 });
    expect(checkQuota(q, "gemini", LIMITS, now + 40_000).ok).toBe(true);
  });

  it("Gemini の日次上限は分間上限より優先", () => {
    const q = { ...emptyQuota(now), gemini: { day: pacificDayKey(now), count: 5, recent: [] } };
    expect(checkQuota(q, "gemini", LIMITS, now)).toMatchObject({ reason: "gemini-rpd" });
  });
});

describe("ClientQuotaGuard", () => {
  const now = t("2026-12-10T20:00:00Z");

  it("上限内なら加算して保存、上限なら加算しない", () => {
    const s = memoryStorage();
    const g = new ClientQuotaGuard(s, "k");
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(true);
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(true);
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(true);
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(false);
    expect(g.read(now).vision.count).toBe(3);
  });

  it("保存するのは回数・期間・時刻だけ", () => {
    const s = memoryStorage();
    const g = new ClientQuotaGuard(s, "k");
    g.tryConsume("gemini", LIMITS, now);
    const stored = JSON.parse(s.map.get("k")!);
    expect(Object.keys(stored).sort()).toEqual(["gemini", "sarashina", "v", "vision"]);
    expect(stored.gemini).toEqual({ day: "2026-12-10", count: 1, recent: [now] });
  });

  it("使用数を手動補正できる", () => {
    const g = new ClientQuotaGuard(memoryStorage(), "k");
    g.setVisionUsed(3, now);
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(false);
    g.setVisionUsed(0, now);
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(true);
  });

  it("localStorage が使えなくてもメモリで動く", () => {
    const g = new ClientQuotaGuard(null, "k");
    expect(g.persistent).toBe(false);
    g.tryConsume("vision", LIMITS, now);
    expect(g.read(now).vision.count).toBe(1);
  });

  it("書き込みが例外でも続行する", () => {
    const g = new ClientQuotaGuard(
      {
        getItem: () => null,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
      "k",
    );
    expect(g.tryConsume("vision", LIMITS, now).ok).toBe(true);
  });
});

describe("quotaView / quotaMessage", () => {
  const now = t("2026-12-10T20:00:00Z");
  it("残枠を計算する", () => {
    let q = emptyQuota(now);
    q = recordUse(q, "vision", now);
    q = recordUse(q, "gemini", now - 1_000);
    q = recordUse(q, "gemini", now);
    const v = quotaView(q, LIMITS, now);
    expect(v.vision).toMatchObject({ used: 1, limit: 3, remaining: 2 });
    expect(v.gemini).toMatchObject({
      usedToday: 2,
      remainingToday: 3,
      usedLastMinute: 2,
      remainingThisMinute: 0,
      retryAfterMs: 59_000,
    });
  });

  it("メッセージは日本語", () => {
    expect(quotaMessage({ ok: false, reason: "vision-monthly", limit: 900 })).toContain("900件");
    expect(quotaMessage({ ok: false, reason: "gemini-rpm", limit: 8, retryAfterMs: 12_300 })).toContain(
      "13秒",
    );
  });
});
