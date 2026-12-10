// Scores a creator as a likely Monid affiliate. Five signals, 100 points:
//   fit 35        – their recent content is about agents / automation / scraping / APIs
//   engagement 20 – typical views relative to audience size
//   reach 15      – audience size, capped so mid-size creators (who reply) aren't buried
//   activity 15   – posted recently and regularly
//   promoter 15   – already promotes dev tools or runs affiliate links
import type { Profile, Video } from "./normalize.ts";

export const NICHE: Record<string, RegExp> = {
  "Claude Code / AI coding": /claude\s*code|cursor|codex|vibe\s*cod|windsurf|ai\s*coding|copilot/i,
  "AI agents & MCP": /\bagents?\b|agentic|\bmcp\b|model context protocol|openclaw|langchain|crewai/i,
  "Automation (n8n / Make / Zapier)": /n8n|make\.com|zapier|automat|workflow/i,
  "Scraping & data": /scrap|crawl|apify|firecrawl|bright\s*data|browserbase|data\s*extract|leads?\b|lead\s*gen/i,
  "APIs & dev tools": /\bapi\b|sdk|developer|devtool|backend|saas/i,
};

// tools Monid resells or replaces; n8n/Zapier are niches (and search terms), not evidence
const COMPETITOR_OR_ADJACENT = /apify|firecrawl|bright\s*data|browserbase|browser\s*use|exa\.ai|tavily|serpapi|serper|rapidapi|apollo\.io|clay\.com|phantombuster|scrapingbee|zenrows|oxylabs|smartproxy|decodo|hunter\.io|perplexity api/i;
const AFFILIATE_SIGNAL = /affiliate|sponsored by|this video is sponsored|thanks to .{1,40} for sponsoring|referral|discount code|use code|promo code|\?ref=|\?via=|[?&]fpr=|[?&]aff(iliate)?(_id)?=|geni\.us|amzn\.to/i;

/** Company and education channels: big, but they don't join affiliate programs. */
export const ORG_CHANNEL = /\b(google|ibm|microsoft|amazon|aws|oracle|nvidia|meta|openai|anthropic|cloudflare|freecodecamp|kodekloud|edureka|simplilearn|intellipaat|great learning|udemy|coursera|harvard|stanford|mit)\b|\b(official|academy|university)\b/i;

export type Candidate = {
  platform: "youtube" | "tiktok";
  id: string;
  name: string;
  url?: string;
  followers?: number;
  videos: Video[];
  profile?: Profile;
  foundVia: Set<string>;
};

export type Scored = Candidate & {
  score: number;
  breakdown: { fit: number; engagement: number; reach: number; activity: number; promoter: number };
  niches: string[];
  medianViews?: number;
  topVideo?: Video;
  reasons: string[];
  flags: string[];
};

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export function scoreCandidate(c: Candidate): Scored {
  const vids = c.videos;
  const text = vids.map((v) => v.title).join("\n") + "\n" + (c.profile?.description ?? "");
  // descriptions carry the sponsor codes and affiliate links; used for the promoter signal only
  const fullText = text + "\n" + vids.map((v) => v.text ?? "").join("\n");
  const reasons: string[] = [];
  const flags: string[] = [];

  // fit: share of their videos that hit a niche, plus breadth across niches
  const niches = Object.entries(NICHE).filter(([, re]) => re.test(text)).map(([n]) => n);
  const onTopic = vids.filter((v) => Object.values(NICHE).some((re) => re.test(v.title))).length;
  const share = vids.length ? onTopic / vids.length : 0;
  // with only a couple of videos seen, the share is noisy: shrink it toward 50%
  const shrunk = (onTopic + 1) / (vids.length + 2);
  const fit = Math.round(Math.min(35, shrunk * 25 + Math.min(niches.length, 3) * (10 / 3)));
  if (niches.length) reasons.push(`Covers ${niches.slice(0, 3).join(", ")} (${onTopic}/${vids.length} videos on-topic)`);

  // engagement: median views vs followers
  const followers = c.followers ?? c.profile?.followers;
  const views = vids.map((v) => v.views).filter((n): n is number => typeof n === "number");
  const med = median(views);
  let engagement = 0;
  if (med !== undefined && followers) {
    const ratio = med / followers;
    engagement = Math.round(Math.min(20, ratio * (c.platform === "tiktok" ? 20 : 50)));
    if (ratio >= 0.3) reasons.push(`Strong engagement: median ${fmt(med)} views on ${fmt(followers)} followers`);
  } else if (med !== undefined) {
    engagement = Math.round(Math.min(20, Math.log10(med + 1) * 4));
  }

  // reach: log scale, full marks from ~100k; very large creators get flagged, not boosted
  let reach = 0;
  if (followers) {
    // sweet spot 10k-300k: big enough to matter, small enough to reply to a rev-share offer
    reach = followers < 10_000 ? Math.round(Math.max(0, (Math.log10(followers) - 2.5) * 10))
      : followers <= 300_000 ? 15
      : followers <= 1_000_000 ? 10 : 4;
    if (followers > 1_000_000) flags.push("1M+ audience: will likely want a paid sponsorship before rev share");
    if (followers < 1_000) flags.push("Under 1k followers: small, but cheap to win and often very engaged");
  }

  // activity: recent and regular uploads
  const ages = vids.map((v) => v.publishedDaysAgo).filter((n): n is number => typeof n === "number");
  const last30 = ages.filter((d) => d <= 30).length;
  const newest = ages.length ? Math.min(...ages) : undefined;
  const activity = newest === undefined ? 5 : Math.round(Math.min(15, (newest <= 14 ? 7 : newest <= 45 ? 3 : 0) + last30 * 2));
  if (last30 >= 3) reasons.push(`Active: ${last30} uploads in the last 30 days`);
  if (newest !== undefined && newest > 90) flags.push(`Quiet: newest video ${Math.round(newest)} days old`);

  // promoter: already sells dev tools / uses affiliate links
  let promoter = 0;
  const comp = fullText.match(new RegExp(COMPETITOR_OR_ADJACENT, "gi"));
  if (comp) {
    promoter += 9;
    reasons.push(`Already covers tools Monid replaces or sits next to: ${[...new Set(comp.map((s) => s.toLowerCase()))].slice(0, 4).join(", ")}`);
  }
  if (AFFILIATE_SIGNAL.test(fullText) || c.profile?.links.some((l) => AFFILIATE_SIGNAL.test(l))) {
    promoter += 6;
    reasons.push("Runs sponsor or affiliate links already");
  }
  promoter = Math.min(15, promoter);

  const topVideo = [...vids]
    .filter((v) => Object.values(NICHE).some((re) => re.test(v.title)))
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0] ?? vids[0];

  const isOrg = ORG_CHANNEL.test(c.profile?.name ?? c.name);
  if (isOrg) flags.push("Company or education channel: unlikely to join an affiliate program");
  const breakdown = { fit, engagement, reach, activity, promoter };
  return {
    ...c,
    followers,
    score: isOrg ? Math.round((fit + engagement + reach + activity + promoter) / 3) : fit + engagement + reach + activity + promoter,
    breakdown,
    niches,
    medianViews: med,
    topVideo,
    reasons,
    flags,
  };
}

export function fmt(n?: number): string {
  if (n === undefined) return "?";
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + "K";
  return String(Math.round(n));
}
