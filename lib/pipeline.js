import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PIPELINE_DIR = path.join(ROOT, 'pipeline');
const LEADS_FILE = path.join(PIPELINE_DIR, 'leads.json');

export function readLeads() {
  if (!fs.existsSync(LEADS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(LEADS_FILE, 'utf8'));
  } catch {
    return [];
  }
}

export function appendLead(lead) {
  fs.mkdirSync(PIPELINE_DIR, { recursive: true });
  const leads = readLeads();
  leads.push(lead);
  fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), 'utf8');
  return leads;
}
