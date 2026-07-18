---
site: ghostsdr-careers-pattern
verified_at: 2026-07-18
source: live browser exploration (webcmd browser work) of chargebee.com/careers and groww.in/careers
---

# GhostSDR Careers Discovery Pattern

Not a single website — this is durable **cross-site** knowledge for the
`ghostsdr careers <domain>` adapter (Layer 2 of the GhostSDR demo story).
Startups overwhelmingly host job listings on one of three third-party ATS
(applicant tracking system) platforms rather than hand-rolling their own
careers page markup. Detecting the ATS token from the company domain is far
more stable than scraping arbitrary company HTML.

## Top-level routes

- Company's own `/careers` or `/jobs` page -> usually just a marketing page
  with a button/link out to the real ATS board. See
  `pages/company-careers-marketing-page.md`.
- ATS public JSON APIs -> ground truth for job data. See
  `workflows/discover-careers.md`.

## Known ATS public endpoints

| ATS | Public JSON endpoint | Auth |
| --- | --- | --- |
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/<token>/jobs?content=true` | none |
| Lever | `https://api.lever.co/v0/postings/<token>?mode=json` | none |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/<token>` | none |

`<token>` is usually the company's slug/subdomain, not always identical to
the domain's root label — confirm via the company's own careers page link
before trusting a guess (see workflow).
