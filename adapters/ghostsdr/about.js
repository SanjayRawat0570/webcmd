import { cli, Strategy } from '@agentrhq/webcmd/registry';
import { ArgumentError, CommandExecutionError } from '@agentrhq/webcmd/errors';

// GhostSDR company-dossier adapter — Strategy.PUBLIC, no browser, no login.
//
// Strategy note:
//   Strategy: PUBLIC_API (well, PUBLIC_HTML — but the "API" here is the
//             standardized Open Graph / meta-description contract every
//             modern site ships for link-preview cards, plus optional
//             RSS/Atom feeds for blog posts)
//   Contract: stable (OG tags are a web standard, not site-specific markup)
//   Evidence:
//     - observed: groww.in homepage <meta property="og:description"> and
//       <meta property="og:site_name"> both present and matched the visible
//       page copy
//     - replay result: blog.postman.com/feed returns a standard WordPress
//       RSS 2.0 feed (200, XML, <item> entries) from a plain unauthenticated
//       fetch
//   Why not simpler:
//     - Scraping each company's bespoke "About us" page markup was rejected:
//       every company's About page has different HTML structure, while OG
//       meta tags are a cross-site standard maintained for SEO/social
//       sharing and therefore far more stable to depend on.

// Tight because discoverLatestPost fans its 8 candidate feed URLs out in
// parallel (see below) — worst case is ~1x this timeout, not 8x. A company
// with no discoverable feed at any candidate previously paid up to 8
// sequential timeouts here.
const FETCH_TIMEOUT_MS = 5000;
// A standard browser UA, not a self-identifying bot string: some sites'
// anti-bot layers (observed on zomato.com) silently blackhole requests
// that self-identify as a bot instead of rejecting them cleanly, which
// turns into an opaque timeout rather than a clean failure. We're only
// reading the same public marketing pages a browser would.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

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

function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getMeta(html, key) {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i'),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeEntities(m[1]);
  }
  return '';
}

function getTitleTag(html) {
  const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m ? decodeEntities(m[1]) : '';
}

function normalizeDomain(input) {
  let d = String(input).trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  return d;
}

// Best-effort: find a "trusted by / our customers" band and pull <img alt="...">
// names out of it. Every marketing site lays this out differently, so this
// is intentionally best-effort — an empty array is a valid, honest result.
function extractCustomers(html) {
  const bandMatch = html.match(
    /(trusted by|our customers|loved by|used by (?:teams|companies)|powering|customers who)[\s\S]{0,4000}/i,
  );
  if (!bandMatch) return [];
  const band = bandMatch[0].slice(0, 4000);
  const alts = [...band.matchAll(/<img[^>]+alt=["']([^"']{2,40})["']/gi)]
    .map((m) => decodeEntities(m[1]))
    .filter((alt) => alt && !/logo|icon|arrow|banner|hero|badge|star|check/i.test(alt));
  return [...new Set(alts)].slice(0, 8);
}

function parseFirstFeedItem(xml) {
  // RSS 2.0
  const item = xml.match(/<item\b[\s\S]*?<\/item>/i)?.[0];
  if (item) {
    const title = item.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1];
    const link = item.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1];
    const date = item.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1];
    if (title || link) {
      return {
        title: decodeEntities(title || ''),
        url: decodeEntities((link || '').trim()),
        date: date ? new Date(date).toISOString().slice(0, 10) : '',
      };
    }
  }
  // Atom
  const entry = xml.match(/<entry\b[\s\S]*?<\/entry>/i)?.[0];
  if (entry) {
    const title = entry.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1];
    const link = entry.match(/<link[^>]+href=["']([^"']*)["']/i)?.[1];
    const date = entry.match(/<(?:published|updated)[^>]*>([\s\S]*?)<\/(?:published|updated)>/i)?.[1];
    if (title || link) {
      return {
        title: decodeEntities(title || ''),
        url: decodeEntities(link || ''),
        date: date ? new Date(date).toISOString().slice(0, 10) : '',
      };
    }
  }
  return null;
}

async function discoverLatestPost(domain) {
  const candidates = [
    `https://${domain}/feed`,
    `https://${domain}/rss`,
    `https://${domain}/rss.xml`,
    `https://${domain}/blog/feed`,
    `https://${domain}/blog/rss.xml`,
    `https://blog.${domain}/feed`,
    `https://blog.${domain}/rss`,
    `https://blog.${domain}/rss.xml`,
  ];
  // Fetch all 8 candidates concurrently instead of one-by-one — a company
  // with no feed at any of them previously paid 8 sequential timeouts.
  const results = await Promise.all(candidates.map((url) => fetchText(url)));
  for (const xml of results) {
    if (!xml || !/<rss|<feed/i.test(xml)) continue;
    const item = parseFirstFeedItem(xml);
    if (item) return item;
  }
  return null;
}

cli({
  site: 'ghostsdr',
  name: 'about',
  description: 'Mini company dossier (name, tagline, description, customers, latest blog post) from public homepage metadata and RSS feeds',
  access: 'read',
  example: 'webcmd ghostsdr about groww.in -f json',
  domain: 'ghostsdr',
  strategy: Strategy.PUBLIC,
  browser: false,
  args: [
    { name: 'domain', type: 'str', required: true, positional: true, help: 'Company domain, e.g. groww.in' },
  ],
  columns: ['name', 'tagline', 'description', 'customers', 'latest_post_title', 'latest_post_date', 'latest_post_url'],
  func: async (args) => {
    const rawDomain = args.domain;
    if (!rawDomain || typeof rawDomain !== 'string') {
      throw new ArgumentError('domain is required, e.g. "groww.in"');
    }
    const domain = normalizeDomain(rawDomain);
    if (!domain.includes('.')) {
      throw new ArgumentError(`"${rawDomain}" does not look like a domain (expected e.g. "company.com")`);
    }

    let html;
    try {
      html = await fetchText(`https://${domain}`);
      if (!html) html = await fetchText(`https://www.${domain}`);
    } catch (err) {
      throw new CommandExecutionError(`about lookup failed for ${domain}: ${err?.message || err}`);
    }
    if (!html) {
      throw new CommandExecutionError(`could not fetch homepage for ${domain} (network error or site blocked anonymous access)`);
    }

    const name = getMeta(html, 'og:site_name') || getTitleTag(html).split(/[-|:–]/)[0].trim() || domain;
    const tagline = getMeta(html, 'og:title') || getTitleTag(html);
    const description = getMeta(html, 'og:description') || getMeta(html, 'description') || '';
    const customers = extractCustomers(html);

    const latestPost = await discoverLatestPost(domain);

    return [
      {
        name,
        tagline,
        description,
        customers,
        latest_post_title: latestPost?.title || '',
        latest_post_date: latestPost?.date || '',
        latest_post_url: latestPost?.url || '',
      },
    ];
  },
});
