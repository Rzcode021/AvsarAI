/**
 * Server-only OpenRouter client, used as a fallback when Gemini is overloaded,
 * out of quota, or not configured. OpenAI-compatible Chat Completions with JSON output.
 * Docs: https://openrouter.ai/docs/api/reference/overview
 */
import { FriendlyError, networkError } from "./errors";
import { sleep } from "./limiter";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
/**
 * FREE models only (ids ending in ":free"), tested for correct JSON extraction and speed.
 * OpenRouter tries them in order. Free models are limited per minute and per day
 * (50 requests/day on accounts that never bought credits).
 */
const DEFAULT_MODELS = [
  "baidu/ernie-5.5-flash-preview:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
];
const TIMEOUT_MS = 90_000;

/** Paid models are blocked unless OPENROUTER_ALLOW_PAID=true, so the app can never spend credits by accident. */
function allowPaid(): boolean {
  return process.env.OPENROUTER_ALLOW_PAID?.trim().toLowerCase() === "true";
}

export function openRouterConfigured(): boolean {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  return !!key && !key.startsWith("your_");
}

/** OPENROUTER_MODEL may be a single model id or a comma-separated list (tried in order). */
function models(): string[] {
  let list = process.env.OPENROUTER_MODEL?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  if (!allowPaid()) {
    const paid = list.filter((m) => !m.endsWith(":free"));
    if (paid.length) console.warn(`[openrouter] ignoring paid model(s) ${paid.join(", ")} (free-only mode)`);
    list = list.filter((m) => m.endsWith(":free"));
  }
  return list.length ? list.slice(0, 3) : DEFAULT_MODELS;
}

function friendly(status: number, body: string): FriendlyError {
  switch (status) {
    case 401:
    case 403:
      return new FriendlyError("Your OpenRouter API key looks wrong. Check OPENROUTER_API_KEY in .env.local.", status);
    case 402:
      return new FriendlyError("Your OpenRouter account is out of credits. Add credits at openrouter.ai/settings/credits.", status);
    case 429:
      if (/per-day|per day|daily/i.test(body)) {
        return new FriendlyError(
          "Daily free limit reached for OpenRouter's free models. It resets at 05:30 IST (00:00 UTC).",
          status,
        );
      }
      return new FriendlyError("Too many requests, wait a minute and try again.", status);
    default:
      console.error(`[openrouter] HTTP ${status}: ${body.slice(0, 300)}`);
      return new FriendlyError(`OpenRouter had a problem (error ${status}). Please try again.`, status);
  }
}

/** Returns the model's raw text (expected to be JSON). Retries once on 429/5xx. */
export async function callOpenRouter(prompt: string): Promise<string | undefined> {
  const list = models();
  const body = JSON.stringify({
    // `models` + route "fallback" lets OpenRouter move to the next model if the first is down.
    model: list[0],
    models: list,
    route: "fallback",
    messages: [
      { role: "system", content: "You are a precise data extraction assistant. Always reply with valid JSON only." },
      { role: "user", content: prompt },
    ],
    response_format: { type: "json_object" },
    temperature: 0.2,
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "X-OpenRouter-Title": "Avsar",
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const name = (err as Error)?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        throw new FriendlyError("The AI model took too long to respond. Please try again.");
      }
      throw networkError("OpenRouter");
    }

    const text = await res.text();
    const dailyCap = res.status === 429 && /per-day|per day|daily/i.test(text);
    if ((res.status === 429 || res.status >= 500) && attempt === 0 && !dailyCap) {
      console.warn(`[openrouter] ${res.status}, retrying in 3s: ${text.slice(0, 160)}`);
      await sleep(3000);
      continue;
    }
    if (!res.ok) throw friendly(res.status, text);

    const data = JSON.parse(text) as {
      model?: string;
      choices?: { message?: { content?: string | null }; error?: { code: number; message: string } }[];
    };
    const choice = data.choices?.[0];
    if (choice?.error) throw friendly(choice.error.code || 502, choice.error.message);
    console.log(`[openrouter] answered by ${data.model ?? list[0]}`);
    return choice?.message?.content ?? undefined;
  }
  throw friendly(429, "");
}
