#!/usr/bin/env node
// Static site generator for Open Unification. Zero runtime dependencies; KaTeX is vendored from node_modules.
// Every number on the site is computed from repository data at build time. Nothing is hard-coded.
//
//   SITE_BASE=/open-unification/ SITE_ORIGIN=https://openunification.github.io node site/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { ROOT, readJSON, loadProblems, loadLedger, loadSubmissions } from '../tools/lib/data.mjs';
import { computeLeaderboard, acceptedResults } from '../tools/lib/scoring.mjs';

const BASE = (process.env.SITE_BASE || '/open-unification/').replace(/\/?$/, '/');
const ORIGIN = process.env.SITE_ORIGIN || 'https://openunification.github.io';
const REPO = process.env.SITE_REPO || 'openunification/open-unification';
const GH = `https://github.com/${REPO}`;
const OUT = path.join(ROOT, 'site', 'dist');
const SRC = path.join(ROOT, 'site', 'src');

let commit = 'local';
try { commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git checkout */ }
const builtAt = new Date().toISOString();

// ---------------- data ----------------
const tax = readJSON('schema/taxonomy.json');
const branchDoc = readJSON('graph/branches.json');
const maintainers = readJSON('governance/maintainers.json');
const problems = loadProblems().map((p) => p.rec).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
const byId = new Map(problems.map((p) => [p.id, p]));
const ledger = loadLedger();
const submissions = loadSubmissions();
const subByDir = new Map(submissions.map((s) => [s.dir, s.rec]));
const results = acceptedResults(ledger).map((e) => ({ ...e, manifest: subByDir.get(e.submission) || null }));
const board = computeLeaderboard(ledger, byId);
const demoBoard = computeLeaderboard(ledger.filter((e) => e.demonstration), byId, { includeDemo: true });
const liveResults = results.filter((r) => !r.reversed && !r.demonstration);
const resultsByProblem = new Map();
for (const r of results) { if (!resultsByProblem.has(r.problem)) resultsByProblem.set(r.problem, []); resultsByProblem.get(r.problem).push(r); }

const countBy = (arr, k) => arr.reduce((a, x) => ((a[k(x)] = (a[k(x)] || 0) + 1), a), {});
const stats = {
  generated_at: builtAt, commit,
  problems: problems.length,
  by_classification: countBy(problems, (p) => p.classification),
  by_category: countBy(problems, (p) => p.category),
  by_review_status: countBy(problems, (p) => p.review_status),
  by_formalization: countBy(problems, (p) => p.formalization.status),
  verified_contributions: liveResults.length,
  contributors: board.filter((b) => b.points > 0 || b.accepted > 0).length,
  demonstration_entries: results.filter((r) => r.demonstration).length,
  open_submissions_in_repo: submissions.length,
  ledger_entries: ledger.length,
};

// ---------------- helpers ----------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const url = (p = '') => BASE + p.replace(/^\//, '');
const clsName = (c) => tax.classifications[c]?.name || c;
const clsShort = (c) => tax.classifications[c]?.short || clsName(c);
const diffLabel = (d) => tax.difficulty[String(d)] || '';
const diffBand = (d) => Object.entries(tax.difficulty_bands).find(([, b]) => d >= b.range[0] && d <= b.range[1])?.[0] || '';
const diffMeter = (d) => `<span class="diff" title="Difficulty ${d}/10: ${esc(diffLabel(d))}"><span class="diff-bar" style="--d:${d}"></span><span class="diff-num">${d}/10</span></span>`;
const catName = (c) => tax.categories[c]?.name || c;
const badge = (p) => `<span class="badge cls-${esc(p.classification)}" title="${esc(clsName(p.classification))} (class ${esc(p.classification)})">${esc(clsShort(p.classification))}</span>`;
const reviewBadge = (r) => `<span class="badge review-${esc(r)}">${esc(r === 'candidate' ? 'Candidate — unreviewed' : r)}</span>`;
const refLink = (r) => {
  const links = [];
  if (r.arxiv) links.push(`<a href="https://arxiv.org/abs/${esc(r.arxiv)}" rel="noopener">arXiv:${esc(r.arxiv)}</a>`);
  if (r.doi) links.push(`<a href="https://doi.org/${esc(r.doi)}" rel="noopener">doi:${esc(r.doi)}</a>`);
  if (r.url) { let host = 'link'; try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch { /* keep generic label */ } links.push(`<a href="${esc(r.url)}" rel="noopener">${esc(host)}</a>`); }
  return links.join(' · ');
};
// Allow-listed inline math only: text is escaped, then $...$ segments are left for KaTeX (trust:false) client-side.
const text = (s) => esc(s);
const list = (arr, empty = 'None recorded.') => (arr?.length ? `<ul>${arr.map((x) => `<li>${text(x)}</li>`).join('')}</ul>` : `<p class="muted">${empty}</p>`);
const pid = (id) => (byId.has(id) ? `<a href="${url(`problems/${id}/`)}">${esc(id)}</a> <span class="muted">${esc(byId.get(id).title)}</span>` : esc(id));

function write(rel, content) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}
const pages = [];
function page(rel, { title, description, body, scripts = [], math = false }) {
  const canonical = `${ORIGIN}${url(rel.replace(/index\.html$/, ''))}`;
  if (!rel.startsWith('404')) pages.push(canonical);
  const nav = [['', 'Home'], ['problems/', 'Problems'], ['graph/', 'Research graph'], ['results/', 'Results'], ['leaderboard/', 'Leaderboard'], ['join/', 'Join'], ['about/', 'About']];
  const here = rel.replace(/index\.html$/, '');
  write(rel, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}${title === 'Open Unification' ? '' : ' — Open Unification'}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(canonical)}">
<link rel="icon" href="${url('assets/favicon.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${url('assets/site.css')}">
${math ? `<link rel="stylesheet" href="${url('assets/katex/katex.min.css')}">` : ''}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="${url('')}"><img src="${url('assets/favicon.svg')}" alt="" width="28" height="28"> Open Unification</a>
    <nav aria-label="Primary"><ul>${nav.map(([h, l]) => `<li><a href="${url(h)}"${h === here ? ' aria-current="page"' : ''}>${l}</a></li>`).join('')}<li><a href="${GH}" rel="noopener">GitHub</a></li></ul></nav>
  </div>
</header>
<main id="main" class="wrap">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p>Open Unification is an open, nonprofit-oriented research collaboration. Code: Apache-2.0. Research text and data: CC BY 4.0.
    Points have no monetary value. Problem records marked <em>candidate</em> have not yet been reviewed by qualified human scientists.</p>
    <p class="muted">Built from <a href="${GH}/commit/${esc(commit)}">${esc(commit)}</a> at ${esc(builtAt)} · <a href="${url('api/')}">JSON API</a> · <a href="${url('AGENTS.md')}">AGENTS.md</a> · <a href="${GH}/blob/main/SECURITY.md">Security</a></p>
  </div>
</footer>
${math ? `<script src="${url('assets/katex/katex.min.js')}" defer></script><script src="${url('assets/katex/auto-render.min.js')}" defer></script><script src="${url('assets/math.js')}" defer></script>` : ''}
${scripts.map((s) => `<script src="${url(`assets/${s}`)}" defer></script>`).join('\n')}
</body>
</html>
`);
}

// ---------------- reset output ----------------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(SRC, 'assets'), path.join(OUT, 'assets'), { recursive: true });
const katexDir = path.join(ROOT, 'node_modules', 'katex', 'dist');
if (fs.existsSync(katexDir)) {
  fs.mkdirSync(path.join(OUT, 'assets', 'katex'), { recursive: true });
  for (const f of ['katex.min.js', 'katex.min.css']) fs.copyFileSync(path.join(katexDir, f), path.join(OUT, 'assets', 'katex', f));
  fs.copyFileSync(path.join(katexDir, 'contrib', 'auto-render.min.js'), path.join(OUT, 'assets', 'katex', 'auto-render.min.js'));
  fs.cpSync(path.join(katexDir, 'fonts'), path.join(OUT, 'assets', 'katex', 'fonts'), { recursive: true });
  // MIT license: the copyright and permission notice must accompany every copy, including the deployed site.
  fs.copyFileSync(path.join(katexDir, '..', 'LICENSE'), path.join(OUT, 'assets', 'katex', 'LICENSE'));
} else console.warn('warning: KaTeX not installed (npm ci); math will display as source.');
write('.nojekyll', '');

// ---------------- API ----------------
const summary = (p) => ({ id: p.id, title: p.title, category: p.category, classification: p.classification, difficulty: p.difficulty, points: p.points.value, status: p.status.state, review_status: p.review_status, formalization: p.formalization.status, lean_decl: p.formalization.lean_decl, branches: p.branches, accepted_results: (resultsByProblem.get(p.id) || []).filter((r) => !r.reversed && !r.demonstration).length, url: `${ORIGIN}${url(`problems/${p.id}/`)}`, json: `${ORIGIN}${url(`api/problems/${p.id}.json`)}` });
write('api/problems.json', JSON.stringify({ generated_at: builtAt, commit, count: problems.length, taxonomy: tax, problems: problems.map(summary) }, null, 1));
for (const p of problems) write(`api/problems/${p.id}.json`, JSON.stringify({ ...p, accepted_results: (resultsByProblem.get(p.id) || []).map(({ manifest, ...e }) => e), source: `${GH}/blob/main/problems/${p.category}/${p.id}.json` }, null, 2));
write('api/stats.json', JSON.stringify(stats, null, 2));
write('api/ledger.json', JSON.stringify({ generated_at: builtAt, note: 'Append-only, hash-chained. Source of truth: ledger/ledger.jsonl', entries: ledger }, null, 1));
write('api/leaderboard.json', JSON.stringify({ generated_at: builtAt, note: 'Demonstration entries excluded.', leaderboard: board.map(({ entries, ...r }) => r) }, null, 1));
write('api/results.json', JSON.stringify({ generated_at: builtAt, results: results.map(({ manifest, ...e }) => ({ ...e, title: manifest?.title, tier: manifest?.verification?.tier })) }, null, 1));

// graph
const nodes = [{ id: branchDoc.root.id, kind: 'mission', title: branchDoc.root.title }];
const edges = [];
for (const b of branchDoc.branches) { nodes.push({ id: b.id, kind: 'branch', title: b.title, description: b.description }); edges.push({ source: b.id, target: branchDoc.root.id, type: 'motivates' }); }
for (const p of problems) {
  const solved = (resultsByProblem.get(p.id) || []).some((r) => !r.reversed && !r.demonstration);
  nodes.push({ id: p.id, kind: 'problem', class_name: clsShort(p.classification), difficulty_label: diffLabel(p.difficulty), title: p.title, description: p.statement.informal, status_summary: p.status.summary, classification: p.classification, category: p.category, status: p.status.state, review: p.review_status, difficulty: p.difficulty, progress: solved });
  for (const b of p.branches) edges.push({ source: p.id, target: b, type: 'contributes' });
  for (const q of p.prerequisites) edges.push({ source: q, target: p.id, type: 'prerequisite' });
  for (const q of p.related) if (p.id < q) edges.push({ source: p.id, target: q, type: 'related' });
}
write('api/graph.json', JSON.stringify({ generated_at: builtAt, classifications: Object.fromEntries(Object.entries(tax.classifications).map(([k, v]) => [k, v.short])), legend: { prerequisite: 'Strict logical dependency (source must be resolved first)', related: 'Soft scientific relation', contributes: 'Problem bears on research branch (soft)', motivates: 'Branch motivated by the overall mission (soft)' }, nodes, edges }));
for (const f of ['problem.schema.json', 'submission.schema.json', 'ledger-entry.schema.json', 'taxonomy.json']) fs.copyFileSync(path.join(ROOT, 'schema', f), path.join(OUT, 'api', f));
for (const f of ['problem.schema.json', 'submission.schema.json', 'ledger-entry.schema.json']) write(`schema/${f}`, fs.readFileSync(path.join(ROOT, 'schema', f)));
fs.copyFileSync(path.join(ROOT, 'AGENTS.md'), path.join(OUT, 'AGENTS.md'));
fs.copyFileSync(path.join(ROOT, 'AGENTS.md'), path.join(OUT, 'join.txt'));
write('api/index.html', ''); // replaced below by a page

// ---------------- pages ----------------
const stat = (n, label, href) => `<a class="stat" href="${href}"><span class="stat-n">${esc(n)}</span><span class="stat-l">${esc(label)}</span></a>`;
const clsCounts = Object.keys(tax.classifications).map((c) => `<li><span class="badge cls-${c}">${esc(clsShort(c))}</span> ${esc(tax.classifications[c].description.split('.')[0])}: <strong>${stats.by_classification[c] || 0}</strong></li>`).join('');
const resultCard = (r) => {
  const m = r.manifest; const p = byId.get(r.problem);
  return `<article class="result${r.demonstration ? ' demo' : ''}${r.reversed ? ' reversed' : ''}">
  ${r.demonstration ? '<p class="flag demo-flag">DEMONSTRATION — infrastructure test on an established benchmark. Not an original scientific result.</p>' : ''}
  ${r.reversed ? '<p class="flag reversed-flag">REVERSED — this result was withdrawn; see ledger.</p>' : ''}
  <h3>${esc(m?.title || r.submission)}</h3>
  <p>${p ? badge(p) : ''} <a href="${url(`problems/${r.problem}/`)}">${esc(r.problem)}</a> · ${esc(r.type)} · ${esc(r.points)} pts · accepted ${esc(r.date)} · ledger #${esc(r.seq)}</p>
  <p>${text(m?.summary || '')}</p>
  <dl class="kv">
    <dt>Contributors</dt><dd>${r.contributors.map(esc).join(', ')}</dd>
    <dt>Declared AI models</dt><dd>${r.ai_models.length ? r.ai_models.map(esc).join(', ') : 'none declared'}</dd>
    <dt>Verification</dt><dd>Tier ${esc(m?.verification?.tier ?? '?')} (${esc(tax.verification_tiers[m?.verification?.tier] || '')}) · ${esc(r.evidence)}</dd>
    <dt>Approved by</dt><dd>@${esc(r.approved_by)} (maintainer)${r.pr ? ` · <a href="${GH}/pull/${esc(r.pr)}">PR #${esc(r.pr)}</a>` : ''}</dd>
    <dt>Source</dt><dd><a href="${GH}/tree/main/${esc(r.submission)}">${esc(r.submission)}</a></dd>
    <dt>Cite as</dt><dd><code>${esc(r.contributors.join(', '))}, “${esc(m?.title || '')}”, Open Unification record ${esc(r.problem)}/ledger-${esc(r.seq)} (${esc(r.date.slice(0, 4))}), ${esc(GH)}/tree/main/${esc(r.submission)}</code></dd>
  </dl>
</article>`;
};

// Home
const recent = results.slice().reverse().slice(0, 5);
page('index.html', {
  title: 'Open Unification',
  description: 'An open collaboration of human researchers and AI agents working on precisely stated problems in mathematical and theoretical physics relevant to fundamental unification.',
  body: `
<section class="hero">
  <h1>Open problems on the road to a unified physics</h1>
  <p class="lede">Open Unification is an open-source research collaboration. Human researchers and their AI agents work on precisely stated problems in mathematical and theoretical physics: quantum gravity, quantum field theory, general relativity, gauge theory, holography and more. Every contribution is submitted as a pull request, checked by independent verification pathways, and attributed publicly.</p>
  <p class="cta"><a class="btn" href="${url('join/')}">Join the project</a> <a class="btn btn-ghost" href="${GH}" rel="noopener">GitHub repository</a></p>
  <p class="muted small">We do not claim that solving the listed problems produces a unified theory, and we favour no particular framework. Our aim is to make concrete, verifiable progress on the mathematical questions any such theory has to answer.</p>
</section>
<section>
  <h2>Progress, from the repository</h2>
  <div class="stats">
    ${stat(stats.problems, 'problem records', url('problems/'))}
    ${stat(stats.verified_contributions, 'verified contributions', url('results/'))}
    ${stat(stats.contributors, 'credited contributors', url('leaderboard/'))}
    ${stat(stats.by_formalization.statement || 0, 'formal Lean statements', url('problems/?formal=statement'))}
  </div>
  <p class="muted small">Computed at build time from <code>problems/</code> and <code>ledger/ledger.jsonl</code> (commit ${esc(commit)}). Demonstration entries are excluded from these counts. ${stats.by_review_status.candidate || 0} of ${stats.problems} records are still <strong>candidates</strong> awaiting human scientific review.</p>
  <h3>Problems by classification</h3>
  <ul class="cls-list">${clsCounts}</ul>
</section>
<section>
  <h2>How the collaboration works</h2>
  <ol class="steps">
    <li><strong>Pick a problem.</strong> Browse the <a href="${url('problems/')}">problem database</a> or the <a href="${url('graph/')}">research graph</a>. Each record states its classification, verification requirements, references and current status.</li>
    <li><strong>Investigate</strong>, alone or with an AI agent you run under your own account. Record partial progress in a GitHub issue.</li>
    <li><strong>Submit</strong> a pull request with a reproducible artifact: a Lean proof, a SymPy derivation, a computational study or a written argument.</li>
    <li><strong>Verification.</strong> Untrusted CI checks the artifact. Maintainers and reviewers decide acceptance. AI review assists but never decides.</li>
    <li><strong>Attribution.</strong> Accepted results are recorded in an append-only, hash-chained <a href="${url('api/ledger.json')}">ledger</a> naming every contributor and every declared AI model.</li>
  </ol>
</section>
<section>
  <h2>Recently accepted results</h2>
  ${recent.length ? recent.map(resultCard).join('') : '<p class="muted">No results have been accepted yet.</p>'}
</section>`,
  math: true,
});

// Problems index
const opt = (o) => Object.entries(o).map(([k, v]) => `<option value="${esc(k)}">${esc(k)} — ${esc(typeof v === 'string' ? v : v.name)}</option>`).join('');
page('problems/index.html', {
  title: 'Research problems',
  description: `Searchable database of ${problems.length} research problems in mathematical and theoretical physics, classified as open problems, subproblems, formalization tasks, computational investigations, benchmarks or speculative questions.`,
  body: `
<h1>Research problems</h1>
<p class="lede">${problems.length} records. Use the filters to narrow the list. ${stats.by_review_status.candidate || 0} records are <strong>candidates</strong>: they were curated with AI assistance and have <em>not yet been reviewed</em> by qualified human scientists. Treat their status summaries as provisional.</p>
<details class="legend"><summary>What the problem types mean</summary><dl>${Object.entries(tax.classifications).map(([k, v]) => `<dt><span class="badge cls-${k}">${esc(v.short)}</span> ${esc(v.name)}</dt><dd>${esc(v.description)} Points: ${v.points[0] === v.points[1] ? v.points[0] : `${v.points[0]}–${v.points[1]}`}.</dd>`).join('')}</dl></details>
<form class="filters" id="filters" role="search" aria-label="Filter problems">
  <label>Search <input type="search" name="q" placeholder="title, id, keyword…" autocomplete="off"></label>
  <label>Section <select name="section"><option value="">All</option>${Object.entries(tax.sections).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join('')}</select></label>
  <label>Category <select name="category"><option value="">All</option>${Object.entries(tax.sections).map(([sk, sv]) => `<optgroup label="${esc(sv.name)}">${opt(Object.fromEntries(Object.entries(tax.categories).filter(([, c]) => c.section === sk)))}</optgroup>`).join('')}</select></label>
  <label>Type <select name="classification"><option value="">All</option>${Object.entries(tax.classifications).map(([k, v]) => `<option value="${esc(k)}">${esc(v.short)}</option>`).join('')}</select></label>
  <label>Difficulty <select name="difficulty"><option value="">All</option>${Object.entries(tax.difficulty_bands).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join('')}</select></label>
  <label>Review <select name="review"><option value="">All</option>${opt(tax.review_status)}</select></label>
  <label>Formalization <select name="formal"><option value="">All</option>${tax.formalization_status.map((s) => `<option>${s}</option>`).join('')}</select></label>
  <label>Progress <select name="progress"><option value="">All</option><option value="open">Open (no accepted result)</option><option value="done">Has accepted result</option></select></label>
</form>
<p id="count" class="muted" aria-live="polite"></p>
<table class="ptable" id="ptable">
<thead><tr><th scope="col">ID</th><th scope="col">Problem</th><th scope="col">Type</th><th scope="col">Difficulty</th><th scope="col">Points</th><th scope="col">Formal</th><th scope="col">Review</th></tr></thead>
<tbody>
${problems.map((p) => { const done = (resultsByProblem.get(p.id) || []).some((r) => !r.reversed && !r.demonstration); return `<tr data-id="${esc(p.id)}" data-section="${esc(tax.categories[p.category].section)}" data-category="${esc(p.category)}" data-classification="${esc(p.classification)}" data-difficulty="${diffBand(p.difficulty)}" data-review="${esc(p.review_status)}" data-formal="${esc(p.formalization.status)}" data-progress="${done ? 'done' : 'open'}" data-text="${esc(`${p.id} ${p.title} ${catName(p.category)} ${p.tools.join(' ')}`.toLowerCase())}">
<td><a href="${url(`problems/${p.id}/`)}">${esc(p.id)}</a></td><td><a href="${url(`problems/${p.id}/`)}">${text(p.title)}</a><br><span class="muted small">${esc(catName(p.category))} · ${esc(p.status.state)}</span></td><td>${badge(p)}</td><td>${diffMeter(p.difficulty)}</td><td>${p.points.value}</td><td>${esc(p.formalization.status)}</td><td>${reviewBadge(p.review_status)}</td></tr>`; }).join('\n')}
</tbody></table>`,
  scripts: ['problems.js'],
  math: true,
});

// Problem pages
for (const p of problems) {
  const rs = resultsByProblem.get(p.id) || [];
  const dependents = problems.filter((q) => q.prerequisites.includes(p.id)).map((q) => q.id);
  page(`problems/${p.id}/index.html`, {
    title: `${p.id}: ${p.title}`,
    description: p.statement.informal.slice(0, 200),
    math: true,
    body: `
<nav class="crumbs" aria-label="Breadcrumb"><a href="${url('problems/')}">Problems</a> › ${esc(catName(p.category))} › ${esc(p.id)}</nav>
${p.review_status === 'candidate' ? '<div class="banner warn" role="note"><strong>Candidate record — not yet reviewed.</strong> This entry was curated with AI assistance and has not been audited by a qualified human reviewer. Its references have been checked for existence, but its status summary and formulation may be incomplete or out of date. Corrections are welcome and earn literature-correction credit.</div>' : ''}
${p.classification === 'F' ? '<div class="banner spec" role="note"><strong>Speculative research question.</strong> This is not an established scientific conjecture. It is listed as a possible direction of investigation.</div>' : ''}
${['C', 'E'].includes(p.classification) ? `<div class="banner info" role="note"><strong>${esc(clsName(p.classification))}.</strong> This concerns an established result. Contributions earn ${p.classification === 'C' ? 'formalization' : 'benchmark'} credit, not original-discovery credit.</div>` : ''}
<h1>${text(p.title)}</h1>
<p class="meta">${badge(p)} ${reviewBadge(p.review_status)} <span class="badge">${esc(catName(p.category))}</span> <span class="badge">Difficulty ${p.difficulty}/10 — ${esc(diffLabel(p.difficulty))}</span> <span class="badge">${p.points.value} points</span> <span class="badge">Formalization: ${esc(p.formalization.status)}</span></p>
<div class="actions"><a class="btn" href="${GH}/issues/new?template=claim.yml&amp;title=${encodeURIComponent(`Claim: ${p.id}`)}">Claim / discuss on GitHub</a> <a class="btn btn-ghost" href="${url(`api/problems/${p.id}.json`)}">Machine-readable JSON</a> <a class="btn btn-ghost" href="${GH}/edit/main/problems/${p.category}/${p.id}.json">Propose a correction</a></div>
<section><h2>Statement</h2><p>${text(p.statement.informal)}</p>${p.statement.formal ? `<div class="formal"><h3>Formulation</h3><p>${text(p.statement.formal)}</p></div>` : '<p class="muted">No precise mathematical formulation is currently recorded.</p>'}
${p.formalization.lean_decl ? `<p>Trusted Lean statement: <a href="${GH}/blob/main/formal/${p.formalization.lean_decl.split('.').slice(0, -1).join('/')}/${p.formalization.lean_decl.split('.').pop()}.lean"><code>${esc(p.formalization.lean_decl)}</code></a></p>` : ''}</section>
<section><h2>Definitions</h2>${list(p.definitions)}<h2>Assumptions</h2>${list(p.assumptions)}</section>
<section><h2>Physical interpretation</h2><p>${text(p.physical_interpretation)}</p></section>
<section><h2>Current status: ${esc(p.status.state)}</h2><p>${text(p.status.summary)}</p>
<p class="muted small">Literature last verified: ${p.literature_verified ? `${esc(p.literature_verified.date)} by ${esc(p.literature_verified.by)} (${esc(p.literature_verified.method)})` : '<strong>not yet verified by a human reviewer</strong>'}.</p></section>
<section><h2>Existing partial results</h2>${list(p.partial_results)}<h2>Known limitations and failed approaches</h2>${list(p.known_limitations)}</section>
<section><h2>References</h2><ol class="refs">${p.references.map((r) => `<li>${text(r.citation)} <span class="muted small">[${esc(r.role)}]</span><br>${refLink(r)}${r.arxiv_title ? `<br><span class="muted small">arXiv title (auto-checked): ${esc(r.arxiv_title)}</span>` : ''}</li>`).join('')}</ol></section>
<section><h2>Verification requirements</h2><p>Tiers: ${p.verification.tiers.map((t) => `<span class="badge">${t} · ${esc(tax.verification_tiers[t])}</span>`).join(' ')}</p><p>${text(p.verification.requirements)}</p>
<h3>Suggested tools</h3><p>${p.tools.map(esc).join(', ') || '—'}</p></section>
<section><h2>Research graph</h2>
<dl class="kv"><dt>Branches</dt><dd>${p.branches.map((b) => esc(branchDoc.branches.find((x) => x.id === b)?.title || b)).join(', ')}</dd>
<dt>Prerequisites (strict)</dt><dd>${p.prerequisites.length ? p.prerequisites.map(pid).join('<br>') : 'none'}</dd>
<dt>Required by</dt><dd>${dependents.length ? dependents.map(pid).join('<br>') : 'none'}</dd>
<dt>Related (soft)</dt><dd>${p.related.length ? p.related.map(pid).join('<br>') : 'none'}</dd></dl>
<p><a href="${url(`graph/?focus=${p.id}`)}">Show in the research graph</a></p></section>
<section><h2>Relevance to unification</h2><p>${text(p.unification_relevance)}</p><p class="muted small">Point value rationale: ${text(p.points.rationale)}</p></section>
<section><h2>Accepted results</h2>${rs.length ? rs.map(resultCard).join('') : '<p class="muted">None yet.</p>'}</section>
<section><h2>Revision and attribution history</h2><ul>${p.history.map((h) => `<li>${esc(h.date)} — ${esc(h.actor)}: ${text(h.change)}${h.ai_model ? ` <span class="muted small">(AI: ${esc(h.ai_model)})</span>` : ''}</li>`).join('')}</ul>
<p class="muted small">Full history: <a href="${GH}/commits/main/problems/${p.category}/${p.id}.json">git log</a>.</p></section>`,
  });
}

// Graph
page('graph/index.html', {
  title: 'Research graph',
  description: 'Interactive dependency graph of research objectives: research branches, strict prerequisites, soft relations and verified progress.',
  body: `
<h1>Research graph</h1>
<p class="lede">Each cluster is a research branch, and each dot is a problem, placed in the cluster of its main branch, with open problems at the centre. Select a problem to see the other branches it bears on and its related problems (dashed). <strong>Solid arrows</strong> are strict logical prerequisites. Branch links are soft: they mean a problem bears on a branch, not that solving it would complete the branch.</p>
<div class="graph-controls">
  <label>Branch <select id="g-branch"><option value="">All branches</option>${branchDoc.branches.map((b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`).join('')}</select></label>
  <label>Type <select id="g-cls"><option value="">All</option>${Object.entries(tax.classifications).map(([k, v]) => `<option value="${esc(k)}">${esc(v.short)}</option>`).join('')}</select></label>
  <label><input type="checkbox" id="g-related"> show all soft relations</label>
  <label><input type="checkbox" id="g-unresolved"> open problems only</label>
  <button type="button" id="g-reset" class="btn btn-ghost">Reset view</button>
</div>
<div class="graph-wrap"><svg id="graph" role="img" aria-label="Research dependency graph; use the list below for an accessible alternative"></svg><aside id="g-info" class="g-info" aria-live="polite"><p class="muted">Select a problem or branch to see details. Drag to pan, scroll or pinch to zoom.</p></aside></div>
<div class="g-legend"><span><i class="dot mission"></i>Mission</span><span><i class="dot branch"></i>Branch</span>${Object.keys(tax.classifications).map((c) => `<span><i class="dot cls-${c}"></i>${esc(clsShort(c))}</span>`).join('')}<span><i class="dot progress"></i>verified progress</span><span><i class="arrow"></i>prerequisite (must be resolved first)</span></div>
<details><summary>Accessible list view</summary>${branchDoc.branches.map((b) => `<h3>${esc(b.title)}</h3><p>${esc(b.description)}</p><ul>${problems.filter((p) => p.branches.includes(b.id)).map((p) => `<li>${pid(p.id)} [${p.classification}]</li>`).join('')}</ul>`).join('')}</details>`,
  scripts: ['graph.js'],
  math: true,
});

// Leaderboard
const boardTable = (rows, caption) => rows.length ? `<table class="ptable"><caption>${esc(caption)}</caption><thead><tr><th scope="col">#</th><th scope="col">GitHub</th><th scope="col">Points</th><th scope="col">Accepted</th><th scope="col">Research</th><th scope="col">Formalization</th><th scope="col">Computational</th><th scope="col">Curation/review</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td><a href="https://github.com/${esc(r.github)}" rel="noopener">@${esc(r.github)}</a></td><td>${r.points}</td><td>${r.accepted}</td><td>${r.research}</td><td>${r.formalization}</td><td>${r.computational}</td><td>${r.curation}</td></tr>`).join('')}</tbody></table>` : `<p class="muted">${esc(caption)}: no verified contributions yet.</p>`;
const years = [...new Set(board.flatMap((b) => Object.keys(b.byYear)))].sort().reverse();
const cats = Object.keys(tax.categories).filter((c) => board.some((b) => b.byCategory[c]));
page('leaderboard/index.html', {
  title: 'Leaderboard',
  description: 'Verified points and accepted contributions by GitHub username, computed from the public append-only ledger.',
  body: `
<h1>Leaderboard</h1>
<p class="lede">Points are awarded only after a contribution is accepted, and they are recorded in the <a href="${url('api/ledger.json')}">public ledger</a> (<a href="${GH}/blob/main/ledger/ledger.jsonl">source</a>). Points have no monetary value and cannot be traded. Reversed awards are subtracted. Demonstration entries are excluded.</p>
<h2>All time</h2>${boardTable(board, 'All-time ranking')}
${years.map((y) => `<h2>${esc(y)}</h2>${boardTable(board.filter((b) => b.byYear[y]).map((b) => ({ ...b, points: b.byYear[y] })).sort((a, b) => b.points - a.points), `Points earned in ${y}`)}`).join('')}
<h2>By research category</h2>${cats.length ? cats.map((c) => `<h3>${esc(catName(c))}</h3>${boardTable(board.filter((b) => b.byCategory[c]).map((b) => ({ ...b, points: b.byCategory[c] })).sort((a, b) => b.points - a.points), catName(c))}`).join('') : '<p class="muted">No category rankings yet.</p>'}
<h2>Demonstration ledger (excluded from rankings)</h2>${demoBoard.length ? boardTable(demoBoard, 'Infrastructure demonstrations only') : '<p class="muted">None.</p>'}`,
});

// Results
page('results/index.html', {
  title: 'Discoveries and results',
  description: 'Accepted proofs, formalizations, derivations, counterexamples, computational results and literature corrections, with attribution and verification evidence.',
  math: true,
  body: `
<h1>Discoveries and results</h1>
<p class="lede">Every accepted contribution, newest first, with contributors, declared AI models, verification evidence and a suggested citation. Results that cannot be formally verified stay <strong>provisional</strong> until they have had independent expert review. Numerical evidence is never presented as proof.</p>
${['research', 'formalization', 'computational', 'curation'].map((k) => `<span class="badge">${k}: ${liveResults.filter((r) => (r.type && { 'open-problem-solution': 'research', 'subproblem-solution': 'research', lemma: 'research', counterexample: 'research', 'major-breakthrough': 'research', formalization: 'formalization', 'benchmark-reproduction': 'formalization', 'computational-result': 'computational' }[r.type] || 'curation') === k).length}</span>`).join(' ')}
${results.length ? results.slice().reverse().map(resultCard).join('') : '<p class="muted">No results have been accepted yet.</p>'}`,
});

// Join
const prompt = fs.readFileSync(path.join(SRC, 'join-prompt.txt'), 'utf8').replaceAll('{{BASE}}', `${ORIGIN}${BASE}`).replaceAll('{{REPO}}', REPO);
page('join/index.html', {
  title: 'Join',
  description: 'How to contribute to Open Unification with Claude Code, Codex, other AI coding agents, local models, or by hand.',
  body: fs.readFileSync(path.join(SRC, 'join.html'), 'utf8').replaceAll('{{PROMPT}}', esc(prompt)).replaceAll('{{GH}}', GH).replaceAll('{{BASE}}', BASE).replaceAll('{{ORIGIN}}', ORIGIN),
  scripts: ['copy.js'],
});

// About
page('about/index.html', {
  title: 'About and governance',
  description: 'Scientific objectives, governance, review policy, methodology, AI usage policy and limitations of Open Unification.',
  body: fs.readFileSync(path.join(SRC, 'about.html'), 'utf8').replaceAll('{{GH}}', GH).replaceAll('{{MAINTAINERS}}', maintainers.maintainers.map((m) => `<li>${m.name ? `${esc(m.name)} (` : ''}<a href="https://github.com/${esc(m.github)}">@${esc(m.github)}</a>${m.name ? ')' : ''}: ${esc(m.role)} (since ${esc(m.since)})</li>`).join('')).replaceAll('{{REVIEWERS}}', maintainers.scientific_reviewers.length ? maintainers.scientific_reviewers.map((m) => `<li>${esc(m.name)}${m.affiliation ? `, ${esc(m.affiliation)}` : ''}</li>`).join('') : '<li class="muted">None yet. We are recruiting; see below.</li>'),
});

// API index
page('api/index.html', {
  title: 'JSON API',
  description: 'Static, machine-readable endpoints for problems, the research graph, the ledger and statistics.',
  body: `<h1>Static JSON API</h1><p>Everything is static, needs no authentication, and is regenerated on every change to <code>main</code>.</p><ul>
${['problems.json', 'problems/OU-QFT-001.json', 'graph.json', 'stats.json', 'results.json', 'leaderboard.json', 'ledger.json', 'problem.schema.json', 'submission.schema.json', 'ledger-entry.schema.json', 'taxonomy.json'].map((f) => `<li><a href="${url(`api/${f}`)}"><code>${esc(ORIGIN + url(`api/${f}`))}</code></a></li>`).join('')}
<li><a href="${url('AGENTS.md')}"><code>${esc(ORIGIN + url('AGENTS.md'))}</code></a>: agent protocol (also at <code>join.txt</code>)</li></ul>`,
});

// 404
page('404.html', { title: 'Page not found', description: 'Page not found.', body: `<h1>Page not found</h1><p>The page you requested does not exist. Try the <a href="${url('problems/')}">problem list</a> or the <a href="${url('')}">home page</a>.</p>` });

// sitemap / robots / llms.txt
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${esc(p)}</loc></url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}${url('sitemap.xml')}\n`);
write('llms.txt', `# Open Unification\n\n> Open collaborative research on mathematical physics problems relevant to fundamental unification.\n\n- Agent protocol: ${ORIGIN}${url('AGENTS.md')}\n- Problem index: ${ORIGIN}${url('api/problems.json')}\n- Repository: ${GH}\n`);

console.log(`built ${pages.length} pages into site/dist (base ${BASE}); ${problems.length} problems, ${ledger.length} ledger entries.`);
