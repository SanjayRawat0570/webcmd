#!/usr/bin/env node
import { runCommand } from '../lib/commands/run.js';
import { boardCommand } from '../lib/commands/board.js';
import { statsCommand } from '../lib/commands/stats.js';

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function printHelp() {
  console.log(`
👻 GhostSDR — an AI sales rep with a memory. Record once, execute forever.

Usage:
  ghostsdr run --company <domain> [--cached] [--demo]   Run the 4-stage signal->research->draft->file pipeline
  ghostsdr board                                          Print the leads pipeline as a table
  ghostsdr stats [--json [path]]                          Show first-run vs cached-run speed + savings
                                                            (--json also writes pipeline/stats.json for dashboard.html)

Examples:
  ghostsdr run --company groww.in
  ghostsdr run --company groww.in --cached
  ghostsdr run --company groww.in --demo
  ghostsdr board
  ghostsdr stats
  ghostsdr stats --json
`);
}

async function main() {
  const [, , command, ...rest] = process.argv;
  const { flags } = parseArgs(rest);

  switch (command) {
    case 'run':
      await runCommand({
        company: typeof flags.company === 'string' ? flags.company : null,
        cached: Boolean(flags.cached),
        demo: Boolean(flags.demo),
      });
      break;
    case 'board':
      boardCommand();
      break;
    case 'stats':
      statsCommand({ json: flags.json ?? false });
      break;
    case undefined:
    case '--help':
    case '-h':
    case 'help':
      printHelp();
      break;
    default:
      console.error(`Unknown command: "${command}"\n`);
      printHelp();
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`\n✗ ${err.message}\n`);
  process.exitCode = 1;
});
