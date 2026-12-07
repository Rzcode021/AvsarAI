"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, SOURCES, type Category } from "@/config/sources";
import type {
  Opportunity,
  OpportunityType,
  PageStatus,
  RadarEvent,
  ResumeProfile,
  SourceReport,
  SourceStatus,
  StepId,
  Understanding,
} from "@/lib/types";
import { OPPORTUNITY_TYPES } from "@/lib/types";
import { savedId, useSaved } from "@/lib/useSaved";
import { CATEGORY_TYPE, TYPE_STYLE } from "./categoryStyle";
import HeroCarousel from "./HeroCarousel";
import ResumeUpload from "./ResumeUpload";
import OpportunityCard, { CardSkeleton, daysUntil } from "./OpportunityCard";
import { IconArrowRight, IconBookmark, IconCheck, IconGrid, IconInfo, IconSearch, IconX } from "./icons";

const EXAMPLES = [
  {
    label: "Paid AI/ML internship, 3rd year B.Tech",
    lookingFor: "Paid AI/ML internship, remote or in Bangalore, or AI hackathons",
    profile:
      "3rd year B.Tech CSE student at VIT Vellore.\nSkills: Python, PyTorch, scikit-learn, NLP basics, SQL.\nInterested in machine learning, LLMs and computer vision.",
    categories: ["Internships", "Hackathons"],
  },
  {
    label: "Hackathons for beginners in web dev",
    lookingFor: "Beginner-friendly hackathons for web development, online or in Delhi NCR",
    profile:
      "2nd year BCA student in Delhi.\nSkills: HTML, CSS, JavaScript, React basics, Git.\nWant to build projects and meet people.",
    categories: ["Hackathons"],
  },
  {
    label: "Scholarships for engineering students",
    lookingFor: "Scholarships for engineering students, merit or need based, 2026-27",
    profile:
      "1st year B.E. Mechanical student at a government college in Pune, Maharashtra.\n12th score 92%. Family income below 5 lakh per year.",
    categories: ["Scholarships"],
  },
];

const STAGES: { id: Exclude<StepId, "done">; label: string }[] = [
  { id: "understand", label: "Understanding your request" },
  { id: "search", label: "Searching sources" },
  { id: "read", label: "Reading pages" },
  { id: "match", label: "Matching to your profile" },
];

const HOW_IT_WORKS = [
  { n: "01", title: "Tell us about you", text: "Upload your resume, or write what you want and a few lines on your course, year and skills.", dark: false },
  { n: "02", title: `We search ${SOURCES.length} portals`, text: "LinkedIn, Internshala, Devfolio, Unstop, the National Scholarship Portal and more, plus official company careers pages. Repost sites are skipped.", dark: true },
  { n: "03", title: "Every page is read", text: "Live listings are read in full, and anything past its deadline is removed.", dark: true },
  { n: "04", title: "Matched and ranked for you", text: "Each opportunity gets a fit score out of 10 and a line on why it suits you.", dark: false },
];

const TYPE_LABEL: Record<OpportunityType, string> = {
  Internship: "Internships",
  Job: "Jobs",
  Hackathon: "Hackathons",
  Competition: "Competitions",
  Scholarship: "Scholarships",
  Fellowship: "Fellowships",
  "Open Source": "Open source",
};

const STATUS_WORD: Record<SourceStatus, string> = {
  ok: "Read",
  thin: "Little text",
  failed: "Couldn't load",
  unused: "Not searched",
};

const FORM_KEY = "radar.form.v1";

type StepState = "idle" | "active" | "done";
type PageInfo = { url: string; label: string; status: PageStatus; chars?: number };
type View = "results" | "saved";

const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

const initialSources = (): SourceReport[] =>
  SOURCES.map((s) => ({ name: s.name, category: s.category, url: s.url, status: "unused" as SourceStatus, found: 0 }));

const idleSteps = (): Record<StepId, StepState> => ({
  understand: "idle",
  search: "idle",
  read: "idle",
  match: "idle",
  done: "idle",
});

const isPaid = (o: Opportunity) => !!o.stipend_or_prize && !/unpaid|^no\b|^none|not mentioned|not specified/i.test(o.stipend_or_prize);
const isRemote = (o: Opportunity) =>
  o.mode === "Remote" || o.mode === "Online" || /remote|online|work from home|wfh/i.test(o.location);

const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export default function Radar() {
  const [lookingFor, setLookingFor] = useState("");
  const [profile, setProfile] = useState("");
  const [cats, setCats] = useState<string[]>([]); // empty = All
  const [bannerOpen, setBannerOpen] = useState(true);

  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  const [steps, setSteps] = useState<Record<StepId, StepState>>(idleSteps);
  const [understanding, setUnderstanding] = useState<Understanding | null>(null);
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [results, setResults] = useState<Opportunity[] | null>(null);
  const [stats, setStats] = useState<{ pagesRead: number; extracted: number; droppedExpired: number } | null>(null);
  const [sources, setSources] = useState<SourceReport[]>(initialSources);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<View>("results");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<OpportunityType | null>(null);
  const [closingSoon, setClosingSoon] = useState(false);
  const [paidOnly, setPaidOnly] = useState(false);
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [sort, setSort] = useState<"match" | "deadline">("match");

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { saved, isSaved, toggle } = useSaved();
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const lookingForRef = useRef<HTMLInputElement>(null);
  const profileRef = useRef<HTMLTextAreaElement>(null);
  // Set on the client (reading the clock during prerender is not allowed).
  const [today, setToday] = useState("");

  // Restore the last form the student used, and today's date.
  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem(FORM_KEY) ?? "null");
      /* eslint-disable react-hooks/set-state-in-effect -- one-time hydration from browser storage */
      if (f?.lookingFor) setLookingFor(f.lookingFor);
      if (f?.profile) setProfile(f.profile);
      if (Array.isArray(f?.cats)) setCats(f.cats);
    } catch {
      /* ignore */
    }
    setToday(todayIST());
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => abortRef.current?.abort();
  }, []);

  function notify(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }

  function toggleCat(c: string) {
    if (c === "All") return setCats([]);
    setCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }

  /** Hero slides: pick one category (or all of them) and jump to the form. */
  function pickCategory(c: Category) {
    setCats([c]);
    scrollToId("search");
    setTimeout(() => lookingForRef.current?.focus({ preventScroll: true }), 450);
  }
  /** Resume read on the server: fill the form with what it found. */
  function onResume(r: ResumeProfile) {
    if (r.looking_for) setLookingFor(r.looking_for);
    if (r.profile) setProfile(r.profile);
    if (r.categories.length) setCats(r.categories);
    notify("Form filled from your resume");
  }
  function searchAll() {
    setCats([]);
    scrollToId("search");
    setTimeout(() => lookingForRef.current?.focus({ preventScroll: true }), 450);
  }

  function handle(ev: RadarEvent) {
    switch (ev.type) {
      case "step":
        setSteps((s) => ({ ...s, [ev.step]: ev.status }));
        break;
      case "understanding":
        setUnderstanding(ev.data);
        break;
      case "page":
        setPages((prev) => {
          const next: PageInfo = { url: ev.url, label: ev.label, status: ev.status, chars: ev.chars };
          const i = prev.findIndex((p) => p.url === ev.url);
          if (i === -1) return [...prev, next];
          const copy = prev.slice();
          copy[i] = next;
          return copy;
        });
        break;
      case "sources":
        setSources(ev.sources);
        break;
      case "results":
        setResults(ev.items);
        setStats(ev.stats);
        setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
        break;
      case "error":
        setError(ev.message);
        break;
    }
  }

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    if (!lookingFor.trim() || running) return;

    try {
      localStorage.setItem(FORM_KEY, JSON.stringify({ lookingFor, profile, cats }));
    } catch {
      /* storage unavailable */
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setToday(todayIST());
    setRunning(true);
    setStarted(true);
    setView("results");
    setSteps(idleSteps());
    setUnderstanding(null);
    setPages([]);
    setResults(null);
    setStats(null);
    setSources(initialSources());
    setError(null);
    setQuery("");
    setTypeFilter(null);
    setClosingSoon(false);
    setPaidOnly(false);
    setRemoteOnly(false);
    setTimeout(() => scrollToId("progress"), 100);

    try {
      const res = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lookingFor, profile, categories: cats }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "The server could not start the search. Please try again.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of chunk.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            try {
              const ev = JSON.parse(line.slice(6)) as RadarEvent;
              if (ev.type === "results" || ev.type === "error") finished = true;
              handle(ev);
            } catch {
              /* ignore a malformed line */
            }
          }
        }
      }
      if (!finished) setError("The connection closed before the search finished. Run the search again.");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      const msg = (err as Error).message;
      setError(msg && !/fetch|network/i.test(msg) ? msg : "Couldn't reach the server. Check your connection and try again.");
    } finally {
      if (abortRef.current === ctrl) setRunning(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
    setRunning(false);
    setError("Search stopped. Adjust your request and run it again.");
  }

  /** Ctrl/Cmd + Enter submits from any field. */
  function onFormKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  function onToggleSave(o: Opportunity) {
    const nowSaved = toggle(o);
    notify(nowSaved ? "Saved to your list" : "Removed from saved");
  }

  async function onCopy(o: Opportunity) {
    try {
      await navigator.clipboard.writeText(o.link);
      notify("Link copied");
    } catch {
      notify("Couldn't copy, open the listing instead");
    }
  }

  function openSaved() {
    setView("saved");
    setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  const base = useMemo(() => (view === "saved" ? saved : (results ?? [])), [view, saved, results]);

  const counts = useMemo(() => {
    const c = new Map<OpportunityType, number>();
    for (const o of base) c.set(o.type, (c.get(o.type) ?? 0) + 1);
    return c;
  }, [base]);

  const filtered = useMemo(() => {
    let list = base;
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((o) =>
        [o.title, o.organization, o.location, o.eligibility, o.stipend_or_prize ?? "", ...o.keyword_matches]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
    }
    if (typeFilter) list = list.filter((o) => o.type === typeFilter);
    if (closingSoon && today) list = list.filter((o) => o.deadline_iso && daysUntil(o.deadline_iso, today) <= 7);
    if (paidOnly) list = list.filter(isPaid);
    if (remoteOnly) list = list.filter(isRemote);
    if (sort === "deadline") {
      list = [...list].sort(
        (a, b) =>
          (a.deadline_iso ?? "9999-12-31").localeCompare(b.deadline_iso ?? "9999-12-31") || b.fit_score - a.fit_score,
      );
    } else if (view === "saved") {
      list = [...list].sort((a, b) => b.fit_score - a.fit_score);
    }
    return list;
  }, [base, query, typeFilter, closingSoon, paidOnly, remoteOnly, sort, today, view]);

  const activeFilters = !!query || !!typeFilter || closingSoon || paidOnly || remoteOnly;
  const clearFilters = () => {
    setQuery("");
    setTypeFilter(null);
    setClosingSoon(false);
    setPaidOnly(false);
    setRemoteOnly(false);
  };

  const readCount = pages.filter((p) => p.status !== "reading").length;
  const statusLine = (() => {
    if (steps.done === "done" && results) return `Finished. Read ${stats?.pagesRead ?? readCount} pages.`;
    if (steps.match === "active" && steps.read === "done") return "Matching listings to your profile.";
    if (steps.read === "active" && pages.length) return `Reading pages, ${readCount} of ${pages.length} done.`;
    if (steps.search === "active") return "Searching trusted sources.";
    if (steps.understand === "active") return "Reading your request.";
    return null;
  })();
  const progressPct = (() => {
    const done = STAGES.filter((s) => steps[s.id] === "done").length;
    let pct = (done / STAGES.length) * 100;
    if (steps.read === "active" && pages.length) pct = Math.max(pct, 50 + (readCount / pages.length) * 25);
    return steps.done === "done" ? 100 : Math.min(97, Math.max(pct, running ? 6 : 0));
  })();

  const usedSources = sources.filter((s) => s.status !== "unused" && s.category !== "Open web");
  const showResultsArea = view === "saved" || started;

  return (
    <div className="flex min-h-full flex-col">
      {/* Announcement bar */}
      {bannerOpen && (
        <div className="relative bg-accent px-10 py-2 text-center text-sm font-medium text-on-accent">
          Live search across {SOURCES.length} trusted portals. Expired listings are never shown.
          <button
            type="button"
            onClick={() => setBannerOpen(false)}
            aria-label="Dismiss announcement"
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-on-accent/80 hover:bg-white/10 hover:text-on-accent"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header: pill buttons around a centred logo */}
      <header className="border-b border-rule bg-paper">
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-3 px-4 py-3.5 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
          <nav className="hidden items-center gap-2 md:flex">
            <PillLink onClick={() => scrollToId("search")} icon={<IconSearch />}>
              Search
            </PillLink>
            <PillLink onClick={() => scrollToId("how")} icon={<IconInfo />}>
              How it works
            </PillLink>
            <PillLink onClick={() => scrollToId("sources")} icon={<IconGrid />}>
              Sources
            </PillLink>
          </nav>

          <Link href="/" className="flex items-center gap-2.5 justify-self-start text-ink md:justify-self-center">
            <Mark />
            <span className="leading-none">
              <span className="block font-display text-[1.4rem] text-deep dark:text-ink">Avsar</span>
              <span className="block font-script text-base leading-none text-accent">find what&apos;s still open</span>
            </span>
          </Link>

          <div className="flex items-center justify-end gap-2">
            <PillLink onClick={openSaved} icon={<IconBookmark filled={saved.length > 0} />}>
              <span className="hidden sm:inline">Saved</span>
              {saved.length > 0 && (
                <span className="rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-accent">{saved.length}</span>
              )}
            </PillLink>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-20 sm:px-6">
        {/* Hero: swipeable slides with a category rail */}
        <HeroCarousel onPick={pickCategory} onSearchAll={searchAll} />

        {/* Search */}
        <section id="search" className="scroll-mt-4 pt-16 pb-6">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-14">
            {/* Stays in view while the taller form scrolls past on large screens. */}
            <div className="relative self-start lg:sticky lg:top-8">
              <p className="text-xs font-semibold tracking-[0.25em] text-muted">YOUR SEARCH</p>
              <h2 className="mt-3 font-display text-4xl leading-tight text-ink sm:text-5xl">
                Tell us what you need,
                <span className="block text-accent">we&apos;ll do the digging</span>
              </h2>
              <p className="mt-5 max-w-md leading-relaxed text-muted">
                A sentence about what you want and a few lines about you is enough. We turn it into searches, read every
                listing, and rank what is still open.
              </p>
              <p className="mt-6 inline-block -rotate-3 font-script text-2xl text-accent">Fresh listings, every search ♥</p>

              <dl className="mt-8 grid max-w-md grid-cols-3 gap-3">
                {[
                  [String(SOURCES.length), "portals checked"],
                  ["1–3 min", "per search"],
                  ["0", "expired listings"],
                ].map(([v, l]) => (
                  <div key={l} className="rounded-2xl bg-panel px-4 py-3">
                    <dd className="font-display text-xl whitespace-nowrap text-deep sm:text-2xl dark:text-gold">{v}</dd>
                    <dt className="text-xs text-muted">{l}</dt>
                  </div>
                ))}
              </dl>
            </div>

            <form
              ref={formRef}
              onSubmit={run}
              onKeyDown={onFormKeyDown}
              className="rounded-[1.75rem] bg-surface p-6 shadow-[0_1px_2px_rgba(23,33,30,0.05),0_24px_60px_-30px_rgba(14,92,90,0.35)] ring-1 ring-rule sm:p-8"
            >
              <ResumeUpload onParsed={onResume} disabled={running} />
              <div className="my-6 flex items-center gap-3 text-xs text-faint" aria-hidden>
                <span className="h-px flex-1 bg-rule" />
                or write it yourself
                <span className="h-px flex-1 bg-rule" />
              </div>

              <Field label="What are you looking for?" htmlFor="lookingFor">
                <div className="relative">
                  <input
                    id="lookingFor"
                    ref={lookingForRef}
                    value={lookingFor}
                    onChange={(e) => setLookingFor(e.target.value)}
                    placeholder="A paid ML internship, remote, or AI hackathons"
                    className={`${inputCls} pr-12`}
                    required
                  />
                  {lookingFor && (
                    <ClearButton
                      label="Clear what you're looking for"
                      onClick={() => {
                        setLookingFor("");
                        lookingForRef.current?.focus();
                      }}
                      className="top-1/2 mt-1 -translate-y-1/2"
                    />
                  )}
                </div>
              </Field>

              <Field label="About you" hint="Course, year, college or city, skills" htmlFor="profile">
                <div className="relative">
                  <textarea
                    id="profile"
                    ref={profileRef}
                    value={profile}
                    onChange={(e) => setProfile(e.target.value)}
                    rows={4}
                    placeholder={"3rd year B.Tech CSE, Pune\nPython, React, some SQL\nInterested in AI and product work"}
                    className={`${inputCls} max-h-80 min-h-32 resize-y pr-12 leading-relaxed field-sizing-content`}
                  />
                  {profile && (
                    <ClearButton
                      label="Clear about you"
                      onClick={() => {
                        setProfile("");
                        profileRef.current?.focus();
                      }}
                      className="top-4"
                    />
                  )}
                </div>
              </Field>

              <fieldset className="mt-6">
                <legend className="text-sm font-semibold text-ink">Show me</legend>
                <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-4">
                  <CategoryCircle
                    on={cats.length === 0}
                    onClick={() => toggleCat("All")}
                    label="All"
                    icon={<IconGrid className="h-5 w-5" />}
                    tone="bg-accent-soft text-accent"
                  />
                  {CATEGORIES.map((c) => {
                    const st = TYPE_STYLE[CATEGORY_TYPE[c]];
                    return (
                      <CategoryCircle
                        key={c}
                        on={cats.includes(c)}
                        onClick={() => toggleCat(c)}
                        label={c === "Open Source" ? "Open source" : c}
                        icon={<st.Icon className="h-5 w-5" />}
                        tone={`${st.soft} ${st.fg}`}
                      />
                    );
                  })}
                </div>
              </fieldset>

              <div className="mt-6">
                <p className="text-sm text-muted">Or start from an example</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => {
                        setLookingFor(ex.lookingFor);
                        setProfile(ex.profile);
                        setCats(ex.categories);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper px-3.5 py-1.5 text-sm text-ink transition-colors hover:border-accent hover:text-accent"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-7 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={running || !lookingFor.trim()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-accent px-6 py-3.5 text-base font-semibold text-on-accent shadow-[0_10px_24px_-12px_rgba(14,92,90,0.7)] transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
                >
                  {running ? "Searching…" : "Find opportunities"}
                  {!running && <IconArrowRight />}
                </button>
                {running && (
                  <button
                    type="button"
                    onClick={stop}
                    className="rounded-full border border-rule px-5 py-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
                  >
                    Stop
                  </button>
                )}
              </div>
              <p className="mt-2.5 hidden text-center text-xs text-faint sm:block">
                Press <kbd className="rounded border border-rule px-1 font-sans">Ctrl</kbd> +{" "}
                <kbd className="rounded border border-rule px-1 font-sans">Enter</kbd> to search
              </p>
            </form>
          </div>
        </section>

        {/* Live progress */}
        {started && view === "results" && (
          <section id="progress" aria-live="polite" className="mt-8 scroll-mt-4 rounded-[1.75rem] bg-panel p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-2xl text-ink">{running ? "Searching for you" : results ? "Search complete" : "Search"}</h2>
              {statusLine && !error && <p className="text-sm text-muted">{statusLine}</p>}
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent to-gold transition-[width] duration-700 ease-out motion-reduce:transition-none"
                style={{ width: `${error && !results ? 0 : progressPct}%` }}
              />
            </div>
            <ol className="mt-5 grid gap-3 sm:grid-cols-4">
              {STAGES.map((s) => (
                <Stage key={s.id} label={s.label} state={steps[s.id]} />
              ))}
            </ol>

            {understanding && (
              <div className="mt-5">
                <p className="text-sm text-muted">What we understood</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {understanding.keywords.map((k) => (
                    <span key={k} className="rounded-full bg-surface px-3 py-1 text-sm font-medium text-accent ring-1 ring-rule">
                      {k}
                    </span>
                  ))}
                  {understanding.level !== "unknown" && (
                    <span className="rounded-full bg-gold-soft px-3 py-1 text-sm font-medium text-marigold">{understanding.level}</span>
                  )}
                  {understanding.location_preference && understanding.location_preference !== "any" && (
                    <span className="rounded-full bg-good-soft px-3 py-1 text-sm font-medium text-good">
                      {understanding.location_preference}
                    </span>
                  )}
                </div>
              </div>
            )}

            {pages.length > 0 && (
              <details className="group mt-5">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-rule bg-surface px-3.5 py-1.5 text-sm font-medium text-ink hover:border-accent hover:text-accent">
                  <span className="group-open:hidden">Show</span>
                  <span className="hidden group-open:inline">Hide</span> the {pages.length} pages being read
                </summary>
                <ul className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {pages.map((p) => (
                    <li
                      key={p.url}
                      title={`${p.url}${p.chars !== undefined ? `, ${p.chars.toLocaleString("en-IN")} characters` : ""}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 ring-1 ring-rule"
                    >
                      <span
                        aria-hidden
                        className={`h-1.5 w-1.5 rounded-full ${
                          p.status === "reading"
                            ? "stage-pulse bg-accent"
                            : p.status === "ok"
                              ? "bg-good"
                              : p.status === "thin"
                                ? "bg-marigold"
                                : "bg-danger"
                        }`}
                      />
                      <span className={p.status === "failed" ? "text-faint line-through" : "text-ink"}>{p.label}</span>
                      <span className="sr-only">{p.status}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        {error && view === "results" && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-5 py-4"
          >
            <div>
              <p className="font-semibold text-danger">The search stopped</p>
              <p className="mt-1 text-sm text-ink">{error}</p>
            </div>
            <button type="button" onClick={() => run()} className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover">
              Run again
            </button>
          </div>
        )}

        {/* Results / Saved */}
        {showResultsArea && (
          <section ref={resultsRef} className="mt-10 scroll-mt-4 rounded-[2rem] bg-panel p-4 sm:p-7">
            <div className="flex flex-wrap items-end justify-between gap-4 px-1">
              <div>
                <p className="text-xs font-semibold tracking-[0.25em] text-muted">{view === "saved" ? "YOUR LIST" : "YOUR MATCHES"}</p>
                <h2 className="mt-2 font-display text-4xl text-accent">{view === "saved" ? "Saved opportunities" : "Open opportunities"}</h2>
                <p className="mt-1 text-sm text-muted">
                  {view === "saved"
                    ? `${saved.length} saved in this browser`
                    : results && stats
                      ? `Showing ${filtered.length} of ${results.length}, from ${stats.pagesRead} pages read${
                          stats.droppedExpired > 0 ? `, ${stats.droppedExpired} expired left out` : ""
                        }.`
                      : running
                        ? "Results appear here as soon as matching is done."
                        : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView(view === "saved" ? "results" : "saved")}
                className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
              >
                {view === "saved" ? (
                  <>Back to results{results ? ` (${results.length})` : ""}</>
                ) : (
                  <>
                    <IconBookmark filled={saved.length > 0} />
                    View saved ({saved.length})
                  </>
                )}
              </button>
            </div>

            {/* Toolbar */}
            {base.length > 0 && (
              <div className="sticky top-0 z-20 -mx-4 mt-5 border-y border-rule bg-panel/95 px-4 py-3 backdrop-blur sm:-mx-7 sm:px-7">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
                    <span className="sr-only">Filter these results</span>
                    <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-faint" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter by title, company, skill"
                      className="w-full rounded-full border border-rule bg-surface py-2 pr-9 pl-10 text-sm text-ink placeholder:text-faint outline-none focus:border-accent"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        aria-label="Clear filter"
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-faint hover:text-ink"
                      >
                        <IconX />
                      </button>
                    )}
                  </label>
                  <Chip on={closingSoon} onClick={() => setClosingSoon((v) => !v)} onCls="border-marigold bg-marigold text-white">
                    Closing this week
                  </Chip>
                  <Chip on={paidOnly} onClick={() => setPaidOnly((v) => !v)} onCls="border-good bg-good text-white">
                    Paid or prize
                  </Chip>
                  <Chip on={remoteOnly} onClick={() => setRemoteOnly((v) => !v)} onCls="border-[#5b3cc4] bg-[#5b3cc4] text-white">
                    Remote or online
                  </Chip>
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as "match" | "deadline")}
                    aria-label="Sort"
                    className="ml-auto rounded-full border border-rule bg-surface px-3.5 py-2 text-sm text-ink"
                  >
                    <option value="match">Best match first</option>
                    <option value="deadline">Nearest deadline first</option>
                  </select>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                  <Chip on={typeFilter === null} onClick={() => setTypeFilter(null)} onCls="border-accent bg-accent text-on-accent">
                    All <Count n={base.length} />
                  </Chip>
                  {OPPORTUNITY_TYPES.filter((t) => counts.get(t)).map((t) => {
                    const st = TYPE_STYLE[t];
                    const on = typeFilter === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTypeFilter(on ? null : t)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition ${st.soft} ${st.fg} ${
                          on ? "ring-2 ring-current" : "opacity-85 hover:opacity-100"
                        }`}
                      >
                        <st.Icon className="h-4 w-4" />
                        {TYPE_LABEL[t]} <Count n={counts.get(t) ?? 0} />
                      </button>
                    );
                  })}
                  {activeFilters && (
                    <button type="button" onClick={clearFilters} className="ml-1 text-sm font-medium text-accent underline underline-offset-4">
                      Clear filters
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Body */}
            <div className="pt-6">
              {view === "results" && running && !results && (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2].map((i) => (
                    <CardSkeleton key={i} />
                  ))}
                </div>
              )}

              {view === "results" && results && results.length === 0 && (
                <Empty
                  title="Nothing open for this search right now"
                  text="None of the listings we read can still be applied to. Try fewer or broader keywords, choose All under Show me, or search again in a few days. Portals add new listings every week."
                >
                  <button type="button" onClick={() => scrollToId("search")} className="mt-5 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">
                    Change my search
                  </button>
                </Empty>
              )}

              {view === "saved" && saved.length === 0 && (
                <Empty
                  title="No saved opportunities yet"
                  text="Press Save on any result to keep it here. Your list stays in this browser, so you can come back to it after new searches."
                />
              )}

              {base.length > 0 && filtered.length === 0 && (
                <Empty title="No results match these filters" text="Remove a filter or change the text filter to see more.">
                  <button type="button" onClick={clearFilters} className="mt-5 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">
                    Clear filters
                  </button>
                </Empty>
              )}

              {/* items-start: each card keeps its own height, so opening one card's details doesn't stretch its row. */}
              {filtered.length > 0 && (
                <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {filtered.map((o) => (
                    <OpportunityCard
                      key={savedId(o)}
                      item={o}
                      today={today}
                      saved={isSaved(o)}
                      onToggleSave={() => onToggleSave(o)}
                      onCopy={() => onCopy(o)}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* How it works */}
        <section id="how" className="scroll-mt-4 pt-20">
          <p className="text-center text-xs font-semibold tracking-[0.3em] text-muted">FOUR STEPS, ONE SEARCH</p>
          <h2 className="mt-3 text-center font-display text-5xl text-deep sm:text-6xl dark:text-ink">How it works</h2>
          <p className="mt-3 text-center text-muted">What happens between pressing search and seeing your matches.</p>
          <div className="mt-10 grid gap-4 md:grid-cols-[1.4fr_1fr]">
            {HOW_IT_WORKS.map((s, i) => (
              <div
                key={s.n}
                className={`relative overflow-hidden rounded-[2rem] p-7 sm:p-9 ${
                  s.dark ? "hero-bg text-white" : "bg-gold-soft text-ink"
                } ${i === 2 ? "md:order-3" : ""} ${i === 3 ? "md:order-4" : ""} ${i === 2 || i === 3 ? "" : ""}`}
              >
                <span
                  aria-hidden
                  className={`pointer-events-none absolute -right-4 -bottom-8 font-display text-[9rem] leading-none ${
                    s.dark ? "text-white/10" : "text-deep/10 dark:text-white/10"
                  }`}
                >
                  {s.n}
                </span>
                <p className={`font-display text-3xl ${s.dark ? "text-gold" : "text-accent"}`}>{s.n}</p>
                <h3 className="mt-2 font-display text-3xl sm:text-4xl">{s.title}</h3>
                <p className={`mt-3 max-w-sm text-sm leading-relaxed ${s.dark ? "text-white/85" : "text-muted"}`}>{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Sources */}
        <details id="sources" className="group mt-12 scroll-mt-4 rounded-[1.75rem] bg-surface ring-1 ring-rule">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-7">
            <span>
              <span className="font-display text-2xl text-ink">Sources</span>
              <span className="ml-3 text-sm text-muted">
                {results
                  ? `${usedSources.filter((s) => s.status === "ok").length} of ${usedSources.length} searched portals read in full`
                  : `${SOURCES.length} trusted portals`}
              </span>
            </span>
            <span className="rounded-full border border-rule px-4 py-1.5 text-sm font-medium text-ink group-hover:border-accent group-hover:text-accent">
              <span className="group-open:hidden">Show all</span>
              <span className="hidden group-open:inline">Hide</span>
            </span>
          </summary>
          <div className="overflow-x-auto border-t border-rule px-5 pb-5 sm:px-7">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-faint">
                <tr className="border-b border-rule">
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 pr-4 font-medium">Category</th>
                  <th className="py-2.5 pr-4 font-medium">This search</th>
                  <th className="py-2.5 text-right font-medium">Found</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((s) => {
                  const st = s.category !== "Open web" ? TYPE_STYLE[CATEGORY_TYPE[s.category]] : null;
                  return (
                    <tr key={s.name} className="border-b border-rule/70 last:border-0">
                      <td className="py-2.5 pr-4">
                        {s.url ? (
                          <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium text-ink hover:text-accent hover:underline">
                            {s.name}
                          </a>
                        ) : (
                          <span className="font-medium text-ink">{s.name}</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${st ? `${st.soft} ${st.fg}` : "bg-panel text-muted"}`}>
                          {s.category === "Open Source" ? "Open source" : s.category}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden
                            className={`h-2 w-2 rounded-full ${
                              s.status === "ok" ? "bg-good" : s.status === "thin" ? "bg-marigold" : s.status === "failed" ? "bg-danger" : "bg-rule"
                            }`}
                          />
                          <span className={s.status === "unused" ? "text-faint" : "text-ink"}>{STATUS_WORD[s.status]}</span>
                        </span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-muted">{s.status === "unused" ? "" : s.found}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-4 max-w-[70ch] text-xs leading-relaxed text-faint">
              Some portals build their pages with scripts, so only a little text can be read from them. Their individual
              listings are still found through search.
            </p>
          </div>
        </details>
      </main>

      <footer className="hero-bg text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <Mark light />
            <div>
              <p className="font-display text-2xl">Avsar</p>
              <p className="font-script text-lg text-gold">Good chances, found in time ♥</p>
            </div>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-white/80">
            Listings are read from live pages and summarised automatically. Confirm dates and eligibility on the official
            site before you apply.
          </p>
        </div>
        <div className="border-t border-white/10">
          <p className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-5 text-center text-sm text-white/75 sm:px-6">
            Designed and developed by
            <a
              href="https://www.linkedin.com/in/raunak-khan"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-white underline decoration-gold/60 underline-offset-4 transition-colors hover:text-gold"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z" />
              </svg>
              Raunak Khan
              <span className="sr-only"> on LinkedIn (opens in a new tab)</span>
            </a>
          </p>
        </div>
      </footer>

      {/* Toast */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
        {toast && (
          <div className="inline-flex items-center gap-2 rounded-full bg-deep px-5 py-2.5 text-sm font-medium text-white shadow-lg">
            <IconCheck className="h-4 w-4 text-gold" />
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

const inputCls =
  "mt-2 w-full rounded-2xl border border-rule bg-paper px-4 py-3 text-ink placeholder:text-faint outline-none transition-colors focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent/10";

function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 first:mt-0">
      <label htmlFor={htmlFor} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-semibold text-ink">{label}</span>
        {hint && <span className="text-faint">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

/** Small round × inside a text field that empties it. */
function ClearButton({ label, onClick, className }: { label: string; onClick: () => void; className: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title="Clear"
      className={`absolute right-3 flex h-7 w-7 items-center justify-center rounded-full bg-rule/70 text-muted transition hover:bg-accent hover:text-on-accent active:scale-90 ${className}`}
    >
      <IconX className="h-3.5 w-3.5" />
    </button>
  );
}

function PillLink({ onClick, icon, children }: { onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-xl border border-rule bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-[0_1px_0_rgba(23,33,30,0.04)] transition-colors hover:border-accent hover:text-accent"
    >
      {icon}
      {children}
    </button>
  );
}

function CategoryCircle({
  on,
  onClick,
  label,
  icon,
  tone,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className="group flex flex-col items-center gap-1.5">
      <span
        className={`relative flex h-12 w-12 items-center justify-center rounded-full transition ${tone} ${
          on ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "opacity-80 group-hover:opacity-100"
        }`}
      >
        {icon}
        {on && (
          <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-on-accent">
            <IconCheck className="h-2.5 w-2.5" />
          </span>
        )}
      </span>
      <span className={`text-center text-xs leading-tight ${on ? "font-semibold text-ink" : "text-muted"}`}>{label}</span>
      <span className={`h-0.5 w-6 rounded-full ${on ? "bg-accent" : "bg-transparent"}`} aria-hidden />
    </button>
  );
}

function Stage({ label, state }: { label: string; state: StepState }) {
  return (
    <li className="flex items-center gap-2.5 rounded-2xl bg-surface px-3 py-2.5 ring-1 ring-rule">
      <span
        aria-hidden
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          state === "done" ? "bg-good text-on-accent" : state === "active" ? "bg-accent-soft ring-2 ring-accent" : "bg-panel"
        }`}
      >
        {state === "done" && <IconCheck className="h-4 w-4" />}
        {state === "active" && <span className="stage-pulse h-2.5 w-2.5 rounded-full bg-accent" />}
      </span>
      <span className={`text-sm ${state === "idle" ? "text-faint" : state === "active" ? "font-semibold text-ink" : "text-muted"}`}>
        {label}
        <span className="sr-only">{state === "done" ? ", done" : state === "active" ? ", in progress" : ""}</span>
      </span>
    </li>
  );
}

function Count({ n }: { n: number }) {
  return <span className="tabular-nums opacity-75">{n}</span>;
}

function Chip({ on, onClick, children, onCls }: { on: boolean; onClick: () => void; children: React.ReactNode; onCls: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
        on ? onCls : "border-rule bg-surface text-ink hover:border-accent hover:text-accent"
      }`}
    >
      {children}
    </button>
  );
}

function Empty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-[1.5rem] border-2 border-dashed border-rule bg-surface px-6 py-14 text-center">
      <p className="font-display text-2xl text-ink">{title}</p>
      <p className="mx-auto mt-2 max-w-[52ch] text-sm leading-relaxed text-muted">{text}</p>
      {children}
    </div>
  );
}

function Mark({ light = false }: { light?: boolean }) {
  return (
    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${light ? "bg-white/15" : "bg-gradient-to-br from-deep to-[#0e5c5a]"}`}>
      {/* Same "A" mark as app/icon.svg (the browser-tab icon). */}
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden>
        <path d="M8.5 25 16 7l7.5 18" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11.4 19h9.2" stroke="#e2b04a" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function ThemeToggle() {
  const toggle = () => {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {
      /* storage unavailable */
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark mode"
      className="rounded-xl border border-rule bg-surface p-2.5 text-ink transition-colors hover:border-accent hover:text-accent"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 dark:hidden" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
      </svg>
      <svg viewBox="0 0 24 24" className="hidden h-4 w-4 dark:block" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}
