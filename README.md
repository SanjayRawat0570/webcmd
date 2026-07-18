# 👻 GhostSDR

**An AI sales rep with a memory, built on [webcmd](https://github.com/agentrhq/webcmd).**

> Record once, execute forever.

## The amnesia problem

Most "AI browser agent" demos re-learn every website on every single run:
open the page, read the DOM, figure out where the job listings are, extract
them, repeat next time from zero. That's slow, expensive (every run burns
LLM tokens re-interpreting the same page), and flaky (agents guess wrong on
selectors under time pressure).

GhostSDR is built on `webcmd`, which treats "learning a website" as a
one-time compilation step, not something to redo per run. The knowledge
lives in code and structured memory, not in a fresh LLM's short-term
context every time.

## webcmd's 4-layer learning model — one per demo beat

| Layer | What it is | Where it lives in this repo |
| --- | --- | --- |
| **1. Live browser control** | First-ever exploration of a real careers page via `webcmd browser` — the "slow first run" | Recorded exploration of `groww.in/careers` and `chargebee.com/careers`, see `DEMO.md` §1 |
| **2. Sitemap memory** | Reusable site knowledge captured during exploration — pages, discovered API patterns, pitfalls | [`docs/sitemap/`](docs/sitemap/) |
| **3. CLI authoring** | Custom `ghostsdr careers` and `ghostsdr about` adapters, compiled to deterministic commands with structured JSON output | [`adapters/ghostsdr/`](adapters/ghostsdr/) (live copies run from `~/.webcmd/clis/ghostsdr/`) |
| **4. Extend existing CLIs** | `ghostsdr run` composes the compiled adapters (plus `webcmd hackernews search` for free enrichment) into one instant pipeline | [`lib/commands/run.js`](lib/commands/run.js) |

## Architecture

```
                    ┌─────────────────────────────────────────┐
                    │              ghostsdr run                │
                    │         (bin/ghostsdr.js, Node 20)        │
                    └───────────────┬───────────────────────────┘
                                    │ shells out to
              ┌─────────────────────┼─────────────────────────┐
              ▼                     ▼                          ▼
    ┌───────────────────┐ ┌──────────────────┐     ┌─────────────────────┐
    │ webcmd ghostsdr    │ │ webcmd ghostsdr   │     │ webcmd hackernews    │
    │ careers <domain>   │ │ about <domain>    │     │ search <company>     │
    │ Strategy.PUBLIC    │ │ Strategy.PUBLIC   │     │ (free, optional)     │
    │ Greenhouse/Lever/  │ │ OG meta tags +    │     │                      │
    │ Ashby ATS APIs     │ │ RSS/Atom feeds    │     │                      │
    └─────────┬──────────┘ └────────┬──────────┘     └──────────┬───────────┘
              │ cached in ./cache/<company>/*.json               │
              └─────────────────────┬─────────────────────────────┘
                                    ▼
                    ┌─────────────────────────────┐
                    │   DRAFT (lib/draft.js)        │
                    │ 1. Gemini free-tier REST API   │  ← GEMINI_API_KEY (optional)
                    │ 2. webcmd gemini ask (browser)  │  ← best-effort, no key
                    │ 3. deterministic template        │  ← always works, no deps
                    └────────────────┬─────────────┘
                                    ▼
                    ┌─────────────────────────────┐
                    │  FILE → pipeline/leads.json    │
                    │  + logs/runs.jsonl (timing)      │
                    └────────────────┬─────────────┘
                                    ▼
                    ┌─────────────────────────────┐
                    │      dashboard.html            │
                    │  (self-contained, no server,    │
                    │   no CDN, no build step)          │
                    └─────────────────────────────┘
```

## The pipeline: `ghostsdr run --company <domain>`

1. **🔎 SIGNAL** — `webcmd ghostsdr careers <domain>` detects the company's
   ATS token (Greenhouse/Lever/Ashby) and pulls open roles from their public
   JSON API. Hiring SDR/BDR/AE/sales/marketing/growth roles = a buying
   signal (budget + growth).
2. **📚 RESEARCH** — `webcmd ghostsdr about <domain>` builds a mini dossier
   (name, tagline, description, latest blog post) from Open Graph meta tags
   and RSS/Atom feeds, plus optional free enrichment via
   `webcmd hackernews search` if the company is mentioned there.
3. **✉️ DRAFT** — a ≤80-word outreach DM referencing **one** specific, fresh,
   evidence-backed fact (e.g. "hiring 6 GTM roles" with a link to the actual
   job posting). Draft only — nothing is ever sent, no `linkedin safe-send`,
   ever.
4. **🗂️ FILE** — appended to `pipeline/leads.json` with evidence URLs,
   per-stage timing, and per-stage source (`live` | `cached`).

## 100% free stack

- [`webcmd`](https://github.com/agentrhq/webcmd) — Apache-2.0, `npm install -g @agentrhq/webcmd`
- Node.js 20+ built-ins only for the orchestrator (`fetch`, `fs`,
  `child_process`) — **zero runtime dependencies**, see `package.json`
- DM drafting: Gemini free tier (if `GEMINI_API_KEY` is set) → webcmd's
  browser-managed Gemini adapter (best-effort, no key) → deterministic
  template (always available). **The demo never depends on an API key or a
  login being up.**
- Storage: local JSON files only (`pipeline/leads.json`, `cache/`,
  `logs/runs.jsonl`) — no database, no cloud
- `dashboard.html` — one self-contained file, no server, no build step, no
  CDNs, system monospace font stack
- Adapters only target free public data: company career pages, public ATS
  job-board APIs, Open Graph metadata, RSS feeds, Hacker News search.
  LinkedIn/Reddit (both login-gated) are optional best-effort enrichment
  only, silently skipped if unauthenticated — the demo never depends on them.

No API key is ever hardcoded. `.env*` and `cache/`/`logs/` are gitignored;
see `.env.example`.

## Reproduce

```bash
npm install -g @agentrhq/webcmd     # one-time, Node >= 20
webcmd doctor                        # confirm daemon + runtime are up
webcmd skills add -p claude -s user  # link the webcmd skills (optional, for agents)

# The ghostsdr/* adapters run from ~/.webcmd/clis/ghostsdr/ — copy this
# repo's adapters/ghostsdr/*.js there if setting up on a fresh machine:
cp adapters/ghostsdr/*.js ~/.webcmd/clis/ghostsdr/
webcmd validate ghostsdr/careers
webcmd validate ghostsdr/about

cd ghostsdr-project
node bin/ghostsdr.js run --company groww.in
node bin/ghostsdr.js run --company groww.in --cached   # instant re-run
node bin/ghostsdr.js board
node bin/ghostsdr.js stats --json                      # also writes pipeline/stats.json

# open dashboard.html in any browser — no server needed
```

Optional: set `GEMINI_API_KEY` (Gemini free tier) for LLM-drafted DMs instead
of the deterministic template. Copy `.env.example` to `.env` and fill it in,
or export it in your shell — never commit it.

## Project layout

```
ghostsdr-project/
├── bin/ghostsdr.js              CLI entry (run / board / stats)
├── lib/
│   ├── webcmd-exec.js           safe subprocess wrapper around webcmd
│   ├── cache.js  pipeline.js  logs.js
│   ├── draft.js                 3-tier DM drafting
│   └── commands/{run,board,stats}.js
├── adapters/ghostsdr/
│   ├── careers.js               Strategy.PUBLIC — ATS job-board detection
│   └── about.js                 Strategy.PUBLIC — OG meta tags + RSS
├── docs/sitemap/                Layer 2 sitemap knowledge (webcmd-sitemap-author)
├── dashboard.html                self-contained skill-tree dashboard
├── pipeline/leads.json           the actual demo pipeline data
├── cache/  logs/                 (gitignored — regenerate by running)
├── DEMO.md  PITCH.md  README.md
```
