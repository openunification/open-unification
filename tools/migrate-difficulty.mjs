#!/usr/bin/env node
// One-off migration of problem records from the old 1–5 difficulty scale to the 1–10 scale.
//
// Each old level d becomes 2d-1 or 2d. The upper value is used when the record's point value lies in the upper half
// of its classification's point range, so the finer split follows the curators' existing judgement of significance
// rather than being invented. Class F (always 0 points) takes the lower value.
//
// Usage: node tools/migrate-difficulty.mjs <record.json>...   (records still on the 1–5 scale)
//        node tools/migrate-difficulty.mjs --all               (every record under problems/)
// A record is migrated only once: the script refuses records whose history already notes the migration.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON, walk } from './lib/data.mjs';

const NOTE = 'Difficulty migrated from the 1–5 scale to the 1–10 scale';
const tax = readJSON('schema/taxonomy.json');
const args = process.argv.slice(2);
const files = args.includes('--all')
  ? walk('problems').filter((f) => f.endsWith('.json'))
  : args.map((f) => path.relative(ROOT, path.resolve(f)).replaceAll('\\', '/'));
if (!files.length) { console.error('usage: migrate-difficulty.mjs <record.json>... | --all'); process.exit(2); }

const today = new Date().toISOString().slice(0, 10);
let n = 0;
for (const f of files) {
  const rec = readJSON(f);
  if ((rec.history || []).some((h) => String(h.change).startsWith(NOTE))) { console.log(`skip ${rec.id} (already migrated)`); continue; }
  const d = rec.difficulty;
  if (!(d >= 1 && d <= 5)) throw new Error(`${f}: difficulty ${d} is not on the old 1–5 scale`);
  const [lo, hi] = tax.classifications[rec.classification].points;
  const upper = hi > lo && rec.points.value >= (lo + hi) / 2;
  const nd = 2 * d - (upper ? 0 : 1);
  rec.difficulty = nd;
  rec.history.push({ date: today, actor: 'maintainer tooling (AI, at the direction of @mjg397)', change: `${NOTE} (${d} → ${nd}; finer grading derived from the record's point value; pending human review).` });
  fs.writeFileSync(path.join(ROOT, f), JSON.stringify(rec, null, 2) + '\n');
  n += 1;
}
console.log(`${n} record(s) migrated.`);
