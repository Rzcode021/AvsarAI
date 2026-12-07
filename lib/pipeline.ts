/**
 * The Avsar pipeline (server-only).
 *   1 UNDERSTAND  -> Gemini turns the request + profile into keywords, categories, queries
 *   2 GATHER      -> TinyFish Search on trusted domains (+1 open-web) || listing pages of sources
 *   3 TRIAGE      -> Gemini picks the 8 most promising search result URLs
 *   4 FETCH       -> TinyFish Fetch, batches of 10, 30-min cache
 *   5 EXTRACT     -> Gemini extracts + scores opportunities per page (max 4 in parallel)
 *   6 VALIDATE    -> code drops expired items, dedupes, ranks
 */
import { CATEGORIES, OPEN_WEB_EXCLUDE, SOURCES, isAuthenticUrl, sourceForUrl, type Category } from "../config/sources";
import { FriendlyError } from "./errors";
import { extract, geminiLimit, triage, understand } from "./gemini";
import { batches, fetchPages, search, type SearchResult } from "./tinyfish";
import type { Opportunity, PageStatus, RadarEvent, RadarInput, SourceReport, SourceStatus } from "./types";

const OK_MIN_CHARS = 500;
/** Pages shorter than this are not worth an extraction call. */
const EXTRACT_MIN_CHARS = 200;
const MAX_PER_DOMAIN = 3;
const MAX_RESULTS = 30;

type Emit = (event: RadarEvent) => void;

interface PageRecord {
  url: string;
  label: string;
  sourceName: string | null; // null = open web
  status: PageStatus;
  chars: number;
  /** Optional pages (per-skill keyword URLs) are ignored when thin or failed. */
  optional: boolean;
}

export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function daysBefore(isoDate: string, days: number): string {
  const d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (k.startsWith("utm_")) u.searchParams.delete(k);
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    return u.toString().replace(/\/$/, "");
  } catch {
    return url;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export async function runRadar(input: RadarInput, emit: Emit): Promise<void> {
  const today = todayIST();
  const started = Date.now();
  console.log(`\n[radar] ===== new search (${today}) =====`);
  console.log(`[radar] lookingFor="${input.lookingFor}" categories=${JSON.stringify(input.categories)}`);

  // ------------------------------------------------------------ STEP 1: UNDERSTAND
  emit({ type: "step", step: "understand", status: "active" });
  const u = await understand(input.lookingFor, input.profile, today);

  const chosen = input.categories.filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c));
  if (chosen.length) u.categories = chosen;
  else if (!u.categories.length) u.categories = [...CATEGORIES];
  if (!u.search_queries.length) u.search_queries = [`${u.keywords.slice(0, 3).join(" ")} apply ${today.slice(0, 4)}`];

  console.log("[radar] understanding:", JSON.stringify(u, null, 2));
  emit({ type: "understanding", data: u });
  emit({ type: "step", step: "understand", status: "done" });

  const selected = SOURCES.filter((s) => u.categories.includes(s.category));
  const domains = [...new Set(selected.map((s) => s.domain))];
  const afterDate = daysBefore(today, 60);
  console.log(`[radar] categories=${u.categories.join(", ")} -> ${selected.length} sources, after_date=${afterDate}`);

  // Shared state for fetch + extract.
  const records = new Map<string, PageRecord>();
  const extractions: Promise<Opportunity[]>[] = [];
  const fetchJobs: Promise<void>[] = [];
  let fatal: FriendlyError | null = null;
  let extractOk = 0;
  let extractErr: unknown = null;
  let matchingStarted = false;

  const labelFor = (url: string) => sourceForUrl(url)?.name ?? hostOf(url);

  const startExtraction = (url: string, text: string, links: string[], sourceName: string) => {
    if (!matchingStarted) {
      matchingStarted = true;
      emit({ type: "step", step: "match", status: "active" });
    }
    extractions.push(
      geminiLimit(() =>
        extract({ pageUrl: url, sourceName, text, links, today, keywords: u.keywords, profile: input.profile, understanding: u }),
      )
        .then((items) => {
          extractOk++;
          console.log(`[radar] extracted ${items.length} item(s) from ${url}`);
          return items.map((it) => ({ ...it, source_name: sourceName, page_url: url }));
        })
        .catch((err) => {
          extractErr ??= err;
          console.error(`[radar] extraction failed for ${url}:`, (err as Error)?.message);
          return [] as Opportunity[];
        }),
    );
  };

  const fetchBatch = (urls: string[], optional: Set<string>) => {
    for (const url of urls) {
      const rec: PageRecord = {
        url,
        label: labelFor(url),
        sourceName: sourceForUrl(url)?.name ?? null,
        status: "reading",
        chars: 0,
        optional: optional.has(url),
      };
      records.set(url, rec);
      emit({ type: "page", url, label: rec.label, status: "reading" });
    }
    const job = fetchPages(urls)
      .then(({ pages, failed }) => {
        for (const p of pages) {
          const rec = records.get(p.url);
          if (!rec) continue;
          rec.chars = p.text.length;
          rec.status = rec.chars >= OK_MIN_CHARS ? "ok" : "thin";
          console.log(`[radar] fetched ${p.url} -> ${rec.chars} chars (${rec.status})`);
          emit({ type: "page", url: p.url, label: rec.label, status: rec.status, chars: rec.chars });
          const usable = rec.optional ? rec.status === "ok" : rec.chars >= EXTRACT_MIN_CHARS;
          if (usable) startExtraction(p.url, p.text, p.links ?? [], rec.label);
        }
        for (const f of failed) {
          const rec = records.get(f.url);
          if (!rec) continue;
          rec.status = "failed";
          console.warn(`[radar] fetch failed ${f.url}: ${f.error}`);
          emit({ type: "page", url: f.url, label: rec.label, status: "failed" });
        }
      })
      .catch((err) => {
        if (err instanceof FriendlyError) fatal ??= err;
        console.error("[radar] fetch batch failed:", (err as Error)?.message);
        for (const url of urls) {
          const rec = records.get(url)!;
          rec.status = "failed";
          emit({ type: "page", url, label: rec.label, status: "failed" });
        }
      });
    fetchJobs.push(job);
  };

  // ------------------------------------------------------------ STEP 2: GATHER (A || B)
  emit({ type: "step", step: "search", status: "active" });
  emit({ type: "step", step: "read", status: "active" });

  // B) Listing pages of selected sources (+ per-skill keyword pages), fetched right away.
  const listingUrls = selected.filter((s) => s.listing !== false).map((s) => s.url);
  const optional = new Set<string>();
  const keyworded = selected.filter((s) => s.keywordUrl);
  if (keyworded.length) {
    // Keyword URLs need a bare skill ("machine learning" -> machine-learning-internship), so drop words
    // like "paid", "remote", "internship", years and city names the AI may have added.
    const noise =
      /\b(paid|unpaid|remote|work from home|wfh|online|internships?|jobs?|fresher|entry level|stipend|apply|20\d\d|in|for|and|bangalore|bengaluru|delhi|mumbai|pune|hyderabad|chennai|kolkata)\b/gi;
    const kwSlugs = [...new Set(u.keywords.map((kw) => slug(kw.replace(noise, " "))).filter((s) => s.length >= 2))];
    for (const src of keyworded) for (const s of kwSlugs.slice(0, 2)) optional.add(src.keywordUrl!(s));
  }
  const bUrls = [...new Set([...listingUrls, ...optional])];
  console.log(`[radar] listing pages to read (${bUrls.length}):`, bUrls);
  for (const b of batches(bUrls)) fetchBatch(b, optional);

  // A) Keyword searches on trusted domains + one open-web search.
  const searchCalls: { label: string; p: Promise<SearchResult[]> }[] = u.search_queries.map((q) => ({
    label: `trusted: ${q}`,
    p: search({ query: q, location: "IN", language: "en", after_date: afterDate, include_domains: domains }),
  }));
  searchCalls.push({
    label: `open web: ${u.search_queries[0]}`,
    p: search({
      query: u.search_queries[0],
      location: "IN",
      language: "en",
      after_date: afterDate,
      exclude_domains: OPEN_WEB_EXCLUDE,
    }),
  });

  const settled = await Promise.allSettled(searchCalls.map((c) => c.p));
  const all: SearchResult[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") {
      console.log(`[radar] search "${searchCalls[i].label}" -> ${s.value.length} results`);
      all.push(...s.value);
    } else {
      console.error(`[radar] search "${searchCalls[i].label}" failed:`, (s.reason as Error)?.message);
      if (s.reason instanceof FriendlyError) fatal ??= s.reason;
    }
  });

  // Merge, dedupe by URL, max 3 per domain, skip pages we already read as listings,
  // and keep only sites where a student can genuinely apply (no repost blogs or aggregators).
  const seen = new Set(bUrls.map(normalizeUrl));
  const perDomain = new Map<string, number>();
  const merged: SearchResult[] = [];
  const untrusted = new Set<string>();
  for (const r of all) {
    if (!r?.url) continue;
    if (!isAuthenticUrl(r.url)) {
      untrusted.add(hostOf(r.url));
      continue;
    }
    const key = normalizeUrl(r.url);
    if (seen.has(key)) continue;
    const host = hostOf(r.url);
    const n = perDomain.get(host) ?? 0;
    if (n >= MAX_PER_DOMAIN) continue;
    seen.add(key);
    perDomain.set(host, n + 1);
    merged.push(r);
  }
  if (untrusted.size) console.log(`[radar] skipped results from unverified sites: ${[...untrusted].join(", ")}`);
  console.log(`[radar] ${all.length} raw search results -> ${merged.length} after trust filter/dedupe/domain cap`);

  // ------------------------------------------------------------ STEP 3: TRIAGE
  let picked: { url: string; reason: string }[] = [];
  if (merged.length) {
    try {
      picked = await geminiLimit(() => triage(merged, u.keywords, today));
    } catch (err) {
      console.error("[radar] triage failed, falling back to top results:", (err as Error)?.message);
      picked = merged.slice(0, 8).map((r) => ({ url: r.url, reason: "fallback (triage failed)" }));
    }
  }
  console.log("[radar] triaged URLs:");
  for (const p of picked) console.log(`   - ${p.url}  <- ${p.reason}`);
  emit({ type: "step", step: "search", status: "done" });

  // ------------------------------------------------------------ STEP 4: FETCH triaged
  const triagedUrls = picked.map((p) => p.url).filter((url) => !records.has(url));
  for (const b of batches(triagedUrls)) fetchBatch(b, new Set());

  await Promise.all(fetchJobs);
  emit({ type: "step", step: "read", status: "done" });

  // ------------------------------------------------------------ STEP 5: EXTRACT (already running)
  if (!matchingStarted) emit({ type: "step", step: "match", status: "active" });
  const extracted = (await Promise.all(extractions)).flat();
  console.log(`[radar] ${extracted.length} item(s) extracted from ${extractions.length} page(s)`);

  const readable = [...records.values()].filter((r) => r.status === "ok" || r.status === "thin");
  if (!readable.length && fatal) throw fatal;
  if (extractions.length && !extractOk && extractErr) throw extractErr;

  // ------------------------------------------------------------ STEP 6: VALIDATE + RANK
  const fresh = extracted.filter((o) => !o.deadline_iso || o.deadline_iso >= today);
  const droppedExpired = extracted.length - fresh.length;
  for (const o of extracted) {
    if (o.deadline_iso && o.deadline_iso < today) console.log(`[radar] dropped expired: "${o.title}" (${o.deadline_iso})`);
  }

  const infoScore = (o: Opportunity) =>
    [o.deadline_iso, o.stipend_or_prize, o.eligibility, o.location, o.evidence, o.why_it_fits].filter(Boolean).length +
    (o.link !== o.page_url ? 1 : 0);
  const best = new Map<string, Opportunity>();
  for (const o of fresh) {
    const key = `${o.title}|${o.organization}`.toLowerCase().replace(/[^a-z0-9|]+/g, "");
    const prev = best.get(key);
    if (!prev || infoScore(o) > infoScore(prev)) best.set(key, o);
  }
  const duplicates = fresh.length - best.size;

  const ranked = [...best.values()]
    .sort(
      (a, b) =>
        b.fit_score - a.fit_score ||
        (a.deadline_iso ?? "9999-12-31").localeCompare(b.deadline_iso ?? "9999-12-31"),
    )
    .slice(0, MAX_RESULTS);

  console.log(
    `[radar] validate: ${extracted.length} extracted, ${droppedExpired} dropped as expired, ${duplicates} duplicates, ${ranked.length} returned`,
  );

  // Source report: every trusted source + an "Open web" row.
  const recs = [...records.values()].filter((r) => !(r.optional && r.status !== "ok"));
  const rank: Record<SourceStatus, number> = { ok: 3, thin: 2, failed: 1, unused: 0 };
  const statusOf = (rs: PageRecord[]): SourceStatus =>
    rs.reduce<SourceStatus>((acc, r) => {
      const s: SourceStatus = r.status === "reading" ? "failed" : r.status;
      return rank[s] > rank[acc] ? s : acc;
    }, "unused");

  const sources: SourceReport[] = SOURCES.map((s) => ({
    name: s.name,
    category: s.category,
    url: s.url,
    status: statusOf(recs.filter((r) => r.sourceName === s.name)),
    found: ranked.filter((o) => o.source_name === s.name).length,
  }));
  const openRecs = recs.filter((r) => r.sourceName === null);
  const sourceNames = new Set(SOURCES.map((s) => s.name));
  sources.push({
    name: "Open web",
    category: "Open web",
    url: "",
    status: statusOf(openRecs),
    found: ranked.filter((o) => !sourceNames.has(o.source_name)).length,
  });

  emit({ type: "sources", sources });
  emit({ type: "step", step: "match", status: "done" });
  emit({
    type: "results",
    items: ranked,
    stats: { pagesRead: readable.length, extracted: extracted.length, droppedExpired, duplicates },
  });
  emit({ type: "step", step: "done", status: "done" });
  console.log(`[radar] done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
