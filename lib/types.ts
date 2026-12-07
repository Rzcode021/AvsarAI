import type { Category } from "../config/sources";

export const OPPORTUNITY_TYPES = [
  "Internship",
  "Job",
  "Hackathon",
  "Competition",
  "Scholarship",
  "Fellowship",
  "Open Source",
] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export type Mode = "Online" | "In-person" | "Hybrid" | "Remote" | "Unknown";

export interface RadarInput {
  lookingFor: string;
  profile: string;
  /** Empty array (or ["All"]) means "let Gemini decide". */
  categories: string[];
}

/**
 * What we take from an uploaded resume. Contact details (name, email, phone, address, links)
 * are deliberately never extracted.
 */
export interface ResumeProfile {
  /** e.g. "3rd year B.Tech CSE student at VIT Vellore" */
  headline: string;
  level: string;
  city: string;
  skills: string[];
  projects: { name: string; summary: string; tech: string[] }[];
  experience: { role: string; organization: string; summary: string }[];
  /** Roles the resume points to, e.g. "Machine learning intern", "Frontend developer". */
  roles: string[];
  interests: string[];
  /** Ready-made text for the "About you" field. */
  profile: string;
  /** Ready-made text for the "What are you looking for?" field. */
  looking_for: string;
  categories: Category[];
}

export interface Understanding {
  categories: Category[];
  keywords: string[];
  skills: string[];
  level: string;
  location_preference: string;
  search_queries: string[];
}

export interface Opportunity {
  title: string;
  organization: string;
  type: OpportunityType;
  mode: Mode;
  location: string;
  deadline_text: string;
  deadline_iso: string | null;
  eligibility: string;
  stipend_or_prize: string | null;
  link: string;
  evidence: string;
  keyword_matches: string[];
  fit_score: number;
  why_it_fits: string;
  /** Added by the server: where this item was found. */
  source_name: string;
  page_url: string;
}

export type PageStatus = "reading" | "ok" | "thin" | "failed";
export type SourceStatus = "ok" | "thin" | "failed" | "unused";

export interface SourceReport {
  name: string;
  category: Category | "Open web";
  url: string;
  status: SourceStatus;
  found: number;
}

export type StepId = "understand" | "search" | "read" | "match" | "done";

/** Events streamed from POST /api/radar as Server-Sent Events. */
export type RadarEvent =
  | { type: "step"; step: StepId; status: "active" | "done" }
  | { type: "understanding"; data: Understanding }
  | { type: "page"; url: string; label: string; status: PageStatus; chars?: number }
  | { type: "sources"; sources: SourceReport[] }
  | {
      type: "results";
      items: Opportunity[];
      stats: { pagesRead: number; extracted: number; droppedExpired: number; duplicates: number };
    }
  | { type: "error"; message: string };
