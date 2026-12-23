/**
 * A small fixed-window counter for slowing down guessing (passwords, email
 * codes). It lives in the server's memory, so on Vercel each running instance
 * keeps its own count: it stops a single client hammering one instance, not a
 * distributed attack. Pair it with a Vercel Firewall rate-limit rule on
 * /api/auth/* for a hard, platform-wide limit.
 */
type Entry = { count: number; resetAt: number };
const buckets = new Map<string, Entry>();

function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [key, e] of buckets) if (e.resetAt <= now) buckets.delete(key);
}

/** Whether `key` has used up its `limit` within the window. Doesn't count anything. */
export function isLimited(key: string, limit: number, now = Date.now()): { limited: boolean; retryAfterSec: number } {
  const e = buckets.get(key);
  if (!e || e.resetAt <= now) return { limited: false, retryAfterSec: 0 };
  return { limited: e.count >= limit, retryAfterSec: Math.ceil((e.resetAt - now) / 1000) };
}

/** Counts one attempt (e.g. a failed login) against `key`. Returns the count so far in this window. */
export function hit(key: string, windowMs: number, now = Date.now()): number {
  sweep(now);
  const e = buckets.get(key);
  if (!e || e.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }
  e.count += 1;
  return e.count;
}

/** Clears `key`, e.g. after a successful login. */
export function reset(key: string) {
  buckets.delete(key);
}

/** The caller's IP as Vercel reports it (first hop of x-forwarded-for). */
export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || request.headers.get("x-real-ip") || "unknown").trim();
}
