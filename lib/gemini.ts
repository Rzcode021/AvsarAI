/**
 * Server-only AI helpers. Gemini (official @google/genai SDK, JSON output) is the primary model;
 * OpenRouter is the fallback when Gemini is overloaded, out of quota, or not configured.
 * Three AI steps: understand the student, triage search results, extract opportunities.
 */
import { ApiError, GoogleGenAI } from "@google/genai";
import { CATEGORIES, type Category } from "../config/sources";
import { FriendlyError, friendlyForStatus, networkError } from "./errors";
import { createLimiter, sleep } from "./limiter";
import { callOpenRouter, openRouterConfigured } from "./openrouter";
import { OPPORTUNITY_TYPES, type Opportunity, type Understanding } from "./types";
import type { SearchResult } from "./tinyfish";

const DEFAULT_MODEL = "gemini-3.8-flash";
/** Tried in order when the configured model is overloaded (503) or unavailable. */
// Order matters: fast, reliable models first. (gemini-2.5-* models return 404 for new keys.)
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash"];
/** Per-call timeout; a hung call moves on to the next attempt/model instead of stalling the search. */
const CALL_TIMEOUT_MS = 45_000;
/** How long to keep using a fallback model after the primary was overloaded. */
const STICKY_MS = 5 * 60 * 1000;
/** Status codes worth retrying: rate limit, server error, overloaded, gateway timeout. */
const RETRYABLE = new Set([429, 500, 503, 504]);

/** After Gemini fails and OpenRouter answers, skip Gemini for this long. */
const OPENROUTER_STICKY_MS = 2 * 60 * 1000;

const g = globalThis as unknown as {
  __geminiLimit?: ReturnType<typeof createLimiter>;
  __geminiSticky?: { model: string; until: number };
  __useOpenRouterUntil?: number;
};

function geminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return !!key && !key.startsWith("your_");
}
/** Max 4 Gemini calls at a time. */
export const geminiLimit = (g.__geminiLimit ??= createLimiter(4));

let client: GoogleGenAI | null = null;
function ai(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key.startsWith("your_")) {
    throw new FriendlyError("Gemini API key is missing. Add GEMINI_API_KEY to .env.local and restart the server.");
  }
  return (client ??= new GoogleGenAI({ apiKey: key }));
}

function primaryModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

/** Models to try, in order. A recently working fallback goes first so we skip an overloaded primary. */
function modelChain(): string[] {
  const chain = [...new Set([primaryModel(), ...FALLBACK_MODELS])];
  const sticky = g.__geminiSticky;
  if (sticky && sticky.until > Date.now() && chain.includes(sticky.model)) {
    return [sticky.model, ...chain.filter((m) => m !== sticky.model)];
  }
  return chain;
}

/** Seconds Google asks us to wait on a quota 429 ("retryDelay": "23s" / "retry in 23.4s"), capped. */
function retryDelayMs(message: string): number {
  const m = message.match(/retryDelay"?\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? message.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  const secs = m ? parseFloat(m[1]) : 15;
  return Math.min(40, Math.max(2, secs + 1)) * 1000;
}

/**
 * One generateContent call with retries and model fallback.
 * - 429 (quota / rate limit): wait the delay Google asks for, then retry the SAME model (up to 3 attempts),
 *   because free-tier limits are per minute and other models are often slower or overloaded.
 * - 5xx (overloaded): retry once after 2s, then move to the next model.
 * - 404 (model not available) or timeout: move to the next model.
 * - Auth errors fail immediately.
 * With `fastFail` (OpenRouter is available as a backup) we try only the first model and never wait
 * out a quota limit, so the caller can switch providers quickly.
 */
async function callGemini(prompt: string, fastFail = false): Promise<string | undefined> {
  const chain = fastFail ? modelChain().slice(0, 1) : modelChain();
  let lastStatus = 0;

  for (const m of chain) {
    let maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await ai().models.generateContent({
          model: m,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.2,
            abortSignal: AbortSignal.timeout(CALL_TIMEOUT_MS),
          },
        });
        if (m !== primaryModel()) g.__geminiSticky = { model: m, until: Date.now() + STICKY_MS };
        else g.__geminiSticky = undefined;
        return res.text;
      } catch (err) {
        if (err instanceof FriendlyError) throw err;
        if (!(err instanceof ApiError)) {
          const name = (err as Error)?.name;
          if (name === "TimeoutError" || name === "AbortError" || /abort|timed? ?out/i.test(String((err as Error)?.message))) {
            lastStatus = 504;
            console.warn(`[gemini] ${m} attempt ${attempt + 1} timed out after ${CALL_TIMEOUT_MS / 1000}s`);
            break; // slow model -> try the next one
          }
          console.error(`[gemini] ${m} request failed:`, (err as Error)?.message);
          throw networkError("Gemini");
        }
        lastStatus = err.status;
        console.warn(`[gemini] ${m} attempt ${attempt + 1} -> ${err.status}: ${err.message.slice(0, 160)}`);
        if (err.status === 400 && /api key/i.test(err.message)) throw friendlyForStatus("Gemini", 401);
        if (err.status === 401 || err.status === 403) throw friendlyForStatus("Gemini", err.status);
        if (err.status === 404) break; // model not available for this key -> next model
        if (!RETRYABLE.has(err.status)) throw friendlyForStatus("Gemini", err.status);
        if (err.status === 429) {
          if (fastFail) break;
          maxAttempts = 3;
          if (attempt < maxAttempts - 1) {
            const wait = retryDelayMs(err.message);
            console.warn(`[gemini] ${m} quota/rate limit hit, waiting ${Math.round(wait / 1000)}s before retrying`);
            await sleep(wait);
          }
        } else if (attempt < maxAttempts - 1) {
          await sleep(2000);
        }
      }
    }
    console.warn(`[gemini] giving up on ${m}, trying next model`);
  }

  if (lastStatus === 404) {
    throw new FriendlyError(`Gemini model "${primaryModel()}" was not found. Set GEMINI_MODEL in .env.local to an available model.`);
  }
  if (lastStatus === 429) throw friendlyForStatus("Gemini", 429);
  throw new FriendlyError("Gemini is overloaded right now (high demand). Please try again in a minute.", lastStatus);
}

/** Gemini first; on any Gemini failure fall back to OpenRouter (when OPENROUTER_API_KEY is set). */
async function generateText(prompt: string): Promise<string | undefined> {
  const backup = openRouterConfigured();
  if (!geminiConfigured() && backup) return callOpenRouter(prompt);
  if (backup && (g.__useOpenRouterUntil ?? 0) > Date.now()) return callOpenRouter(prompt);

  try {
    return await callGemini(prompt, backup);
  } catch (err) {
    if (!backup) throw err;
    console.warn(`[ai] Gemini failed (${(err as Error)?.message}), falling back to OpenRouter`);
    const text = await callOpenRouter(prompt);
    g.__useOpenRouterUntil = Date.now() + OPENROUTER_STICKY_MS;
    return text;
  }
}

/** First array found in a JSON answer: either the answer itself or a property like { opportunities: [...] }. */
function asArray(raw: unknown, preferredKey: string): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj[preferredKey])) return obj[preferredKey] as unknown[];
    const first = Object.values(obj).find(Array.isArray);
    if (first) return first as unknown[];
  }
  return [];
}

/** Call the AI with JSON output and parse the result. Throws FriendlyError on API failures. */
async function generateJSON<T>(prompt: string): Promise<T> {
  const text = await generateText(prompt);
  if (!text) throw new FriendlyError("Gemini returned an empty answer. Please try again.");
  try {
    return JSON.parse(text) as T;
  } catch {
    // Occasionally the model wraps JSON in a code fence; strip it and retry.
    const cleaned = text.replace(/^```(?:json)?\s*|\s*```$/g, "");
    return JSON.parse(cleaned) as T;
  }
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v.trim() : fallback);
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : [];

// ---------------------------------------------------------------- STEP 1

export async function understand(lookingFor: string, profile: string, today: string): Promise<Understanding> {
  const prompt = `You help Indian college students find opportunities. Today's date is ${today}.

The student is looking for: """${lookingFor}"""
About the student: """${profile}"""

Return JSON with exactly these fields:
{
  "categories": array, choose only from ${JSON.stringify(CATEGORIES)} — the categories that match what they are looking for,
  "keywords": 5-8 specific keywords (e.g. "machine learning", "NLP", "Python", "stipend"),
  "skills": the student's skills,
  "level": one of "1st year" | "2nd year" | "3rd year" | "final year" | "graduate",
  "location_preference": "remote" or a city name or "any",
  "search_queries": exactly 5 short, specific web search queries combining the keywords with opportunity words such as "internship apply", "hackathon registration open", "scholarship 2026-27 last date", "fellowship 2027 apply". Use the current and next year relative to today's date.
}`;
  const raw = await generateJSON<Record<string, unknown>>(prompt);
  const categories = strArr(raw.categories).filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c));
  return {
    categories,
    keywords: strArr(raw.keywords).slice(0, 8),
    skills: strArr(raw.skills),
    level: str(raw.level, "unknown"),
    location_preference: str(raw.location_preference, "any"),
    search_queries: strArr(raw.search_queries).slice(0, 5),
  };
}

// ---------------------------------------------------------------- STEP 3

export async function triage(
  results: SearchResult[],
  keywords: string[],
  today: string,
): Promise<{ url: string; reason: string }[]> {
  const compact = results.map((r) => ({ title: r.title, snippet: r.snippet, url: r.url, date: r.date ?? null }));
  const prompt = `Today's date is ${today}. A student is looking for opportunities matching these keywords: ${JSON.stringify(keywords)}.

Here are web search results:
${JSON.stringify(compact, null, 1)}

Pick the 8 most promising URLs that look like a SPECIFIC opportunity page (an internship, hackathon, competition, scholarship, fellowship or open-source program the student could apply to) or a LIVE listing page of such opportunities.
Reject: listicles ("top 10", "best", "how to", "tips"), news recaps, blog posts, winners/results pages, and anything clearly past its date.
Only use URLs from the list above. Return a JSON object: { "urls": [{ "url": string, "reason": string (short) }] }. Return fewer than 8 if fewer are good.`;
  const arr = asArray(await generateJSON<unknown>(prompt), "urls");
  const known = new Set(results.map((r) => r.url));
  return arr
    .map((x) => ({ url: str((x as { url?: unknown })?.url), reason: str((x as { reason?: unknown })?.reason) }))
    .filter((x) => known.has(x.url))
    .slice(0, 8);
}

// ---------------------------------------------------------------- STEP 5

export interface ExtractContext {
  pageUrl: string;
  sourceName: string;
  text: string;
  today: string;
  keywords: string[];
  profile: string;
  understanding: Understanding;
}

const MODES = ["Online", "In-person", "Hybrid", "Remote", "Unknown"] as const;

export async function extract(ctx: ExtractContext): Promise<Omit<Opportunity, "source_name" | "page_url">[]> {
  const prompt = `Today's date is ${ctx.today}.
Page URL: ${ctx.pageUrl}
Source: ${ctx.sourceName}
Student keywords: ${JSON.stringify(ctx.keywords)}
Student profile: """${ctx.profile}"""
Student level: ${ctx.understanding.level}; skills: ${JSON.stringify(ctx.understanding.skills)}; location preference: ${ctx.understanding.location_preference}

Extract ONLY real, specific opportunities that are currently open or upcoming as of today. Ignore ads, navigation, and expired items. If the page only shows past dates or the program is between cycles, return an empty array. NEVER invent or guess deadlines. Return a JSON object { "opportunities": [...] } whose array has max 10 items, each:
{ "title", "organization", "type" (Internship|Hackathon|Competition|Scholarship|Fellowship|Open Source), "mode" (Online|In-person|Hybrid|Remote|Unknown), "location", "deadline_text", "deadline_iso" (YYYY-MM-DD or null), "eligibility" (one line), "stipend_or_prize" (or null), "link" (the specific opportunity URL if present in the page, otherwise the page URL), "evidence" (short quote from the page showing the deadline or open status), "keyword_matches" (which user keywords it matches), "fit_score" (1-10, based on keywords, skills, level, location), "why_it_fits" (one sentence written directly to the student) }

PAGE TEXT:
"""
${ctx.text.slice(0, 20000)}
"""`;
  const arr = asArray(await generateJSON<unknown>(prompt), "opportunities");

  return arr.slice(0, 10).flatMap((item) => {
    const o = item as Record<string, unknown>;
    const title = str(o.title);
    if (!title) return [];
    const type = (OPPORTUNITY_TYPES as readonly string[]).includes(str(o.type))
      ? (str(o.type) as Opportunity["type"])
      : "Internship";
    const mode = (MODES as readonly string[]).includes(str(o.mode)) ? (str(o.mode) as Opportunity["mode"]) : "Unknown";
    const iso = str(o.deadline_iso);
    const score = Number(o.fit_score);
    return [
      {
        title,
        organization: str(o.organization, "Unknown organization"),
        type,
        mode,
        location: str(o.location),
        deadline_text: str(o.deadline_text),
        deadline_iso: /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) ? iso : null,
        eligibility: str(o.eligibility),
        stipend_or_prize: str(o.stipend_or_prize) || null,
        link: absoluteLink(str(o.link), ctx.pageUrl),
        evidence: str(o.evidence),
        keyword_matches: strArr(o.keyword_matches),
        fit_score: Number.isFinite(score) ? Math.min(10, Math.max(1, Math.round(score))) : 5,
        why_it_fits: str(o.why_it_fits),
      },
    ];
  });
}

function absoluteLink(link: string, pageUrl: string): string {
  if (!link) return pageUrl;
  try {
    const u = new URL(link, pageUrl);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : pageUrl;
  } catch {
    return pageUrl;
  }
}
