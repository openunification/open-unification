#!/usr/bin/env node
// Open Unification command-line client. Zero dependencies (Node >= 18).
//
// Contributor commands (work offline on a clone, or online against the published JSON API):
//   ou list [--category QG] [--class A] [--open] [--json]   list problems
//   ou show <ID> [--json]                                  print a problem record
//   ou new <ID> <github-login> <slug> [--tier 1|2|3|4]     scaffold a submission directory
//   ou check <submission-dir>                               run local validation + tier-appropriate verifier
//   ou claim <ID>                                          open a claim issue via your own `gh` login
//   ou stats                                               print repository statistics
//
// Maintainer commands (append to the hash-chained ledger; must be committed through a reviewed PR):
//   ou accept <submission-dir> --points N --by <maintainer> [--pr N] [--evidence TEXT] [--split login=0.5,login2=0.5]
//   ou reverse <seq> --by <maintainer> --note TEXT
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readJSON, loadProblems, loadLedger } from './lib/data.mjs';
import { entryHash } from './lib/ledger.mjs';
import { computeLeaderboard } from './lib/scoring.mjs';

const API = process.env.OU_API || 'https://openunification.github.io/open-unification/api';
const [cmd, ...rest] = process.argv.slice(2);
const flag = (name, def = undefined) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? (rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : true) : def; };
const positional = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--') && !['--open', '--json'].includes(rest[i - 1])));
const die = (m) => { console.error(`ou: ${m}`); process.exit(1); };
const today = () => new Date().toISOString().slice(0, 10);

async function problems() {
  if (fs.existsSync(path.join(ROOT, 'problems'))) return loadProblems().map((p) => p.rec);
  const res = await fetch(`${API}/problems.json`);
  if (!res.ok) die(`could not fetch ${API}/problems.json`);
  return (await res.json()).problems;
}

const commands = {
  async list() {
    let ps = await problems();
    if (flag('category')) ps = ps.filter((p) => p.category === flag('category'));
    if (flag('class')) ps = ps.filter((p) => p.classification === flag('class'));
    if (flag('open')) ps = ps.filter((p) => ['open', 'partially-resolved'].includes(p.status.state) || ['C', 'E', 'D'].includes(p.classification));
    if (flag('json')) return console.log(JSON.stringify(ps.map(({ id, title, classification, points, review_status }) => ({ id, title, classification, points: points.value, review_status })), null, 2));
    for (const p of ps) console.log(`${p.id.padEnd(14)} [${p.classification}] ${String(p.points.value).padStart(5)} pts  ${p.review_status === 'candidate' ? '(candidate) ' : ''}${p.title}`);
    console.log(`\n${ps.length} problems`);
  },
  async show() {
    const id = positional[0] || die('usage: ou show <ID>');
    const p = (await problems()).find((x) => x.id === id) || die(`unknown problem ${id}`);
    if (flag('json')) return console.log(JSON.stringify(p, null, 2));
    console.log(`${p.id} — ${p.title}\nclass ${p.classification} | ${p.category} | difficulty ${p.difficulty}/10 | ${p.points.value} pts | review: ${p.review_status}\n`);
    console.log(`STATEMENT\n${p.statement.informal}\n${p.statement.formal ? `\nFORMAL\n${p.statement.formal}\n` : ''}`);
    console.log(`STATUS (${p.status.state})\n${p.status.summary}\n\nREFERENCES`);
    for (const r of p.references) console.log(` - ${r.citation}${r.arxiv ? ` arXiv:${r.arxiv}` : ''}${r.doi ? ` doi:${r.doi}` : ''}${r.url ? ` ${r.url}` : ''}`);
    console.log(`\nVERIFICATION tiers ${p.verification.tiers.join(',')}: ${p.verification.requirements}`);
    if (p.formalization.lean_decl) console.log(`Lean target: ${p.formalization.lean_decl}`);
  },
  async new() {
    const [id, login, slug] = positional;
    if (!id || !login || !slug) die('usage: ou new <ID> <github-login> <slug> [--tier N]');
    if (!/^[a-z0-9-]+$/.test(slug)) die('slug must be lowercase letters, digits and hyphens');
    const p = (await problems()).find((x) => x.id === id) || die(`unknown problem ${id}`);
    const tier = Number(flag('tier', p.formalization.lean_decl ? 1 : 4));
    const dir = path.join(ROOT, 'submissions', id, `${login}-${slug}`);
    if (fs.existsSync(dir)) die(`${dir} exists`);
    fs.mkdirSync(dir, { recursive: true });
    const artifact = tier === 1 ? 'Proof.lean' : tier <= 3 ? 'derivation.py' : 'writeup.md';
    const manifest = {
      problem: id, title: `TODO: one-line title for your contribution to ${id}`, type: 'partial-progress', submitter: login,
      contributors: [{ name: login, github: login, role: 'TODO: describe contribution', share: 1 }],
      ai_models: [{ name: 'TODO: exact model name, or remove this entry if no AI was used', provider: 'TODO', role: 'TODO' }],
      summary: 'TODO: what was shown, how, and what remains open (at least 30 characters).',
      novelty: 'partial-progress', prior_work: [],
      verification: { tier, artifact, environment: 'TODO', limitations: 'TODO' },
      demonstration: false, license_agreement: true,
    };
    fs.writeFileSync(path.join(dir, 'submission.json'), JSON.stringify(manifest, null, 2) + '\n');
    const stub = {
      'Proof.lean': `import ${p.formalization.lean_decl?.split('.').slice(0, -1).join('.')}.${p.formalization.lean_decl?.split('.').pop()}\n\ntheorem solution : ${p.formalization.lean_decl} := by\n  sorry -- replace with a complete proof; sorry is rejected by CI\n`,
      'derivation.py': `"""Reproducible derivation for ${id}. State assumptions explicitly; exit non-zero if any check fails."""\nimport sympy as sp\n\n# TODO\n`,
      'writeup.md': `# ${id}: TODO title\n\n## Claim\n\n## Assumptions\n\n## Argument\n\n## Relation to prior work\n\n## Limitations and open questions\n`,
    }[artifact];
    fs.writeFileSync(path.join(dir, artifact), stub);
    console.log(`created ${path.relative(ROOT, dir)}/ with submission.json and ${artifact}`);
  },
  async check() {
    const dir = positional[0] || die('usage: ou check <submission-dir>');
    let r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'validate.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) die('database validation failed');
    const m = readJSON(path.relative(ROOT, path.resolve(dir, 'submission.json')));
    const py = process.platform === 'win32' ? 'python' : 'python3';
    const script = m.verification.tier === 1 ? 'verification/lean/check_submission.py' : 'verification/symbolic/run_derivation.py';
    if (m.verification.tier > 3) return console.log('tier 4/5 submissions are reviewed by humans; manifest is valid.');
    r = spawnSync(py, [path.join(ROOT, script), dir], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
  },
  async claim() {
    const id = positional[0] || die('usage: ou claim <ID>');
    const r = spawnSync('gh', ['issue', 'create', '--repo', 'openunification/open-unification', '--title', `Claim: ${id}`, '--label', 'claim', '--body', `I am working on ${id}. Claims are informational and expire after 30 days without activity.`], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
  },
  async stats() {
    const ps = await problems();
    const by = (k) => ps.reduce((a, p) => ((a[k(p)] = (a[k(p)] || 0) + 1), a), {});
    console.log(JSON.stringify({ problems: ps.length, byClass: by((p) => p.classification), byCategory: by((p) => p.category), byReview: by((p) => p.review_status) }, null, 2));
  },
  async accept() {
    const dir = (positional[0] || die('usage: ou accept <submission-dir> --points N --by <maintainer>')).replaceAll('\\', '/').replace(/\/$/, '');
    const rel = path.posix.normalize(path.relative(ROOT, path.resolve(dir)).replaceAll('\\', '/'));
    const m = readJSON(`${rel}/submission.json`);
    const by = flag('by') || die('--by <maintainer> required');
    const type0 = m.type === 'partial-progress' ? flag('type') : m.type;
    let points = flag('points') ?? die('--points required (a number, or "suggest")');
    if (points === 'suggest') {
      // Default proposal for a drafted ledger PR: the problem's value, clamped to the contribution type's range.
      // The maintainer reviewing the ledger PR can change it.
      const prob = (await problems()).find((p) => p.id === m.problem) || die(`unknown problem ${m.problem}`);
      const range = readJSON('schema/taxonomy.json').contribution_types[type0] || die(`no default points for type ${type0}; give --points`);
      if (type0 === 'major-breakthrough') die('major-breakthrough awards need explicit --points');
      points = Math.min(Math.max(prob.points.value, range[0]), range[1]);
    }
    points = Number(points);
    const split = flag('split');
    const recipients = split
      ? String(split).split(',').map((s) => { const [github, share] = s.split('='); return { github, share: Number(share) }; })
      : (m.contributors.filter((c) => c.github).length ? normalise(m.contributors.filter((c) => c.github).map((c) => ({ github: c.github, share: c.share ?? 1 }))) : [{ github: m.submitter, share: 1 }]);
    const type = m.type === 'partial-progress' ? (flag('type') || die('partial-progress submissions need --type <contribution type>')) : m.type;
    appendLedger({
      date: today(), action: 'award', submission: rel, problem: m.problem, type, points, recipients,
      contributors: m.contributors.map((c) => c.github ? `${c.name} (@${c.github})` : c.name),
      ai_models: m.ai_models.map((a) => a.name), approved_by: by, pr: flag('pr') ? Number(flag('pr')) : null,
      evidence: String(flag('evidence', 'CI verification passed; maintainer review')), demonstration: Boolean(m.demonstration),
    });
  },
  async reverse() {
    const seq = Number(positional[0] || die('usage: ou reverse <seq> --by <maintainer> --note TEXT'));
    const ledger = loadLedger();
    const target = ledger[seq - 1] || die(`no ledger entry ${seq}`);
    appendLedger({
      date: today(), action: 'reversal', reverses: seq, submission: target.submission, problem: target.problem, type: target.type,
      points: -target.points, recipients: target.recipients, contributors: target.contributors, ai_models: target.ai_models,
      approved_by: flag('by') || die('--by required'), pr: null, evidence: 'reversal', demonstration: target.demonstration,
      note: String(flag('note') || die('--note required: explain why the result is withdrawn')),
    });
  },
  async leaderboard() {
    const byId = new Map(loadProblems().map(({ rec }) => [rec.id, rec]));
    console.table(computeLeaderboard(loadLedger(), byId, { includeDemo: Boolean(flag('demo')) }).map(({ github, points, accepted }) => ({ github, points, accepted })));
  },
};

function normalise(rs) { const t = rs.reduce((s, r) => s + r.share, 0) || 1; return rs.map((r) => ({ ...r, share: r.share / t })); }

function appendLedger(partial) {
  const ledger = loadLedger();
  const prev = ledger.length ? entryHash(ledger[ledger.length - 1]) : 'GENESIS';
  const entry = { seq: ledger.length + 1, ...partial, prev_hash: prev };
  const file = path.join(ROOT, 'ledger', 'ledger.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(entry) + '\n');
  const headFile = path.join(ROOT, 'ledger', 'HEAD');
  const oldHead = fs.existsSync(headFile) ? fs.readFileSync(headFile, 'utf8') : 'GENESIS\n';
  fs.writeFileSync(headFile, `${entry.seq} ${entryHash(entry)}\n`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'validate.mjs'), '--quiet'], { stdio: 'inherit' });
  if (r.status !== 0) {
    fs.writeFileSync(file, ledger.map((e) => JSON.stringify(e) + '\n').join(''));
    fs.writeFileSync(headFile, oldHead);
    die('ledger entry rejected by validation; ledger restored');
  }
  console.log(`ledger entry #${entry.seq} appended (${entry.action}, ${entry.points} pts). Commit it through a pull request.`);
}

if (!commands[cmd]) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 17).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(cmd ? 1 : 0);
}
await commands[cmd]();
