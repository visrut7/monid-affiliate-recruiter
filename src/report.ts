import { draftMessage, type DraftOptions } from "./outreach.ts";
import type { RecruitResult } from "./recruit.ts";
import { fmt, type Scored } from "./score.ts";

export function reportMarkdown(r: RecruitResult, topics: string[], top: number): string {
  const list = r.ranked.slice(0, top);
  const lines: string[] = [
    "# Monid affiliate shortlist",
    "",
    `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from Monid's free social API.`,
    `Topics: ${topics.map((t) => `"${t}"`).join(", ")}. Creators vetted: ${r.ranked.length}. Monid calls: ${r.calls} (free tier).`,
    "",
    "| # | Creator | Platform | Followers | Median views | Score | Why |",
    "|---|---|---|---|---|---|---|",
    ...list.map((c, i) =>
      `| ${i + 1} | ${c.url ? `[${esc(c.profile?.name ?? c.name)}](${c.url})` : esc(c.name)} | ${c.platform} | ${fmt(c.followers)} | ${fmt(c.medianViews)} | **${c.score}** | ${esc(c.reasons[0] ?? "")} |`),
    "",
    "Score = fit 35 + engagement 20 + reach 15 + activity 15 + already-a-promoter 15.",
    "",
    "## Creator notes",
    "",
  ];
  for (const [i, c] of list.entries()) {
    const b = c.breakdown;
    lines.push(`### ${i + 1}. ${c.profile?.name ?? c.name} (${c.platform}, ${c.score}/100)`);
    lines.push(`fit ${b.fit} · engagement ${b.engagement} · reach ${b.reach} · activity ${b.activity} · promoter ${b.promoter}`);
    lines.push("");
    for (const why of c.reasons) lines.push(`- ${why}`);
    for (const f of c.flags) lines.push(`- ⚠ ${f}`);
    if (c.topVideo) lines.push(`- Best on-topic video: [${esc(short(c.topVideo.title))}](${c.topVideo.url ?? c.url}) (${fmt(c.topVideo.views)} views)`);
    if (c.profile?.email) lines.push(`- Business email in bio: ${c.profile.email}`);
    lines.push(`- Found via: ${[...c.foundVia].join(", ")}`);
    lines.push("");
  }
  if (r.reddit.length) {
    lines.push("## Where buyers are asking (Reddit, past year)", "");
    for (const p of r.reddit.slice(0, 8)) {
      lines.push(`- ▲${fmt(p.score)} r/${String(p.subreddit ?? "?").replace(/^r\//, "")}: ${p.url ? `[${esc(p.title)}](${p.url.startsWith("http") ? p.url : "https://reddit.com" + p.url})` : esc(p.title)}`);
    }
    lines.push("");
  }
  if (r.errors.length) {
    lines.push("## Calls that failed or were skipped", "", ...r.errors.map((e) => `- ${e}`), "");
  }
  lines.push(`Outreach drafts for the top ${list.length}: see outreach.md (drafts only; nothing was sent).`);
  return lines.join("\n");
}

export function outreachMarkdown(list: Scored[], d: DraftOptions): string {
  const out = ["# Outreach drafts", "", "Drafts only. Review, edit and send them yourself.", ""];
  for (const [i, c] of list.entries()) {
    const m = draftMessage(c, d);
    out.push(`## ${i + 1}. ${c.profile?.name ?? c.name} (${c.platform})`, "", `Contact: ${c.profile?.email ?? c.url ?? "(find on profile)"}`, `Subject: ${m.subject}`, "", "```text", m.body, "```", "");
  }
  return out.join("\n");
}

export function csv(list: Scored[]): string {
  const rows = [["rank", "name", "platform", "url", "followers", "median_views", "score", "fit", "engagement", "reach", "activity", "promoter", "niches", "email", "top_video"]];
  list.forEach((c, i) => rows.push([
    String(i + 1), c.profile?.name ?? c.name, c.platform, c.url ?? "", String(c.followers ?? ""), String(c.medianViews ?? ""),
    String(c.score), ...Object.values(c.breakdown).map(String), c.niches.join("; "), c.profile?.email ?? "", c.topVideo?.url ?? "",
  ]));
  return rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(",")).join("\n") + "\n";
}

/** First line of a caption, capped: TikTok "titles" are whole captions. */
export const short = (s: string, n = 90) => {
  const line = s.split("\n")[0].trim();
  return line.length > n ? line.slice(0, n - 1).trimEnd() + "…" : line;
};

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
