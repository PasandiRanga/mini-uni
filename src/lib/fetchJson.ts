/**
 * fetch + JSON with a hard timeout, so a slow or unreachable API fails fast
 * instead of leaving the UI spinning. Throws on timeout (AbortError), a
 * network error, or a non-2xx response — callers turn that into an error state.
 */
export async function fetchJson<T = unknown>(
  url: string,
  opts: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 12000, ...init } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
