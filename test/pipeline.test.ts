// Offline tests. The fixtures below are SYNTHETIC shapes for unit-testing the
// parsers and scoring; they are not real Monid responses or real creators.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInput } from "../src/endpoints.ts";
import { parseAgeDays, parseCount, profile, tiktokVideos, youtubeVideos } from "../src/normalize.ts";
import { draftMessage } from "../src/outreach.ts";
import { scoreCandidate } from "../src/score.ts";

test("parseCount handles numbers and suffixed strings", () => {
  assert.equal(parseCount(1234), 1234);
  assert.equal(parseCount("1.2M views"), 1_200_000);
  assert.equal(parseCount("45,210"), 45210);
  assert.equal(parseCount("12K subscribers"), 12_000);
  assert.equal(parseCount("n/a"), undefined);
});

test("parseAgeDays handles relative, ISO and unix dates", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  assert.equal(parseAgeDays("3 days ago", now), 3);
  assert.equal(parseAgeDays("2 weeks ago", now), 14);
  assert.equal(Math.round(parseAgeDays("2026-12-01T00:00:00Z", now)!), 9);
  assert.equal(Math.round(parseAgeDays(Date.parse("2026-12-05T00:00:00Z") / 1000, now)!), 5);
});

test("buildInput maps intent onto the endpoint's own parameter names", () => {
  const ep = {
    provider: "x", endpoint: "/free/youtube/search",
    input: { queryParams: { type: "object", properties: {
      q: { type: "string" }, max_results: { type: "integer" }, upload_date: { type: "string", enum: ["today", "this_week", "this_month"] },
    } } },
  };
  assert.deepEqual(buildInput(ep, { query: "claude code", limit: "20", time: "month", unknown: 1 }),
    { q: "claude code", max_results: 20, upload_date: "this_month" });
});

test("youtube + tiktok parsers read nested and flat shapes", () => {
  const yt = youtubeVideos({ data: { video_results: [
    { id: "a1", title: "Claude Code + MCP in 10 min", views: "120K views", published_date: "3 days ago", channel: { name: "Synthetic Dev", link: "https://youtube.com/@synthdev" } },
    { id: "a2", title: "My n8n setup", viewCount: 9000, channelId: "UC123", channelTitle: "Other" },
  ] } });
  assert.equal(yt.length, 2);
  assert.equal(yt[0].creatorName, "Synthetic Dev");
  assert.equal(yt[0].views, 120_000);
  assert.equal(yt[1].creatorId, "UC123");

  const tt = tiktokVideos({ items: [{ id: "9", desc: "scraping hack", author: { uniqueId: "synth.tok", nickname: "Synth" }, stats: { playCount: 50000 }, authorStats: { followerCount: 20000 } }] });
  assert.equal(tt[0].creatorId, "synth.tok");
  assert.equal(tt[0].creatorFollowers, 20000);
});

test("profile pulls followers, links and a bio email", () => {
  const p = profile({ channel: { title: "Synthetic Dev", subscriberCount: "48.3K", description: "Business: hello@synthetic.dev — tools I use: https://apify.com?fpr=abc" } });
  assert.equal(p.followers, 48_300);
  assert.equal(p.email, "hello@synthetic.dev");
  assert.ok(p.links.some((l) => l.includes("apify.com")));
});

test("on-topic active promoter outranks an off-topic creator; draft is specific", () => {
  const mk = (title: string, views: number, days: number) => ({ platform: "youtube" as const, title, views, publishedDaysAgo: days, creatorName: "c", creatorId: "c" });
  const good = scoreCandidate({
    platform: "youtube", id: "g", name: "Good Fit", followers: 40_000, foundVia: new Set(["claude code"]),
    profile: { name: "Good Fit", followers: 40_000, description: "Sponsors & affiliate links below", links: [] },
    videos: [mk("Claude Code agents with MCP", 30_000, 2), mk("Scraping with Apify vs Firecrawl", 22_000, 9), mk("n8n automation for leads", 18_000, 20)],
  });
  const bad = scoreCandidate({
    platform: "youtube", id: "b", name: "Off Topic", followers: 40_000, foundVia: new Set(["x"]),
    videos: [mk("My morning routine", 800, 200), mk("Cooking pasta", 500, 300)],
  });
  assert.ok(good.score > bad.score + 40, `${good.score} vs ${bad.score}`);
  assert.ok(good.breakdown.promoter >= 9);

  const msg = draftMessage(good, { sender: "Tester", partnerLink: "https://monid.ai/?fpr=test" });
  assert.match(msg.body, /Claude Code agents with MCP/);
  assert.match(msg.body, /20% of what every referral spends/);
  assert.ok(msg.body.split(/\s+/).length < 220);
});
