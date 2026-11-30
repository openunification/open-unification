// Shared loaders for repository data. All repository data is the source of truth; nothing here is fabricated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const readJSON = (p) => {
  const txt = fs.readFileSync(path.join(ROOT, p), 'utf8');
  let v;
  try { v = JSON.parse(txt); } catch (e) { throw new Error(`${p}: invalid JSON: ${e.message}`); }
  const dup = findDuplicateKey(txt);
  if (dup) throw new Error(`${p}: duplicate JSON key "${dup}" (ambiguous; rejected — audit H1)`);
  return v;
};

// Scans already-valid JSON text and returns the first key that occurs twice in the same object, or null.
export function findDuplicateKey(txt) {
  const stack = [];
  let i = 0;
  let lastString = null;
  while (i < txt.length) {
    const c = txt[i];
    if (c === '"') {
      let j = i + 1; let s = '';
      while (txt[j] !== '"') { if (txt[j] === '\\') { s += txt.slice(j, j + 2); j += 2; } else { s += txt[j]; j += 1; } }
      lastString = JSON.parse(`"${s}"`);
      i = j + 1;
      continue;
    }
    if (c === '{') stack.push(new Set());
    else if (c === '[') stack.push(null);
    else if (c === '}' || c === ']') stack.pop();
    else if (c === ':') {
      const keys = stack[stack.length - 1];
      if (keys) { if (keys.has(lastString)) return lastString; keys.add(lastString); }
    }
    i += 1;
  }
  return null;
}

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
