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
  "Jobs",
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
  /**
   * When two sources share a domain, URLs whose path + query match this belong to this source.
   * The source on that domain without `match` gets every other URL.
   */
  match?: RegExp;
  /** false = no useful fixed listing page; the source is only reached by search and keyword pages. */
  listing?: boolean;
  /** Builds a listing page for one skill ("python" -> a page of Python openings). */
  keywordUrl?: (slug: string) => string;
}

/** LinkedIn public job search in India, posted in the last 7 days. level 1 = internship, 2 = entry level. */
function linkedInSearch(keywords: string, level: 1 | 2): string {
  return `https://www.linkedin.com/jobs/search?keywords=${encodeURIComponent(keywords)}&location=India&f_E=${level}&f_TPR=r604800`;
}

export const SOURCES: Source[] = [
  // Internships
  { name: "Internshala", url: "https://internshala.com/internships/", domain: "internshala.com", category: "Internships", jsHeavy: false, keywordUrl: (s) => `https://internshala.com/internships/${s}-internship/` },
  { name: "AICTE Internship Portal", url: "https://internship.aicte-india.org/internships", domain: "internship.aicte-india.org", category: "Internships", jsHeavy: false },
  { name: "PM Internship Scheme", url: "https://pminternship.mca.gov.in", domain: "pminternship.mca.gov.in", category: "Internships", jsHeavy: false },
  // LinkedIn's public job search (no login). f_E=1 = internship level, f_TPR=r604800 = posted in the last 7 days.
  { name: "LinkedIn Internships", url: "https://www.linkedin.com/jobs/search?keywords=internship&location=India&f_E=1&f_TPR=r604800", domain: "linkedin.com", match: /[?&]f_E=1(&|$)/, category: "Internships", jsHeavy: false, listing: false, keywordUrl: (s) => linkedInSearch(`${s.replace(/-/g, " ")} intern`, 1) },

  // Jobs (fresher and early-career roles)
  // f_E=2 = entry level.
  { name: "LinkedIn Jobs", url: "https://www.linkedin.com/jobs/search?keywords=fresher&location=India&f_E=2&f_TPR=r604800", domain: "linkedin.com", category: "Jobs", jsHeavy: false, listing: false, keywordUrl: (s) => linkedInSearch(s.replace(/-/g, " "), 2) },
  { name: "Internshala Jobs", url: "https://internshala.com/jobs/", domain: "internshala.com", match: /^\/(jobs?|fresher-jobs)\b/, category: "Jobs", jsHeavy: true },
  { name: "Cutshort", url: "https://cutshort.io/jobs", domain: "cutshort.io", category: "Jobs", jsHeavy: false, listing: false, keywordUrl: (s) => `https://cutshort.io/jobs/${s}-jobs` },
  { name: "Wellfound India", url: "https://wellfound.com/location/india", domain: "wellfound.com", category: "Jobs", jsHeavy: false },
  { name: "Indeed India", url: "https://in.indeed.com/jobs?q=fresher&l=India", domain: "in.indeed.com", category: "Jobs", jsHeavy: true },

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

/**
 * Beyond the trusted sources above, search results are only read from places where a student can
 * really apply: the employer's own careers site (usually on one of these hiring systems), well-known
 * job portals, official hackathon/contest organisers, and government or academic sites.
 * Repost and "fresher jobs" blogs that copy listings from elsewhere are left out on purpose.
 */
export const AUTHENTIC_DOMAINS = [
  // Hiring systems that companies use for their own careers pages
  "greenhouse.io", "lever.co", "ashbyhq.com", "myworkdayjobs.com", "smartrecruiters.com", "workable.com",
  "recruitee.com", "darwinbox.in", "keka.com", "zohorecruit.com", "zohorecruit.in", "freshteam.com",
  "bamboohr.com", "icims.com", "jobvite.com", "teamtailor.com", "breezy.hr", "turbohire.co",
  "successfactors.com", "taleo.net", "amazon.jobs",
  // Established Indian job portals
  "naukri.com", "foundit.in", "shine.com", "instahyre.com", "hirist.tech", "iimjobs.com", "apna.co",
  // Hackathon, contest and open-source organisers
  "devpost.com", "hackerearth.com", "hackerrank.com", "techgig.com", "github.com", "summerofcode.withgoogle.com",
  // Scholarship and education portals
  "vidyalakshmi.co.in",
];

/** Government, academic and research sites (official schemes, university fellowships). */
const OFFICIAL_TLD = /\.(gov\.in|nic\.in|ac\.in|edu\.in|res\.in|gov|edu)$/;

/** True when a URL comes from a trusted source or another site where students can genuinely apply. */
export function isAuthenticUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const source = sourceForUrl(url);
  // LinkedIn counts only for its job pages, not posts or profiles.
  if (source) return source.domain !== "linkedin.com" || u.pathname.startsWith("/jobs");
  if (AUTHENTIC_DOMAINS.some((d) => host === d || host.endsWith("." + d))) return true;
  if (OFFICIAL_TLD.test(host)) return true;
  // A company's own careers site: careers.company.com, jobs.company.com or company.com/careers.
  return /^(careers?|jobs)\./.test(host) || /^\/careers?(\/|$)/i.test(u.pathname);
}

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
  let pathAndQuery: string;
  try {
    const u = new URL(url);
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    pathAndQuery = u.pathname + u.search;
  } catch {
    return undefined;
  }
  const matches = SOURCES.filter((s) => host === s.domain || host.endsWith("." + s.domain));
  // Prefer the longest (most specific) domain, then a source whose `match` fits, then one without `match`.
  const longest = Math.max(0, ...matches.map((s) => s.domain.length));
  const sameDomain = matches.filter((s) => s.domain.length === longest);
  return sameDomain.find((s) => s.match?.test(pathAndQuery)) ?? sameDomain.find((s) => !s.match);
}
