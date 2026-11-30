// Research Point accounting: sessions, safeguards, self-reports, unattended computation, referrals, recognition,
// authorization and the tamper-evident event chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseParticipation, fold, appendEvents, verifyChain, nextMilestone } from '../../tools/lib/participation.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const policy = JSON.parse(fs.readFileSync(path.join(REPO, 'governance', 'participation.json'), 'utf8'));
const maintainers = new Set(['mjg397']);
let cid = 1000;
// Build a log from [actor, ISO time, comment text, facts?] tuples, in the order they reached the bot.
function log(rows, pol = policy) {
  const evs = [];
  for (const [actor, at, body, facts] of rows) {
    const id = cid++;
    parseParticipation(body, pol).forEach((cmd, idx) => { assert.ok(!cmd.error, cmd.error); evs.push({ kind: 'command', at, actor, comment_id: id, idx, cmd, ...(facts ? { facts } : {}) }); });
  }
  return appendEvents([], evs);
}
const run = (l, now = '2026-12-31T00:00:00Z', pol = policy) => fold(l, { now: Date.parse(now), policy: pol, maintainers });
const msgs = (r) => [...r.results.values()].map((x) => x.msg);

test('confirmed session time earns 1 RP per 10 minutes', () => {
  const r = run(log([
    ['alice', '2026-12-01T10:00:00Z', '/session start OU-AMO-002 type=derivation'],
    ['alice', '2026-12-01T10:50:00Z', '/session checkpoint note="bounded the remainder term"'],
    ['alice', '2026-12-01T11:40:00Z', '/session end'],
  ]));
  assert.equal(r.users.alice.minutes.recorded, 100);
  assert.equal(r.users.alice.rp.recorded, 10);
  assert.equal(r.users.alice.rp.total, 10);
  assert.equal(r.users.alice.sessions, 1);
  assert.deepEqual(r.users.alice.by_day, { '2026-12-01': 100 });
});

test('unconfirmed stretches are credited for at most the checkpoint interval', () => {
  const r = run(log([['bob', '2026-12-01T10:00:00Z', '/session start type=reading'], ['bob', '2026-12-01T13:00:00Z', '/session end']]));
  assert.equal(r.users.bob.minutes.recorded, policy.checkpoint_interval_minutes);
});

test('paused time is not credited', () => {
  const r = run(log([
    ['carol', '2026-12-01T10:00:00Z', '/session start type=programming'],
    ['carol', '2026-12-01T10:30:00Z', '/session pause'],
    ['carol', '2026-12-01T12:00:00Z', '/session resume'],
    ['carol', '2026-12-01T12:20:00Z', '/session end'],
  ]));
  assert.equal(r.users.carol.minutes.recorded, 50);
});

test('no overlapping sessions; duplicate deliveries and repeated commands earn nothing extra', () => {
  const l = log([
    ['dave', '2026-12-01T10:00:00Z', '/session start type=reading'],
    ['dave', '2026-12-01T10:01:00Z', '/session start type=reading'],
    ['dave', '2026-12-01T10:40:00Z', '/session end'],
  ]);
  // The same comment delivered twice (e.g. a re-run workflow).
  const dup = appendEvents(l, [{ ...l[2], id: undefined, prev_hash: undefined }].map(({ id, prev_hash, ...e }) => e));
  const r = run(dup);
  assert.equal(r.users.dave.minutes.recorded, 40);
  assert.ok(msgs(r).some((m) => /already active/.test(m)));
  assert.ok(msgs(r).some((m) => /duplicate delivery ignored/.test(m)));
});

test('commands arriving out of order are applied in the order they were made', () => {
  const r = run(log([
    ['erin', '2026-12-01T10:45:00Z', '/session end'],
    ['erin', '2026-12-01T10:00:00Z', '/session start type=writing'],
  ]));
  assert.equal(r.users.erin.minutes.recorded, 45);
});

test('sessions are capped at max_session_hours and days at max_credited_minutes_per_day', () => {
  const rows = [['fay', '2026-12-01T00:00:00Z', '/session start type=derivation']];
  for (let m = 50; m < 12 * 60; m += 50) rows.push(['fay', new Date(Date.parse('2026-12-01T00:00:00Z') + m * 60e3).toISOString(), '/session checkpoint']);
  const r = run(log(rows));
  assert.equal(r.users.fay.minutes.recorded, policy.max_session_hours * 60, 'auto-closed at the session cap');
  const tight = { ...policy, max_credited_minutes_per_day: 90 };
  const r2 = run(log([
    ['gus', '2026-12-02T08:00:00Z', '/session start type=reading'], ['gus', '2026-12-02T08:55:00Z', '/session checkpoint'], ['gus', '2026-12-02T09:50:00Z', '/session end'],
    ['gus', '2026-12-02T15:00:00Z', '/session log minutes=60 type=reading'],
  ], tight), undefined, tight);
  assert.equal(r2.users.gus.minutes.recorded, 90);
  assert.equal(r2.users.gus.minutes.self_reported, 0);
});

test('a session spanning midnight is split across days', () => {
  const r = run(log([['hal', '2026-12-01T23:30:00Z', '/session start type=reading'], ['hal', '2026-12-02T00:20:00Z', '/session end']]));
  assert.deepEqual(r.users.hal.by_day, { '2026-12-01': 30, '2026-12-02': 20 });
});

test('self-reported time is labelled, capped and limited to recent days', () => {
  const r = run(log([
    ['ivy', '2026-12-10T12:00:00Z', '/session log minutes=200 type=reading OU-AMO-002 date=2026-12-09 note="read the 2019 review"'],
    ['ivy', '2026-12-10T12:01:00Z', '/session log minutes=100 type=reading date=2026-12-09'],
    ['ivy', '2026-12-10T12:02:00Z', '/session log minutes=60 type=reading date=2026-11-20'],
  ]));
  assert.equal(r.users.ivy.minutes.self_reported, policy.self_reported.max_minutes_per_day);
  assert.equal(r.users.ivy.rp.self_reported, 24);
  assert.equal(r.users.ivy.rp.recorded, 0);
  assert.ok(msgs(r).some((m) => /capped from 100/.test(m)));
  assert.ok(msgs(r).some((m) => /within the last 7 days/.test(m)));
  assert.ok(parseParticipation('/session log minutes=999 type=reading', policy)[0].error, 'per-entry cap');
});

test('unattended computation is recorded as machine time and earns no RP', () => {
  const r = run(log([
    ['jo', '2026-12-01T00:00:00Z', '/compute start OU-AMO-005 note="lattice scan"'],
    ['jo', '2026-12-01T01:00:00Z', '/session start type=computation-design'],
    ['jo', '2026-12-01T01:30:00Z', '/session end'],
    ['jo', '2026-12-01T20:00:00Z', '/compute end'],
  ]));
  assert.equal(r.users.jo.minutes.unattended, 20 * 60);
  assert.equal(r.users.jo.minutes.recorded, 30);
  assert.equal(r.users.jo.rp.total, 3);
});

test('evidence verified by the bot marks a session as substantiated', () => {
  const r = run(log([
    ['kim', '2026-12-01T10:00:00Z', '/session start OU-AMO-002 type=derivation'],
    ['kim', '2026-12-01T10:40:00Z', '/session end evidence=https://github.com/openunification/open-unification/pull/77', { evidence_ok: true }],
    ['lee', '2026-12-01T10:00:00Z', '/session start type=derivation'],
    ['lee', '2026-12-01T10:40:00Z', '/session end evidence=https://github.com/openunification/open-unification/pull/78', { evidence_ok: false, evidence_reason: 'not authored by you' }],
  ]));
  assert.equal(r.users.kim.minutes.substantiated, 40);
  assert.equal(r.users.kim.rp.substantiated, 4);
  assert.equal(r.users.lee.minutes.recorded, 40);
  assert.ok(msgs(r).some((m) => /evidence not accepted: not authored by you/.test(m)));
});

test('an open session is valued provisionally and shows when confirmation is due', () => {
  const r = run(log([['mo', '2026-12-01T10:00:00Z', '/session start type=reading']]), '2026-12-01T10:25:00Z');
  assert.equal(r.users.mo.active.credited_minutes, 25);
  assert.equal(r.users.mo.active.confirm_by, '2026-12-01T11:00:00Z');
  assert.equal(r.users.mo.minutes.recorded, 0, 'not yet permanent');
});

test('referrals: direct, once per milestone, with account-age, self, mutual and cap checks', () => {
  const ok = { account_age_ok: true };
  const l = log([
    ['alice', '2026-12-01T00:00:00Z', '/register'],
    ['alice', '2026-12-01T00:01:00Z', '/register'],
    ['bob', '2026-12-02T00:00:00Z', '/register ref=alice', ok],
    ['carol', '2026-12-02T00:00:00Z', '/register ref=bob', ok],
    ['dan', '2026-12-02T00:00:00Z', '/register ref=dan', ok],
    ['eve', '2026-12-02T00:00:00Z', '/register ref=alice', { account_age_ok: false }],
    ['zed', '2026-12-02T00:00:00Z', '/register ref=nobody', ok],
  ]);
  const withMilestones = appendEvents(l, [
    { kind: 'referral-milestone', at: '2026-12-05T00:00:00Z', actor: 'system', referred: 'bob', milestone: 'first-investigation', evidence: 'notebooks/OU-AMO-002/entries/x.json' },
    { kind: 'referral-milestone', at: '2026-12-06T00:00:00Z', actor: 'system', referred: 'bob', milestone: 'first-investigation', evidence: 'again' },
    { kind: 'referral-milestone', at: '2026-12-07T00:00:00Z', actor: 'system', referred: 'carol', milestone: 'first-accepted-contribution', evidence: 'ledger#4' },
  ]);
  const r = run(withMilestones);
  const A = policy.referral.awards;
  assert.equal(r.users.alice.rp.referral, A.registration + A['first-investigation'], 'alice: bob registered and investigated; nothing from carol (single level)');
  assert.equal(r.users.bob.rp.referral, A.registration + A['first-accepted-contribution']);
  assert.equal(r.users.alice.referrals.active, 1);
  assert.equal(r.users.dan.referred_by, null);
  assert.equal(r.users.eve.referred_by, null);
  const all = msgs(r).join('\n');
  assert.match(all, /already registered/);
  assert.match(all, /self-referral is not allowed/);
  assert.match(all, /younger than 30 days/);
  assert.match(all, /@nobody is not a registered contributor/);
  assert.match(all, /milestone already recorded/);
  // Mutual referral: x refers y, then y cannot be credited for referring x (x is already registered anyway).
  const r2 = run(log([['x', '2026-12-01T00:00:00Z', '/register'], ['y', '2026-12-01T01:00:00Z', '/register ref=x', ok]]));
  assert.equal(r2.users.x.rp.referral, A.registration);
  // Rolling 30-day cap on referral RP.
  const rows = [['hub', '2026-12-01T00:00:00Z', '/register']];
  for (let i = 0; i < 12; i++) rows.push([`new${i}`, '2026-12-02T00:00:00Z', '/register ref=hub', ok]);
  const r3 = run(log(rows));
  assert.equal(r3.users.hub.rp.referral, policy.referral.max_credited_registrations_per_30_days * A.registration);
  assert.equal(r3.users.hub.referrals.registered, 12);
});

test('community distinctions count active referrals only', () => {
  const pol = { ...policy, community_distinctions: [{ name: 'Community Contributor', active_referrals: 2 }], referral: { ...policy.referral, max_referral_rp_per_30_days: 1000 } };
  const rows = [['hub', '2026-12-01T00:00:00Z', '/register']];
  for (let i = 0; i < 3; i++) rows.push([`p${i}`, '2026-12-02T00:00:00Z', '/register ref=hub', { account_age_ok: true }]);
  let l = log(rows, pol);
  l = appendEvents(l, [0, 1].map((i) => ({ kind: 'referral-milestone', at: '2026-12-03T00:00:00Z', actor: 'system', referred: `p${i}`, milestone: 'first-investigation' })));
  assert.deepEqual(run(l, undefined, pol).users.hub.community_distinctions, ['Community Contributor']);
  assert.deepEqual(run(log(rows, pol), undefined, pol).users.hub.community_distinctions, []);
});

test('recognition and revocation are maintainer-only, once per newcomer, never self-awarded', () => {
  const l = log([
    ['mallory', '2026-12-01T00:00:00Z', '/recognize @mallory onboarding-assistance newcomer=@bob reason="helped"'],
    ['mjg397', '2026-12-01T00:00:00Z', '/recognize @mjg397 research-group group=lattice reason="founded"'],
    ['mjg397', '2026-12-01T01:00:00Z', '/recognize @alice onboarding-assistance newcomer=@bob reason="walked bob through the Lean setup"'],
    ['mjg397', '2026-12-01T02:00:00Z', '/recognize @carol onboarding-assistance newcomer=@bob reason="also helped"'],
    ['mjg397', '2026-12-01T03:00:00Z', '/recognize @dana research-group group=lattice-gauge reason="active group with 6 members"'],
    ['dana', '2026-12-01T04:00:00Z', '/session start type=reading'],
    ['dana', '2026-12-01T04:30:00Z', '/session end'],
  ]);
  let r = run(l);
  const all = msgs(r).join('\n');
  assert.match(all, /only maintainers can record recognition/);
  assert.match(all, /cannot recognize themselves/);
  assert.match(all, /already recognized \(onboarding:bob\)/);
  assert.equal(r.users.alice.rp.recognition, 10);
  assert.equal(r.users.dana.rp.recognition, 100);
  assert.equal(r.users.dana.rp.recorded, 3);
  const danaAward = l.find((e) => e.cmd?.group === 'lattice-gauge').id;
  const danaSession = l.find((e) => e.actor === 'dana' && e.cmd.sub === 'start').id;
  const l2 = appendEvents(l, [
    { kind: 'command', at: '2026-12-02T00:00:00Z', actor: 'dana', comment_id: 1, idx: 0, cmd: parseParticipation(`/revoke-rp ${danaAward} reason="mine"`, policy)[0] },
    { kind: 'command', at: '2026-12-02T00:00:00Z', actor: 'mjg397', comment_id: 2, idx: 0, cmd: parseParticipation(`/revoke-rp ${danaSession} reason="session was a test"`, policy)[0] },
  ]);
  r = run(l2);
  assert.equal(r.users.dana.rp.recognition, 100, 'non-maintainer revocation is ignored');
  assert.equal(r.users.dana.rp.recorded, 0, 'maintainer revocation zeroes the session');
});

test('the event log is hash-chained; edits are detected', () => {
  const l = log([['a', '2026-12-01T00:00:00Z', '/register'], ['b', '2026-12-01T00:00:00Z', '/register']]);
  assert.equal(verifyChain(l), null);
  const t = JSON.parse(JSON.stringify(l));
  t[0].at = '2026-11-01T00:00:00Z';
  assert.match(verifyChain(t), /chain broken/);
});

test('parser rejects hostile or malformed commands', () => {
  for (const bad of ['/session start type=gaming', '/session start type=reading note="<img src=x>"', '/session start type=reading note="@everyone"',
    '/session end evidence=https://evil.example/pull/1', '/register ref=../../x', '/recognize @a onboarding-assistance reason="x"',
    '/revoke-rp 12 reason="x"', '/session log minutes=0 type=reading', '/session log minutes=30 type=reading date=yesterday', '/session frobnicate']) {
    assert.ok(parseParticipation(bad, policy)[0].error, bad);
  }
  assert.equal(parseParticipation('/reserve OU-AMO-002\nhello', policy).length, 0, 'reservation commands are left to the reservation engine');
});

test('milestones: 10, 25, 50, ... with progress toward the next', () => {
  assert.deepEqual(nextMilestone(0, policy.milestones), { reached: [], next: 10, progress: 0 });
  assert.deepEqual(nextMilestone(30, policy.milestones), { reached: [10, 25], next: 50, progress: 0.2 });
  assert.equal(nextMilestone(10000, policy.milestones).next, null);
});
