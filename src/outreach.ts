// Drafts a short, specific first message per creator. Drafts only: nothing is sent.
import { fmt, NICHE, type Scored } from "./score.ts";

const ANGLE: Record<string, { hook: string; idea: string }> = {
  "Claude Code / AI coding": {
    hook: "your audience already lives in Claude Code",
    idea: "a video where Claude Code gets 4,400+ tools through one Monid key: scrape a site, enrich a lead, pull TikTok trends, all pay-per-call with no signups",
  },
  "AI agents & MCP": {
    hook: "you show people how to give agents real capabilities",
    idea: "adding Monid's one remote MCP server and letting the agent pick from 4,400+ tools at runtime, instead of wiring one MCP per vendor",
  },
  "Automation (n8n / Make / Zapier)": {
    hook: "your viewers build automations that call a lot of paid APIs",
    idea: "swapping a stack of per-tool subscriptions inside an automation for one Monid key and one pay-per-call balance",
  },
  "Scraping & data": {
    hook: "you cover scraping and data tools",
    idea: "a side-by-side: the same scrape through Monid (pay per call, no monthly plan) vs a subscription scraper, including the free Reddit, TikTok and YouTube endpoints",
  },
  "APIs & dev tools": {
    hook: "you review developer tools",
    idea: "a 'one key for every API' walkthrough: discover, inspect and run any of 4,400+ endpoints from one balance",
  },
};

export type DraftOptions = { sender: string; partnerLink: string };

export function draftMessage(c: Scored, o: DraftOptions): { subject: string; body: string } {
  // pitch the angle their best video is about, not just their first matched niche
  const primary = Object.entries(NICHE).find(([, re]) => c.topVideo && re.test(c.topVideo.title.split("\n")[0].slice(0, 120)))?.[0] ?? c.niches[0] ?? "APIs & dev tools";
  const angle = ANGLE[primary] ?? ANGLE["APIs & dev tools"];
  const display = (c.profile?.name ?? c.name).split(/\s*[|·]\s*/)[0].trim();
  const token = display.split(/\s+/)[0];
  // "AI LABS", "CodeHead", "benkimball.ai" are channels, not first names
  const looksLikePerson = /^[A-Z][a-z]{2,}$/.test(token) && !/\b(ai|labs?|media|tech|dev|code|hq|studio|tv)\b/i.test(display);
  const first = looksLikePerson ? token : `${display} team`;
  const v = c.topVideo;
  const ref = v
    ? `Saw your video "${truncate(v.title.split("\n")[0], 70)}"${v.views ? ` (${fmt(v.views)} views)` : ""}, and ${angle.hook}.`
    : `I've been following your content, and ${angle.hook}.`;

  const body = [
    `Hey ${first},`,
    "",
    ref,
    "",
    "I'm reaching out about Monid (monid.ai), the \"OpenRouter for agent tools\": one key gives an agent 4,400+ APIs and pays per call, so nobody needs another subscription. They just raised $7.7M and their partner program is unusually creator-friendly:",
    "• 20% of what every referral spends, for 6 months, no cap",
    "• Paid monthly from $20, to any country (PayPal or bank)",
    "• Paid search on generic terms is allowed, unlike most programs",
    "",
    `An idea that would fit your channel: ${angle.idea}. Happy to build the working demo/repo for it so you only have to film.`,
    "",
    `Partner link if you want to look first: ${o.partnerLink}`,
    "",
    "Worth a quick chat?",
    o.sender,
  ].join("\n");

  return { subject: `Monid x ${c.profile?.name ?? c.name}: a video idea + 20% rev share`, body };
}

const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
