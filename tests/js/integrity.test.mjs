// Integration tests: run the real validator, CLI and site build against a temporary copy of the repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEMO = 'submissions/OU-GR-901/mjg397-demo-lorentz-interval';

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ou-test-'));
  for (const p of ['tools', 'schema', 'governance', 'graph', 'site', 'AGENTS.md', 'formal/OpenUnification', 'problems']) {
    fs.cpSync(path.join(REPO, p), path.join(dir, p), { recursive: true, filter: (s) => !s.includes(`${path.sep}dist`) && !s.includes(`${path.sep}.lake`) });
  }
  fs.cpSync(path.join(REPO, 'tests', 'fixtures', 'demo-submission'), path.join(dir, DEMO), { recursive: true });
  fs.mkdirSync(path.join(dir, 'ledger'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ledger', 'ledger.jsonl'), '');
  return dir;
}
const node = (dir, ...args) => spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' });
const validate = (dir) => node(dir, 'tools/validate.mjs');
const ledgerLines = (dir) => fs.readFileSync(path.join(dir, 'ledger', 'ledger.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const writeLedger = (dir, es) => fs.writeFileSync(path.join(dir, 'ledger', 'ledger.jsonl'), es.map((e) => JSON.stringify(e)).join('\n') + '\n');

test('repository database validates', () => {
  const r = node(REPO, 'tools/validate.mjs');
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

test('accept appends a valid hash-chained award; double counting is rejected', () => {
  const d = sandbox();
  let r = node(d, 'tools/ou.mjs', 'accept', DEMO, '--points', '5', '--by', 'mjg397');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(ledgerLines(d).length, 1);
  assert.equal(ledgerLines(d)[0].prev_hash, 'GENESIS');
  r = node(d, 'tools/ou.mjs', 'accept', DEMO, '--points', '5', '--by', 'mjg397');
  assert.notEqual(r.status, 0, 'second award for same submission must fail');
  assert.equal(ledgerLines(d).length, 1, 'ledger restored after rejected append');
});

test('awards by non-maintainers, out-of-range points and tampering are rejected', () => {
  const d = sandbox();
  assert.notEqual(node(d, 'tools/ou.mjs', 'accept', DEMO, '--points', '5', '--by', 'mallory').status, 0);
  assert.notEqual(node(d, 'tools/ou.mjs', 'accept', DEMO, '--points', '5000', '--by', 'mjg397').status, 0);
  assert.equal(node(d, 'tools/ou.mjs', 'accept', DEMO, '--points', '5', '--by', 'mjg397').status, 0);
  const es = ledgerLines(d);
  es[0].points = 20; // tamper with an existing entry without fixing the chain... then add another entry
  es.push({ ...es[0], seq: 2, submission: DEMO, prev_hash: 'GENESIS' });
  writeLedger(d, es);
  const v = validate(d);
  assert.notEqual(v.status, 0);
  assert.match(v.stderr, /prev_hash mismatch|already awarded/);
});

test('reversal subtracts points and leaderboard reflects it', async () => {
  const d = sandbox();
  // Make a non-demo copy of the demo submission so it counts on the leaderboard.
  const sub = 'submissions/OU-GR-901/mjg397-test-copy';
  fs.cpSync(path.join(d, DEMO), path.join(d, sub), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(d, sub, 'submission.json'), 'utf8'));
  m.demonstration = false; fs.writeFileSync(path.join(d, sub, 'submission.json'), JSON.stringify(m));
  assert.equal(node(d, 'tools/ou.mjs', 'accept', sub, '--points', '5', '--by', 'mjg397', '--split', 'alice=1').status, 0);
  const { computeLeaderboard } = await import(pathToFileURL(path.join(d, 'tools', 'lib', 'scoring.mjs')).href);
  let lb = computeLeaderboard(ledgerLines(d), new Map());
  assert.equal(lb[0].points, 5);
  assert.equal(lb[0].accepted, 1);
  assert.equal(node(d, 'tools/ou.mjs', 'reverse', '1', '--by', 'mjg397', '--note', 'test reversal').status, 0);
  lb = computeLeaderboard(ledgerLines(d), new Map());
  assert.equal(lb[0].points, 0);
  assert.equal(lb[0].accepted, 0);
  assert.notEqual(node(d, 'tools/ou.mjs', 'reverse', '1', '--by', 'mjg397', '--note', 'again').status, 0, 'cannot reverse twice');
});

test('demonstration awards are excluded from leaderboard and statistics', async () => {
  const d = sandbox();
  assert.equal(node(d, 'tools/ou.mjs', 'accept', DEMO, '--points', '5', '--by', 'mjg397').status, 0);
  const r = node(d, 'site/build.mjs');
  assert.equal(r.status, 0, r.stderr);
  const stats = JSON.parse(fs.readFileSync(path.join(d, 'site', 'dist', 'api', 'stats.json'), 'utf8'));
  assert.equal(stats.verified_contributions, 0);
  assert.equal(stats.demonstration_entries, 1);
  const lb = JSON.parse(fs.readFileSync(path.join(d, 'site', 'dist', 'api', 'leaderboard.json'), 'utf8'));
  assert.equal(lb.leaderboard.length, 0);
  const html = fs.readFileSync(path.join(d, 'site', 'dist', 'results', 'index.html'), 'utf8');
  assert.match(html, /DEMONSTRATION/);
});

test('discovery claims on known-result problems are rejected', () => {
  const d = sandbox();
  const f = path.join(d, DEMO, 'submission.json');
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  m.novelty = 'claimed-new'; fs.writeFileSync(f, JSON.stringify(m));
  const v = validate(d);
  assert.notEqual(v.status, 0);
  assert.match(v.stderr, /original-discovery claims are not possible/);
});

test('HTML in records is rejected by validation and escaped by the renderer', () => {
  const d = sandbox();
  const f = path.join(d, 'problems', 'GR', 'OU-GR-901.json');
  const rec = JSON.parse(fs.readFileSync(f, 'utf8'));
  rec.physical_interpretation = 'x <img src=x onerror=alert(1)> <script>alert(1)</script> and more text';
  fs.writeFileSync(f, JSON.stringify(rec));
  assert.notEqual(validate(d).status, 0);
  rec.physical_interpretation = 'x <img src=x onerror=alert(1)> trailing text long enough';
  fs.writeFileSync(f, JSON.stringify(rec));
  const r = node(d, 'site/build.mjs');
  assert.equal(r.status, 0, r.stderr);
  const html = fs.readFileSync(path.join(d, 'site', 'dist', 'problems', 'OU-GR-901', 'index.html'), 'utf8');
  assert.ok(!html.includes('<img src=x'), 'markup must be escaped');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

test('site build produces all required pages and API endpoints', () => {
  const d = sandbox();
  const r = node(d, 'site/build.mjs');
  assert.equal(r.status, 0, r.stderr);
  for (const p of ['index.html', 'problems/index.html', 'graph/index.html', 'leaderboard/index.html', 'results/index.html', 'join/index.html', 'about/index.html', '404.html', 'sitemap.xml', 'robots.txt', 'AGENTS.md', 'api/problems.json', 'api/graph.json', 'api/stats.json', 'api/ledger.json', 'problems/OU-GR-901/index.html']) {
    assert.ok(fs.existsSync(path.join(d, 'site', 'dist', p)), `missing ${p}`);
  }
  const api = JSON.parse(fs.readFileSync(path.join(d, 'site', 'dist', 'api', 'problems.json'), 'utf8'));
  const n = fs.readdirSync(path.join(d, 'problems'), { recursive: true }).filter((f) => String(f).endsWith('.json')).length;
  assert.equal(api.count, n, 'API count equals repository record count');
});

// ---- Regression tests for the pre-launch audit (docs/AUDIT.md) ----
const nonDemoCopy = (d, slug) => {
  const sub = `submissions/OU-GR-901/mjg397-${slug}`;
  fs.cpSync(path.join(d, DEMO), path.join(d, sub), { recursive: true });
  const f = path.join(d, sub, 'submission.json');
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  m.demonstration = false; fs.writeFileSync(f, JSON.stringify(m, null, 2));
  return sub;
};

test('audit M5: duplicate recipients rejected; split points sum exactly and reversals net to zero', async () => {
  const d = sandbox();
  const sub = nonDemoCopy(d, 'split');
  const many = Array.from({ length: 10 }, () => 'alice=0.1').join(',');
  assert.notEqual(node(d, 'tools/ou.mjs', 'accept', sub, '--points', '5', '--by', 'mjg397', '--split', many).status, 0);
  assert.equal(node(d, 'tools/ou.mjs', 'accept', sub, '--points', '5', '--by', 'mjg397', '--split', 'alice=0.5,bob=0.5').status, 0);
  const { computeLeaderboard } = await import(pathToFileURL(path.join(d, 'tools', 'lib', 'scoring.mjs')).href);
  let lb = computeLeaderboard(ledgerLines(d), new Map());
  assert.equal(lb.reduce((s, r) => s + r.points, 0), 5, 'parts must sum to the award');
  assert.equal(node(d, 'tools/ou.mjs', 'reverse', '1', '--by', 'mjg397', '--note', 'x').status, 0);
  lb = computeLeaderboard(ledgerLines(d), new Map());
  assert.ok(lb.every((r) => r.points === 0), 'full reversal nets to zero');
});

test('audit M6/M7/L2/L6: reversal recipients, unknown types, negative points, self-approval and demo flag are checked', () => {
  const d = sandbox();
  const sub = nonDemoCopy(d, 'checks');
  assert.notEqual(node(d, 'tools/ou.mjs', 'accept', sub, '--points', '5', '--by', 'mjg397').status, 0, 'self-approval of non-demo award');
  assert.equal(node(d, 'tools/ou.mjs', 'accept', sub, '--points', '5', '--by', 'mjg397', '--split', 'alice=1').status, 0);
  const award = ledgerLines(d)[0];
  const bad = [
    { ...award, type: 'made-up-type' },
    { ...award, points: -5 },
    { ...award, demonstration: true },
  ];
  for (const e of bad) { writeLedger(d, [e]); fs.rmSync(path.join(d, 'ledger', 'HEAD'), { force: true }); assert.notEqual(validate(d).status, 0, JSON.stringify(e).slice(0, 80)); }
  writeLedger(d, [award]);
  fs.writeFileSync(path.join(d, 'ledger', 'HEAD'), 'GENESIS\n');
  assert.notEqual(validate(d).status, 0, 'HEAD anchor must match');
});

test('audit H1: duplicate JSON keys in a problem record are rejected', () => {
  const d = sandbox();
  const f = path.join(d, 'problems', 'GR', 'OU-GR-901.json');
  const txt = fs.readFileSync(f, 'utf8').trimEnd();
  fs.writeFileSync(f, txt.slice(0, -1) + ', "points": {"value": 10000, "rationale": "x"}\n}\n');
  const v = validate(d);
  assert.notEqual(v.status, 0);
  assert.match(v.stderr, /duplicate JSON key "points"/);
});
