import { describe, expect, it } from "vitest";
import { formatMoney, formatMoneyCompact, currencyLabel } from "@/lib/currency";

describe("formatMoney", () => {
  it("formats USD with a $ sign and two decimals", () => {
    expect(formatMoney("40.5", "USD")).toBe("$40.50");
    expect(formatMoney(1250, "USD")).toBe("$1,250.00");
  });

  it("formats LKR with thousands separators and two decimals", () => {
    const out = formatMoney(1250, "LKR");
    expect(out).toContain("1,250.00");
    expect(out).not.toContain("$");
  });

  it("treats an unknown currency as LKR", () => {
    expect(formatMoney(10, "EUR")).toBe(formatMoney(10, "LKR"));
  });

  it("shows 0 for missing or invalid amounts instead of NaN", () => {
    expect(formatMoney(null, "USD")).toBe("$0.00");
    expect(formatMoney(undefined, "USD")).toBe("$0.00");
    expect(formatMoney("not a number", "USD")).toBe("$0.00");
  });
});

describe("formatMoneyCompact", () => {
  it("drops the cents on whole amounts", () => {
    expect(formatMoneyCompact(12500, "USD")).toBe("$12,500");
  });

  it("keeps the cents when there are some", () => {
    expect(formatMoneyCompact(12.5, "USD")).toBe("$12.50");
  });
});

describe("currencyLabel", () => {
  it("labels each supported currency", () => {
    expect(currencyLabel("USD")).toBe("US Dollar ($)");
    expect(currencyLabel("LKR")).toBe("Sri Lankan Rupee (Rs)");
    expect(currencyLabel()).toBe("Sri Lankan Rupee (Rs)");
  });
});