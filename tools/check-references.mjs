#!/usr/bin/env node
// Verifies that every arXiv identifier cited in problem records resolves, and records the title
// returned by the arXiv API so humans can confirm the citation matches the intended paper.
// Usage: node tools/check-references.mjs [dir-or-file ...] [--write] [--urls]
//   --write  store arxiv_title on each reference (only fills/updates that field)
//   --urls   also HEAD-check url fields
// Uses the public arXiv API (export.arxiv.org) with batching and the 3-second courtesy delay.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, walk } from './lib/data.mjs';

const args = process.argv.slice(2);
const write = args.includes('--write');
const checkUrls = args.includes('--urls');
const targets = args.filter((a) => !a.startsWith('--'));
const files = (targets.length ? targets : ['problems']).flatMap((t) =>
  t.endsWith('.json') ? [t.replaceAll('\\', '/')] : walk(t.replaceAll('\\', '/'), (f) => f.endsWith('.json')));

const recs = files.map((f) => ({ f, rec: JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) }));
const ids = [...new Set(recs.flatMap(({ rec }) => (rec.references || []).map((r) => r.arxiv).filter(Boolean)))];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const titles = new Map();

// Machine-wide courtesy pacing: several checkers may run at once (for example parallel curation), so every arXiv
// request first takes a lock in the OS temp dir and waits until 3.5 s have passed since the last request by ANY run.
const os = await import('node:os');
const LOCK = path.join(os.tmpdir(), 'ou-arxiv.lock'), STAMP = path.join(os.tmpdir(), 'ou-arxiv.last');
async function paced(fn) {
  for (;;) {
    try { fs.mkdirSync(LOCK); break; } catch {
      try { if (Date.now() - fs.statSync(LOCK).mtimeMs > 60000) fs.rmSync(LOCK, { recursive: true, force: true }); } catch { /* raced */ }
      await sleep(250);
    }
  }
  try {
    const last = fs.existsSync(STAMP) ? Number(fs.readFileSync(STAMP, 'utf8')) || 0 : 0;
    const wait = last + 3500 - Date.now(); if (wait > 0) await sleep(wait);
    const out = await fn();
    fs.writeFileSync(STAMP, String(Date.now()));
    return out;
  } finally { fs.rmSync(LOCK, { recursive: true, force: true }); }
}

for (let i = 0; i < ids.length; i += 50) {
  const batch = ids.slice(i, i + 50);
  const url = `https://export.arxiv.org/api/query?id_list=${batch.map(encodeURIComponent).join(',')}&max_results=${batch.length}`;
  let xml = '';
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const got = await paced(async () => { const res = await fetch(url, { headers: { 'User-Agent': 'open-unification-reference-checker/1.0' } }); return res.ok ? res.text() : null; });
      if (got != null) { xml = got; break; }
    } catch { /* retry */ }
    await sleep(5000 * (attempt + 1));
  }
  for (const entry of xml.split('<entry>').slice(1)) {
    const idm = entry.match(/<id>https?:\/\/arxiv\.org\/abs\/([^<]+?)(v\d+)?<\/id>/);
    const tm = entry.match(/<title>([\s\S]*?)<\/title>/);
    if (idm && tm) titles.set(idm[1], tm[1].replace(/\s+/g, ' ').trim());
  }
}

let missing = 0;
let badUrls = 0;
for (const { f, rec } of recs) {
  let changed = false;
  for (const r of rec.references || []) {
    if (r.arxiv) {
      const t = titles.get(r.arxiv);
      if (!t) { missing++; console.log(`MISSING  ${f}  arXiv:${r.arxiv}  (${r.citation.slice(0, 70)})`); }
      else {
        console.log(`ok       ${f}  arXiv:${r.arxiv}\n           cited:  ${r.citation.slice(0, 110)}\n           arXiv:  ${t}`);
        if (write && r.arxiv_title !== t) { r.arxiv_title = t; changed = true; }
      }
    }
    if (checkUrls && r.url) {
      let status = 0;
      try { status = (await fetch(r.url, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': 'open-unification-reference-checker/1.0' } })).status; } catch { status = -1; }
      if (status < 200 || status >= 400) { badUrls++; console.log(`BADURL   ${f}  ${r.url}  (status ${status})`); }
    }
  }
  if (changed) fs.writeFileSync(path.join(ROOT, f), JSON.stringify(rec, null, 2) + '\n');
}
console.log(`\n${ids.length} arXiv ids checked, ${missing} unresolved${checkUrls ? `, ${badUrls} bad urls` : ''}.`);
process.exit(missing || badUrls ? 1 : 0);
