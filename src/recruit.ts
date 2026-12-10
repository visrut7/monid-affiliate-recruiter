// The recipe: search -> collect creators -> enrich the promising ones -> score -> draft.
import { buildInput, type EndpointKey, type Resolved } from "./endpoints.ts";
import type { Monid } from "./monid.ts";
import { profile, redditPosts, tiktokVideos, youtubeVideos, type RedditPost, type Video } from "./normalize.ts";
import { ORG_CHANNEL, scoreCandidate, type Candidate, type Scored } from "./score.ts";

export type RecruitOptions = {
  topics: string[];
  platforms: ("youtube" | "tiktok")[];
  enrich: number;        // creators to look at closely
  maxCalls: number;      // hard cap on billable runs (free tier: 50/hour, 200/day)
  redditQueries: string[];
  log: (s: string) => void;
};

export type RecruitResult = {
  ranked: Scored[];
  reddit: RedditPost[];
  calls: number;      // Monid runs this recipe needed
  liveCalls: number;  // of those, sent live (the rest came from saved responses)
  errors: string[];
};

export async function recruit(monid: Monid, eps: Resolved, o: RecruitOptions): Promise<RecruitResult> {
  const errors: string[] = [];
  const startCalls = monid.callCount;
  const startRequested = monid.requestedCount;
  const budgetLeft = () => o.maxCalls - (monid.callCount - startCalls);

  async function call(key: EndpointKey, intent: Record<string, unknown>): Promise<unknown | undefined> {
    const ep = eps[key];
    if (!ep) return undefined;
    if (budgetLeft() <= 0) {
      errors.push(`skipped ${key}: call budget (${o.maxCalls}) used up`);
      return undefined;
    }
    const input = buildInput(ep, intent);
    try {
      return await monid.run(ep.provider, ep.endpoint, input);
    } catch (e: any) {
      errors.push(`${ep.endpoint} ${JSON.stringify(input)}: ${e.message}`);
      o.log(`  ! ${ep.endpoint}: ${e.message}`);
      return undefined;
    }
  }

  // 1. Search each topic on each platform and group videos by creator.
  const pool = new Map<string, Candidate>();
  const add = (v: Video, topic: string) => {
    const key = v.platform + ":" + v.creatorId;
    const c = pool.get(key) ?? { platform: v.platform, id: v.creatorId, name: v.creatorName, url: v.creatorUrl, followers: v.creatorFollowers, videos: [], foundVia: new Set<string>() };
    if (!c.videos.some((x) => x.id && x.id === v.id)) c.videos.push(v);
    c.followers ??= v.creatorFollowers;
    c.url ??= v.creatorUrl;
    c.foundVia.add(topic);
    pool.set(key, c);
  };

  for (const topic of o.topics) {
    if (o.platforms.includes("youtube")) {
      o.log(`YouTube search: "${topic}"`);
      const out = await call("youtubeSearch", { query: topic, limit: 20, time: "month" });
      youtubeVideos(out).forEach((v) => add(v, topic));
    }
    if (o.platforms.includes("tiktok")) {
      o.log(`TikTok search: "${topic}"`);
      const out = await call("tiktokSearch", { query: topic, limit: 20, time: "month" });
      tiktokVideos(out).forEach((v) => add(v, topic));
    }
  }
  o.log(`Found ${pool.size} creators across ${o.topics.length} topics.`);

  // 2. Pre-rank on what search already told us, then enrich the best few.
  // Skip company/education channels, and split the vetting budget across platforms.
  const prelim = [...pool.values()].filter((c) => !ORG_CHANNEL.test(c.name)).sort((a, b) => quick(b) - quick(a));
  const per = Math.ceil(o.enrich / o.platforms.length);
  const picked = o.platforms.flatMap((p) => prelim.filter((c) => c.platform === p).slice(0, per));
  const toEnrich = [...picked, ...prelim.filter((c) => !picked.includes(c))].slice(0, o.enrich);
  for (const c of toEnrich) {
    if (budgetLeft() <= 1) break;
    o.log(`Vetting ${c.platform} creator: ${c.name}`);
    if (c.platform === "youtube") {
      const ref = c.url ?? c.id;
      const ch = await call("youtubeChannel", { channel: ref });
      if (ch) c.profile = profile(ch);
      const vids = youtubeVideos(await call("youtubeChannelVideos", { channel: ref, limit: 15 }));
      for (const v of vids) if (!c.videos.some((x) => x.id && x.id === v.id)) c.videos.push(v);
    } else {
      const pr = await call("tiktokProfile", { handle: c.id });
      if (pr) {
        c.profile = profile(pr);
        // profile responses often include recent videos too
        for (const v of tiktokVideos(pr)) if (!c.videos.some((x) => x.id && x.id === v.id)) c.videos.push(v);
      }
    }
    c.followers = c.profile?.followers ?? c.followers;
  }

  // 3. Where people are asking for tools like Monid (context for the pitch).
  const reddit: RedditPost[] = [];
  for (const q of o.redditQueries) {
    o.log(`Reddit search: "${q}"`);
    reddit.push(...redditPosts(await call("redditSearch", { query: q, limit: 10, time: "year" })));
  }

  const ranked = toEnrich.map(scoreCandidate).sort((a, b) => b.score - a.score);
  return { ranked, reddit: reddit.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)), calls: monid.requestedCount - startRequested, liveCalls: monid.callCount - startCalls, errors };
}

/**
 * Cheap pre-rank from search results alone. Views are capped at 100k so a
 * mid-size creator with a hit ranks level with a giant; showing up for several
 * topics counts most.
 */
function quick(c: Candidate): number {
  const best = Math.max(0, ...c.videos.map((v) => v.views ?? 0));
  const recent = c.videos.some((v) => (v.publishedDaysAgo ?? 999) <= 45) ? 1 : 0;
  return Math.min(5, Math.log10(best + 10)) + c.foundVia.size * 2 + recent;
}
