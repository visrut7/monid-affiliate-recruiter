#!/usr/bin/env node
// npm run recruit -- --topics "claude code,n8n automation" --top 10
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { resolveFreeEndpoints } from "./endpoints.ts";
import { createClient } from "./monid.ts";
import { recruit } from "./recruit.ts";
import { csv, outreachMarkdown, reportMarkdown } from "./report.ts";

const { values: a } = parseArgs({
  options: {
    topics: { type: "string", default: "claude code tutorial,n8n automation,web scraping api,mcp server" },
    platforms: { type: "string", default: "youtube,tiktok" },
    reddit: { type: "string", default: "apify alternative,scraping api recommendation" },
    top: { type: "string", default: "10" },
    enrich: { type: "string", default: "14" },
    "max-calls": { type: "string", default: "45" },
    out: { type: "string", default: "out" },
    cache: { type: "string", default: ".monid-cache" },
    record: { type: "boolean", default: false },
    replay: { type: "boolean", default: false },
    sender: { type: "string", default: process.env.SENDER_NAME ?? "{{your name}}" },
    "partner-link": { type: "string", default: process.env.MONID_PARTNER_LINK ?? "https://monid.ai/?fpr={{your-code}}" },
    "resolve-only": { type: "boolean", default: false },
  },
});

const log = (s: string) => console.error(s);
const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

const monid = createClient({
  apiKey: process.env.MONID_API_KEY,
  cacheDir: resolve(a.cache!),
  mode: a.replay ? "replay" : a.record ? "record" : "live",
});

if (!process.env.MONID_API_KEY && !a.replay) {
  log("MONID_API_KEY is not set. Create a free key at https://app.monid.ai/access/api-keys and put it in .env (see .env.example).");
  process.exit(1);
}

log("Resolving Monid's free social endpoints (discover + inspect are free)...");
const eps = await resolveFreeEndpoints(monid, resolve(a.cache!), log);
if (a["resolve-only"]) process.exit(0);
if (!eps.youtubeSearch && !eps.tiktokSearch) {
  log("No free search endpoints found. Run with --resolve-only and check the output above.");
  process.exit(1);
}

const topics = split(a.topics!);
const result = await recruit(monid, eps, {
  topics,
  platforms: split(a.platforms!) as ("youtube" | "tiktok")[],
  enrich: Number(a.enrich),
  maxCalls: Number(a["max-calls"]),
  redditQueries: split(a.reddit!),
  log,
});

const top = Number(a.top);
const d = { sender: a.sender!, partnerLink: a["partner-link"]! };
const outDir = resolve(a.out!);
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, "report.md"), reportMarkdown(result, topics, top));
await writeFile(join(outDir, "outreach.md"), outreachMarkdown(result.ranked.slice(0, top), d));
await writeFile(join(outDir, "candidates.csv"), csv(result.ranked));
await writeFile(join(outDir, "candidates.json"), JSON.stringify(result.ranked.map((c) => ({ ...c, foundVia: [...c.foundVia] })), null, 2));

const replayed = result.calls - result.liveCalls;
log(`\nDone: ${result.ranked.length} creators vetted with ${result.calls} Monid calls ($0, free tier), ${result.errors.length} errors.`);
if (replayed) log(`(${replayed} of those calls were answered from saved responses, so this run used ${result.liveCalls} of your quota.)`);
log(`Report:   ${join(outDir, "report.md")}`);
log(`Outreach: ${join(outDir, "outreach.md")}`);
for (const [i, c] of result.ranked.slice(0, Math.min(top, 5)).entries()) {
  log(`  ${i + 1}. ${(c.profile?.name ?? c.name).padEnd(32)} ${c.platform.padEnd(8)} ${String(c.score).padStart(3)}/100`);
}
