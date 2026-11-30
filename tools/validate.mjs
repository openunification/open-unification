#!/usr/bin/env node
// Validates the entire research database: problem records, graph, submissions and the points ledger.
// Exit code 1 on any error. Usage: node tools/validate.mjs [--quiet]
import path from 'node:path';
import fs from 'node:fs';
import { validate } from './lib/schema.mjs';
import { entryHash } from './lib/ledger.mjs';
import { ROOT, readJSON, loadProblems, loadLedger, loadSubmissions } from './lib/data.mjs';
import { validateNotebooks, validateProfiles, validateReservationPolicy } from './lib/notebooks.mjs';
import { validateProposals, validateProblemExtensions } from './lib/proposals.mjs';
import { validateCommunity } from './lib/community.mjs';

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

// ---------- research notebooks, contributor profiles, reservation policy ----------
const notebooks = validateNotebooks(new Set(byId.keys()), err);
const profiles = validateProfiles(err);
validateReservationPolicy(tax, err);
const notebookEntries = new Set(notebooks.flatMap((nb) => nb.entries.map((e) => e.path)));
const { proposals, admitted } = validateProposals({ tax, byId, maintainers, err, warn });
validateProblemExtensions({ byId, maintainers, admitted, err });
const proposalByFile = new Map(proposals.map((p) => [p.file, p.rec]));
const notebookEntryRecs = new Map(notebooks.flatMap((nb) => nb.entries.map((e) => [e.path, e.rec])));
validateCommunity({ profiles, maintainers, err, ledger: loadLedger(), subByDir: null });
for (const { file, rec } of subs) {
  for (const b of rec.builds_on || []) {
    if (b.startsWith('notebooks/') && !notebookEntries.has(b)) err(`${file}: builds_on ${b} does not exist`);
    if (b.startsWith('submissions/') && !subByDir.has(b)) err(`${file}: builds_on ${b} does not exist`);
  }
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
    const logins = entry.recipients.map((r) => String(r.github).toLowerCase());
    if (new Set(logins).size !== logins.length) err(`${where}: duplicate recipients (audit M5)`);
    if (entry.recipients.some((r) => !(r.share > 0))) err(`${where}: every recipient share must be positive`);
  }
  if (entry.action === 'award') {
    if (awarded.has(entry.submission)) err(`${where}: submission ${entry.submission} already awarded at seq ${awarded.get(entry.submission)} (double counting)`);
    awarded.set(entry.submission, entry.seq);
    if (entry.reverses != null) err(`${where}: an award must not carry "reverses"`);
    const range = tax.contribution_types[entry.type];
    if (!range) err(`${where}: unknown contribution type "${entry.type}" (audit M7)`);
    if (!(entry.points > 0)) err(`${where}: award points must be positive (audit M7)`);
    if (range && entry.type !== 'major-breakthrough' && (entry.points < range[0] || entry.points > range[1])) err(`${where}: ${entry.points} points outside ${entry.type} range ${range}`);
    const prob = byId.get(entry.problem)?.rec;
    if (!prob) err(`${where}: unknown problem ${entry.problem}`);
    else if (entry.type !== 'major-breakthrough' && entry.points > Math.max(prob.points.value, range ? range[0] : 0)) err(`${where}: ${entry.points} points exceeds problem ${prob.id} value ${prob.points.value}`);
    if (prob && entry.type === 'major-breakthrough' && prob.classification !== 'A') err(`${where}: major-breakthrough awards are only possible on class A problems (audit M7)`);
    if (prob && entry.type === 'major-breakthrough' && entry.points > 10 * tax.classifications.A.points[1]) err(`${where}: major-breakthrough award exceeds the hard cap of ${10 * tax.classifications.A.points[1]}`);
    // Accepted problem proposals and exceptional research handoffs are credited from their own records.
    let sub = subByDir.get(entry.submission);
    if (entry.submission.startsWith('proposals/')) {
      const pr = proposalByFile.get(entry.submission);
      if (entry.type !== 'problem-proposal') err(`${where}: a proposal can only be credited as problem-proposal`);
      if (!pr) err(`${where}: proposal ${entry.submission} does not exist`);
      else if (pr.status !== 'accepted' || !pr.review.admitted_as) err(`${where}: only accepted, admitted proposals can be credited (no points for submitting a problem)`);
      sub = pr ? { problem: pr.review.admitted_as, demonstration: false } : null;
      if (pr) for (const r of entry.recipients || []) if (!pr.attribution.contributors.some((c) => String(c.github || '').toLowerCase() === String(r.github).toLowerCase())) err(`${where}: recipient ${r.github} is not credited in the proposal's attribution`);
    } else if (entry.submission.startsWith('notebooks/')) {
      const ne = notebookEntryRecs.get(entry.submission);
      if (entry.type !== 'research-handoff') err(`${where}: a notebook entry can only be credited as research-handoff`);
      sub = ne ? { problem: ne.problem, demonstration: false } : null;
    } else if (['problem-proposal', 'research-handoff'].includes(entry.type)) err(`${where}: ${entry.type} awards must reference a proposal or notebook entry`);
    if (!sub) err(`${where}: submission ${entry.submission} does not exist in repository`);
    else {
      if (sub.problem !== entry.problem) err(`${where}: ledger problem ${entry.problem} does not match submission manifest ${sub.problem}`);
      if (Boolean(sub.demonstration) !== Boolean(entry.demonstration)) err(`${where}: demonstration flag must match the submission manifest (audit L6)`);
    }
    // Attribution of earlier results this award uses (builds_on) and documentation (notebook entries; no points for notes).
    for (const b of entry.builds_on || []) {
      const t = ledger[b - 1];
      if (!(b < entry.seq) || !t || t.action !== 'award') { err(`${where}: builds_on ${b} must reference an earlier award`); continue; }
      const near = new Set([entry.problem, ...(prob?.prerequisites || []), ...(prob?.related || [])]);
      if (!near.has(t.problem)) err(`${where}: builds_on ${b} is on ${t.problem}, which is not this problem or one of its prerequisites/related problems`);
    }
    for (const n of entry.notebook || []) if (!notebookEntries.has(n)) err(`${where}: notebook entry ${n} does not exist`);
    if (prob && ['open-problem-solution', 'subproblem-solution'].includes(entry.type) && !tax.classifications[prob.classification].discovery_credit) err(`${where}: ${entry.type} cannot be awarded on class ${prob.classification}`);
    // Self-approval: a maintainer may not approve points for themselves, except labelled infrastructure demonstrations (audit L2).
    if (!entry.demonstration && entry.recipients?.some((r) => String(r.github).toLowerCase() === String(entry.approved_by).toLowerCase())) err(`${where}: self-approval is not allowed; another maintainer must approve`);
  } else if (entry.action === 'reversal') {
    const target = entry.reverses >= 1 && entry.reverses < entry.seq ? ledger[entry.reverses - 1] : null;
    if (!target || target.action !== 'award') err(`${where}: reverses must reference an earlier award`);
    else if (reversed.has(entry.reverses)) err(`${where}: award ${entry.reverses} already reversed`);
    else {
      if (entry.points !== -target.points) err(`${where}: reversal points must be ${-target.points}`);
      // A reversal must debit exactly the original recipients with the original shares (audit M6).
      const norm = (rs) => JSON.stringify((rs || []).map((r) => [String(r.github).toLowerCase(), r.share]).sort());
      if (norm(entry.recipients) !== norm(target.recipients)) err(`${where}: reversal recipients must equal those of award #${entry.reverses}`);
      for (const k of ['submission', 'problem', 'type', 'demonstration']) if (entry[k] !== target[k]) err(`${where}: reversal ${k} must equal that of award #${entry.reverses}`);
    }
    reversed.add(entry.reverses);
  }
});
// Anchor the head of the chain so that editing the final entry is also detected (audit L1).
{
  const headFile = path.join(ROOT, 'ledger', 'HEAD');
  const head = fs.existsSync(headFile) ? fs.readFileSync(headFile, 'utf8').trim() : 'GENESIS';
  const expected = ledger.length ? `${ledger.length} ${prev}` : 'GENESIS';
  if (head !== expected) err(`ledger/HEAD is "${head}" but the ledger hashes to "${expected}" (entries edited, or HEAD not updated by tools/ou.mjs)`);
}

// ---------- report ----------
const counts = {};
for (const { rec } of byId.values()) counts[rec.category] = (counts[rec.category] || 0) + 1;
if (!quiet) {
  for (const w of warnings) console.log(`warn: ${w}`);
  console.log(`problems: ${byId.size} ${JSON.stringify(counts)}; submissions: ${subs.length}; notebooks: ${notebooks.length}; proposals: ${proposals.length}; profiles: ${profiles.length}; ledger entries: ${ledger.length}`);
}
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`\n${errors.length} error(s).`);
  process.exit(1);
} else if (!quiet) console.log('OK: database valid.');
