import { afterEach, describe, expect, it } from "vitest";
import { commissionPercent, splitCommission, DEFAULT_COMMISSION_PERCENT } from "@/lib/commission";

describe("commissionPercent", () => {
  const original = process.env.PLATFORM_COMMISSION_PERCENT;
  afterEach(() => {
    if (original === undefined) delete process.env.PLATFORM_COMMISSION_PERCENT;
    else process.env.PLATFORM_COMMISSION_PERCENT = original;
  });

  it("defaults to 10% when the env var is unset", () => {
    delete process.env.PLATFORM_COMMISSION_PERCENT;
    expect(commissionPercent()).toBe(DEFAULT_COMMISSION_PERCENT);
    expect(DEFAULT_COMMISSION_PERCENT).toBe(10);
  });

  it("uses a valid value from the env var", () => {
    process.env.PLATFORM_COMMISSION_PERCENT = "15";
    expect(commissionPercent()).toBe(15);
  });

  it.each(["", "   ", "abc", "-5", "101"])("falls back to the default for %j", (raw) => {
    process.env.PLATFORM_COMMISSION_PERCENT = raw;
    expect(commissionPercent()).toBe(DEFAULT_COMMISSION_PERCENT);
  });
});

describe("splitCommission", () => {
  it("takes 10% of a class fee and gives the teacher the rest", () => {
    const { fee, net } = splitCommission(1000, 10);
    expect(fee.toString()).toBe("100");
    expect(net.toString()).toBe("900");
  });

  it("rounds the fee to the cent, half up", () => {
    // 10% of 33.35 = 3.335 -> 3.34
    const { fee, net } = splitCommission("33.35", 10);
    expect(fee.toFixed(2)).toBe("3.34");
    expect(net.toFixed(2)).toBe("30.01");
  });

  it.each([1, 999.99, 1234.57, 0.01, 50000])("fee + net always adds back to the gross (%s)", (gross) => {
    const { gross: g, fee, net } = splitCommission(gross, 10);
    expect(fee.add(net).equals(g)).toBe(true);
  });

  it("handles 0% and 100%", () => {
    expect(splitCommission(500, 0).fee.toNumber()).toBe(0);
    expect(splitCommission(500, 100).net.toNumber()).toBe(0);
  });
});