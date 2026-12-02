/**
 * Trusted sources for Avsar.
 *
 * To add a source: append an entry below. `domain` is used to restrict TinyFish
 * searches (include_domains) and to attribute search results back to a source,
 * so use the bare host without "www." (subdomains are matched automatically).
 * To remove a source: delete its entry. Nothing else needs to change.
 *
 * `jsHeavy: true` marks sites that render most content with JavaScript. TinyFish
 * Fetch may return thin text for these; they are candidates for the TinyFish
 * Agent API in a future version.
 */

export const CATEGORIES = [
  "Internships",
  "Hackathons",
  "Competitions",
  "Scholarships",
  "Fellowships",
  "Open Source",
] as const;

export type Category = (typeof CATEGORIES)[number];

export interface Source {
  name: string;
  url: string;
  domain: string;
  category: Category;
  jsHeavy: boolean;
}

export const SOURCES: Source[] = [
  // Internships
  { name: "Internshala", url: "https://internshala.com/internships/", domain: "internshala.com", category: "Internships", jsHeavy: false },
  { name: "AICTE Internship Portal", url: "https://internship.aicte-india.org/internships", domain: "internship.aicte-india.org", category: "Internships", jsHeavy: false },
  { name: "PM Internship Scheme", url: "https://pminternship.mca.gov.in", domain: "pminternship.mca.gov.in", category: "Internships", jsHeavy: false },

  // Hackathons
  { name: "Devfolio", url: "https://devfolio.co/hackathons", domain: "devfolio.co", category: "Hackathons", jsHeavy: false },
  { name: "Hack2skill", url: "https://hack2skill.com/hackathons-listing", domain: "hack2skill.com", category: "Hackathons", jsHeavy: true },
  { name: "HackCulture", url: "https://www.hackculture.io", domain: "hackculture.io", category: "Hackathons", jsHeavy: false },
  { name: "MLH", url: "https://www.mlh.com/events", domain: "mlh.com", category: "Hackathons", jsHeavy: false },
  { name: "lablab.ai", url: "https://lablab.ai/ai-hackathons", domain: "lablab.ai", category: "Hackathons", jsHeavy: false },
  { name: "DoraHacks", url: "https://dorahacks.io/hackathon", domain: "dorahacks.io", category: "Hackathons", jsHeavy: true },

  // Competitions
  { name: "Unstop", url: "https://unstop.com/competitions", domain: "unstop.com", category: "Competitions", jsHeavy: true },
  { name: "Kaggle", url: "https://www.kaggle.com/competitions", domain: "kaggle.com", category: "Competitions", jsHeavy: true },
  { name: "MyGov Innovate India", url: "https://innovateindia.mygov.in/", domain: "innovateindia.mygov.in", category: "Competitions", jsHeavy: false },

  // Scholarships
  { name: "Buddy4Study", url: "https://www.buddy4study.com/online-application-form", domain: "buddy4study.com", category: "Scholarships", jsHeavy: true },
  { name: "National Scholarship Portal", url: "https://scholarships.gov.in/Students", domain: "scholarships.gov.in", category: "Scholarships", jsHeavy: false },
  { name: "DAAD India", url: "https://www.daad.in/en/find-funding/scholarship-database/", domain: "daad.in", category: "Scholarships", jsHeavy: false },

  // Fellowships
  { name: "IASc Summer Research Fellowship", url: "https://webjapps.ias.ac.in/fellowship2027/index.html", domain: "ias.ac.in", category: "Fellowships", jsHeavy: false },
  { name: "Teach For India", url: "https://teachforindia.org/how-to-be-a-fellow", domain: "teachforindia.org", category: "Fellowships", jsHeavy: false },

  // Open Source
  { name: "Google Summer of Code", url: "https://developers.google.com/open-source/gsoc/timeline", domain: "developers.google.com", category: "Open Source", jsHeavy: false },
  { name: "GirlScript Summer of Code", url: "https://gssoc.girlscript.org", domain: "gssoc.girlscript.org", category: "Open Source", jsHeavy: false },
  { name: "Outreachy", url: "https://www.outreachy.org/apply/project-selection/", domain: "outreachy.org", category: "Open Source", jsHeavy: false },
];

/** Domains excluded from the single open-web search (social media, forums, blogs). */
export const OPEN_WEB_EXCLUDE = [
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "youtube.com",
  "reddit.com",
  "pinterest.com",
  "quora.com",
  "medium.com",
];

/** Find the trusted source a URL belongs to (matches subdomains too). */
export function sourceForUrl(url: string): Source | undefined {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
  // Prefer the longest (most specific) matching domain.
  return [...SOURCES]
    .sort((a, b) => b.domain.length - a.domain.length)
    .find((s) => host === s.domain || host.endsWith("." + s.domain));
}
