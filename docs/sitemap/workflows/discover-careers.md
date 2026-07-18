---
verified_at: 2026-07-18
source: webcmd browser work open https://groww.in/careers ; https://www.chargebee.com/careers/
---

## workflow:discover-careers

**Goal:** given a bare company domain (e.g. `groww.in`), return open GTM
roles (SDR/BDR/AE/sales/marketing/growth) without logging in anywhere.

**State signature:** none needed — every step is a stateless PUBLIC fetch.

**Best path:** `webcmd ghostsdr careers <domain>` (Strategy.PUBLIC adapter).
Internally:

1. Derive candidate ATS token(s) from the domain: strip `www.`, strip the
   TLD (`.in`, `.com`, `.co`, `.io`, ...), lowercase, strip non-alphanumerics.
   `groww.in` -> `groww`.
2. Probe, in order, stopping at first 200 with a non-empty jobs array:
   - `boards-api.greenhouse.io/v1/boards/<token>/jobs?content=true`
   - `api.lever.co/v0/postings/<token>?mode=json`
   - `api.ashbyhq.com/posting-api/job-board/<token>`
3. Map each job to `{title, team, location, url, is_gtm_role}`.
   `is_gtm_role` = `/SDR|BDR|AE|sales|marketing|growth/i.test(title+team)`.

### action:probe-greenhouse
pre: have a candidate token derived from the domain
do: `fetch https://boards-api.greenhouse.io/v1/boards/<token>/jobs?content=true`
post: HTTP 200 and `jobs` array present (may be empty for a real-but-quiet board)
fail: HTTP 404 (token doesn't exist on Greenhouse) | HTTP 200 with no `jobs` key
recover: try the next ATS in the probe order
evidence: webcmd browser work find --css "a[href*='greenhouse']" on https://groww.in/careers confirmed token "groww" resolves at job-boards.eu.greenhouse.io/groww, and the *public* boards-api.greenhouse.io mirror (region-agnostic) returned the same 12 jobs.

**Fallback path:** if all three ATS probes miss, the adapter throws a typed
`EmptyResultError`-style envelope (`{signal:"no_public_careers_data", domain}`)
rather than attempting brittle HTML scraping of the company's own marketing
page. Confirmed via chargebee.com/careers, which has zero job data in-page —
it only links out to a LinkedIn company jobs URL (see pitfalls.md). Scraping
LinkedIn is out of scope (cookie/login-gated, and the hard rules forbid
depending on LinkedIn for the demo).

**Avoid:** do not regex the company's own `/careers` HTML for job titles.
Marketing careers pages are copy-heavy and change layout often (see
`pitfalls.md`); the ATS JSON APIs are the actual stable contract.

**Stale markers:** last verified 2026-07-18 against groww.in (Greenhouse,
12 jobs), postman.com (Greenhouse, 113 jobs), slice.co (Greenhouse, 62 jobs).
