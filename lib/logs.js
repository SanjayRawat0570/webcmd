import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LOGS_DIR = path.join(ROOT, 'logs');
const RUNS_FILE = path.join(LOGS_DIR, 'runs.jsonl');

export function appendRunLog(entry) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
  fs.appendFileSync(RUNS_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
}

export function readRunLogs() {
  if (!fs.existsSync(RUNS_FILE)) return [];
  const raw = fs.readFileSync(RUNS_FILE, 'utf8');
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
