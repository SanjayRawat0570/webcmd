import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRunLogs } from '../logs.js';

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

// Illustrative-only constants for the "token/cost savings" story: a naive
// browser-driving agent re-reads and re-interprets a site's DOM with an LLM
// on every single run (selectors, page structure, disambiguation). GhostSDR
// front-loads that into a one-time recorded adapter, so every subsequent
// run is a deterministic JSON fetch with zero further LLM involvement for
// data extraction. These numbers are clearly labeled as estimates, not
// metered usage — webcmd itself doesn't bill by token.
const ASSUMED_AGENT_TOKENS_PER_LIVE_EXPLORATION = 18000;
const ASSUMED_USD_PER_1K_TOKENS = 0.003;

function classifyRun(entry) {
  const mainSources = [entry.stages?.careers?.source, entry.stages?.about?.source].filter(Boolean);
  if (mainSources.length === 0) return 'unknown';
  return mainSources.every((s) => s === 'cached') ? 'cached' : 'live';
}

export function computeStats() {
  const runs = readRunLogs();
  const byDomain = new Map();
  for (const entry of runs) {
    const kind = classifyRun(entry);
    const list = byDomain.get(entry.domain) || [];
    list.push({ ...entry, kind });
    byDomain.set(entry.domain, list);
  }

  let totalCachedRuns = 0;
  const companies = [];
  for (const [domain, entries] of byDomain) {
    entries.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const firstLive = entries.find((e) => e.kind === 'live');
    const cachedRuns = entries.filter((e) => e.kind === 'cached');
    const fastestCached = cachedRuns.reduce(
      (best, e) => (!best || e.total_duration_ms < best.total_duration_ms ? e : best),
      null,
    );
    const liveMs = firstLive?.total_duration_ms ?? null;
    const cachedMs = fastestCached?.total_duration_ms ?? null;
    totalCachedRuns += cachedRuns.length;

    companies.push({
      domain,
      first_live_ms: liveMs,
      fastest_cached_ms: cachedMs,
      speedup: liveMs && cachedMs ? Number((liveMs / cachedMs).toFixed(1)) : null,
      cached_run_count: cachedRuns.length,
      est_tokens_saved: cachedRuns.length * ASSUMED_AGENT_TOKENS_PER_LIVE_EXPLORATION,
    });
  }

  const totalTokensSaved = totalCachedRuns * ASSUMED_AGENT_TOKENS_PER_LIVE_EXPLORATION;
  return {
    generated_at: new Date().toISOString(),
    companies,
    total_cached_runs: totalCachedRuns,
    total_runs: runs.length,
    est_total_tokens_saved: totalTokensSaved,
    est_total_usd_saved: Number(((totalTokensSaved / 1000) * ASSUMED_USD_PER_1K_TOKENS).toFixed(2)),
    note: 'Estimate only — illustrates the "record once, execute forever" story; webcmd itself is not token-metered.',
  };
}

export function statsCommand({ json } = {}) {
  const stats = computeStats();

  if (json) {
    const outPath = typeof json === 'string' ? json : path.join(ROOT, 'pipeline', 'stats.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(stats, null, 2), 'utf8');
    console.log(`\n✓ wrote ${outPath}\n`);
  }

  if (stats.companies.length === 0) {
    console.log('\nNo runs logged yet. Run: ghostsdr run --company <domain>\n');
    return;
  }

  console.log('\n📊 GhostSDR stats — first (live) run vs cached run\n');
  const header = ['Company'.padEnd(20), 'First live'.padEnd(14), 'Fastest cached'.padEnd(16), 'Speedup'.padEnd(10), 'Est. tokens saved'];
  console.log(header.join(' | '));
  console.log(header.map((h) => '-'.repeat(h.length)).join('-|-'));

  for (const c of stats.companies) {
    const tokensLabel = c.cached_run_count
      ? `~${c.est_tokens_saved.toLocaleString()} tok (~$${((c.est_tokens_saved / 1000) * ASSUMED_USD_PER_1K_TOKENS).toFixed(2)})`
      : '—';
    console.log([
      c.domain.padEnd(20),
      (c.first_live_ms ? `${c.first_live_ms}ms` : '—').padEnd(14),
      (c.fastest_cached_ms ? `${c.fastest_cached_ms}ms` : '—').padEnd(16),
      (c.speedup ? `${c.speedup}x` : '—').padEnd(10),
      tokensLabel,
    ].join(' | '));
  }

  console.log(`\nTotal cached runs: ${stats.total_cached_runs}`);
  console.log(`Estimated tokens saved vs. a re-exploring browser agent: ~${stats.est_total_tokens_saved.toLocaleString()} (~$${stats.est_total_usd_saved.toFixed(2)})`);
  console.log(`(${stats.note})\n`);
}
