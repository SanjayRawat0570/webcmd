import { readRunLogs } from '../logs.js';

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

export function statsCommand() {
  const runs = readRunLogs();
  if (runs.length === 0) {
    console.log('\nNo runs logged yet. Run: ghostsdr run --company <domain>\n');
    return;
  }

  const byDomain = new Map();
  for (const entry of runs) {
    const kind = classifyRun(entry);
    const list = byDomain.get(entry.domain) || [];
    list.push({ ...entry, kind });
    byDomain.set(entry.domain, list);
  }

  console.log('\n📊 GhostSDR stats — first (live) run vs cached run\n');

  let totalCachedRuns = 0;
  const header = ['Company'.padEnd(20), 'First live'.padEnd(14), 'Fastest cached'.padEnd(16), 'Speedup'.padEnd(10), 'Est. tokens saved'];
  console.log(header.join(' | '));
  console.log(header.map((h) => '-'.repeat(h.length)).join('-|-'));

  for (const [domain, entries] of byDomain) {
    entries.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const firstLive = entries.find((e) => e.kind === 'live');
    const cachedRuns = entries.filter((e) => e.kind === 'cached');
    const fastestCached = cachedRuns.reduce(
      (best, e) => (!best || e.total_duration_ms < best.total_duration_ms ? e : best),
      null,
    );

    const liveMs = firstLive?.total_duration_ms;
    const cachedMs = fastestCached?.total_duration_ms;
    const speedup = liveMs && cachedMs ? `${(liveMs / cachedMs).toFixed(1)}x` : '—';
    const tokensSaved = cachedRuns.length * ASSUMED_AGENT_TOKENS_PER_LIVE_EXPLORATION;
    totalCachedRuns += cachedRuns.length;

    console.log([
      domain.padEnd(20),
      (liveMs ? `${liveMs}ms` : '—').padEnd(14),
      (cachedMs ? `${cachedMs}ms` : '—').padEnd(16),
      speedup.padEnd(10),
      cachedRuns.length ? `~${tokensSaved.toLocaleString()} tok (~$${((tokensSaved / 1000) * ASSUMED_USD_PER_1K_TOKENS).toFixed(2)})` : '—',
    ].join(' | '));
  }

  const totalTokensSaved = totalCachedRuns * ASSUMED_AGENT_TOKENS_PER_LIVE_EXPLORATION;
  console.log(`\nTotal cached runs: ${totalCachedRuns}`);
  console.log(`Estimated tokens saved vs. a re-exploring browser agent: ~${totalTokensSaved.toLocaleString()} (~$${((totalTokensSaved / 1000) * ASSUMED_USD_PER_1K_TOKENS).toFixed(2)})`);
  console.log('(Estimate only — illustrates the "record once, execute forever" story; webcmd itself is not token-metered.)\n');
}
