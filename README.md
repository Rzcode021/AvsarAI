# Avsar

Avsar helps Indian college students and recent graduates find **currently open** internships, entry-level jobs, hackathons, competitions, scholarships, fellowships and open-source programs that match their profile, using live web data.

You upload your resume, or describe what you're looking for and a few lines about yourself. The app then:

0. **Reads your resume (optional).** `POST /api/resume` takes a PDF, DOCX or TXT up to 4 MB. The text is pulled out on the server (`unpdf` for PDF, `mammoth` for DOCX), and Gemini picks out your level, skills, projects, experience and the roles you fit. Scanned PDFs with no text layer are sent to Gemini as a file. The result fills the form, which you can edit before searching. The file is read in memory and never stored, and the AI is told never to return your name, email, phone, address or links.
1. **Understands you.** Gemini turns your request into keywords, categories, your level and 5 search queries. The keywords appear as chips so you can see what the AI understood.
2. **Searches trusted sites.** TinyFish Search runs those queries on 26 trusted Indian and global sources, plus one open-web search whose results are kept only from verified sites (see `isAuthenticUrl` in `config/sources.ts`: employer careers pages and hiring systems, established job portals, official organisers, and government or academic sites). Repost blogs and aggregators are skipped, and the AI drops pay-to-apply listings and senior roles. At the same time, TinyFish Fetch reads each source's listing page.
3. **Triages.** Gemini picks the 8 most promising search results and rejects listicles, news recaps, winners pages and anything already over.
4. **Reads pages.** TinyFish Fetch pulls clean text from every page, in batches of 10. Pages are cached for 30 minutes.
5. **Matches.** Gemini extracts the real, open opportunities from each page and scores how well each fits you (1–10). It never guesses deadlines.
6. **Validates.** Plain code (not AI) drops anything whose deadline has passed, removes duplicates, and ranks by fit, then by nearest deadline.

Progress streams to the browser live over Server-Sent Events. Every TinyFish and Gemini call runs in server-side API routes, so your API keys never reach the browser.

**Stack:** Next.js 16 (App Router), TypeScript, Tailwind CSS 4, `@google/genai` (Gemini) with an optional OpenRouter fallback, and the TinyFish REST API.

## Setup in 4 steps

You need Node.js 20.9 or newer.

1. **Install**
   ```bash
   npm install
   ```
2. **Add your keys to `.env.local`.** Copy `.env.example` if `.env.local` doesn't exist yet.
   ```env
   TINYFISH_API_KEY=...   # https://agent.tinyfish.ai/api-keys
   GEMINI_API_KEY=...     # https://aistudio.google.com/apikey
   GEMINI_MODEL=gemini-3.8-flash   # optional

   # Optional fallback: used when Gemini is overloaded, out of quota, or not set
   OPENROUTER_API_KEY=...  # https://openrouter.ai/settings/keys
   OPENROUTER_MODEL=baidu/ernie-5.5-flash-preview:free,nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free   # optional, free models, tried in order
   ```
   You need at least one AI key: Gemini, OpenRouter, or both. With both set, Gemini goes first and OpenRouter takes over when Gemini fails.
3. **Check which sources work**
   ```bash
   npm run test:sources
   ```
   This prints a table with each source's name, status (`ok` / `thin` / `failed`), characters returned, and the first 120 characters of text.
4. **Run the app**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000. A search takes about 1–3 minutes, because it reads 10–30 live pages.

## Adding or removing sources

All sources live in [`config/sources.ts`](config/sources.ts). Each entry looks like this:

```ts
{ name: "Devfolio", url: "https://devfolio.co/hackathons", domain: "devfolio.co", category: "Hackathons", jsHeavy: false }
```

- `url`: the listing page that's read on every search in that category.
- `domain`: used to restrict TinyFish Search (`include_domains`) and to credit results to the source. Use the bare host without `www.`. Subdomains match automatically.
- `category`: one of `Internships`, `Jobs`, `Hackathons`, `Competitions`, `Scholarships`, `Fellowships`, `Open Source`.
- `jsHeavy`: set to `true` for sites that render their content with JavaScript.
- `keywordUrl` (optional): builds a per-skill listing page, e.g. `(s) => \`https://cutshort.io/jobs/${s}-jobs\``. Two such pages are read per search, built from the top keywords.
- `listing: false` (optional): the source has no useful fixed listing page, so it's reached only through search and keyword pages.
- `match` (optional): when two sources share a domain (Internshala and Internshala Jobs, LinkedIn Internships and LinkedIn Jobs), URLs whose path + query match this regex are credited to this source. The source without `match` gets the rest.

> **LinkedIn** is read through its public job search (no login): `f_E=1` for internships, `f_E=2` for entry-level jobs, posted in the last 7 days. Each fetch also asks TinyFish for the page's links, so every result points at its own job page rather than the search page.

To add a source, append an entry. To remove one, delete its entry. Nothing else needs to change. The UI's Sources panel and `npm run test:sources` both read from this file. After editing, run `npm run test:sources` again to confirm the new URL returns text.

> **About `jsHeavy` sources:** Unstop, Kaggle, DoraHacks, Hack2skill and Buddy4Study render most of their content with JavaScript. TinyFish Fetch may return *thin* text for them (shown as an amber dot). Keyword search still finds their individual opportunity pages. These sources are good candidates for the **TinyFish Agent API** in a future version, which can click through and extract listings from a real browser.

## Debugging

The server console logs every step: the generated queries, the raw response of the first search call, results per query, triaged URLs with reasons, characters per page, items extracted per page, and items dropped as expired. If a search returns nothing, check these logs first.

The app shows friendly errors instead of raw ones:

| Problem | Message |
| --- | --- |
| HTTP 401 / 403 | Your API key looks wrong |
| HTTP 429 | Too many requests, wait a minute |
| HTTP 402 | Daily free limit reached |
| Network failure | Couldn't reach TinyFish |

## Limits and notes

- TinyFish allows 30 requests per minute per key. The app runs at most 4 TinyFish calls at once and retries once after 3 seconds on HTTP 429. A typical search uses about 6 search calls and 3–4 fetch calls.
- Gemini extraction runs at most 4 pages at a time.
- **OpenRouter fallback.** When `OPENROUTER_API_KEY` is set, a Gemini failure of any kind (overloaded, quota, timeout or wrong key) switches that call to OpenRouter straight away, with no waiting on Gemini's quota. OpenRouter then stays in use for 2 minutes so the rest of the search doesn't keep hitting a busy Gemini. Inside OpenRouter, the models in `OPENROUTER_MODEL` are tried in order.
- **Free models only.** The app uses OpenRouter's `:free` models and ignores any paid model id unless you set `OPENROUTER_ALLOW_PAID=true`, so it never spends credits. Free models are rate limited: an account that has never bought credits gets **50 free requests a day**, and one search uses about 25 AI calls if Gemini is down for the whole search. When the cap is hit, the app says so; it resets at 05:30 IST (00:00 UTC). Check your remaining count at `GET https://openrouter.ai/api/v1/key` (`free_model_daily_requests`).
- Without OpenRouter, if Gemini is overloaded (HTTP 503, "high demand") or rate limited, each call retries once after 2 seconds. It then falls back through `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` and `gemini-3.6-flash`. If the default `gemini-3.8-flash` is often busy for you, set `GEMINI_MODEL=gemini-3.5-flash-lite` in `.env.local`. A call that takes longer than 45 seconds moves on to the next model. A working fallback is reused for 5 minutes, so later calls skip the busy model.
- Deadlines come only from the page text. Items without one show "Deadline not listed - check link". Always confirm details on the official site before applying.

## Project layout

```
app/api/radar/route.ts   SSE endpoint (POST) that runs the pipeline
app/api/resume/route.ts  resume upload (POST multipart) -> structured profile
lib/resume.ts            PDF / DOCX / TXT text extraction
lib/pipeline.ts          the 6-step pipeline
lib/tinyfish.ts          TinyFish Search + Fetch client (limiter, retry, cache)
lib/gemini.ts            AI prompts (resume, understand, triage, extract), Gemini with model fallbacks
lib/openrouter.ts        OpenRouter fallback (OpenAI-compatible, JSON output)
config/sources.ts        the 26 trusted sources
components/Radar.tsx     page: search form, live progress, results, sources table
components/ResumeUpload.tsx  resume drop zone and the summary of what was found
components/OpportunityRow.tsx  one result row, anchored by its deadline
scripts/test-sources.ts  npm run test:sources
```
