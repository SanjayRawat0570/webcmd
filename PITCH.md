# GhostSDR — 90-second pitch script

**Tagline: "Record once, execute forever."**

---

**[0:00–0:10] Hook**

> "Every AI browser agent demo you've seen has amnesia. Show it a careers
> page today, it reads the DOM, figures out the selectors, extracts the
> jobs. Show it the *same* page tomorrow — it does the entire thing again.
> That's slow, that's expensive, and under demo pressure, that's flaky."

**[0:10–0:25] The recorded slow first run**

> "Here's the first time we ever looked at Groww's careers page." *(show
> the recorded `webcmd browser` exploration — open, find, extract)* "A raw
> browser agent. Multiple round trips. This is the run nobody wants to
> watch live."

**[0:25–0:45] The compiled, instant run — live, on a judge's company**

> "But webcmd compiles what we learned into a real CLI command. Name a
> company." *(judge names one)* "Watch." *(run `ghostsdr run --company
> <domain>` live)* "Signal — checking their public job board. Research —
> building a dossier. Draft — personalizing a message off one real fact.
> File — into the pipeline. Ten seconds, and it drafted, never sent — we
> respect platform terms, this is draft-only, always."

**[0:45–0:60] The judge-names-a-company moment lands, then the reveal**

> "Now watch the *second* run." *(run the same or a cached company with
> `--cached`)* "Milliseconds. Not because we cached an API response —
> because we never had to re-learn the site. The knowledge is compiled."

**[0:60–0:80] The stats screen**

> *(show `ghostsdr stats` / dashboard)* "First live run: ten-plus seconds.
> Cached run: single-digit milliseconds. That's a thousand-plus x speedup,
> in this pipeline's own rehearsal numbers — and every rerun after the
> first costs zero additional LLM tokens for data extraction, because
> there's no more DOM to re-interpret."

**[0:80–0:90] Close**

> "Two custom adapters. Composed into one CLI. Sitting on top of nearly 800
> commands webcmd already knows how to run. GhostSDR: record once, execute
> forever."

---

## Backup lines (if time allows / Q&A)

- **On honesty:** "When a company has no public job board — like Chargebee,
  which just links out to LinkedIn — we say so. Clean failure, not a fake
  result."
- **On safety:** "We never call `linkedin safe-send`. We never send a
  message. Every draft sits in `pipeline/leads.json` for a human to review
  and send themselves."
- **On cost:** "Every adapter here is `Strategy.PUBLIC` — no login, no
  cookies, no paid API. The whole stack, including the AI drafting
  fallback chain, runs on free tiers or nothing at all."
