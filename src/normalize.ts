// Turns provider JSON of unknown shape into the few fields we score on.
// Each field is read from a list of likely paths, and counts like "1.2M views"
// or dates like "3 days ago" are parsed into numbers.

export type Video = {
  platform: "youtube" | "tiktok";
  id?: string;
  title: string;
  text?: string;
  url?: string;
  views?: number;
  likes?: number;
  comments?: number;
  publishedDaysAgo?: number;
  creatorName: string;
  creatorId: string;
  creatorUrl?: string;
  creatorFollowers?: number;
};

export type Profile = {
  name?: string;
  followers?: number;
  description?: string;
  links: string[];
  email?: string;
};

export type RedditPost = { title: string; subreddit?: string; author?: string; score?: number; comments?: number; url?: string };

export function get(obj: any, ...paths: string[]): any {
  for (const p of paths) {
    let cur = obj;
    for (const k of p.split(".")) {
      if (cur == null) break;
      cur = cur[k];
    }
    if (cur !== undefined && cur !== null && cur !== "") return cur;
  }
  return undefined;
}

export function parseCount(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const m = v.replace(/,/g, "").match(/([\d.]+)\s*([kmb])?/i);
  if (!m) return undefined;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? "").toLowerCase() as "k"] ?? 1;
  return Math.round(parseFloat(m[1]) * mult);
}

/** Days since a date given as ISO string, unix seconds/ms, or "3 weeks ago". */
export function parseAgeDays(v: unknown, now = Date.now()): number | undefined {
  if (v == null || v === "") return undefined;
  if (typeof v === "number") {
    const ms = v < 1e12 ? v * 1000 : v;
    return Math.max(0, (now - ms) / 864e5);
  }
  const s = String(v).toLowerCase();
  const rel = s.match(/(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago/);
  if (rel) {
    const unit = { second: 1 / 86400, minute: 1 / 1440, hour: 1 / 24, day: 1, week: 7, month: 30, year: 365 }[rel[2] as "day"];
    return Number(rel[1]) * unit;
  }
  if (/^\d{10,13}$/.test(s)) return parseAgeDays(Number(s), now);
  const t = Date.parse(String(v));
  return Number.isNaN(t) ? undefined : Math.max(0, (now - t) / 864e5);
}

/** Finds the largest array of objects anywhere in a response. */
export function findItems(output: unknown, accept: (o: any) => boolean = () => true): any[] {
  let best: any[] = [];
  const seen = new Set<unknown>();
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || seen.has(node) || depth > 6) return;
    seen.add(node);
    if (Array.isArray(node)) {
      const objs = node.filter((x) => x && typeof x === "object" && !Array.isArray(x) && accept(x));
      if (objs.length > best.length) best = objs;
      node.forEach((x) => walk(x, depth + 1));
    } else {
      Object.values(node).forEach((x) => walk(x, depth + 1));
    }
  };
  walk(output, 0);
  return best;
}

const hasTitle = (o: any) => get(o, "title", "title.runs.0.text", "desc", "description", "caption", "text") !== undefined;

export function youtubeVideos(output: unknown): Video[] {
  return findItems(output, hasTitle).map((o): Video | undefined => {
    const id = get(o, "id", "videoId", "video_id", "id.videoId");
    const creatorId = get(o, "author.handle", "channel.id", "channelId", "channel_id", "channel.channelId", "author.id", "authorId", "channel.handle", "channel.link", "channelUrl", "channel_url");
    const creatorName = get(o, "channel.name", "channel.title", "channelName", "channel_name", "channelTitle", "author", "author.name", "uploader", "owner");
    if (!creatorId && !creatorName) return undefined;
    const channelLink = get(o, "channel.link", "channel.url", "channelUrl", "channel_url");
    const handle = get(o, "author.handle", "channel.handle", "channelHandle");
    return {
      platform: "youtube",
      id: typeof id === "string" ? id : undefined,
      title: String(get(o, "title", "title.runs.0.text") ?? ""),
      text: get(o, "text", "description"),
      url: get(o, "link", "url", "videoUrl") ?? (typeof id === "string" ? `https://www.youtube.com/watch?v=${id}` : undefined),
      views: parseCount(get(o, "views", "viewCount", "view_count", "views_count", "statistics.viewCount", "viewCountText")),
      likes: parseCount(get(o, "likes", "likeCount", "like_count")),
      comments: parseCount(get(o, "comments", "commentCount", "comment_count")),
      publishedDaysAgo: parseAgeDays(get(o, "postedAt", "published_date", "publishedAt", "published_at", "publishedTime", "publishedTimeText", "uploadDate", "upload_date", "date")),
      creatorName: String(creatorName ?? creatorId),
      creatorId: String(creatorId ?? creatorName),
      creatorUrl: handle ? `https://www.youtube.com/@${String(handle).replace(/^@/, "")}` : channelLink,
      creatorFollowers: parseCount(get(o, "channel.subscribers", "channel.subscriberCount", "subscribers", "subscriberCount", "channel.subscriber_count")),
    };
  }).filter((v): v is Video => !!v);
}

export function tiktokVideos(output: unknown): Video[] {
  return findItems(output, hasTitle).map((o): Video | undefined => {
    const handle = get(o, "author.handle", "author.uniqueId", "author.unique_id", "author.username", "author_unique_id", "authorMeta.name", "author.handle", "username", "uniqueId");
    if (!handle) return undefined;
    const id = get(o, "id", "aweme_id", "video_id", "videoId");
    return {
      platform: "tiktok",
      id: id ? String(id) : undefined,
      title: String(get(o, "desc", "description", "caption", "title", "text") ?? ""),
      url: get(o, "url", "webVideoUrl", "share_url", "link") ?? (id ? `https://www.tiktok.com/@${handle}/video/${id}` : undefined),
      views: parseCount(get(o, "stats.playCount", "statistics.play_count", "playCount", "play_count", "views", "viewCount")),
      likes: parseCount(get(o, "stats.diggCount", "statistics.digg_count", "diggCount", "likes", "likeCount")),
      comments: parseCount(get(o, "stats.commentCount", "statistics.comment_count", "commentCount", "comments")),
      publishedDaysAgo: parseAgeDays(get(o, "postedAt", "createTime", "create_time", "createTimeISO", "created_at", "publishedAt", "date")),
      creatorName: String(get(o, "author.displayName", "author.nickname", "author.name", "authorMeta.nickName", "nickname") ?? handle),
      creatorId: String(handle),
      creatorUrl: `https://www.tiktok.com/@${handle}`,
      creatorFollowers: parseCount(get(o, "authorStats.followerCount", "author.follower_count", "author.followerCount", "authorMeta.fans", "followers")),
    };
  }).filter((v): v is Video => !!v);
}

export function redditPosts(output: unknown): RedditPost[] {
  return findItems(output, (o) => get(o, "title", "data.title") !== undefined).map((o) => ({
    title: String(get(o, "title", "data.title")),
    subreddit: get(o, "subreddit", "data.subreddit", "subreddit_name_prefixed"),
    author: get(o, "author.handle", "author.name", "data.author", "author"),
    score: parseCount(get(o, "likes", "score", "ups", "upvotes", "data.score")),
    comments: parseCount(get(o, "num_comments", "comments", "numComments", "data.num_comments")),
    url: get(o, "url", "permalink", "link", "data.permalink"),
  }));
}

const URL_RE = /https?:\/\/[^\s"'<>)\]]+/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export function profile(output: unknown): Profile {
  const root: any = get(output, "channel", "user", "userInfo", "data.user", "data", "result") ?? output;
  const description = String(get(root, "bio", "description", "about", "signature", "bio", "user.signature", "snippet.description") ?? "");
  const blob = JSON.stringify(output ?? {});
  return {
    name: get(root, "displayName", "name", "title", "nickname", "user.nickname", "snippet.title"),
    followers: parseCount(get(root, "subscribers", "subscriberCount", "subscriber_count", "statistics.subscriberCount",
      "stats.followerCount", "followerCount", "follower_count", "followers", "user.stats.followerCount")),
    description,
    links: [...new Set(blob.match(URL_RE) ?? [])].filter((u) => !/ytimg|ggpht|googleusercontent|tiktokcdn|muscdn|ibyteimg/.test(u)).slice(0, 15),
    email: description.match(EMAIL_RE)?.[0],
  };
}
