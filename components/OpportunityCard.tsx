"use client";

import { useId, useState } from "react";
import type { Opportunity } from "@/lib/types";
import { TYPE_STYLE } from "./categoryStyle";
import {
  IconBookmark,
  IconCalendarPlus,
  IconChevron,
  IconClock,
  IconExternal,
  IconLink,
  IconPin,
  IconQuote,
} from "./icons";

/** Whole days from `today` (YYYY-MM-DD) until `iso`. */
export function daysUntil(iso: string, today: string): number {
  return Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
}

function closesIn(days: number): string {
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days < 60) return `Closes in ${days} days`;
  return `Closes in ${Math.round(days / 30)} months`;
}

function calendarUrl(o: Opportunity): string | null {
  if (!o.deadline_iso) return null;
  const start = o.deadline_iso.replaceAll("-", "");
  const end = new Date(Date.parse(o.deadline_iso + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");
  const qs = new URLSearchParams({
    action: "TEMPLATE",
    text: `Deadline: ${o.title} (${o.organization})`,
    dates: `${start}/${end}`,
    details: `${o.type} found on Avsar.\nApply: ${o.link}`,
  });
  return `https://calendar.google.com/calendar/render?${qs}`;
}

function DateTile({ iso, soon }: { iso: string | null; soon: boolean }) {
  if (!iso) {
    return (
      <div className="flex h-16 w-14 flex-col overflow-hidden rounded-xl bg-surface text-center shadow-sm">
        <div className="bg-faint/30 py-0.5 text-[10px] font-semibold text-muted">DATE</div>
        <div className="flex flex-1 items-center justify-center px-1 text-[11px] leading-tight text-muted">not listed</div>
      </div>
    );
  }
  const d = new Date(iso + "T00:00:00Z");
  return (
    <div className="flex h-16 w-14 flex-col overflow-hidden rounded-xl bg-surface text-center shadow-sm">
      <div className={`py-0.5 text-[10px] font-semibold tracking-wide text-on-accent ${soon ? "bg-marigold" : "bg-accent"}`}>
        {d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }).toUpperCase()}
      </div>
      <div className="flex flex-1 items-center justify-center font-display text-2xl leading-none text-ink">{d.getUTCDate()}</div>
    </div>
  );
}

function MatchPill({ score }: { score: number }) {
  const cls =
    score >= 8
      ? "bg-good text-white"
      : score >= 5
        ? "bg-gold text-[#3a2400]"
        : "bg-surface text-muted";
  const word = score >= 8 ? "Strong match" : score >= 5 ? "Fair match" : "Weak match";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm ${cls}`} title={`${word}: ${score} out of 10`}>
      {score}/10 <span className="font-medium opacity-90">{word.split(" ")[0]}</span>
    </span>
  );
}

export default function OpportunityCard({
  item,
  today,
  saved,
  onToggleSave,
  onCopy,
}: {
  item: Opportunity;
  today: string;
  saved: boolean;
  onToggleSave: () => void;
  onCopy: () => void;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const style = TYPE_STYLE[item.type];
  const days = item.deadline_iso && today ? daysUntil(item.deadline_iso, today) : null;
  const soon = days !== null && days <= 7;
  const where = [item.mode !== "Unknown" ? item.mode : null, item.location || null].filter(Boolean).join(", ");
  const cal = calendarUrl(item);
  const money = item.type === "Job" ? "Salary" : item.type === "Internship" || item.type === "Fellowship" || item.type === "Scholarship" ? "Stipend" : "Prize";

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(23,33,30,0.06),0_8px_24px_-16px_rgba(23,33,30,0.25)] ring-1 ring-rule transition-shadow duration-200 hover:shadow-[0_2px_4px_rgba(23,33,30,0.06),0_18px_40px_-18px_rgba(14,92,90,0.35)]">
      {/* Coloured header band */}
      <div className={`relative flex h-28 items-start justify-between p-4 ${style.soft}`}>
        <div className="flex flex-col gap-3">
          <span className={`flex h-12 w-12 items-center justify-center rounded-full bg-surface shadow-sm ${style.fg}`}>
            <style.Icon className="h-6 w-6" />
          </span>
          <span className="flex items-center gap-2">
            <span className={`text-sm font-semibold ${style.fg}`}>{item.type}</span>
            {soon && (
              <span className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-semibold text-white">Closing soon</span>
            )}
          </span>
        </div>
        <DateTile iso={item.deadline_iso} soon={soon} />
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="truncate text-sm text-muted">{item.organization}</p>
          <MatchPill score={item.fit_score} />
        </div>
        <h3 className="mt-1.5 font-display text-[1.35rem] leading-snug text-ink">
          <a href={item.link} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
            {item.title}
          </a>
        </h3>

        <ul className="mt-3 space-y-1.5 text-sm">
          <li className={`flex items-center gap-2 ${soon ? "font-semibold text-marigold" : "text-ink"}`}>
            <IconClock className="h-4 w-4 shrink-0 opacity-70" />
            {days !== null ? closesIn(days) : <span className="text-muted">Deadline not listed - check link</span>}
          </li>
          {where && (
            <li className="flex min-w-0 items-center gap-2 text-ink">
              <IconPin className="h-4 w-4 shrink-0 opacity-70" />
              <span className="truncate">{where}</span>
            </li>
          )}
        </ul>

        {item.stipend_or_prize && (
          <p className="mt-3 flex items-baseline gap-2">
            <span className="text-xs text-muted">{money}</span>
            <span className="text-lg font-bold text-ink">{item.stipend_or_prize}</span>
          </p>
        )}

        {item.why_it_fits && (
          <p className={`mt-3 text-sm leading-relaxed text-muted ${open ? "" : "line-clamp-2"}`}>{item.why_it_fits}</p>
        )}

        {/* Expandable details */}
        <div
          id={detailsId}
          className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
            open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
          }`}
        >
          <div className="overflow-hidden">
            <div className="mt-4 space-y-3 rounded-xl bg-panel p-4 text-sm">
              {item.eligibility && (
                <div>
                  <div className="text-xs font-semibold text-muted">Eligibility</div>
                  <div className="mt-0.5 text-ink">{item.eligibility}</div>
                </div>
              )}
              {item.deadline_text && (
                <div>
                  <div className="text-xs font-semibold text-muted">Deadline as written on the page</div>
                  <div className="mt-0.5 text-ink">{item.deadline_text}</div>
                </div>
              )}
              {item.evidence && (
                <div className="flex gap-2 text-muted">
                  <IconQuote className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
                  <span className="italic">{item.evidence}</span>
                </div>
              )}
              {item.keyword_matches.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.keyword_matches.map((k) => (
                    <span key={k} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${style.soft} ${style.fg}`}>
                      {k}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {cal && (
                  <a
                    href={cal}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={open ? 0 : -1}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                  >
                    <IconCalendarPlus className="h-3.5 w-3.5" /> Add to Google Calendar
                  </a>
                )}
                <button
                  type="button"
                  onClick={onCopy}
                  tabIndex={open ? 0 : -1}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent hover:text-accent"
                >
                  <IconLink className="h-3.5 w-3.5" /> Copy link
                </button>
              </div>
              <p className="text-xs text-faint">Found on {item.source_name}</p>
            </div>
          </div>
        </div>

        <div className="min-h-4 flex-1" />

        {/* Buttons */}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={detailsId}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-rule px-3 py-2 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent"
          >
            {open ? "Less" : "Details"}
            <IconChevron className={`h-4 w-4 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-sm font-medium transition-colors ${
              saved ? "border-accent bg-accent-soft text-accent" : "border-rule text-ink hover:border-accent hover:text-accent"
            }`}
          >
            <IconBookmark filled={saved} />
            {saved ? "Saved" : "Save"}
          </button>
        </div>
        <a
          href={item.link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
        >
          Apply now
          <IconExternal className="h-4 w-4" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <p className="mt-2 text-center text-xs text-faint">via {item.source_name}</p>
      </div>
    </article>
  );
}

export function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-rule" aria-hidden>
      <div className="h-28 bg-panel motion-safe:animate-pulse" />
      <div className="space-y-3 p-5 motion-safe:animate-pulse">
        <div className="h-4 w-1/3 rounded-full bg-panel" />
        <div className="h-5 w-4/5 rounded-full bg-panel" />
        <div className="h-4 w-1/2 rounded-full bg-panel" />
        <div className="h-9 w-full rounded-full bg-panel" />
      </div>
    </div>
  );
}
