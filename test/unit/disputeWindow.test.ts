import { describe, expect, it } from "vitest";
import { withinDisputeWindow, DISPUTE_WINDOW_MS, isDisputeReason } from "@/lib/disputeReasons";

const HOUR = 60 * 60 * 1000;

describe("withinDisputeWindow", () => {
  const start = new Date("2026-12-01T10:00:00Z");
  const end = new Date("2026-12-01T11:00:00Z");

  it("is closed before the class starts", () => {
    expect(withinDisputeWindow(start, end, start.getTime() - 1)).toBe(false);
  });

  it("is open during the class", () => {
    expect(withinDisputeWindow(start, end, start.getTime() + 30 * 60 * 1000)).toBe(true);
  });

  it("stays open until the window after the class ends", () => {
    expect(withinDisputeWindow(start, end, end.getTime() + DISPUTE_WINDOW_MS)).toBe(true);
  });

  it("closes right after the window", () => {
    expect(withinDisputeWindow(start, end, end.getTime() + DISPUTE_WINDOW_MS + 1)).toBe(false);
  });

  it("accepts ISO strings as well as Dates", () => {
    expect(withinDisputeWindow(start.toISOString(), end.toISOString(), end.getTime() + HOUR)).toBe(true);
  });
});

describe("isDisputeReason", () => {
  it("accepts known reasons only", () => {
    expect(isDisputeReason("NO_SHOW")).toBe(true);
    expect(isDisputeReason("MADE_UP")).toBe(false);
    expect(isDisputeReason(42)).toBe(false);
  });
});