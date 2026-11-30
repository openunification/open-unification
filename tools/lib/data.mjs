// Shared loaders for repository data. All repository data is the source of truth; nothing here is fabricated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const readJSON = (p) => {
  const txt = fs.readFileSync(path.join(ROOT, p), 'utf8');
  try { return JSON.parse(txt); } catch (e) { throw new Error(`${p}: invalid JSON: ${e.message}`); }
};

export function walk(dir, pred = () => true) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(rel, pred));
    else if (pred(rel)) out.push(rel);
  }
  return out.sort();
}

export function loadProblems() {
  return walk('problems', (f) => f.endsWith('.json')).map((file) => ({ file, rec: readJSON(file) }));
}

export function loadLedger() {
  const p = path.join(ROOT, 'ledger', 'ledger.jsonl');
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l, i) => {
    try { return JSON.parse(l); } catch (e) { throw new Error(`ledger.jsonl line ${i + 1}: ${e.message}`); }
  });
}

export function loadSubmissions() {
  return walk('submissions', (f) => f.endsWith('/submission.json')).map((file) => ({ file, dir: path.posix.dirname(file), rec: readJSON(file) }));
}
