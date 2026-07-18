# Pitfalls — careers discovery

## Company careers page has no scrapeable job data
**Observed:** `https://www.chargebee.com/careers/` (2026-07-18). Page is a
pure marketing/brand page. The only "jobs" affordance is a single button
"Explore Opportunities" linking to `https://in.linkedin.com/company/chargebee/jobs/`.
**Signal:** `webcmd browser work extract` returned page content with zero job
titles, locations, or listings — just brand copy and investor logos.
**Fix:** do not treat every `/careers` page as a data source. The adapter
must attempt ATS API probes first (see `workflows/discover-careers.md`) and
fail cleanly (typed error, `signal: "no_public_careers_data"`) rather than
scraping marketing copy or following the LinkedIn link (login-gated, out of
scope for this project's hard rules).

## ATS token is not always the literal domain root
**Observed:** groww.in's own careers page resolves its Greenhouse board at
`job-boards.eu.greenhouse.io/groww` (EU-region subdomain), while the
public/global `boards-api.greenhouse.io` mirror answers the same token
`groww` with identical job data. Region-specific greenhouse hosts
(`job-boards.eu.greenhouse.io`, etc.) are UI-facing; `boards-api.greenhouse.io`
is the stable, region-agnostic public JSON API and should always be probed
regardless of which regional host the company links to.
