import { readLeads } from '../pipeline.js';

function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

export function boardCommand() {
  const leads = readLeads();
  if (leads.length === 0) {
    console.log('\nNo leads yet. Run: ghostsdr run --company <domain>\n');
    return;
  }

  const cols = [
    { key: 'company', label: 'Company', width: 18 },
    { key: 'signal', label: 'Signal', width: 26 },
    { key: 'draft_dm', label: 'Draft DM', width: 40 },
    { key: 'evidence', label: 'Evidence', width: 30 },
    { key: 'status', label: 'Status', width: 10 },
  ];

  const rows = leads.map((lead) => ({
    company: truncate(lead.company, 18),
    signal: truncate(lead.signal, 26),
    draft_dm: truncate(lead.draft_dm, 40),
    evidence: truncate((lead.evidence_urls || [])[0] || '', 30),
    status: lead.status,
  }));

  const header = cols.map((c) => c.label.padEnd(c.width)).join(' | ');
  const sep = cols.map((c) => '-'.repeat(c.width)).join('-|-');
  console.log(`\n${header}`);
  console.log(sep);
  for (const row of rows) {
    console.log(cols.map((c) => String(row[c.key] ?? '').padEnd(c.width)).join(' | '));
  }
  console.log(`\n${leads.length} lead(s) in pipeline.\n`);
}
