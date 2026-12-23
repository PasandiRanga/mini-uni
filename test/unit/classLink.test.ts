import { describe, expect, it } from "vitest";
import { normalizeClassLink } from "@/lib/classLink";

describe("normalizeClassLink", () => {
  it("keeps a full https meeting link", () => {
    expect(normalizeClassLink("https://zoom.us/j/123456789?pwd=abc")).toBe("https://zoom.us/j/123456789?pwd=abc");
    expect(normalizeClassLink("  https://meet.google.com/abc-defg-hij  ")).toBe("https://meet.google.com/abc-defg-hij");
  });

  it("adds https:// when it was left off, and upgrades http", () => {
    expect(normalizeClassLink("zoom.us/j/123")).toBe("https://zoom.us/j/123");
    expect(normalizeClassLink("http://teams.microsoft.com/l/meetup")).toBe("https://teams.microsoft.com/l/meetup");
  });

  it("refuses things that aren't web addresses", () => {
    for (const bad of ["", "   ", "javascript:alert(1)", "mailto:a@b.com", "hello", "https://localhost", "zoom us/j/1", "https://user:pw@zoom.us/j/1", 42, null, undefined]) {
      expect(normalizeClassLink(bad)).toBeNull();
    }
  });

  it("refuses absurdly long links", () => {
    expect(normalizeClassLink(`https://zoom.us/${"a".repeat(600)}`)).toBeNull();
  });
});
