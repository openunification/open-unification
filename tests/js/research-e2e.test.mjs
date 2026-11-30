// End-to-end research workflow: a researcher joins through a referral link, proposes a research problem, the proposal
// is reviewed and admitted with explicit scientific approval, the proposer receives Contribution Score for the accepted
// proposal, records research sessions (Research Points), reserves the new problem, publishes a research-notebook
// entry, and the referrer receives community Research Points only for milestones observed in merged repository data.
// Runs the real CLI, validator and coordination bot against a local git remote, in a temporary repository copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeRemote, cloneFor, runBot } from './helpers/coord.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PARENT = 'OU-AMO-002';
const GH = 'https://github.com/openunification/open-unification';
const today = new Date().toISOString().slice(0, 10);

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ou-research-'));
  for (const p of ['tools', 'schema', 'governance', 'graph', 'formal/OpenUnification', 'problems']) fs.cpSync(path.join(REPO, p), path.join(dir, p), { recursive: true });
  fs.mkdirSync(path.join(dir, 'ledger'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ledger', 'ledger.jsonl'), '');
  return dir;
}
const ou = (dir, ...args) => spawnSync(process.execPath, ['tools/ou.mjs', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: dir, USERPROFILE: dir } });
const validate = (dir) => spawnSync(process.execPath, ['tools/validate.mjs'], { cwd: dir, encoding: 'utf8' });
const readJ = (dir, p) => JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8'));
const writeJ = (dir, p, v) => fs.writeFileSync(path.join(dir, p), JSON.stringify(v, null, 2) + '\n');
const show = (remote, file) => { const r = spawnSync('git', ['--git-dir', remote.bare, 'show', `coordination:${file}`], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : null; };
const researcher = (dir, login) => JSON.parse(spawnSync(process.execPath, ['--input-type=module', '-e', `
  import { researcherRecords } from './tools/lib/researchers.mjs';
  const { awards_all, ...r } = researcherRecords({ login: ${JSON.stringify(login)} });
  console.log(JSON.stringify(r));`], { cwd: dir, encoding: 'utf8' }).stdout);

test('join via referral -> propose -> review -> admit -> recognition -> sessions -> investigation -> referral milestones', { timeout: 240000 }, async () => {
  const d = sandbox();
  const remote = makeRemote();
  const fixture = path.join(remote.d, 'facts.json');
  const facts = { 'account:carol': { age_ok: true }, 'account:dave': { age_ok: true }, 'account:mallory': { age_ok: false } };
  let commentId = 1000;
  const bot = async (actor, body, at) => {
    fs.writeFileSync(fixture, JSON.stringify(facts));
    const r = await runBot(d, cloneFor(remote, `${actor}-${commentId}`), { OU_ACTOR: actor, OU_ACTOR_TYPE: 'User', OU_COMMENT_BODY: body, OU_NOW: at, OU_COMMENT_AT: at, OU_COMMENT_ID: String(++commentId), OU_EVIDENCE_FIXTURE: fixture });
    assert.equal(r.code, 0, r.err);
    return r.out;
  };
  const totals = () => JSON.parse(show(remote, 'participation/totals.json'));

  // ---- Joining: carol is an existing researcher; dave joins through carol's referral link ----
  let out = await bot('carol', '/register', '2026-12-01T08:00:00Z');
  assert.match(out, /ok:/);
  out = await bot('dave', '/register ref=carol', '2026-12-01T09:00:00Z');
  assert.match(out, /ok:/);
  let t = totals();
  assert.equal(t.users.dave.referred_by, 'carol');
  assert.equal(t.users.carol.rp.referral, 5, 'registration of a referred researcher: 5 RP');
  // A new account cannot be used to farm referrals.
  out = await bot('mallory', '/register ref=carol', '2026-12-01T09:05:00Z');
  assert.equal(totals().users.carol.rp.referral, 5, 'young accounts are not credited');

  // ---- Proposing a research problem (a subproblem of an existing record) ----
  let r = ou(d, 'decompose', PARENT, 'dave', 'weak-coupling-gap');
  assert.equal(r.status, 0, r.stderr);
  const pf = 'proposals/dave-weak-coupling-gap.json';
  let p = readJ(d, pf);
  assert.equal(p.kind, 'subproblem');
  assert.equal(p.parent, PARENT);
  assert.notEqual(validate(d).status, 0, 'an unfilled proposal template must not validate');
  Object.assign(p, {
    status: 'submitted', title: 'Weak-coupling spectral gap bound for the test model', classification: 'B',
    statement: { formal: 'For $0 < g < g_0$ the gap satisfies $\\Delta(g) \\ge c > 0$.', accessible: 'Show that the energy gap of the test model stays open when the coupling is small. Test fixture, not a real problem.' },
    significance: 'Settling the weak-coupling regime isolates the difficulty of the parent problem at strong coupling.',
    definitions: ['$\\Delta(g)$: spectral gap above the ground state.'], assumptions: ['Periodic boundary conditions.'],
    resolution_criteria: 'A proof of the bound with explicit $g_0$ and $c$, or a counterexample sequence with vanishing gap.',
    references: [
      { citation: 'Example, A. Test reference for the original formulation (fixture).', arxiv: '1234.56789', role: 'original-formulation' },
      { citation: 'Example, B. Survey stating the question is open (fixture).', arxiv: '2345.67890', role: 'open-status' },
    ],
    dependencies: [{ target: PARENT, kind: 'subproblem-of', justification: 'The parent asks for the gap at every coupling; this is its restriction to weak coupling, a strictly weaker statement.' }],
    verification: { tiers: [4], methodology: 'Written proof checked by a reviewer; numerical check of constants.' },
    attribution: { literature_origin: 'A. Example (fixture), 2020', original_to_proposer: false, contributors: [{ name: 'dave', github: 'dave', role: 'added-to-open-unification', share: 1 }] },
  });
  writeJ(d, pf, p);
  let v = validate(d);
  assert.equal(v.status, 0, v.stdout + v.stderr);

  // Attribution safeguard: the uploader cannot claim the original formulation of a literature question.
  writeJ(d, pf, { ...p, attribution: { ...p.attribution, contributors: [...p.attribution.contributors, { name: 'dave', github: 'dave', role: 'original-formulation' }] } });
  assert.match(validate(d).stderr, /do not list a contributor as "original-formulation"/);
  // Status cannot be self-promoted past "submitted".
  writeJ(d, pf, { ...p, status: 'accepted' });
  assert.match(validate(d).stderr, /can only be set through the review history/);
  writeJ(d, pf, p);

  // Advisory duplicate check runs, and is labelled as advisory.
  r = ou(d, 'proposal-check', pf);
  assert.match(r.stdout, /cannot decide mathematical equivalence, novelty or open status/);
  assert.match(r.stdout, /\n {2}0\.\d{3} {2}(possible duplicate|related|weakly related) +OU-[A-Z]+-\d{3}/);

  // ---- Scientific review ----
  r = ou(d, 'review-proposal', pf, '--by', 'dave', '--action', 'start-review', '--note', 'x');
  assert.notEqual(r.status, 0, 'non-reviewers cannot review');
  r = ou(d, 'review-proposal', pf, '--by', 'mjg397', '--action', 'start-review', '--note', 'Checking literature and formulation.');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readJ(d, pf).status, 'under-review');
  // Acceptance without the full checklist and scientific approval is refused by validation.
  r = ou(d, 'admit', pf, '--by', 'mjg397', '--note', 'premature');
  assert.equal(r.status, 0, r.stderr);
  v = validate(d);
  assert.match(v.stderr, /accepted proposals need every review check confirmed/);
  assert.match(v.stderr, /needs explicit scientific approval/);
  // Undo the premature admission (remove the created record, restore the proposal).
  const admittedId = readJ(d, pf).review.admitted_as;
  fs.rmSync(path.join(d, 'problems', 'AMO', `${admittedId}.json`));
  const p2 = readJ(d, pf); p2.review.history.pop(); p2.review.admitted_as = null; p2.status = 'under-review'; writeJ(d, pf, p2);
  r = ou(d, 'review-proposal', pf, '--by', 'mjg397', '--action', 'comment', '--note', 'All checks pass.',
    '--check', 'precise=true,unresolved=true,literature_supports_status=true,not_duplicate=true,meaningful=true,coherent_assumptions=true,adequate_resolution_criteria=true,classification_correct=true,dependencies_accurate=true',
    '--approve', 'Open status confirmed against the cited survey; formulation is precise.');
  assert.equal(r.status, 0, r.stderr);
  r = ou(d, 'admit', pf, '--by', 'mjg397', '--note', 'Accepted after review.');
  assert.equal(r.status, 0, r.stderr);
  const NEW = readJ(d, pf).review.admitted_as;
  const prob = readJ(d, `problems/AMO/${NEW}.json`);
  assert.equal(prob.review_status, 'candidate');
  assert.equal(prob.origin.added_by, 'dave');
  assert.equal(prob.origin.literature_origin, 'A. Example (fixture), 2020', 'the original formulation stays with the literature');
  assert.equal(prob.relations[0].kind, 'subproblem-of');
  assert.equal(prob.relations[0].status, 'proposed', 'dependencies are proposed until a reviewer validates them');
  v = validate(d);
  assert.equal(v.status, 0, v.stdout + v.stderr);
  // The parent problem is never marked solved automatically.
  assert.equal(readJ(d, `problems/AMO/${PARENT}.json`).status.state, JSON.parse(fs.readFileSync(path.join(REPO, 'problems', 'AMO', `${PARENT}.json`), 'utf8')).status.state);

  // ---- Recognition for the accepted proposal: Contribution Score, explicitly approved ----
  r = ou(d, 'accept', pf, '--points', 'suggest', '--by', 'mjg397');
  assert.equal(r.status, 0, r.stderr);
  const ledger = fs.readFileSync(path.join(d, 'ledger', 'ledger.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(ledger[0].type, 'problem-proposal');
  assert.equal(ledger[0].points, 50);
  assert.equal(ledger[0].problem, NEW);
  v = validate(d);
  assert.equal(v.status, 0, v.stdout + v.stderr);
  let rec = researcher(d, 'dave');
  assert.equal(rec.contribution_score, 50);
  assert.equal(rec.impact.problems_enabled, 1);
  assert.ok(rec.distinctions.some((x) => x.id === 'problem-formulated'));

  // ---- Research sessions: Research Points for recorded time ----
  await bot('dave', `/session start ${NEW} type=derivation`, '2026-12-02T10:00:00Z');
  await bot('dave', '/session checkpoint note="Weak-coupling expansion set up"', '2026-12-02T10:50:00Z');
  out = await bot('dave', '/session start type=reading', '2026-12-02T10:55:00Z');
  assert.match(out, /refused:.*already/i, 'no overlapping sessions');
  await bot('dave', '/session end', '2026-12-02T11:30:00Z');
  t = totals();
  assert.equal(t.users.dave.minutes.recorded, 90);
  assert.equal(t.users.dave.rp.recorded, 9);
  // Unattended computation is recorded but earns nothing.
  await bot('dave', `/compute start ${NEW}`, '2026-12-02T12:00:00Z');
  await bot('dave', '/compute end', '2026-12-02T20:00:00Z');
  t = totals();
  assert.equal(t.users.dave.minutes.unattended, 480);
  assert.equal(t.users.dave.rp.total, 9);
  // Research Points never become Contribution Score.
  assert.equal(researcher(d, 'dave').contribution_score, 50);

  // ---- Investigation: reserve the new problem and publish a research-notebook entry ----
  out = await bot('dave', `/reserve ${NEW}${prob.classification === 'B' ? ' approach="Perturbative bound"' : ''}`, '2026-12-03T09:00:00Z');
  assert.match(out, /reserved/);
  r = ou(d, 'handoff', NEW, 'dave', 'perturbative', '--reservation', 'R-000001');
  assert.equal(r.status, 0, r.stderr);
  const ef = `notebooks/${NEW}/entries/${today}-dave-perturbative.json`;
  const e = readJ(d, ef);
  Object.assign(e, {
    contributors: [{ name: 'dave', github: 'dave', role: 'Investigation' }], ai_models: [],
    summary: 'Second-order perturbation theory gives the bound for very small coupling; test fixture.',
    objectives: 'Establish the weak-coupling bound.', approaches: [{ name: 'Perturbation theory', description: 'Second order.', outcome: 'partial' }],
    reproduction: 'Written argument only.', verification_status: 'unverified',
  });
  writeJ(d, ef, e);
  const st = readJ(d, `notebooks/${NEW}/state.json`);
  writeJ(d, `notebooks/${NEW}/state.json`, { ...st, summary: 'Weak-coupling bound open beyond second order (fixture).', established: [], promising_directions: [], ruled_out: [], open_questions: [] });
  v = validate(d);
  assert.equal(v.status, 0, v.stdout + v.stderr);
  // A substantiated session links the pull request that added the entry.
  facts[`${GH}/pull/201`] = { authors: ['dave'], date: '2026-12-03T11:00:00Z', files: [ef] };
  await bot('dave', '/session start type=writing', '2026-12-03T10:00:00Z');
  await bot('dave', `/session end evidence=${GH}/pull/201`, '2026-12-03T10:40:00Z');
  t = totals();
  assert.equal(t.users.dave.minutes.substantiated, 40);
  assert.equal(t.users.dave.rp.substantiated, 4);
  assert.equal(t.users.dave.rp.total, 13);

  // ---- Referral milestones observed from merged repository data (once each, direct referrer only) ----
  // The proposal award (non-demonstration) is dave's first accepted contribution; the notebook entry his first investigation.
  t = totals();
  assert.equal(t.users.carol.rp.referral, 5 + 15 + 30);
  assert.equal(t.users.carol.referrals.active, 1);
  await bot('carol', '/session log minutes=30 type=reading', '2026-12-03T12:00:00Z');
  assert.equal(totals().users.carol.rp.referral, 50, 'milestones are credited once');
  // Outreach is separate from scientific credit.
  rec = researcher(d, 'carol');
  assert.equal(rec.contribution_score, 0);
  assert.equal(rec.impact.internal_total, 0);

  // ---- Shareable record ----
  r = ou(d, 'export', 'dave', '--bibtex');
  assert.match(r.stdout, /@misc\{ou-ledger-1,/);
  assert.match(r.stdout, /Not a peer-reviewed publication/);
  assert.match(r.stdout, new RegExp(`@misc\\{ou-${NEW},`));
  const tf = path.join(remote.d, 'totals.json');
  fs.writeFileSync(tf, show(remote, 'participation/totals.json'));
  r = spawnSync(process.execPath, ['tools/ou.mjs', 'session', 'status', 'dave'], { cwd: d, encoding: 'utf8', env: { ...process.env, OU_PARTICIPATION_FILE: tf } });
  assert.match(r.stdout, /@dave: 13 Research Points \(recorded 9, substantiated 4, self-reported 0, referral 0, recognition 0\)/);
  assert.match(r.stdout, /unattended computation: 8 h \(no RP\)/);
  assert.match(r.stdout, /next participation milestone: 25 RP/);
});
