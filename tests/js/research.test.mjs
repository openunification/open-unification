// Proposal validation and review authorization, attribution, dependency relations, duplicate detection, activity feed,
// research impact and exportable records.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tokens, buildIndex, label } from '../../tools/lib/similarity.mjs';
import { buildActivity, atom } from '../../tools/lib/activity.mjs';
import { allResearchers, bibtex } from '../../tools/lib/researchers.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tax = JSON.parse(fs.readFileSync(path.join(REPO, 'schema', 'taxonomy.json'), 'utf8'));

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ou-prop-'));
  for (const p of ['tools', 'schema', 'governance', 'graph', 'formal/OpenUnification', 'problems']) fs.cpSync(path.join(REPO, p), path.join(dir, p), { recursive: true });
  fs.mkdirSync(path.join(dir, 'ledger'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ledger', 'ledger.jsonl'), '');
  fs.mkdirSync(path.join(dir, 'proposals'));
  return dir;
}
const validate = (dir) => spawnSync(process.execPath, ['tools/validate.mjs'], { cwd: dir, encoding: 'utf8' });
const writeJ = (dir, p, v) => fs.writeFileSync(path.join(dir, p), JSON.stringify(v, null, 2) + '\n');
const readJ = (dir, p) => JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8'));

const base = () => ({
  id: 'erin-gap', status: 'submitted', proposer: 'erin', kind: 'open-problem', title: 'Positivity of a test functional on a fixture space', category: 'MP', classification: 'A', parent: null,
  statement: { formal: 'Is $F(x) > 0$ for every $x$ in $X$?', accessible: 'Whether a certain functional is always positive; this is a test fixture, not a real problem.' },
  significance: 'Fixture significance text long enough for the schema check.', definitions: [], assumptions: [], resolution_criteria: 'A proof of positivity or an explicit counterexample.',
  prerequisite_knowledge: [], references: [{ citation: 'Fixture origin', arxiv: '1111.22222', role: 'original-formulation' }, { citation: 'Fixture survey', arxiv: '2222.33333', role: 'open-status' }],
  prior_attempts: [], related_problems: [], dependencies: [], verification: { tiers: [4], methodology: 'Written proof reviewed by a referee.' },
  estimates: { difficulty: 6, difficulty_uncertainty: 'high', effort: 'months', effort_uncertainty: 'high' },
  attribution: { literature_origin: 'Fixture Author, 1999', original_to_proposer: false, contributors: [{ name: 'erin', github: 'erin', role: 'added-to-open-unification', share: 1 }] },
  ai_models: [], review: { history: [], checklist: { precise: null, unresolved: null, literature_supports_status: null, not_duplicate: null, meaningful: null, coherent_assumptions: null, adequate_resolution_criteria: null, classification_correct: null, dependencies_accurate: null }, scientific_approval: null, admitted_as: null },
  license_agreement: true,
});

test('proposal validation: attribution, review authorization, dependencies and status', () => {
  const d = sandbox();
  const f = 'proposals/erin-gap.json';
  const check = (rec, re, msg) => { writeJ(d, f, rec); const v = validate(d); if (re) assert.match(v.stderr, re, msg); else assert.equal(v.status, 0, v.stderr); };
  check(base(), null);
  const b = base;
  // Identity and naming.
  check({ ...b(), proposer: 'frank' }, /file name must start with the proposer's login/);
  // Attribution: a literature question needs its origin; the uploader is never its original author.
  check({ ...b(), attribution: { ...b().attribution, literature_origin: null } }, /literature_origin is required/);
  check({ ...b(), references: b().references.filter((r) => r.role !== 'original-formulation') }, /cite the original formulation/);
  check({ ...b(), attribution: { ...b().attribution, contributors: [{ name: 'erin', github: 'erin', role: 'refined-formulation', share: 1 }] } }, /must include the proposer/);
  check({ ...b(), attribution: { literature_origin: 'X', original_to_proposer: true, contributors: b().attribution.contributors } }, /original_to_proposer is true but a literature origin is given/);
  // Open problems need support for their open status.
  check({ ...b(), references: b().references.filter((r) => r.role !== 'open-status') }, /needs a reference supporting its open status/);
  // Classes must match kinds; subproblems need parents.
  check({ ...b(), classification: 'E' }, /must have classification/);
  check({ ...b(), kind: 'subproblem', classification: 'B' }, /a subproblem needs "parent"/);
  // Strong dependencies need a mathematical justification.
  check({ ...b(), dependencies: [{ target: 'OU-MP-001', kind: 'sufficient-condition-for', justification: 'because' }] }, /needs a mathematical justification/);
  check({ ...b(), dependencies: [{ target: 'OU-MP-999', kind: 'heuristic-relation', justification: 'loosely related' }] }, /dependency target OU-MP-999 does not exist/);
  // Review: only reviewers act; proposers never decide; status follows the review history.
  check({ ...b(), review: { ...b().review, history: [{ date: '2026-12-01', by: 'erin', action: 'start-review', note: 'x' }] }, status: 'under-review' }, /not a maintainer or scientific reviewer/);
  check({ ...b(), status: 'under-review' }, /can only be set through the review history/);
  check({ ...b(), review: { ...b().review, history: [{ date: '2026-12-01', by: 'mjg397', action: 'start-review', note: 'x' }] }, status: 'submitted' }, /status must be "under-review"/);
  const accepted = { ...b(), status: 'accepted', review: { ...b().review, history: [{ date: '2026-12-01', by: 'mjg397', action: 'accept', note: 'x' }], admitted_as: 'OU-MP-001' } };
  check(accepted, /accepted proposals need every review check confirmed/);
  check(accepted, /needs explicit scientific approval/);
  const ck = Object.fromEntries(Object.keys(b().review.checklist).map((k) => [k, true]));
  check({ ...accepted, review: { ...accepted.review, checklist: ck, scientific_approval: { by: 'erin', date: '2026-12-01', basis: 'self' } } }, /scientific approval by erin, who is not a maintainer/);
  // Markup is rejected.
  check({ ...b(), significance: 'Significance <script>alert(1)</script> fixture text.' }, /disallowed markup/);
  // Credit for proposals flows only through an accepted, admitted proposal.
  writeJ(d, f, b());
  fs.writeFileSync(path.join(d, 'ledger', 'ledger.jsonl'), '');
  const r = spawnSync(process.execPath, ['tools/ou.mjs', 'accept', f, '--points', 'suggest', '--by', 'mjg397'], { cwd: d, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /only accepted, admitted proposals can be credited/);
});

test('problem relations: justification, reviewer validation, origin consistency', () => {
  const d = sandbox();
  const pf = 'problems/MP/OU-MP-001.json';
  const orig = readJ(d, pf);
  const put = (extra) => writeJ(d, pf, { ...orig, ...extra });
  const rel = { target: 'OU-MP-002', kind: 'lemma-for', justification: 'Short.', status: 'proposed', proposed_by: 'erin', date: '2026-12-01' };
  put({ relations: [rel] });
  assert.match(validate(d).stderr, /"lemma-for" needs a mathematical justification/);
  const good = { ...rel, justification: 'The bound in this problem is exactly the estimate used in step two of the target.' };
  put({ relations: [good] });
  assert.equal(validate(d).status, 0, validate(d).stderr);
  put({ relations: [{ ...good, status: 'validated', validated_by: 'erin' }] });
  assert.match(validate(d).stderr, /validated relations need validated_by naming a maintainer/);
  put({ relations: [{ ...good, proposed_by: 'mjg397', status: 'validated', validated_by: 'mjg397' }] });
  assert.match(validate(d).stderr, /validated by someone other than its proposer/);
  put({ relations: [{ ...good, target: 'OU-MP-001' }] });
  assert.match(validate(d).stderr, /relation to itself/);
  put({ origin: { proposal: 'proposals/nobody-x.json', literature_origin: null, added_by: 'nobody', contributors: [], admitted: '2026-12-01', scientific_approval: null } });
  assert.match(validate(d).stderr, /is not an accepted proposal admitted as OU-MP-001/);
});

test('duplicate detection is advisory and identical on server and client', () => {
  const docs = [
    { id: 'OU-X-001', title: 'Spectral gap of the AKLT model on the square lattice', text: 'Prove a uniform spectral gap for the AKLT Hamiltonian on the two-dimensional square lattice.' },
    { id: 'OU-X-002', title: 'Mass gap for four-dimensional Yang-Mills theory', text: 'Construct quantum Yang-Mills theory and prove a positive mass gap.' },
    { id: 'OU-X-003', title: 'Cosmic censorship for Einstein vacuum spacetimes', text: 'Generic maximal globally hyperbolic developments are inextendible.' },
  ];
  const idx = buildIndex(docs);
  const [top] = idx.query('Spectral gap of the AKLT model on the square lattice', 'Uniform spectral gap for the AKLT Hamiltonian on the square lattice.');
  assert.equal(top.id, 'OU-X-001');
  assert.equal(label(top.score), 'possible duplicate');
  const [, other] = idx.query('Spectral gap of the AKLT model', 'square lattice');
  assert.notEqual(label(other.score), 'possible duplicate');
  // The browser copy must behave identically.
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(REPO, 'site', 'src', 'assets', 'similarity-client.js'), 'utf8'), ctx);
  const s = 'The Yang–Mills existence and mass-gap problems, with $\\Lambda > 0$ and studies of lattices';
  assert.deepEqual([...ctx.window.OUSimilarity.tokens(s)], tokens(s));
  const ci = ctx.window.OUSimilarity.buildIndex(docs);
  assert.deepEqual(JSON.parse(JSON.stringify(ci.query('Mass gap Yang-Mills', 'quantum Yang-Mills', 3))), idx.query('Mass gap Yang-Mills', 'quantum Yang-Mills', { k: 3 }));
});

const fixtureData = () => {
  const problems = [{ id: 'OU-MP-001', title: 'P1', category: 'MP', relations: [{ target: 'OU-MP-002', kind: 'lemma-for', justification: 'x'.repeat(40), status: 'validated', proposed_by: 'ann', validated_by: 'mjg397', date: '2026-12-01', validated_on: '2026-12-02' }] }, { id: 'OU-MP-002', title: 'P2', category: 'MP', origin: { proposal: 'proposals/ann-p2.json', contributors: [{ name: 'ann', github: 'ann', role: 'added-to-open-unification' }, { name: 'bo', github: 'bo', role: 'refined-formulation' }] } }];
  const rec = (seq, who, type, extra = {}) => ({ seq, action: 'award', date: `2026-12-0${seq}`, problem: 'OU-MP-001', type, points: 100, recipients: [{ github: who, share: 1 }], authors: [`${who} (@${who})`], ai_models: [], submission: `submissions/OU-MP-001/${who}-${seq}`, evidence: 'ci', approved_by: 'mjg397', ...extra });
  const ledger = [
    rec(1, 'ann', 'lemma'),
    rec(2, 'bo', 'special-case', { builds_on: [1] }),
    rec(3, 'cy', 'replication', { builds_on: [1] }),
    rec(4, 'ann', 'lemma', { builds_on: [1] }), // self-use is not impact
    rec(5, 'dee', 'lemma', { builds_on: [2] }),
    rec(6, 'zed', 'lemma', { demonstration: true, builds_on: [1] }),
  ];
  return {
    problems, byId: new Map(problems.map((p) => [p.id, p])), ledger, submissions: new Map(), notebooks: [{ problem: 'OU-MP-001', entries: [{ path: 'notebooks/OU-MP-001/entries/2026-12-03-bo-x.json', rec: { problem: 'OU-MP-001', date: '2026-12-03', submitter: 'bo', contributors: [{ name: 'bo', github: 'bo' }], summary: 's', builds_on: ['ledger#1'], ai_models: [] } }] }],
    proposals: [], profiles: new Map(), citations: { external_citations: [{ doi: '10.1000/x', cites: ['ledger#5'], verified_by: 'mjg397' }], publications: [] }, groups: [], maintainers: { maintainers: [{ github: 'mjg397', role: 'Maintainer' }] }, tax,
  };
};

test('research impact counts recorded relationships only, never self-use or demonstrations', () => {
  const people = allResearchers(fixtureData());
  const ann = people.get('ann');
  assert.equal(ann.contribution_score, 200);
  assert.equal(ann.impact.results_built_upon, 1, "bo's special case relies on ann's lemma (self-use and demo excluded)");
  assert.equal(ann.impact.replications, 1);
  assert.equal(ann.impact.downstream_results, 3, 'bo, cy and (transitively) dee');
  assert.equal(ann.impact.internal_citations, 1, "bo's notebook entry cites ledger#1");
  assert.equal(ann.impact.problems_enabled, 1);
  assert.equal(people.get('bo').impact.problems_enabled, 1, 'refiners are credited separately for enabled problems');
  assert.equal(people.get('dee').impact.external_citations, 1);
  assert.equal(people.get('zed').contribution_score, 0, 'demonstrations are never scored');
  assert.ok(ann.distinctions.some((x) => x.id === 'built-upon'));
  assert.ok(people.get('cy').distinctions.some((x) => x.id === 'replication'));
  assert.deepEqual(people.get('bo').collaborators, []);
  const bib = bibtex(ann);
  assert.match(bib, /@misc\{ou-ledger-1,/);
  assert.match(bib, /Not a peer-reviewed publication/);
  assert.doesNotMatch(bibtex({ ...ann, awards: [{ ...ann.awards[0], title: 'Evil } @misc{x' }] }), /Evil \}/);
});

test('activity feed lists real events only and excludes demonstrations', () => {
  const data = fixtureData();
  data.ledger.push({ seq: 7, action: 'reversal', reverses: 2, date: '2026-12-08', problem: 'OU-MP-001' });
  const ev = buildActivity({ ledger: data.ledger, byId: data.byId, proposals: [], notebooks: data.notebooks, tax });
  assert.ok(!ev.some((e) => e.people.includes('zed')));
  assert.equal(ev.filter((e) => e.type === 'partial-result').length, 4);
  assert.equal(ev.filter((e) => e.type === 'result-reproduced').length, 1);
  assert.equal(ev.filter((e) => e.type === 'result-withdrawn').length, 1);
  assert.equal(ev.filter((e) => e.type === 'dependency-established')[0].date, '2026-12-02');
  assert.equal(ev.filter((e) => e.type === 'checkpoint-published').length, 1);
  assert.equal(ev[0].date, '2026-12-08', 'newest first');
  assert.equal(buildActivity({ ledger: [], byId: new Map(), proposals: [], notebooks: [], tax }).length, 0, 'no fabricated activity');
  const xml = atom({ title: 'T <&>', id: 'urn:x', link: 'https://x', events: ev, updated: '2026-12-08T00:00:00Z', linkFor: () => 'https://x/"a"' });
  assert.match(xml, /<title>T &lt;&amp;&gt;<\/title>/);
  assert.doesNotMatch(xml, /href="https:\/\/x\/"a""/);
});
