"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { SOURCES, type Category } from "@/config/sources";
import { CATEGORY_TYPE, TYPE_STYLE } from "./categoryStyle";
import { IconArrowRight } from "./icons";

type Slide = {
  category: Category;
  /** Photo for the slide. Without one, the slide uses a teal backdrop with a large icon. */
  image: string | null;
  alt: string;
  title: string;
  text: string;
  cta: string;
};

/** One slide per category, in the same order as the rail at the bottom. */
const SLIDES: Slide[] = [
  {
    category: "Internships",
    image: "/carousel/internships.webp",
    alt: "A student working on a laptop in a bright office",
    title: "Internships that are still hiring",
    text: "Internshala, the AICTE portal and the PM Internship Scheme, checked live and matched to your skills.",
    cta: "Find internships",
  },
  {
    category: "Jobs",
    // To use a photo, save it as public/carousel/jobs.webp and set the path here.
    image: null,
    alt: "",
    title: "Your first job, matched to your resume",
    text: "Fresher and entry-level roles from Internshala Jobs, Cutshort, Wellfound and Indeed India. Upload a resume and we match on your skills.",
    cta: "Find jobs",
  },
  {
    category: "Hackathons",
    image: "/carousel/hackathons.webp",
    alt: "Students coding together at a hackathon",
    title: "Hackathons you can still register for",
    text: "Devfolio, MLH, Hack2skill and more, online and across India.",
    cta: "Find hackathons",
  },
  {
    category: "Competitions",
    image: "/carousel/competitions.webp",
    alt: "A student team presenting their project on stage",
    title: "Competitions worth entering",
    text: "Unstop, Kaggle and MyGov Innovate India challenges with prizes, closing dates shown up front.",
    cta: "Find competitions",
  },
  {
    category: "Scholarships",
    image: "/carousel/scholarships.webp",
    alt: "Graduates throwing their caps in the air on a campus lawn",
    title: "Scholarships before the deadline",
    text: "National Scholarship Portal, Buddy4Study and DAAD. Expired ones never show up.",
    cta: "Find scholarships",
  },
  {
    category: "Fellowships",
    // To use a photo, save it as public/carousel/fellowships.webp and set the path here.
    image: null,
    alt: "",
    title: "Fellowships that build your path",
    text: "Research fellowships from the Indian Academy of Sciences and Teach For India, with eligibility spelled out.",
    cta: "Find fellowships",
  },
  {
    category: "Open Source",
    image: "/carousel/open-source.webp",
    alt: "Two students programming together at night",
    title: "Open-source programmes to grow your skills",
    text: "Google Summer of Code, Outreachy and GirlScript Summer of Code, with dates checked live.",
    cta: "Find programmes",
  },
];

/** Time each slide stays before the next one slides in. */
const AUTOPLAY_MS = 1000;
const label = (c: Category) => (c === "Open Source" ? "Open source" : c);
const portalCount = (c: Category) => SOURCES.filter((s) => s.category === c).length;

export default function HeroCarousel({
  onPick,
  onSearchAll,
}: {
  onPick: (c: Category) => void;
  onSearchAll: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const goTo = useCallback(
    (i: number) => {
      const track = trackRef.current;
      if (!track) return;
      const n = (i + SLIDES.length) % SLIDES.length;
      track.scrollTo({ left: n * track.clientWidth, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [reducedMotion],
  );

  // Swipes, tab clicks and autoplay all scroll the track; the active slide follows the scroll position.
  function onScroll() {
    const track = trackRef.current;
    if (!track) return;
    setIndex(Math.round(track.scrollLeft / track.clientWidth));
  }

  // Keep the active tab visible when the rail scrolls sideways on small screens.
  useEffect(() => {
    const rail = railRef.current;
    const tab = rail?.children[index] as HTMLElement | undefined;
    if (!rail || !tab || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({ left: tab.offsetLeft - (rail.clientWidth - tab.clientWidth) / 2, behavior: "smooth" });
  }, [index]);

  // Auto-advance, paused on hover, focus, a hidden tab, or a reduced-motion preference.
  useEffect(() => {
    if (paused || reducedMotion) return;
    const id = setInterval(() => {
      if (!document.hidden) goTo(index + 1);
    }, AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [index, paused, reducedMotion, goTo]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goTo(index + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goTo(index - 1);
    }
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Opportunity types"
      className="relative mt-5 overflow-hidden rounded-[2rem] bg-deep text-white"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={onKeyDown}
    >
      {/* Constant line above every slide */}
      <h1 className="pointer-events-none absolute top-6 left-6 z-10 flex items-center gap-2.5 rounded-full bg-black/25 px-3.5 py-1.5 text-sm font-medium backdrop-blur-sm sm:top-8 sm:left-12">
        <span className="relative flex h-2 w-2" aria-hidden>
          <span className="stage-pulse absolute inset-0 rounded-full bg-gold" />
        </span>
        <span className="sm:hidden">Open applications for students</span>
        <span className="hidden sm:inline">Open applications for Indian college students</span>
      </h1>

      <div
        ref={trackRef}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {SLIDES.map((s, i) => {
          const st = TYPE_STYLE[CATEGORY_TYPE[s.category]];
          return (
            <div
              key={s.category}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${SLIDES.length}: ${label(s.category)}`}
              aria-hidden={i !== index}
              className="relative h-[34rem] w-full shrink-0 snap-start sm:h-[36rem]"
            >
              {s.image ? (
                <Image
                  src={s.image}
                  alt={s.alt}
                  fill
                  priority={i === 0}
                  sizes="(min-width: 1280px) 1232px, 100vw"
                  className="object-cover object-[70%_center]"
                />
              ) : (
                <div className="hero-bg absolute inset-0" aria-hidden>
                  <st.Icon className="absolute top-1/2 right-[6%] h-[22rem] w-[22rem] -translate-y-1/2 text-white/[0.07]" />
                </div>
              )}
              {/* Teal wash on the left and bottom keeps text and rail readable over any photo. */}
              <div className="absolute inset-0 bg-gradient-to-r from-deep/95 via-deep/65 to-deep/5" />
              <div className="absolute inset-0 bg-gradient-to-t from-deep via-deep/20 to-transparent" />

              <div className="relative flex h-full max-w-2xl flex-col justify-center px-6 pt-20 pb-36 sm:px-12 sm:pt-16 sm:pb-40">
                <h2 className="font-display text-[2.1rem] leading-[1.08] sm:text-6xl">{s.title}</h2>
                <p className="mt-4 max-w-lg text-base leading-relaxed text-white/85 sm:text-lg">{s.text}</p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <button
                    type="button"
                    tabIndex={i === index ? 0 : -1}
                    onClick={() => onPick(s.category)}
                    className="inline-flex items-center gap-2 rounded-full bg-gold px-6 py-3 text-sm font-semibold text-[#2b1d00] shadow-sm transition-colors hover:bg-white"
                  >
                    {s.cta}
                    <IconArrowRight />
                  </button>
                  <button
                    type="button"
                    tabIndex={i === index ? 0 : -1}
                    onClick={onSearchAll}
                    className="inline-flex items-center gap-2 rounded-full border border-white/40 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                  >
                    Search every type
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Category rail: the six tabs are the carousel's navigation, and the active one fills while it plays. */}
      <div className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-deep/60 backdrop-blur-md">
        <div
          ref={railRef}
          role="tablist"
          aria-label="Choose a type"
          className="flex overflow-x-auto [scrollbar-width:none] lg:grid lg:grid-cols-7 [&::-webkit-scrollbar]:hidden"
        >
          {SLIDES.map((s, i) => {
            const st = TYPE_STYLE[CATEGORY_TYPE[s.category]];
            const on = i === index;
            return (
              <button
                key={s.category}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => goTo(i)}
                className={`group relative flex min-w-[10.5rem] shrink-0 items-center gap-3 px-4 py-4 text-left transition-colors sm:px-5 lg:min-w-0 lg:gap-2.5 lg:px-3 xl:px-4 ${
                  on ? "bg-white/10" : "hover:bg-white/5"
                }`}
              >
                {/* Progress line */}
                <span className="absolute inset-x-0 top-0 h-0.5 bg-white/10" aria-hidden>
                  {on && (
                    <span
                      key={`${index}-${paused}-${reducedMotion}`}
                      className={`absolute inset-y-0 left-0 bg-gold ${paused || reducedMotion ? "w-full" : "carousel-progress"}`}
                      style={{ animationDuration: `${AUTOPLAY_MS}ms` }}
                    />
                  )}
                </span>
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition lg:h-9 lg:w-9 ${st.soft} ${st.fg} ${
                    on ? "" : "opacity-70 group-hover:opacity-100"
                  }`}
                >
                  <st.Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-sm font-semibold ${on ? "text-white" : "text-white/75"}`}>
                    {label(s.category)}
                  </span>
                  <span className="block text-xs text-white/55">{portalCount(s.category)} portals</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
