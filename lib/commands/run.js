import { webcmdJson, isValidDomain } from '../webcmd-exec.js';
import { hasCache, readCache, writeCache } from '../cache.js';
import { appendLead } from '../pipeline.js';
import { appendRunLog } from '../logs.js';
import { draftDm, pickFreshFact } from '../draft.js';

/**
 * Run one adapter call as a "stage": prefer cache (--cached), fall back to
 * cache on live failure (--demo), and always record duration + source so
 * `ghostsdr stats` can show the before/after story.
 */
async function runStage({ company, stage, webcmdArgs, cached, demo }) {
  const start = Date.now();
  let data = null;
  let source = 'live';
  let error = null;
  let skipped = false;

  if (cached && hasCache(company, stage)) {
    data = readCache(company, stage);
    source = 'cached';
  } else {
    try {
      data = await webcmdJson(webcmdArgs);
      writeCache(company, stage, data);
      source = 'live';
    } catch (err) {
      if (demo && hasCache(company, stage)) {
        data = readCache(company, stage);
        source = 'cached';
      } else {
        error = err.message;
        source = 'failed';
      }
    }
  }

  return { stage, data, source, error, skipped, duration_ms: Date.now() - start };
}

/** Optional enrichment: never fatal, never blocks the pipeline. Skips
 * silently (marked source: "skipped") if the adapter needs a login we
 * don't have (LinkedIn, Reddit) or the network call fails. */
async function runOptionalStage({ company, stage, webcmdArgs, cached, demo }) {
  try {
    return await runStage({ company, stage, webcmdArgs, cached, demo });
  } catch {
    return { stage, data: null, source: 'skipped', error: null, skipped: true, duration_ms: 0 };
  }
}

function buildDossierSummary({ domain, about, careersRows }) {
  const row = about.data?.[0];
  const name = row?.name || domain;
  const tagline = row?.tagline || row?.description || '';
  const gtmCount = careersRows.filter((j) => j.is_gtm_role).length;
  const hiringLine = gtmCount > 0 ? `${gtmCount} GTM role(s) open.` : 'No GTM roles detected.';
  const postLine = row?.latest_post_title ? ` Latest post: "${row.latest_post_title}".` : '';
  return `${name} — ${tagline}`.slice(0, 220) + ` ${hiringLine}${postLine}`;
}

export async function runCommand({ company, cached, demo }) {
  if (!company) {
    throw new Error('--company <domain> is required, e.g. --company groww.in');
  }
  if (!isValidDomain(company)) {
    throw new Error(`"${company}" does not look like a valid domain, e.g. "groww.in"`);
  }

  const runStartedAt = new Date().toISOString();
  console.log(`\n👻 GhostSDR — running pipeline for ${company}${cached ? ' [--cached]' : ''}${demo ? ' [--demo]' : ''}\n`);

  // 1. SIGNAL
  process.stdout.write('🔎 SIGNAL   checking careers page for GTM hiring... ');
  const careers = await runStage({
    company,
    stage: 'careers',
    webcmdArgs: ['ghostsdr', 'careers', company],
    cached,
    demo,
  });
  const careersRows = Array.isArray(careers.data) ? careers.data : [];
  const gtmCount = careersRows.filter((j) => j.is_gtm_role).length;
  console.log(careers.error
    ? `✗ ${careers.error} (${careers.duration_ms}ms)`
    : `✓ ${careersRows.length} roles, ${gtmCount} GTM (${careers.source}, ${careers.duration_ms}ms)`);

  // 2. RESEARCH (about + optional free enrichment)
  process.stdout.write('📚 RESEARCH building mini dossier... ');
  const about = await runStage({
    company,
    stage: 'about',
    webcmdArgs: ['ghostsdr', 'about', company],
    cached,
    demo,
  });
  // Fall back to a prettified domain label ("swiggy.com" -> "Swiggy")
  // rather than the raw domain string, for sites whose about-page lookup
  // fails entirely (e.g. blocked by an anti-bot WAF challenge — observed
  // on swiggy.com, which returns an empty 202 to any non-browser request
  // regardless of User-Agent; not fixable without a real browser, which
  // this adapter deliberately avoids).
  const prettifyDomain = (d) => {
    const label = d.split('.')[0];
    return label.charAt(0).toUpperCase() + label.slice(1);
  };
  const companyName = about.data?.[0]?.name || prettifyDomain(company);
  const enrichment = await runOptionalStage({
    company,
    stage: 'hn',
    webcmdArgs: ['hackernews', 'search', companyName, '--limit', '3'],
    cached,
    demo,
  });
  console.log(about.error
    ? `✗ ${about.error} (${about.duration_ms}ms)`
    : `✓ ${about.data?.[0]?.name || company} (${about.source}, ${about.duration_ms}ms)`
      + ` | hn enrichment: ${enrichment.skipped ? 'skipped' : `${(enrichment.data || []).length} hits`}`);

  // 3. DRAFT (never sends anything — draft only). Cached like the adapter
  // stages so repeat/--cached runs don't re-pay LLM latency every time —
  // that latency is exactly what "record once, execute forever" argues
  // against, so a cached demo re-run should feel instant end to end.
  process.stdout.write('✉️  DRAFT    personalizing outreach... ');
  const draftStart = Date.now();
  let draft;
  let draftSource;
  if (cached && hasCache(company, 'draft')) {
    draft = readCache(company, 'draft');
    draftSource = 'cached';
  } else {
    try {
      draft = await draftDm({
        domain: company,
        companyName,
        careersRows,
        aboutRow: about.data?.[0] || null,
      });
      writeCache(company, 'draft', draft);
      draftSource = draft.source;
    } catch (err) {
      if (demo && hasCache(company, 'draft')) {
        draft = readCache(company, 'draft');
        draftSource = 'cached';
      } else {
        throw err;
      }
    }
  }
  const draftDurationMs = Date.now() - draftStart;
  console.log(`✓ via ${draftSource} (${draftDurationMs}ms)`);

  // 4. FILE — append to pipeline/leads.json
  process.stdout.write('🗂️  FILE     appending to pipeline... ');
  const evidenceUrls = new Set();
  for (const job of careersRows) {
    if (job.is_gtm_role && job.url) evidenceUrls.add(job.url);
  }
  if (about.data?.[0]?.latest_post_url) evidenceUrls.add(about.data[0].latest_post_url);
  for (const hit of enrichment.data || []) {
    if (hit.url) evidenceUrls.add(hit.url);
  }
  evidenceUrls.add(draft.evidenceUrl);

  const lead = {
    company: companyName,
    domain: company,
    signal: gtmCount > 0 ? `hiring ${gtmCount} GTM role(s)` : 'no GTM hiring signal detected',
    has_signal: gtmCount > 0,
    evidence_urls: [...evidenceUrls].filter(Boolean),
    dossier_summary: buildDossierSummary({ domain: company, about, careersRows }),
    draft_dm: draft.dm,
    draft_source: draftSource,
    status: 'drafted',
    timestamp: runStartedAt,
    stages: {
      careers: { source: careers.source, duration_ms: careers.duration_ms, error: careers.error },
      about: { source: about.source, duration_ms: about.duration_ms, error: about.error },
      enrichment: { source: enrichment.source, duration_ms: enrichment.duration_ms },
      draft: { source: draftSource, duration_ms: draftDurationMs },
    },
  };

  appendLead(lead);
  console.log('✓ pipeline/leads.json updated\n');

  appendRunLog({
    timestamp: runStartedAt,
    domain: company,
    cached,
    demo,
    stages: lead.stages,
    total_duration_ms: careers.duration_ms + about.duration_ms + enrichment.duration_ms + draftDurationMs,
  });

  console.log(`📇 ${lead.company} — ${lead.signal}`);
  console.log(`💬 "${lead.draft_dm}"`);
  console.log('');

  return lead;
}
