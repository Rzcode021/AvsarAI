import type { Category } from "@/config/sources";
import type { OpportunityType } from "@/lib/types";
import { IconAward, IconBranch, IconBriefcase, IconBuilding, IconCap, IconCode, IconTrophy } from "./icons";

type Style = {
  /** Soft tinted background for card headers and icon circles. */
  soft: string;
  /** Foreground colour for the icon and labels on that background. */
  fg: string;
  Icon: (p: { className?: string }) => React.ReactElement;
};

/** One colour and icon per opportunity type, shared by the category picker, filters and cards. */
export const TYPE_STYLE: Record<OpportunityType, Style> = {
  Internship: { soft: "bg-[#e4edfb] dark:bg-[#1a2540]", fg: "text-[#2457b3] dark:text-[#9dbcf2]", Icon: IconBriefcase },
  Job: { soft: "bg-[#e6ecef] dark:bg-[#1d262b]", fg: "text-[#35505e] dark:text-[#a9c2cf]", Icon: IconBuilding },
  Hackathon: { soft: "bg-[#ede7fb] dark:bg-[#2a2140]", fg: "text-[#5b3cc4] dark:text-[#b7a4f5]", Icon: IconCode },
  Competition: { soft: "bg-[#fff0d6] dark:bg-[#3a2c14]", fg: "text-[#b35f00] dark:text-[#f2b35a]", Icon: IconTrophy },
  Scholarship: { soft: "bg-[#e3f4e8] dark:bg-[#17301f]", fg: "text-[#2e7d4f] dark:text-[#7fd3a2]", Icon: IconCap },
  Fellowship: { soft: "bg-[#fce4ef] dark:bg-[#3a1a2a]", fg: "text-[#b0306e] dark:text-[#f29cc4]", Icon: IconAward },
  "Open Source": { soft: "bg-[#ddf1f0] dark:bg-[#14302e]", fg: "text-[#1f7a74] dark:text-[#7fd1ca]", Icon: IconBranch },
};

export const CATEGORY_TYPE: Record<Category, OpportunityType> = {
  Internships: "Internship",
  Jobs: "Job",
  Hackathons: "Hackathon",
  Competitions: "Competition",
  Scholarships: "Scholarship",
  Fellowships: "Fellowship",
  "Open Source": "Open Source",
};
