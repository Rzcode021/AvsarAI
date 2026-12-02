/**
 * npm run test:sources
 * Fetches every trusted source URL with TinyFish Fetch and prints a status table,
 * so you can see which sources return usable text.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config(); // fall back to .env

import { SOURCES } from "../config/sources";
import { batches, fetchPages } from "../lib/tinyfish";
import { FriendlyError } from "../lib/errors";

type Row = { name: string; status: string; chars: number; preview: string };

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));

async function main() {
  console.log(`Fetching ${SOURCES.length} sources with TinyFish Fetch (this can take up to ~2 minutes)...\n`);
  const t0 = Date.now();
  const rows = new Map<string, Row>();

  await Promise.all(
    batches(SOURCES.map((s) => s.url)).map(async (urls) => {
      try {
        const { pages, failed } = await fetchPages(urls);
        for (const p of pages) {
          const chars = p.text.length;
          rows.set(p.url, {
            name: "",
            status: chars >= 500 ? "ok" : "thin",
            chars,
            preview: p.text.replace(/\s+/g, " ").trim().slice(0, 120),
          });
        }
        for (const f of failed) rows.set(f.url, { name: "", status: "failed", chars: 0, preview: f.error });
      } catch (err) {
        const msg = err instanceof FriendlyError ? err.message : String(err);
        for (const url of urls) rows.set(url, { name: "", status: "failed", chars: 0, preview: msg });
      }
    }),
  );

  const table = SOURCES.map((s) => ({ ...(rows.get(s.url) ?? { status: "failed", chars: 0, preview: "no result" }), name: s.name, js: s.jsHeavy }));

  const color = (st: string) => (st === "ok" ? "\x1b[32m" : st === "thin" ? "\x1b[33m" : "\x1b[31m") + pad(st, 7) + "\x1b[0m";
  console.log(`${pad("SOURCE", 34)} ${pad("STATUS", 7)} ${"CHARS".padStart(7)}  FIRST 120 CHARACTERS`);
  console.log("-".repeat(34 + 1 + 7 + 1 + 7 + 2 + 120));
  for (const r of table) {
    console.log(
      `${pad(r.name + (r.js ? " (js)" : ""), 34)} ${color(r.status)} ${String(r.chars).padStart(7)}  ${r.preview}`,
    );
  }

  const count = (st: string) => table.filter((r) => r.status === st).length;
  console.log(
    `\n${count("ok")} ok, ${count("thin")} thin, ${count("failed")} failed — ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  console.log("(js) = jsHeavy source; thin text there is expected with Fetch.");
}

main().catch((err) => {
  console.error(err instanceof FriendlyError ? err.message : err);
  process.exit(1);
});
