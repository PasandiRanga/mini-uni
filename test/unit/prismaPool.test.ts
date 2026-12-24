import { describe, expect, it } from "vitest";
import { withPoolDefaults } from "@/lib/prisma";

describe("withPoolDefaults", () => {
  it("adds a 15s connect timeout so a waking database isn't treated as down", () => {
    const url = new URL(withPoolDefaults("postgresql://u:p@ep-x-pooler.neon.tech/db")!);
    expect(url.searchParams.get("connect_timeout")).toBe("15");
    expect(url.searchParams.get("pgbouncer")).toBe("true");
  });

  it("keeps a connect timeout already in the URL", () => {
    const url = new URL(withPoolDefaults("postgresql://u:p@host/db?connect_timeout=30")!);
    expect(url.searchParams.get("connect_timeout")).toBe("30");
  });
});
