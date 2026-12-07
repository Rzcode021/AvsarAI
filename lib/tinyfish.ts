/**
 * Server-only TinyFish client: Search + Fetch over the REST API.
 * - Concurrency limited to 4 parallel calls (rate limit is 30 req/min per key).
 * - Retries once on HTTP 429 after 3 seconds.
 * - Fetched pages are cached in memory for 30 minutes (key = URL).
 */
import { createLimiter, sleep } from "./limiter";
import { FriendlyError, friendlyForStatus, networkError } from "./errors";

const SEARCH_URL = "https://api.search.tinyfish.ai";
const FETCH_URL = "https://api.fetch.tinyfish.ai";
const SEARCH_TIMEOUT_MS = 15_000;
const FETCH_TIMEOUT_MS = 150_000;
const CACHE_TTL_MS = 30 * 60 * 1000;
export const MAX_URLS_PER_FETCH = 10;

export interface SearchResult {
  position: number;
  title: string;
  snippet: string;
  url: string;
  site_name?: string;
  date?: string;
}

export interface SearchParams {
  query: string;
  location?: string;
  language?: string;
  after_date?: string;
  /** Joined into the comma-separated format the API expects. */
  include_domains?: string[];
  exclude_domains?: string[];
}

export interface FetchedPage {
  url: string;
  title: string | null;
  text: string;
  /** Links on the page that look like individual opportunities (job, internship, hackathon...). */
  links: string[];
}

/** Paths that look like a single opportunity rather than navigation, login or legal pages. */
const OPPORTUNITY_PATH = /job|intern|hackathon|competition|challenge|scholarship|fellowship|program|event|contest|opportunit/i;
const NOISE_PATH = /login|signin|sign-in|signup|register|password|legal|privacy|cookie|terms|policy|help|about|\/company\/|\/blog|\/category|\/tag\//i;
/** Tracking parameters that only make links longer. */
const TRACKING = /^(utm_|trk|refid|trackingid|position|pagenum|ref$|src$)/i;
const MAX_LINKS = 60;

function opportunityLinks(links: unknown, pageUrl: string): string[] {
  if (!Array.isArray(links)) return [];
  const out = new Set<string>();
  for (const raw of links) {
    if (typeof raw !== "string") continue;
    let u: URL;
    try {
      u = new URL(raw, pageUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || !OPPORTUNITY_PATH.test(u.pathname) || NOISE_PATH.test(u.pathname)) continue;
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.hash = "";
    const clean = u.toString();
    if (clean !== pageUrl) out.add(clean);
    if (out.size >= MAX_LINKS) break;
  }
  return [...out];
}

export interface FetchOutcome {
  pages: FetchedPage[];
  /** URLs that failed, with the reason TinyFish gave. */
  failed: { url: string; error: string }[];
}

// Keep one limiter and cache per server process, surviving dev hot reloads.
const g = globalThis as unknown as {
  __tfLimit?: ReturnType<typeof createLimiter>;
  __tfCache?: Map<string, { page: FetchedPage; at: number }>;
  __tfLoggedFirstSearch?: boolean;
};
const limit = (g.__tfLimit ??= createLimiter(4));
const cache = (g.__tfCache ??= new Map());

function apiKey(): string {
  const key = process.env.TINYFISH_API_KEY;
  if (!key || key.startsWith("your_")) {
    throw new FriendlyError("TinyFish API key is missing. Add TINYFISH_API_KEY to .env.local and restart the server.");
  }
  return key;
}

/** Runs a request through the limiter, retrying once on 429. Throws FriendlyError on failure. */
async function request(url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  return limit(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      } catch (err) {
        const name = (err as Error)?.name;
        if (name === "TimeoutError" || name === "AbortError") {
          throw new FriendlyError("TinyFish took too long to respond. Please try again.");
        }
        throw networkError("TinyFish");
      }
      if (res.status === 429 && attempt === 0) {
        console.warn("[tinyfish] 429 rate limited, retrying in 3s");
        await sleep(3000);
        continue;
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.error(`[tinyfish] HTTP ${res.status}: ${body.slice(0, 300)}`);
        throw friendlyForStatus("TinyFish", res.status);
      }
      return res.json();
    }
    throw friendlyForStatus("TinyFish", 429);
  });
}

export async function search(params: SearchParams): Promise<SearchResult[]> {
  const qs = new URLSearchParams({ query: params.query });
  if (params.location) qs.set("location", params.location);
  if (params.language) qs.set("language", params.language);
  if (params.after_date) qs.set("after_date", params.after_date);
  if (params.include_domains?.length) qs.set("include_domains", params.include_domains.join(","));
  if (params.exclude_domains?.length) qs.set("exclude_domains", params.exclude_domains.join(","));

  const data = (await request(
    `${SEARCH_URL}?${qs}`,
    { method: "GET", headers: { "X-API-Key": apiKey() } },
    SEARCH_TIMEOUT_MS,
  )) as { results?: SearchResult[] };

  if (!g.__tfLoggedFirstSearch) {
    g.__tfLoggedFirstSearch = true;
    console.log("[tinyfish] raw response of first search call:\n" + JSON.stringify(data, null, 2).slice(0, 4000));
  }
  return Array.isArray(data.results) ? data.results : [];
}

/** Fetch up to 10 URLs in one call. Uses the 30-minute cache; never throws for per-URL failures. */
export async function fetchPages(urls: string[]): Promise<FetchOutcome> {
  const now = Date.now();
  const pages: FetchedPage[] = [];
  const toFetch: string[] = [];

  for (const url of urls) {
    const hit = cache.get(url);
    if (hit && now - hit.at < CACHE_TTL_MS) pages.push(hit.page);
    else toFetch.push(url);
  }
  if (pages.length) console.log(`[tinyfish] cache hit for ${pages.length} URL(s)`);
  if (!toFetch.length) return { pages, failed: [] };
  if (toFetch.length > MAX_URLS_PER_FETCH) throw new Error("fetchPages: max 10 URLs per call");

  const data = (await request(
    FETCH_URL,
    {
      method: "POST",
      headers: { "X-API-Key": apiKey(), "Content-Type": "application/json" },
      // links: true lets the AI point each result at its own page instead of the listing page.
      body: JSON.stringify({ urls: toFetch, links: true }),
    },
    FETCH_TIMEOUT_MS,
  )) as {
    results?: { url: string; final_url?: string; title?: string | null; text?: string; links?: unknown }[];
    errors?: { url?: string; error?: string; message?: string; code?: string }[];
  };

  const failed: FetchOutcome["failed"] = [];
  const returned = new Set<string>();

  for (const r of data.results ?? []) {
    // Map the result back to the URL we requested (TinyFish echoes it in `url`).
    const requested = toFetch.find((u) => u === r.url) ?? r.url;
    returned.add(requested);
    const page: FetchedPage = {
      url: requested,
      title: r.title ?? null,
      text: r.text ?? "",
      links: opportunityLinks(r.links, r.final_url ?? requested),
    };
    cache.set(requested, { page, at: Date.now() });
    pages.push(page);
  }
  for (const e of data.errors ?? []) {
    const url = e.url ?? "";
    returned.add(url);
    failed.push({ url, error: e.error ?? e.message ?? e.code ?? "unknown error" });
  }
  // Anything neither returned nor reported counts as failed.
  for (const url of toFetch) if (!returned.has(url)) failed.push({ url, error: "no result returned" });

  return { pages, failed };
}

/** Split URLs into batches of at most 10. */
export function batches<T>(items: T[], size = MAX_URLS_PER_FETCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
