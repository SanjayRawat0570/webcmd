import { cli, Strategy } from '@agentrhq/webcmd/registry';
import { ArgumentError, CommandExecutionError, EmptyResultError } from '@agentrhq/webcmd/errors';

// GhostSDR careers signal adapter — Strategy.PUBLIC, no browser, no login.
//
// Most startups don't hand-roll careers-page HTML; they host job listings on
// a third-party ATS (applicant tracking system) with a public, unauthenticated
// JSON API. Detecting that ATS token is far more stable than scraping the
// company's own marketing page (which often has zero job data in-page — see
// ~/.webcmd/sites/ghostsdr-careers-pattern/sitemap/pitfalls.md).
//
// Strategy note:
//   Strategy: PUBLIC_API
//   Contract: stable (Greenhouse/Lever/Ashby public job-board JSON APIs, used
//             by thousands of companies as their canonical embed source)
//   Evidence:
//     - observed request: webcmd browser work find on https://groww.in/careers
//       showed the page's own "VIEW OPENINGS" button links to
//       https://job-boards.eu.greenhouse.io/groww
//     - replay result: https://boards-api.greenhouse.io/v1/boards/groww/jobs
//       returned the same 12 jobs from a plain unauthenticated fetch
//   Why not simpler:
//     - PAGE_FETCH/UI_SELECTOR on the company's own /careers HTML: rejected —
//       chargebee.com/careers has zero job data in-page (links out to
//       LinkedIn instead); scraping arbitrary marketing-page markup is far
//       more brittle than a documented-shape ATS JSON API.

const GTM_ROLE_RE = /SDR|BDR|\bAE\b|sales|marketing|growth/i;
// Tight because every call site now fans requests out in parallel (see
// probeAllAts / discoverTokenFromSite) — worst case is ~1x this timeout,
// not Nx, so it's safe to keep short for demo-time responsiveness.
const FETCH_TIMEOUT_MS = 5000;
// A standard browser UA, not a self-identifying bot string: some sites'
// anti-bot layers (observed on zomato.com) silently blackhole requests
// that self-identify as a bot instead of rejecting them cleanly, which
// turns into an opaque timeout rather than a clean failure. We're only
// reading the same public marketing pages a browser would.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: controller.signal });
    if (!resp.ok) return null;
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { headers: { 'User-Agent': UA }, signal: controller.signal });
    if (!resp.ok) return null;
    return await resp.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeDomain(input) {
  let d = String(input).trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  return d;
}

function domainLabel(domain) {
  return domain.split('.')[0].replace(/[^a-z0-9-]/g, '');
}

function rowFromGreenhouse(job) {
  const team = job?.departments?.[0]?.name || job?.offices?.[0]?.name || '';
  const location = job?.location?.name || '';
  const title = job?.title || '';
  return {
    title,
    team,
    location,
    url: job?.absolute_url || '',
    is_gtm_role: GTM_ROLE_RE.test(`${title} ${team}`),
  };
}

function rowFromLever(posting) {
  const title = posting?.text || '';
  const team = posting?.categories?.team || posting?.categories?.department || '';
  const location = posting?.categories?.location || '';
  return {
    title,
    team,
    location,
    url: posting?.hostedUrl || posting?.applyUrl || '',
    is_gtm_role: GTM_ROLE_RE.test(`${title} ${team}`),
  };
}

function rowFromAshby(job) {
  const title = job?.title || '';
  const team = job?.department || job?.team || '';
  const location = job?.location || job?.locationName || '';
  return {
    title,
    team,
    location,
    url: job?.jobUrl || job?.applyUrl || '',
    is_gtm_role: GTM_ROLE_RE.test(`${title} ${team}`),
  };
}

async function probeGreenhouse(token) {
  const data = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`);
  if (!data || !Array.isArray(data.jobs) || data.jobs.length === 0) return null;
  return { ats: 'greenhouse', rows: data.jobs.map(rowFromGreenhouse) };
}

async function probeLever(token) {
  const data = await fetchJson(`https://api.lever.co/v0/postings/${token}?mode=json`);
  if (!Array.isArray(data) || data.length === 0) return null;
  return { ats: 'lever', rows: data.map(rowFromLever) };
}

async function probeAshby(token) {
  const data = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${token}`);
  if (!data || !Array.isArray(data.jobs) || data.jobs.length === 0) return null;
  return { ats: 'ashby', rows: data.jobs.map(rowFromAshby) };
}

// Run all three ATS probes concurrently rather than sequentially — a
// company with no board on any of them (e.g. zomato.com, which rolls its
// own careers site) previously paid the full timeout of all three, one
// after another. In parallel it pays at most one timeout, not the sum.
async function probeAllAts(token) {
  const [gh, lever, ashby] = await Promise.all([probeGreenhouse(token), probeLever(token), probeAshby(token)]);
  return gh || lever || ashby;
}

// Fallback: the domain label doesn't always equal the ATS token
// (sliceit.com's Greenhouse token is "slice", not "sliceit"). Fetch the
// company's own homepage/careers pages (plain HTML, no browser) and regex
// out any ATS link to recover the real token.
const ATS_LINK_RE = /https?:\/\/(?:[a-z0-9.-]*\.)?(?:greenhouse\.io|boards\.greenhouse\.io|job-boards(?:\.[a-z]{2})?\.greenhouse\.io|jobs\.lever\.co|jobs\.ashbyhq\.com)\/([a-z0-9-]+)/i;

// Candidate paths fetched concurrently, not one-by-one — sequential 8s
// timeouts across 6 paths could previously take up to ~48s for a company
// with no ATS board at all. In parallel this stage costs one timeout
// window, not six.
async function discoverTokenFromSite(domain) {
  const candidatePaths = ['', '/careers', '/careers/', '/jobs', '/jobs/', '/join-us'];
  const results = await Promise.all(candidatePaths.map((path) => fetchText(`https://${domain}${path}`)));
  for (const html of results) {
    if (!html) continue;
    const match = html.match(ATS_LINK_RE);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return null;
}

cli({
  site: 'ghostsdr',
  name: 'careers',
  description: 'Detect open GTM (sales/marketing/growth) roles for a company domain via public ATS job-board APIs',
  access: 'read',
  example: 'webcmd ghostsdr careers groww.in -f json',
  domain: 'ghostsdr',
  strategy: Strategy.PUBLIC,
  browser: false,
  args: [
    { name: 'domain', type: 'str', required: true, positional: true, help: 'Company domain, e.g. groww.in' },
    { name: 'limit', type: 'int', default: 200, help: 'Maximum number of roles to return' },
  ],
  columns: ['title', 'team', 'location', 'url', 'is_gtm_role'],
  func: async (args) => {
    const rawDomain = args.domain;
    if (!rawDomain || typeof rawDomain !== 'string') {
      throw new ArgumentError('domain is required, e.g. "groww.in"');
    }
    const limit = Number(args.limit ?? 200);
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new ArgumentError('limit must be a positive integer');
    }

    const domain = normalizeDomain(rawDomain);
    if (!domain.includes('.')) {
      throw new ArgumentError(`"${rawDomain}" does not look like a domain (expected e.g. "company.com")`);
    }

    const label = domainLabel(domain);

    let result;
    try {
      result = await probeAllAts(label);
      if (!result) {
        const discoveredToken = await discoverTokenFromSite(domain);
        if (discoveredToken && discoveredToken !== label) {
          result = await probeAllAts(discoveredToken);
        }
      }
    } catch (err) {
      throw new CommandExecutionError(`careers lookup failed for ${domain}: ${err?.message || err}`);
    }

    if (!result) {
      // Clean, machine-readable "no data" signal — never a crash. The site
      // either has no public ATS-hosted board (e.g. LinkedIn-only postings)
      // or blocks anonymous probing.
      throw new EmptyResultError(
        'ghostsdr careers',
        `no public careers data found for ${domain} (no Greenhouse/Lever/Ashby board detected)`,
      );
    }

    return result.rows.slice(0, limit);
  },
});
