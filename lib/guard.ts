/**
 * Server-only abuse protection for the API routes: a same-origin check and per-visitor rate limits.
 * Each search costs TinyFish and AI calls, so without this a bot could drain the quota or the bill.
 *
 * The limits live in server memory. On Vercel that is per running instance, which stops casual abuse
 * and runaway scripts; for a hard global limit, move `hit` to a shared store such as Upstash Redis.
 */

type Window = { count: number; resetAt: number };
const g = globalThis as unknown as { __rate?: Map<string, Window> };
const buckets = (g.__rate ??= new Map());

/** Count one request against `key`; false once `limit` is reached within `windowMs`. */
function hit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  // Drop expired windows now and then so the map can't grow without bound.
  if (buckets.size > 5000) for (const [k, w] of buckets) if (w.resetAt <= now) buckets.delete(k);
  const w = buckets.get(key);
  if (!w || w.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  if (w.count >= limit) return { ok: false, retryAfter: Math.ceil((w.resetAt - now) / 1000) };
  w.count++;
  return { ok: true, retryAfter: 0 };
}

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  return fwd?.split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
}

/**
 * Browsers always send Origin on POST. Accept our own host, plus any listed in ALLOWED_ORIGINS
 * (comma-separated, e.g. "https://avsar.in,https://www.avsar.in").
 */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  if (host === request.headers.get("x-forwarded-host") || host === request.headers.get("host")) return true;
  const allowed = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.some((a) => {
    try {
      return new URL(a).host === host;
    } catch {
      return false;
    }
  });
}

export type Rule = { name: string; limit: number; windowMs: number; message: string };

const MIN = 60_000;
export const RULES = {
  search: [
    { name: "search-burst", limit: 5, windowMs: 10 * MIN, message: "You've run 5 searches in 10 minutes. Take a short break and try again in a few minutes." },
    { name: "search-day", limit: 40, windowMs: 24 * 60 * MIN, message: "You've reached today's search limit. Come back tomorrow for fresh listings." },
  ],
  resume: [
    { name: "resume-hour", limit: 10, windowMs: 60 * MIN, message: "Too many resume uploads. Try again in a little while." },
  ],
} satisfies Record<string, Rule[]>;

/** Returns a ready error Response when the request should be refused, otherwise null. */
export function guard(request: Request, rules: Rule[]): Response | null {
  if (!sameOrigin(request)) {
    return Response.json({ error: "Requests are only accepted from the Avsar website." }, { status: 403 });
  }
  const ip = clientIp(request);
  for (const r of rules) {
    const { ok, retryAfter } = hit(`${r.name}:${ip}`, r.limit, r.windowMs);
    if (!ok) {
      console.warn(`[guard] ${r.name} limit reached for a visitor (retry in ${retryAfter}s)`);
      return Response.json({ error: r.message }, { status: 429, headers: { "Retry-After": String(retryAfter) } });
    }
  }
  return null;
}
