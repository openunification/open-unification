#!/usr/bin/env node
// Validates the entire research database: problem records, graph, submissions and the points ledger.
// Exit code 1 on any error. Usage: node tools/validate.mjs [--quiet]
import path from 'node:path';
import fs from 'node:fs';
import { validate } from './lib/schema.mjs';
import { entryHash } from './lib/ledger.mjs';
import { ROOT, readJSON, loadProblems, loadLedger, loadSubmissions } from './lib/data.mjs';

const quiet = process.argv.includes('--quiet');
const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

const tax = readJSON('schema/taxonomy.json');
const problemSchema = readJSON('schema/problem.schema.json');
const submissionSchema = readJSON('schema/submission.schema.json');
const ledgerSchema = readJSON('schema/ledger-entry.schema.json');
const branches = readJSON('graph/branches.json');
const maintainers = readJSON('governance/maintainers.json');
const branchIds = new Set(branches.branches.map((b) => b.id));
const retired = new Set(readJSON('governance/retired-ids.json').retired.map((r) => r.id));

// ---------- problems ----------
const problems = loadProblems();
const byId = new Map();
for (const { file, rec } of problems) {
  for (const e of validate(problemSchema, rec)) err(`${file}: ${e}`);
  if (!rec.id) continue;
  if (byId.has(rec.id)) err(`${file}: duplicate id ${rec.id} (also ${byId.get(rec.id).file})`);
  if (retired.has(rec.id)) err(`${file}: ${rec.id} is a retired identifier and may never be reused`);
  byId.set(rec.id, { file, rec });
  const expected = `problems/${rec.category}/${rec.id}.json`;
  if (file !== expected) err(`${file}: must be located at ${expected}`);
  if (rec.id.split('-')[1] !== rec.category) err(`${file}: id prefix does not match category ${rec.category}`);

  const cls = tax.classifications[rec.classification];
  if (cls && rec.points) {
    const [lo, hi] = cls.points;
    if (rec.points.value < lo || rec.points.value > hi) err(`${file}: points ${rec.points.value} outside ${rec.classification} range [${lo}, ${hi}]`);
  }
  // Integrity rules
  if (rec.classification === 'F' && rec.status?.state !== 'speculative') err(`${file}: class F must have status.state "speculative"`);
  if (rec.classification !== 'F' && rec.status?.state === 'speculative') err(`${file}: only class F may be "speculative"`);
  if (['C', 'E'].includes(rec.classification) && rec.status?.state !== 'established-result') err(`${file}: class ${rec.classification} concerns an established result; status.state must be "established-result"`);
  if (['A', 'B'].includes(rec.classification) && !['open', 'partially-resolved'].includes(rec.status?.state)) err(`${file}: class ${rec.classification} must be open or partially-resolved (move resolved problems to C/E)`);
  if (['A', 'B', 'C', 'E'].includes(rec.classification) && !rec.statement?.formal) warn(`${file}: no formal statement`);
  if (rec.review_status !== 'candidate' && !rec.literature_verified) err(`${file}: review_status "${rec.review_status}" requires literature_verified`);
  for (const r of rec.references || []) {
    if (!r.arxiv && !r.doi && !r.url) err(`${file}: reference "${r.citation.slice(0, 50)}..." needs arxiv, doi or url`);
  }
  for (const b of rec.branches || []) if (!branchIds.has(b)) err(`${file}: unknown branch ${b}`);
  if (rec.formalization?.status !== 'none' && rec.formalization?.status !== 'definitions-needed' && !rec.formalization?.lean_decl) err(`${file}: formalization status ${rec.formalization.status} requires lean_decl`);
  if (rec.formalization?.lean_decl) {
    const leanFile = path.join(ROOT, 'formal', 'OpenUnification', 'Statements', `${rec.id.replaceAll('-', '_')}.lean`);
    if (!fs.existsSync(leanFile)) err(`${file}: lean_decl set but trusted statement file ${path.relative(ROOT, leanFile)} missing`);
  }
  // Content hygiene: reject active content in text fields (rendered escaped anyway; defence in depth)
  const text = JSON.stringify(rec);
  if (/<\s*(script|iframe|object|embed|style)\b/i.test(text) || /javascript:/i.test(text)) err(`${file}: contains disallowed markup`);
}

// cross references and cycles
for (const [id, { file, rec }] of byId) {
  for (const k of ['prerequisites', 'related']) {
    for (const ref of rec[k] || []) {
      if (ref === id) err(`${file}: ${k} contains itself`);
      else if (!byId.has(ref)) err(`${file}: ${k} references unknown ${ref}`);
    }
  }
}
{
  const state = new Map();
  const visit = (id, stack) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { err(`prerequisite cycle: ${[...stack, id].join(' -> ')}`); return; }
    state.set(id, 1);
    for (const p of byId.get(id)?.rec.prerequisites || []) if (byId.has(p)) visit(p, [...stack, id]);
    state.set(id, 2);
  };
  for (const id of byId.keys()) visit(id, []);
}

// ---------- submissions ----------
const subs = loadSubmissions();
const subByDir = new Map();
for (const { file, dir, rec } of subs) {
  for (const e of validate(submissionSchema, rec)) err(`${file}: ${e}`);
  subByDir.set(dir, rec);
  const parts = dir.split('/');
  if (parts.length !== 3) err(`${file}: submissions must live at submissions/<PROBLEM-ID>/<login>-<slug>/`);
  if (parts[1] !== rec.problem) err(`${file}: directory ${parts[1]} does not match problem ${rec.problem}`);
  if (!byId.has(rec.problem)) err(`${file}: unknown problem ${rec.problem}`);
  if (rec.submitter && !parts[2]?.toLowerCase().startsWith(rec.submitter.toLowerCase() + '-')) err(`${file}: directory must start with submitter login "${rec.submitter}-"`);
  const art = rec.verification?.artifact;
  if (art && !fs.existsSync(path.join(ROOT, dir, art))) err(`${file}: verification artifact ${art} missing`);
  const prob = byId.get(rec.problem)?.rec;
  if (prob && rec.novelty === 'claimed-new' && !tax.classifications[prob.classification].discovery_credit) err(`${file}: problem ${prob.id} is class ${prob.classification}; original-discovery claims are not possible`);
}

// ---------- ledger ----------
const ledger = loadLedger();
let prev = 'GENESIS';
const awarded = new Map(); // submission -> seq
const reversed = new Set();
const maintainerSet = new Set(maintainers.maintainers.map((m) => m.github.toLowerCase()));
ledger.forEach((entry, i) => {
  const where = `ledger.jsonl#${i + 1}`;
  for (const e of validate(ledgerSchema, entry)) err(`${where}: ${e}`);
  if (entry.seq !== i + 1) err(`${where}: seq must be ${i + 1}`);
  if (entry.prev_hash !== prev) err(`${where}: prev_hash mismatch (chain broken)`);
  prev = entryHash(entry);
  if (!maintainerSet.has(String(entry.approved_by).toLowerCase())) err(`${where}: approved_by ${entry.approved_by} is not a listed maintainer`);
  if (entry.recipients) {
    const total = entry.recipients.reduce((s, r) => s + r.share, 0);
    if (Math.abs(total - 1) > 1e-9) err(`${where}: recipient shares must sum to 1`);
  }
  if (entry.action === 'award') {
    if (awarded.has(entry.submission)) err(`${where}: submission ${entry.submission} already awarded at seq ${awarded.get(entry.submission)} (double counting)`);
    awarded.set(entry.submission, entry.seq);
    const range = tax.contribution_types[entry.type];
    if (range && entry.type !== 'major-breakthrough' && (entry.points < range[0] || entry.points > range[1])) err(`${where}: ${entry.points} points outside ${entry.type} range ${range}`);
    const prob = byId.get(entry.problem)?.rec;
    if (!prob) err(`${where}: unknown problem ${entry.problem}`);
    else if (entry.type !== 'major-breakthrough' && entry.points > Math.max(prob.points.value, range ? range[0] : 0)) err(`${where}: ${entry.points} points exceeds problem ${prob.id} value ${prob.points.value}`);
    if (!subByDir.has(entry.submission)) err(`${where}: submission ${entry.submission} does not exist in repository`);
    if (prob && ['open-problem-solution', 'subproblem-solution'].includes(entry.type) && !tax.classifications[prob.classification].discovery_credit) err(`${where}: ${entry.type} cannot be awarded on class ${prob.classification}`);
  } else if (entry.action === 'reversal') {
    const target = ledger[entry.reverses - 1];
    if (!target || target.action !== 'award') err(`${where}: reverses must reference an award`);
    else if (reversed.has(entry.reverses)) err(`${where}: award ${entry.reverses} already reversed`);
    else if (entry.points !== -target.points) err(`${where}: reversal points must be ${-target.points}`);
    reversed.add(entry.reverses);
  }
});

// ---------- report ----------
const counts = {};
for (const { rec } of byId.values()) counts[rec.category] = (counts[rec.category] || 0) + 1;
if (!quiet) {
  for (const w of warnings) console.log(`warn: ${w}`);
  console.log(`problems: ${byId.size} ${JSON.stringify(counts)}; submissions: ${subs.length}; ledger entries: ${ledger.length}`);
}
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`\n${errors.length} error(s).`);
  process.exit(1);
} else if (!quiet) console.log('OK: database valid.');
