import { describe, expect, it } from "vitest";
import { api } from "./helpers";

/**
 * Real HTTP requests to the real app (`next start`) backed by a real Postgres.
 * Nothing is mocked: if a route, the database or the JWT handling breaks, these fail.
 */
const email = `student-${Date.now()}@test.local`;
const password = "Sup3r-secret-pass";

describe("Sign up and sign in", () => {
  let token = "";

  it("registers a new student and returns a session token", async () => {
    const res = await api("/api/auth/register", {
      body: { email, password, firstName: "Nimal", lastName: "Perera", role: "STUDENT" },
    });
    expect(res.status).toBe(201);
    expect(res.json.user).toMatchObject({ email, role: "STUDENT" });
    expect(res.json.user).not.toHaveProperty("password");
    expect(typeof res.json.token).toBe("string");
  });

  it("rejects a second account with the same email", async () => {
    const res = await api("/api/auth/register", {
      body: { email, password, firstName: "Nimal", lastName: "Perera", role: "STUDENT" },
    });
    expect(res.status).toBe(409);
  });

  it("rejects sign-up with missing fields", async () => {
    const res = await api("/api/auth/register", { body: { email: `x-${Date.now()}@test.local` } });
    expect(res.status).toBe(400);
  });

  it("refuses a wrong password", async () => {
    const res = await api("/api/auth/login", { body: { email, password: "wrong-password" } });
    expect(res.status).toBe(401);
    expect(res.json.code).toBe("WRONG_PASSWORD");
  });

  it("tells an unknown email to sign up", async () => {
    const res = await api("/api/auth/login", { body: { email: "nobody@test.local", password } });
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("ACCOUNT_NOT_FOUND");
  });

  it("signs in with the right password", async () => {
    const res = await api("/api/auth/login", { body: { email, password } });
    expect(res.status).toBe(200);
    token = res.json.token;
    expect(token).toBeTruthy();
  });

  it("returns the signed-in user from /api/auth/me", async () => {
    const res = await api("/api/auth/me", { token });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ email, role: "STUDENT", isActive: true });
  });

  it("rejects /api/auth/me without a token, or with a forged one", async () => {
    expect((await api("/api/auth/me")).status).toBe(401);
    expect((await api("/api/auth/me", { token: "not.a.real.jwt" })).status).toBe(401);
  });
});

describe("Settlement cron endpoint", () => {
  it("rejects calls without the cron secret", async () => {
    const res = await api("/api/cron/settle-bookings");
    expect(res.status).toBe(401);
  });

  it("runs with the cron secret", async () => {
    const res = await api("/api/cron/settle-bookings", {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true });
  });
});

describe("Public pages", () => {
  it.each(["/", "/teachers", "/how-it-works", "/auth"])("%s loads", async (path) => {
    const res = await api(path);
    expect(res.status).toBe(200);
    expect(res.text).toContain("<html");
  });
});