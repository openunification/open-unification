// Reservation engine (pure) and reservation bot (git compare-and-swap) tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCommands, apply, applyAll, emptyState, expire } from '../../tools/lib/reservations.mjs';
import { gitOk, makeRemote, cloneFor, runBot, remoteState } from './helpers/coord.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const policy = JSON.parse(fs.readFileSync(path.join(REPO, 'governance', 'reservations.json'), 'utf8'));
const H = 3600e3;
const T0 = Date.parse('2026-12-01T00:00:00Z');
const problems = new Map([['OU-AMO-001', { classification: 'A' }], ['OU-AMO-002', { classification: 'B' }], ['OU-AMO-006', { classification: 'C' }], ['OU-AMO-021', { classification: 'C' }], ['OU-AMO-005', { classification: 'D' }], ['OU-AMO-010', { classification: 'D' }], ['OU-AMO-071', { classification: 'E' }]]);
const goodEvidence = () => ({ ok: true });
const ctx = (actor, now, extra = {}) => ({ actor, now, policy, problems, maintainers: new Set(['mjg397']), log: [], evidence: goodEvidence, ...extra });

// Runs one comment through the engine, threading state and log like the bot does.
function world() {
  let state = emptyState();
  const log = [];
  return {
    run(actor, body, now, extra = {}) {
      const r = applyAll(state, parseCommands(body, policy.max_commands_per_comment), ctx(actor, now, { log: [...log], ...extra }));
      state = r.state; log.push(...r.events);
      return r.replies.join('\n');
    },
    get state() { return state; },
    log,
  };
}

test('parser accepts the documented grammar and rejects everything else', () => {
  const [a, b, c, d] = parseCommands('/reserve OU-AMO-001 hours=48 approach="Floquet analysis" invite=@bob,carol\n/release R-000001 handoff=https://github.com/openunification/open-unification/pull/12\n/renew R-000001 evidence=https://github.com/openunification/open-unification/commit/abcdef1\n/status');
  assert.deepEqual(a, { verb: 'reserve', problem: 'OU-AMO-001', hours: 48, approach: 'Floquet analysis', invite: ['bob', 'carol'] });
  assert.equal(b.handoff, 'https://github.com/openunification/open-unification/pull/12');
  assert.equal(c.verb, 'renew');
  assert.equal(d.verb, 'status');
  for (const bad of ['/reserve ou-amo-001', '/reserve OU-AMO-001 hours=-3', '/reserve OU-AMO-001 hours=1.5', '/reserve OU-AMO-001 owner=x',
    '/reserve OU-AMO-001; rm -rf /', '/release R-1', '/renew R-000001', '/renew R-000001 evidence=https://evil.example/pull/1',
    '/override release R-000001', '/frobnicate', '/reserve OU-AMO-001 approach="<script>alert(1)</script>"', '/reserve OU-AMO-001 invite=../../etc']) {
    assert.ok(parseCommands(bad)[0].error, `should reject: ${bad}`);
  }
  assert.equal(parseCommands('please /reserve OU-AMO-001 thanks').length, 0, 'commands must start a line');
  const many = parseCommands(Array(9).fill('/status').join('\n'), 5);
  assert.equal(many.length, 6);
  assert.ok(many[5].error);
  // Error echoes are wrapped in a code span so a malicious line cannot mention users or inject links in the reply.
  assert.match(parseCommands('/frob @everyone [x](https://evil)')[0].error, /`\/frob @everyone \[x\]\(https:\/\/evil\)`/);
});

test('single-slot problems: atomic exclusivity, default 2 h, visible expiry', () => {
  const w = world();
  assert.match(w.run('alice', '/reserve OU-AMO-006', T0), /reserved OU-AMO-006 as R-000001 until 2026-12-01T02:00:00Z/);
  assert.match(w.run('bob', '/reserve OU-AMO-006', T0 + 1000), /is reserved: R-000001 OU-AMO-006 by @alice.* until 2026-12-01T02:00:00Z.*verification is never blocked/);
  assert.equal(w.state.reservations.length, 1);
  assert.match(w.run('bob', '/status OU-AMO-006', T0), /R-000001 OU-AMO-006 by @alice/);
});

test('hours are capped at the class maximum', () => {
  const w = world();
  assert.match(w.run('alice', '/reserve OU-AMO-071 hours=500', T0), /until 2026-12-01T06:00:00Z \(capped at the class E maximum of 6 h\)/);
});

test('expiry is automatic, even without a sweep, and frees the slot', () => {
  const w = world();
  w.run('alice', '/reserve OU-AMO-006', T0);
  assert.match(w.run('bob', '/reserve OU-AMO-006', T0 + 2 * H + 1), /reserved OU-AMO-006 as R-000002/);
  assert.deepEqual(w.log.map((e) => e.event), ['reserve', 'expire', 'reserve']);
  const { state, events } = expire(w.state, T0 + 10 * H);
  assert.equal(state.reservations.length, 0);
  assert.equal(events[0].event, 'expire');
});

test('abandoned investigations: cooldown for the same user unless a handoff was linked', () => {
  const w = world();
  w.run('alice', '/reserve OU-AMO-006', T0);
  assert.match(w.run('alice', '/reserve OU-AMO-006', T0 + 3 * H), /ended without handoff notes; you can reserve it again after 2026-12-02T02:00:00Z/);
  assert.match(w.run('bob', '/reserve OU-AMO-006', T0 + 3 * H), /reserved/, 'others are not blocked by an abandoned reservation');
  assert.match(w.run('alice', '/reserve OU-AMO-006', T0 + 27 * H), /reserved/, 'cooldown ends');

  const w2 = world();
  w2.run('alice', '/reserve OU-AMO-021', T0);
  w2.run('alice', '/release R-000001 handoff=https://github.com/openunification/open-unification/pull/5', T0 + H);
  assert.match(w2.run('alice', '/reserve OU-AMO-021', T0 + H + 1), /reserved/, 'release with handoff carries no cooldown');
});

test('large problems allow concurrent investigations only by distinct approaches', () => {
  const w = world();
  assert.match(w.run('alice', '/reserve OU-AMO-001', T0), /add approach=/);
  assert.match(w.run('alice', '/reserve OU-AMO-001 approach="Floquet analysis"', T0), /reserved OU-AMO-001 as R-000001 until 2026-12-04T00:00:00Z/);
  assert.match(w.run('bob', '/reserve OU-AMO-001 approach="floquet  ANALYSIS."', T0), /already active/);
  assert.match(w.run('bob', '/reserve OU-AMO-001 approach="Variational bound"', T0), /reserved/);
  w.run('carol', '/reserve OU-AMO-001 approach="Numerical bootstrap"', T0);
  w.run('dave', '/reserve OU-AMO-001 approach="Lattice study"', T0);
  assert.match(w.run('erin', '/reserve OU-AMO-001 approach="Something else"', T0), /is reserved/, 'class A has 4 slots');
});

test('anti-monopoly: per-user active cap and weekly start cap', () => {
  const w = world();
  for (const id of ['OU-AMO-006', 'OU-AMO-021', 'OU-AMO-005']) assert.match(w.run('alice', `/reserve ${id}`, T0), /reserved/);
  assert.match(w.run('alice', '/reserve OU-AMO-010', T0), /already hold 3 active reservations/);
  const w2 = world();
  let t = T0;
  for (let i = 0; i < policy.max_new_per_user_per_7_days; i++) { w2.run('alice', '/reserve OU-AMO-006', t); t += H; w2.run('alice', `/release R-${String(i + 1).padStart(6, '0')} handoff=https://github.com/openunification/open-unification/pull/${i + 1}`, t); }
  assert.match(w2.run('alice', '/reserve OU-AMO-021', t), /started 10 reservations in the last 7 days/);
});

test('renewal requires fresh evidence of progress and is capped', () => {
  const w = world();
  w.run('alice', '/reserve OU-AMO-006', T0);
  const refuse = () => ({ ok: false, reason: 'the linked work adds no research-notebook entry under notebooks/OU-AMO-006/entries/' });
  assert.match(w.run('alice', '/renew R-000001 evidence=https://github.com/openunification/open-unification/pull/9', T0 + H, { evidence: refuse }), /renewal refused: .*no research-notebook entry/);
  assert.match(w.run('bob', '/renew R-000001 evidence=https://github.com/openunification/open-unification/pull/9', T0 + H), /only its holder or collaborators/);
  for (let i = 1; i <= policy.max_renewals; i++) assert.match(w.run('alice', `/renew R-000001 evidence=https://github.com/openunification/open-unification/pull/${10 + i}`, T0 + i * H / 2), new RegExp(`renewal ${i} of ${policy.max_renewals}`));
  assert.match(w.run('alice', '/renew R-000001 evidence=https://github.com/openunification/open-unification/pull/99', T0 + 2 * H), /renewal limit/);
  assert.match(w.run('alice', '/renew R-000001 evidence=https://github.com/openunification/open-unification/pull/11', T0 + 2 * H), /renewal limit|already used/);
});

test('collaborative reservations: invite, join, leave; only the holder releases', () => {
  const w = world();
  w.run('alice', '/reserve OU-AMO-002 approach="Perturbative" invite=bob', T0);
  assert.match(w.run('carol', '/join R-000001', T0), /only invited collaborators/);
  assert.match(w.run('bob', '/join R-000001', T0), /joined R-000001/);
  assert.deepEqual(w.state.reservations[0].collaborators, ['bob']);
  assert.match(w.run('bob', '/release R-000001', T0), /only the holder/);
  assert.match(w.run('bob', '/renew R-000001 evidence=https://github.com/openunification/open-unification/pull/4', T0 + H), /renewed/, 'collaborators can renew with their own progress');
  assert.match(w.run('bob', '/leave R-000001', T0 + H), /left/);
  assert.match(w.run('alice', '/release R-000001', T0 + 2 * H), /released R-000001.*No handoff notes/);
});

test('maintainer override; non-maintainers cannot override', () => {
  const w = world();
  w.run('alice', '/reserve OU-AMO-006', T0);
  assert.match(w.run('mallory', '/override release R-000001 reason="mine now"', T0), /only maintainers/);
  assert.match(w.run('mjg397', '/override extend R-000001 hours=4 reason="CI outage"', T0), /extended R-000001 until 2026-12-01T06:00:00Z/);
  assert.match(w.run('mjg397', '/override release R-000001 reason="holder asked by email"', T0 + H), /maintainer released/);
  assert.match(w.run('alice', '/reserve OU-AMO-006', T0 + H), /reserved/, 'a maintainer release is not counted as abandonment');
});

test('unknown problems and ids are refused without changing state', () => {
  const w = world();
  assert.match(w.run('alice', '/reserve OU-ZZZ-999', T0), /unknown problem/);
  assert.match(w.run('alice', '/release R-000042', T0), /no active reservation/);
  assert.equal(w.state.next_id, 1);
  assert.equal(w.log.length, 0);
});

test('apply is pure: input state is never mutated', () => {
  const s0 = emptyState();
  const frozen = JSON.stringify(s0);
  apply(s0, parseCommands('/reserve OU-AMO-006')[0], ctx('alice', T0));
  assert.equal(JSON.stringify(s0), frozen);
});

// ---------- the real bot against a real git remote ----------
test('simultaneous reservations through the bot: exactly one wins, the rest are told it is taken', { skip: !gitOk() && 'git not available', timeout: 120000 }, async () => {
  const remote = makeRemote();
  const N = 6;
  const now = '2026-12-01T00:00:00Z';
  const results = await Promise.all(Array.from({ length: N }, (_, i) => runBot(REPO, cloneFor(remote, `w${i}`), { OU_ACTOR: `user${i}`, OU_ACTOR_TYPE: 'User', OU_COMMENT_BODY: '/reserve OU-AMO-006', OU_NOW: now })));
  for (const r of results) assert.equal(r.code, 0, r.err);
  const winners = results.filter((r) => /reserved OU-AMO-006 as R-000001/.test(r.out));
  const losers = results.filter((r) => /OU-AMO-006 is reserved: R-000001/.test(r.out));
  assert.equal(winners.length, 1, results.map((r) => r.out).join('\n---\n'));
  assert.equal(losers.length, N - 1);
  const st = remoteState(remote);
  assert.equal(st.reservations.length, 1);
  assert.equal(st.next_id, 2);
  const log = spawnSync('git', ['--git-dir', remote.bare, 'show', 'coordination:reservations/log.jsonl'], { encoding: 'utf8' }).stdout.trim().split('\n');
  assert.equal(log.length, 1, 'losers write nothing');
});

test('simultaneous reservations of different problems all succeed and ids stay unique', { skip: !gitOk() && 'git not available', timeout: 120000 }, async () => {
  const remote = makeRemote();
  const ids = ['OU-AMO-006', 'OU-AMO-021', 'OU-AMO-005', 'OU-AMO-010', 'OU-AMO-071'];
  const results = await Promise.all(ids.map((id, i) => runBot(REPO, cloneFor(remote, `w${i}`), { OU_ACTOR: `user${i}`, OU_ACTOR_TYPE: 'User', OU_COMMENT_BODY: `/reserve ${id}`, OU_NOW: '2026-12-01T00:00:00Z' })));
  for (const r of results) assert.equal(r.code, 0, r.err);
  const st = remoteState(remote);
  assert.equal(st.reservations.length, ids.length);
  assert.equal(new Set(st.reservations.map((r) => r.id)).size, ids.length);
  assert.equal(st.next_id, ids.length + 1);
});

test('bot ignores bots and non-command comments; scheduled sweep expires stale reservations', { skip: !gitOk() && 'git not available', timeout: 60000 }, async () => {
  const remote = makeRemote();
  let r = await runBot(REPO, cloneFor(remote, 'a'), { OU_ACTOR: 'some-bot', OU_ACTOR_TYPE: 'Bot', OU_COMMENT_BODY: '/reserve OU-AMO-006' });
  assert.equal(r.out, '');
  r = await runBot(REPO, cloneFor(remote, 'b'), { OU_ACTOR: 'alice', OU_ACTOR_TYPE: 'User', OU_COMMENT_BODY: 'thanks, looks good' });
  assert.equal(r.out, '');
  assert.equal(remoteState(remote), null);
  await runBot(REPO, cloneFor(remote, 'c'), { OU_ACTOR: 'alice', OU_ACTOR_TYPE: 'User', OU_COMMENT_BODY: '/reserve OU-AMO-006', OU_NOW: '2026-12-01T00:00:00Z' });
  assert.equal(remoteState(remote).reservations.length, 1);
  r = await runBot(REPO, cloneFor(remote, 'd'), { OU_EVENT: 'sweep', OU_NOW: '2026-12-01T03:00:00Z' });
  assert.equal(r.code, 0, r.err);
  assert.equal(remoteState(remote).reservations.length, 0);
});
