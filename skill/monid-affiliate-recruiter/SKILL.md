---
name: monid-affiliate-recruiter
description: >-
  Find, vet and draft outreach to creators for an affiliate or partner program,
  using Monid's free Reddit, TikTok and YouTube endpoints. Use when the user wants
  affiliate or creator prospects for a product ("find YouTubers who'd promote X",
  "build an affiliate shortlist", "who should we recruit as partners"). Drafts
  outreach only; never sends anything.
---

# Affiliate recruiter on Monid

Needs Monid set up (https://monid.ai/SKILL.md): the `monid` CLI or the Monid MCP server.
Monid's free social endpoints allow 50 calls an hour and 200 a day. Plan to stay well inside that.

## 1. Pin down the program

Get from the user, or from the product's affiliate page:
- the product and what it replaces (this decides which creators fit)
- commission terms, so you never invent them
- 3–5 search topics the right audience watches (e.g. "claude code tutorial", "n8n automation", "web scraping api")

## 2. Search (free)

For each topic, run Monid's free search endpoints, last 30 days where supported:
- `/free/youtube/search`
- `/free/tiktok/search`

Find each endpoint with `monid discover "free youtube search"` and read its inputs with `monid inspect` before running it.
Group the videos by creator. Keep creators who show up for more than one topic or whose videos get real views.

## 3. Vet the top 10–15 (free)

- YouTube: `/free/youtube/channel` for subscribers, bio and links, and `/free/youtube/channel-videos` for the last ~15 uploads.
- TikTok: `/free/tiktok/profile`.
- Optional: `/free/youtube/transcript` on their best on-topic video, to quote their opening line in the outreach.

Score each creator out of 100:
| Signal | Points | What to look at |
|---|---|---|
| Fit | 35 | Share of recent videos about the product's space |
| Engagement | 20 | Median views relative to followers |
| Reach | 15 | Followers on a log scale. Flag 1M+ (wants paid sponsorship) |
| Activity | 15 | Uploads in the last 30 days |
| Already a promoter | 15 | Covers competing or adjacent tools, or runs sponsor/affiliate links |

## 4. Context from Reddit (free)

Run `/free/reddit/search` for "<competitor> alternative" style queries. Threads where people ask for tools are good places for the creator's content and good proof for the pitch.

## 5. Output

1. A ranked table: creator, platform, followers, median views, score, one-line reason.
2. Per creator: score breakdown, flags, best on-topic video, business email if it is in the bio.
3. One outreach draft per creator. Reference their actual video, give a video idea built for their audience, state the real commission terms, and offer to build the demo. Under 150 words.

Never send messages, fill contact forms or pay for email lookups without the user's explicit OK.

## Shortcut

This repo ships the same recipe as a script:
```bash
npm run recruit -- --topics "claude code tutorial,n8n automation" --top 10
```
It writes `out/report.md`, `out/outreach.md` and `out/candidates.csv`.
