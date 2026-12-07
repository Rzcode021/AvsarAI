import { runRadar } from "@/lib/pipeline";
import { toFriendlyMessage } from "@/lib/errors";
import { RULES, guard } from "@/lib/guard";
import type { RadarEvent, RadarInput } from "@/lib/types";

// POST handlers are never cached and run on the Node.js runtime by default.
// Fetching jsHeavy pages can take up to ~2 minutes; allow the whole pipeline 5 minutes.
export const maxDuration = 300;

export async function POST(request: Request) {
  const refused = guard(request, RULES.search);
  if (refused) return refused;

  let input: RadarInput;
  try {
    const body = (await request.json()) as Partial<RadarInput>;
    input = {
      lookingFor: String(body.lookingFor ?? "").trim().slice(0, 1000),
      profile: String(body.profile ?? "").trim().slice(0, 2000),
      categories: Array.isArray(body.categories) ? body.categories.map(String).filter((c) => c !== "All") : [],
    };
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!input.lookingFor) {
    return Response.json({ error: "Tell us what you are looking for." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const emit = (event: RadarEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true; // client went away
        }
      };
      // Keep proxies from closing an idle connection during long fetches.
      const ping = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          closed = true;
        }
      }, 15_000);

      try {
        await runRadar(input, emit);
      } catch (err) {
        console.error("[radar] pipeline failed:", err);
        emit({ type: "error", message: toFriendlyMessage(err) });
      } finally {
        clearInterval(ping);
        if (!closed) {
          closed = true;
          controller.close();
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
