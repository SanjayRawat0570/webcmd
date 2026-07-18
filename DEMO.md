# GhostSDR — Demo Script

Exact on-stage sequence. Total runtime ~3 minutes including narration.

## 0. Before you go on stage

```bash
cd ghostsdr-project
webcmd doctor            # confirm daemon + runtime are green
node bin/ghostsdr.js board   # confirm 3 leads already in the pipeline (pre-seeded)
```

Have `dashboard.html` already open in a browser tab (double-click it, or
`start dashboard.html` / `open dashboard.html`). It auto-loads `registry.json`,
`pipeline/leads.json`, `pipeline/stats.json` via `fetch()` if your browser
allows local file fetches (Firefox does; Chrome/Edge usually don't — in that
case use the "Data:" file pickers at the top, takes 2 clicks, they're already
memorized as a fallback so this is not a live risk).

Pre-populated companies (already run live + cached, in `pipeline/leads.json`
and `./cache/`): **groww.in**, **postman.com**, **phonepe.com**.

## 1. Layer 1 — Live browser control (recorded, don't replay live)

Show the recorded clip / screenshot of the first-ever exploration:

```bash
webcmd browser work open https://groww.in/careers
webcmd browser work find --css "a[href*='greenhouse']" --tab <tab>
```

This is what discovered that Groww's own careers page links out to
`job-boards.eu.greenhouse.io/groww` — the seed for everything that follows.
**Say:** "A normal browser agent would re-do this every single run. We do it
once."

## 2. Layer 2 — Sitemap memory

```bash
cat docs/sitemap/pitfalls.md
```

**Say:** "That exploration got written down — including the dead end
(Chargebee's careers page has zero job data, just a LinkedIn link) — so the
next agent doesn't waste a turn rediscovering it."

## 3. Layer 3 + 4 — Compiled adapters, composed into one CLI

**Ask a judge to name a company** (any real one with a public careers page —
if they name something obscure, have `groww.in` ready as a safe fallback).

```bash
node bin/ghostsdr.js run --company <judge's domain>
```

Narrate while it runs (~10-20s): "SIGNAL is checking their careers page via
our compiled `ghostsdr careers` adapter — no browser, no login, just a
public API call. RESEARCH is building a mini dossier. DRAFT is personalizing
a DM off ONE real fact. FILE is appending it to the pipeline. Nothing is
ever sent — draft only."

## 4. The "after" — instant re-run

```bash
node bin/ghostsdr.js run --company groww.in --cached
```

**Say:** "Same company, second time. Watch the timing." (Expect single-digit
milliseconds per stage vs. 10+ seconds live — a ~2000x speedup in this run's
own rehearsal data.)

## 5. The board + stats screen

```bash
node bin/ghostsdr.js board
node bin/ghostsdr.js stats
```

Then flip to the dashboard tab (or refresh it) to show the same numbers
visually: skill count, first-live vs. fastest-cached, speedup, leads.

## 6. Close

**Say:** "Record once, execute forever." Point at the skills panel: "Two
custom adapters, composed into one CLI, sitting on top of 785 commands
webcmd already knows."

---

## Recovery — one line per failure mode

| Failure | Recovery |
| --- | --- |
| Judge's company has no public ATS job board (SIGNAL fails) | This is expected, not a bug — say so, then run `--company groww.in` instead. The pipeline still completes (RESEARCH/DRAFT/FILE proceed); it's a real, honest "no signal" result, not a crash. |
| Wi-Fi/network dies mid-demo | `node bin/ghostsdr.js run --company groww.in --demo` — `--demo` guarantees a cached fallback for any stage whose live call fails. Already rehearsed: disabling the adapter entirely and re-running with `--demo` still completed successfully using cached data. |
| Gemini web session logged out / API key quota hit | No action needed — `draftDm()` falls through automatically to the deterministic template. The demo has never depended on Gemini being up. |
| `webcmd doctor` shows browser connectivity red | `webcmd daemon restart`, then retry. Adapters used in the live demo (`ghostsdr careers`, `ghostsdr about`, `hackernews search`) are all `Strategy.PUBLIC` — they don't need the browser bridge at all, only `webcmd doctor` itself does a browser check. |
| Dashboard's auto-fetch shows "✗" (browser blocks local file fetch) | Click the 3 small file pickers next to "Data:" and select `registry.json`, `pipeline/leads.json`, `pipeline/stats.json` from the project folder. Takes ~5 seconds, rehearsed. |
| Terminal history got messy | `node bin/ghostsdr.js board` and `stats` are idempotent — safe to re-run anytime, they only read. |
