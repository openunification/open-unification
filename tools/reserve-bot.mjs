#!/usr/bin/env node
// Applies reservation commands to the authoritative state on the coordination branch.
//
// Run by .github/workflows/reservations.yml with trusted code from the default branch. The comment text is data:
// it is read from an environment variable, parsed by a strict grammar and never passed to a shell.
// Atomicity: every update is a commit on top of the branch tip, published with a plain (non-force) push. If someone
// else updated the branch first, the push is rejected, the bot re-reads the new tip and re-applies the commands, so
// two conflicting reservations can never both succeed.
//
// Environment:
//   OU_COORD_DIR      git work tree for the coordination branch (remote "origin" must point at the repository)
//   OU_EVENT          "comment" (default) or "sweep" (expire stale reservations only)
//   OU_COMMENT_BODY   comment text           OU_ACTOR  comment author login     OU_ACTOR_TYPE  "User" or "Bot"
//   GH_TOKEN, OU_REPO, OU_ISSUE              used to verify evidence links and to post the reply
//   OU_NO_GITHUB=1    offline mode for tests: no API calls; evidence facts come from OU_EVIDENCE_FIXTURE (a JSON file)
//   OU_NOW            override the clock (ISO time), tests only
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readJSON, loadProblems } from './lib/data.mjs';
import { parseCommands, applyAll, emptyState, EVIDENCE_RE } from './lib/reservations.mjs';

const env = process.env;
const policy = readJSON('governance/reservations.json');
const maintainers = new Set(readJSON('governance/maintainers.json').maintainers.map((m) => m.github.toLowerCase()));
const problems = new Map(loadProblems().map(({ rec }) => [rec.id, { classification: rec.classification }]));
const COORD = path.resolve(env.OU_COORD_DIR || 'coordination');
const BRANCH = policy.branch;
const offline = env.OU_NO_GITHUB === '1';
const now = () => (env.OU_NOW ? Date.parse(env.OU_NOW) : Date.now());
const REPO = env.OU_REPO || 'openunification/open-unification';

const git = (...args) => spawnSync('git', ['-C', COORD, ...args], { encoding: 'utf8' });
const must = (r, what) => { if (r.status !== 0) throw new Error(`${what}: ${r.stderr || r.stdout}`); return r.stdout; };

// ---------- evidence ----------
// Facts about a PR or commit link: who wrote it, when, and which files it touches. Fetched once per run.
async function fetchFacts(url) {
  if (offline) {
    const fx = env.OU_EVIDENCE_FIXTURE ? JSON.parse(fs.readFileSync(env.OU_EVIDENCE_FIXTURE, 'utf8')) : {};
    return fx[url] || { error: 'not found' };
  }
  const m = url.match(EVIDENCE_RE);
  if (!m || m[1].toLowerCase() !== REPO.toLowerCase()) return { error: `link must point to ${REPO}` };
  const api = (p) => fetch(`https://api.github.com/repos/${REPO}/${p}`, { headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json' } }).then((r) => (r.ok ? r.json() : null));
  if (m[2].startsWith('pull/')) {
    const n = m[2].split('/')[1];
    const pr = await api(`pulls/${n}`);
    if (!pr) return { error: 'pull request not found' };
    const files = [];
    for (let page = 1; page <= 30; page++) {
      const batch = await api(`pulls/${n}/files?per_page=100&page=${page}`);
      if (!batch?.length) break;
      files.push(...batch.map((f) => f.filename));
    }
    const head = await api(`commits/${pr.head.sha}`);
    return { authors: [pr.user.login], date: head?.commit?.committer?.date || pr.created_at, files };
  }
  const c = await api(`commits/${m[2].split('/')[1]}`);
  if (!c) return { error: 'commit not found' };
  return { authors: [c.author?.login, c.committer?.login].filter(Boolean), date: c.commit.committer.date, files: (c.files || []).map((f) => f.filename) };
}

// Evidence of progress: a PR or commit by a holder, newer than the last renewal, that adds a notebook entry for this problem.
function judge(facts, { problem, holders, since }) {
  if (!facts || facts.error) return { ok: false, reason: facts?.error || 'could not read link' };
  const hs = holders.map((h) => h.toLowerCase());
  if (!facts.authors.some((a) => hs.includes(String(a).toLowerCase()))) return { ok: false, reason: 'the linked work is not authored by a holder of this reservation' };
  if (Date.parse(facts.date) < Date.parse(since)) return { ok: false, reason: 'the linked work predates the reservation or its last renewal' };
  if (!facts.files.some((f) => f.startsWith(`notebooks/${problem}/entries/`))) return { ok: false, reason: `the linked work adds no research-notebook entry under notebooks/${problem}/entries/` };
  return { ok: true };
}

// ---------- state I/O on the coordination branch ----------
function checkoutTip() {
  const f = git('fetch', '-q', 'origin', `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`);
  if (f.status === 0) {
    must(git('checkout', '-q', '-B', 'ou-work', `origin/${BRANCH}`), 'checkout');
    must(git('reset', '-q', '--hard', `origin/${BRANCH}`), 'reset');
    return true;
  }
  // The branch does not exist yet: start an orphan branch. If two runs race here, the second push is rejected and retries.
  must(git('checkout', '-q', '--orphan', `ou-init-${process.pid}`), 'orphan');
  git('rm', '-rq', '--cached', '.');
  for (const e of fs.readdirSync(COORD)) if (e !== '.git') fs.rmSync(path.join(COORD, e), { recursive: true, force: true });
  return false;
}
const readState = () => { const p = path.join(COORD, policy.state_path); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : emptyState(); };
function readLog() {
  const p = path.join(COORD, policy.log_path);
  if (!fs.existsSync(p)) return [];
  const cutoff = now() - 40 * 24 * 3600e3;
  return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => Date.parse(e.at) > cutoff);
}
function writeAll(state, events) {
  const sp = path.join(COORD, policy.state_path), lp = path.join(COORD, policy.log_path);
  fs.mkdirSync(path.dirname(sp), { recursive: true });
  fs.writeFileSync(sp, JSON.stringify(state, null, 2) + '\n');
  fs.appendFileSync(lp, events.map((e) => JSON.stringify(e) + '\n').join(''));
  fs.writeFileSync(path.join(COORD, 'README.md'), '# Coordination branch\n\nMachine-written reservation state for Open Unification. Do not edit by hand.\nSee docs/RESERVATIONS.md on the main branch.\n');
}

// ---------- main ----------
async function main() {
  const event = env.OU_EVENT || 'comment';
  const actor = env.OU_ACTOR || '';
  if (event === 'comment' && (env.OU_ACTOR_TYPE && env.OU_ACTOR_TYPE !== 'User')) return { replies: [] };
  const cmds = event === 'sweep' ? [] : parseCommands(env.OU_COMMENT_BODY || '', policy.max_commands_per_comment);
  if (event === 'comment' && !cmds.length) return { replies: [] };
  // Once a reservations issue is configured, commands posted anywhere else are ignored.
  if (event === 'comment' && policy.issue && String(env.OU_ISSUE) !== String(policy.issue)) return { replies: [] };

  const facts = new Map();
  for (const c of cmds) for (const u of [c.evidence, c.handoff].filter(Boolean)) if (!facts.has(u)) facts.set(u, await fetchFacts(u));
  const evidence = (url, need) => judge(facts.get(url), need);

  for (let attempt = 1; attempt <= 10; attempt++) {
    checkoutTip();
    const { state, events, replies } = applyAll(readState(), cmds, { now: now(), actor, policy, problems, maintainers, log: readLog(), evidence });
    if (!events.length) return { replies };
    writeAll(state, events);
    must(git('add', '-A'), 'add');
    must(git('-c', 'user.name=open-unification-bot', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-q', '-m', `reservations: ${events.map((e) => `${e.event} ${e.id}`).join(', ')}`), 'commit');
    const p = git('push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`);
    if (p.status === 0) return { replies };
    if (!/rejected|non-fast-forward|fetch first|stale info|failed to push/i.test(p.stderr)) throw new Error(`push: ${p.stderr}`);
    await new Promise((r) => setTimeout(r, 200 * attempt + Math.random() * 300)); // someone else won the race: re-read and re-apply
  }
  throw new Error('could not publish the reservation state after 10 attempts');
}

const { replies } = await main();
if (replies.length) {
  const body = `@${env.OU_ACTOR}\n\n${replies.map((r) => `- ${r}`).join('\n')}\n\n<sub>Reservations coordinate effort and never block verification. Policy: governance/reservations.json</sub>`;
  console.log(body);
  if (!offline && env.OU_ISSUE) {
    spawnSync('gh', ['api', `repos/${REPO}/issues/${env.OU_ISSUE}/comments`, '-f', `body=${body}`], { stdio: 'inherit' });
  }
}
