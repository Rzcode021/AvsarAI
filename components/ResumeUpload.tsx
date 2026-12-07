"use client";

import { useEffect, useRef, useState } from "react";
import type { ResumeProfile } from "@/lib/types";
import { IconCheck, IconUpload, IconX } from "./icons";

const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain";

/** Shown one after another while the server reads the resume (it usually takes 2–4 seconds). */
const STEPS = ["Opening the file", "Finding your skills", "Spotting projects and experience", "Matching roles to you"];
const STEP_MS = 850;

type State = { kind: "idle" } | { kind: "reading"; name: string } | { kind: "done"; name: string; data: ResumeProfile };

/**
 * Upload a resume; the server reads it once, pulls out skills, projects and experience,
 * and the parent fills the search form with the result.
 */
export default function ResumeUpload({ onParsed, disabled }: { onParsed: (p: ResumeProfile) => void; disabled?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Walk through the steps while reading; the last one stays active until the answer arrives.
  const reading = state.kind === "reading";
  useEffect(() => {
    if (!reading) return;
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), STEP_MS);
    return () => clearInterval(id);
  }, [reading]);

  async function upload(file: File) {
    setError(null);
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) return setError("Upload your resume as a PDF, DOCX or TXT file.");
    if (file.size > MAX_BYTES) return setError("That file is over 4 MB. Upload a smaller PDF or a DOCX.");

    setStep(0);
    setState({ kind: "reading", name: file.name });
    try {
      const body = new FormData();
      body.append("resume", file);
      const res = await fetch("/api/resume", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { profile?: ResumeProfile; error?: string };
      if (!res.ok || !json.profile) throw new Error(json.error || "We couldn't read that resume. Try again, or fill in the form yourself.");
      setState({ kind: "done", name: file.name, data: json.profile });
      onParsed(json.profile);
    } catch (err) {
      const msg = (err as Error).message;
      setState({ kind: "idle" });
      setError(msg && !/fetch|network/i.test(msg) ? msg : "Couldn't reach the server. Check your connection and try again.");
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !disabled && !reading) upload(file);
  }

  const input = (
    <input
      ref={inputRef}
      id="resume"
      type="file"
      accept={ACCEPT}
      className="sr-only"
      disabled={disabled || reading}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) upload(file);
      }}
    />
  );

  // ------------------------------------------------------------ reading
  if (state.kind === "reading") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="resume-pop relative overflow-hidden rounded-2xl bg-accent-soft p-4 ring-1 ring-accent/20 sm:p-5"
      >
        {input}
        <div className="flex items-start gap-4">
          <ScanningPage />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink" title={state.name}>
              Reading {state.name}
            </p>
            <ol className="mt-2.5 space-y-1.5 text-xs">
              {STEPS.map((label, i) => {
                const done = i < step;
                const active = i === step;
                return (
                  <li key={label} className={`flex items-center gap-2 transition-colors ${done ? "text-ink" : active ? "font-semibold text-accent" : "text-faint"}`}>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden>
                      {done ? (
                        <span className="resume-pop flex h-4 w-4 items-center justify-center rounded-full bg-accent text-on-accent">
                          <IconCheck className="h-2.5 w-2.5" />
                        </span>
                      ) : active ? (
                        <span className="stage-pulse h-2 w-2 rounded-full bg-accent" />
                      ) : (
                        <span className="h-2 w-2 rounded-full border border-current" />
                      )}
                    </span>
                    {label}
                    {active && <span className="sr-only"> (in progress)</span>}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
        {/* Indeterminate progress along the bottom edge */}
        <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-accent/10" aria-hidden>
          <div className="resume-bar h-full w-2/5 rounded-full bg-linear-to-r from-transparent via-accent to-transparent" />
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------ done
  if (state.kind === "done") {
    const r = state.data;
    const shown = r.skills.slice(0, 10);
    return (
      <div className="resume-pop rounded-2xl bg-accent-soft p-4 sm:p-5">
        {input}
        <div className="flex items-start gap-3">
          <span className="resume-pop flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
            <IconCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Form filled from your resume</p>
            <p className="truncate text-xs text-muted" title={state.name}>
              {state.name}
            </p>
          </div>
          <label
            htmlFor="resume"
            className="shrink-0 cursor-pointer rounded-full border border-accent/30 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-surface active:scale-95"
          >
            Replace
          </label>
          <button
            type="button"
            onClick={() => setState({ kind: "idle" })}
            aria-label="Remove resume"
            className="shrink-0 rounded-full p-1.5 text-muted transition hover:bg-surface hover:text-ink active:scale-90"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>

        {r.headline && <p className="mt-3 text-sm leading-relaxed text-ink">{r.headline}</p>}
        {shown.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Skills found">
            {shown.map((s, i) => (
              <li
                key={s}
                className="resume-pop rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-ink ring-1 ring-rule"
                style={{ animationDelay: `${120 + i * 45}ms` }}
              >
                {s}
              </li>
            ))}
            {r.skills.length > shown.length && (
              <li className="resume-pop px-1 py-1 text-xs text-muted" style={{ animationDelay: `${120 + shown.length * 45}ms` }}>
                +{r.skills.length - shown.length} more
              </li>
            )}
          </ul>
        )}
        <dl className="mt-3 grid gap-1 text-xs text-muted">
          {r.roles.length > 0 && (
            <div className="flex gap-1.5">
              <dt className="shrink-0 font-semibold text-ink">Good fit for</dt>
              <dd>{r.roles.slice(0, 3).join(", ")}</dd>
            </div>
          )}
          {(r.projects.length > 0 || r.experience.length > 0) && (
            <div className="flex gap-1.5">
              <dt className="shrink-0 font-semibold text-ink">Found</dt>
              <dd>
                {[
                  r.projects.length && `${r.projects.length} project${r.projects.length > 1 ? "s" : ""}`,
                  r.experience.length && `${r.experience.length} role${r.experience.length > 1 ? "s" : ""} of experience`,
                ]
                  .filter(Boolean)
                  .join(" and ")}
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-3 text-xs text-muted">Check the fields below and change anything before you search.</p>
      </div>
    );
  }

  // ------------------------------------------------------------ idle
  return (
    <div>
      <label
        htmlFor="resume"
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`group flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition-[transform,background-color,border-color] duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent active:scale-[0.985] sm:p-5 ${
          dragging ? "scale-[1.01] border-accent bg-accent-soft" : "border-rule bg-paper hover:border-accent/60 hover:bg-accent-soft/40"
        }`}
      >
        {input}
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent transition-transform duration-200 group-hover:-translate-y-0.5 ${
            dragging ? "-translate-y-1" : ""
          }`}
        >
          <IconUpload className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{dragging ? "Drop it here" : "Start from your resume"}</span>
          <span className="block text-xs leading-relaxed text-muted">
            <span className="sm:hidden">Tap to choose a PDF, DOCX or TXT (up to 4 MB). We don&apos;t keep the file.</span>
            <span className="hidden sm:inline">Drop a PDF, DOCX or TXT here (up to 4 MB). We fill in the form and don&apos;t keep the file.</span>
          </span>
        </span>
        <span className="hidden shrink-0 rounded-full bg-accent px-4 py-2 text-sm sm:inline font-semibold text-on-accent shadow-[0_6px_14px_-8px_rgba(14,92,90,0.8)] transition duration-150 group-hover:bg-accent-hover group-active:scale-90 group-active:shadow-none">
          Upload
        </span>
      </label>
      {error && (
        <p role="alert" className="resume-pop mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A small page with skeleton lines and a scan line sweeping down it. */
function ScanningPage() {
  const lines = ["w-3/4", "w-full", "w-5/6", "w-2/3", "w-full", "w-1/2"];
  return (
    <div className="relative h-[4.75rem] w-14 shrink-0 overflow-hidden rounded-lg bg-surface px-2 py-2.5 shadow-sm ring-1 ring-rule" aria-hidden>
      <div className="mb-1.5 h-1.5 w-1/2 rounded-full bg-accent/60" />
      <div className="space-y-1">
        {lines.map((w, i) => (
          <div key={i} className={`resume-line h-1 rounded-full bg-rule ${w}`} style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </div>
      <div className="resume-scan absolute inset-x-0 h-0.5 bg-accent shadow-[0_0_10px_2px_var(--accent)]" />
    </div>
  );
}
