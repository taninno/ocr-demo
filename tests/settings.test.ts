import { describe, expect, it } from "vitest";
import { parseBounded } from "@/lib/settings";

describe("parseBounded", () => {
  const b = { min: 0, max: 1000 };
  it("空欄は null", () => {
    expect(parseBounded("  ", b)).toBeNull();
  });
  it("範囲内の数値を返す", () => {
    expect(parseBounded("155", b)).toBe(155);
    expect(parseBounded("0.5", b)).toBe(0.5);
    expect(parseBounded("0", b)).toBe(0);
  });
  it("範囲外・数値以外は undefined", () => {
    expect(parseBounded("-1", b)).toBeUndefined();
    expect(parseBounded("1001", b)).toBeUndefined();
    expect(parseBounded("abc", b)).toBeUndefined();
    expect(parseBounded("Infinity", b)).toBeUndefined();
  });
  it("整数指定では小数を拒否する", () => {
    expect(parseBounded("10.5", b, true)).toBeUndefined();
    expect(parseBounded("10", b, true)).toBe(10);
  });
});
