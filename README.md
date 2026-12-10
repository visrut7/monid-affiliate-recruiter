# Claude for affiliate recruiting, on Monid

An agent recipe that builds an affiliate shortlist for a product. It finds creators on YouTube and TikTok, vets them, scores them and drafts a personal first message to each one.

It runs entirely on [Monid's free social API](https://freeapi.so), so a full run costs **$0**. The demo points it at Monid's own [partner program](https://monid.ai/affiliates).

```
topics ──► YouTube + TikTok search ──► group by creator ──► vet top 14
                (free)                                   channel, videos, bio, links
                                                              │
Reddit "apify alternative" threads ──────────────────────► score /100 ──► report.md
                (free)                                                    outreach.md (drafts)
                                                                          candidates.csv
```

## Run it

Needs Node 23.6+ and has no dependencies.

```bash
cp .env.example .env        # add a free key from app.monid.ai/access/api-keys
npm run recruit -- --topics "claude code tutorial,n8n automation,web scraping api" --top 10
```

Options:

| Flag | Default | |
|---|---|---|
| `--topics` | 4 agent/automation topics | comma-separated searches |
| `--platforms` | `youtube,tiktok` | |
| `--enrich` | `14` | creators to vet closely |
| `--max-calls` | `45` | hard cap. The free tier allows 50 calls an hour and 200 a day |
| `--record` / `--replay` | | `--record` saves every Monid response and reuses saved ones on reruns. `--replay` reruns fully offline, for a demo |
| `--sender`, `--partner-link` | from `.env` | used in the drafts |

## How it scores a creator (100 points)

| Signal | Points | |
|---|---|---|
| Fit | 35 | share of recent videos about AI coding, agents/MCP, automation, scraping or APIs |
| Engagement | 20 | median views relative to followers |
| Reach | 15 | full marks at 10k–300k followers. Bigger audiences score lower and get flagged, since they usually want paid sponsorships |
| Activity | 15 | uploads in the last 30 days |
| Already a promoter | 15 | covers tools Monid resells or replaces (Apify, Firecrawl, Browserbase, SerpApi…), or already runs affiliate links or sponsor reads |

Company and education channels (Google, IBM, freeCodeCamp…) are skipped before vetting, since they don't join affiliate programs.

## Built the way Monid wants agents to work

No provider is hardcoded. The agent **discovers** each `/free/...` endpoint, **inspects** its input schema, and maps its intent (query, channel, limit, time window) onto whatever parameter names the endpoint uses. `discover` and `inspect` cost nothing. Only `run` counts toward the free quota.

## Use it from Claude Code

Copy `skill/monid-affiliate-recruiter` into `~/.claude/skills/`, then ask: *"Find 10 YouTube and TikTok creators who'd promote Monid's affiliate program and draft outreach."*

## Safety

It only writes drafts. Nothing is sent, and no paid email lookups run.

## Files

- `src/monid.ts`: Monid REST client (discover, inspect, run with polling, record/replay)
- `src/endpoints.ts`: resolves the free endpoints at runtime and maps inputs to each schema
- `src/normalize.ts`: reads provider JSON of unknown shape into videos, profiles and posts
- `src/score.ts`, `src/outreach.ts`, `src/report.ts`: scoring, drafts and output
- `test/`: offline unit tests on synthetic fixtures (`npm test`)
