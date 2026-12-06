import { execSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";

/**
 * Runs once before the integration tests:
 *  1. refuses to touch anything but a local database (these tests WIPE it),
 *  2. resets the schema from prisma/schema.prisma,
 *  3. starts the built app (`next start`) so tests can call the real API.
 * Needs `npm run build` first.
 */
export const PORT = 3100;
let server: ChildProcess | undefined;

function assertSafeToRun() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Point it at a throwaway local Postgres (see the CI workflow).");
  }
  const host = new URL(url).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Refusing to run: integration tests wipe the database, and DATABASE_URL points at "${host}". Use a local Postgres.`);
  }
  // next start would load .env and pick up production secrets (SMTP, Blob, Google).
  if (existsSync(".env")) {
    throw new Error("Rename .env (e.g. to .env.bak) before running integration tests locally, then rename it back.");
  }
}

async function waitForServer(url: string, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`The app didn't start on ${url} within ${timeoutMs / 1000}s. Did you run "npm run build"?`);
}

export async function setup() {
  assertSafeToRun();

  execSync("npx prisma db push --force-reset --skip-generate", { stdio: "inherit" });

  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    env: process.env,
    stdio: "inherit",
  });
  await waitForServer(`http://localhost:${PORT}/api/auth/me`, 60_000);
}

export async function teardown() {
  server?.kill();
}