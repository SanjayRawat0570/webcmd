import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CACHE_DIR = path.join(ROOT, 'cache');

function companyDir(company) {
  return path.join(CACHE_DIR, company.replace(/[^a-z0-9.-]/gi, '_'));
}

export function cachePath(company, stage) {
  return path.join(companyDir(company), `${stage}.json`);
}

export function hasCache(company, stage) {
  return fs.existsSync(cachePath(company, stage));
}

export function readCache(company, stage) {
  const raw = fs.readFileSync(cachePath(company, stage), 'utf8');
  return JSON.parse(raw);
}

export function writeCache(company, stage, data) {
  const dir = companyDir(company);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(cachePath(company, stage), JSON.stringify(data, null, 2), 'utf8');
}
