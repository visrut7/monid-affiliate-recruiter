// Finds Monid's free social endpoints at runtime (discover -> inspect) instead of
// hardcoding a provider, then maps our intent ("query", "channel", ...) onto
// whatever parameter names each endpoint's schema actually uses.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Inspected, JsonSchema, Monid } from "./monid.ts";

export const FREE_PATHS = {
  youtubeSearch: { path: "/free/youtube/search", hint: "free youtube search videos" },
  youtubeChannel: { path: "/free/youtube/channel", hint: "free youtube channel profile" },
  youtubeChannelVideos: { path: "/free/youtube/channel-videos", hint: "free youtube channel videos list" },
  youtubeTranscript: { path: "/free/youtube/transcript", hint: "free youtube video transcript" },
  tiktokSearch: { path: "/free/tiktok/search", hint: "free tiktok search videos" },
  tiktokProfile: { path: "/free/tiktok/profile", hint: "free tiktok user profile" },
  redditSearch: { path: "/free/reddit/search", hint: "free reddit search posts" },
} as const;

export type EndpointKey = keyof typeof FREE_PATHS;
export type Resolved = Record<EndpointKey, Inspected | undefined>;

/** Our intent -> parameter names endpoints commonly use for it. */
const ALIASES: Record<string, string[]> = {
  query: ["query", "q", "keyword", "keywords", "search", "searchQuery", "search_query", "term", "searchTerms"],
  channel: ["channel", "channelId", "channel_id", "channelUrl", "channel_url", "handle", "id", "url", "username"],
  handle: ["username", "handle", "uniqueId", "unique_id", "user", "secUid", "url", "id"],
  videoId: ["videoId", "video_id", "id", "v", "url", "videoUrl", "video_url"],
  limit: ["limit", "maxResults", "max_results", "count", "maxItems", "num", "n"],
  time: ["postedWithin", "posted_within", "time", "timeframe", "t", "period", "publishedWithin", "dateRange", "upload_date"],
  sort: ["sort", "sortBy", "sort_by", "order"],
};

export async function resolveFreeEndpoints(monid: Monid, cacheDir: string, log: (s: string) => void): Promise<Resolved> {
  const file = join(cacheDir, "resolved-endpoints.json");
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch { /* resolve fresh */ }

  const out = {} as Resolved;
  for (const [key, { path, hint }] of Object.entries(FREE_PATHS) as [EndpointKey, (typeof FREE_PATHS)[EndpointKey]][]) {
    const hits = await monid.discover(hint, 40);
    const hit = hits.find((h) => h.endpoint === path) ?? hits.find((h) => String(h.endpoint).endsWith(path));
    if (!hit) {
      log(`  ! ${path}: not found by discover (${hits.slice(0, 3).map((h) => h.provider + h.endpoint).join(", ") || "no results"})`);
      out[key] = undefined;
      continue;
    }
    out[key] = await monid.inspect(hit.provider, hit.endpoint);
    log(`  ✓ ${path} -> provider "${hit.provider}", params: ${paramNames(out[key]!).join(", ") || "(none)"}`);
  }
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify(out, null, 2));
  return out;
}

function allProps(ep: Inspected): Record<string, JsonSchema> {
  const i = ep.input ?? {};
  return { ...i.pathParams?.properties, ...i.queryParams?.properties, ...i.body?.properties };
}

export function paramNames(ep: Inspected): string[] {
  return Object.keys(allProps(ep));
}

/**
 * Builds an endpoint input from intent. Unknown intents are dropped, values are
 * coerced to the schema's type, and enums are matched loosely ("month" -> "this_month").
 */
export function buildInput(ep: Inspected, intent: Record<string, unknown>): Record<string, unknown> {
  const props = allProps(ep);
  const names = Object.keys(props);
  const input: Record<string, unknown> = {};
  for (const [want, value] of Object.entries(intent)) {
    if (value === undefined) continue;
    const candidates = ALIASES[want] ?? [want];
    const name = candidates.find((c) => names.includes(c)) ??
      candidates.map((c) => names.find((n) => n.toLowerCase() === c.toLowerCase())).find(Boolean);
    if (!name || name in input) continue;
    input[name] = coerce(props[name], value);
    if (input[name] === undefined) delete input[name];
  }
  return input;
}

function coerce(schema: JsonSchema, value: unknown): unknown {
  if (schema.enum?.length) {
    const v = String(value).toLowerCase();
    return schema.enum.find((e) => String(e).toLowerCase() === v) ??
      schema.enum.find((e) => String(e).toLowerCase().includes(v));
  }
  switch (schema.type) {
    case "array": return Array.isArray(value) ? value : [value];
    case "number":
    case "integer": {
      let n = Number(value);
      if (typeof schema.maximum === "number") n = Math.min(n, schema.maximum);
      if (typeof schema.minimum === "number") n = Math.max(n, schema.minimum);
      return n;
    }
    case "string": return String(value);
    default: return value;
  }
}
