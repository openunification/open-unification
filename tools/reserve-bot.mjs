#!/usr/bin/env node
// Applies reservation and research-participation commands to the authoritative state on the coordination branch.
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
//   OU_COMMENT_AT     GitHub comment creation time (authoritative time of participation commands)
//   OU_COMMENT_ID     GitHub comment id (duplicate deliveries are ignored)
//   GH_TOKEN, OU_REPO, OU_ISSUE              used to verify evidence links and to post the reply
//   OU_NO_GITHUB=1    offline mode for tests: no API calls; evidence facts come from OU_EVIDENCE_FIXTURE (a JSON file)
//   OU_NOW            override the clock (ISO time), tests only
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readJSON, loadProblems, loadLedger } from './lib/data.mjs';
import { loadNotebooks } from './lib/notebooks.mjs';
import { parseParticipation, isParticipationLine, appendEvents, fold } from './lib/participation.mjs';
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
  writeReadme();
}

// ---------- research participation (Research Points) ----------
const ppolicy = readJSON('governance/participation.json');
const P_LOG = `${ppolicy.state_dir}/log.jsonl`;
const P_TOTALS = `${ppolicy.state_dir}/totals.json`;
const readPLog = () => { const p = path.join(COORD, P_LOG); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };

// Account age is public GitHub data; only the yes/no eligibility result is stored.
async function accountAgeOk(login) {
  if (offline) {
    const fx = env.OU_EVIDENCE_FIXTURE ? JSON.parse(fs.readFileSync(env.OU_EVIDENCE_FIXTURE, 'utf8')) : {};
    return Boolean(fx[`account:${login}`]?.age_ok);
  }
  const r = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, { headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json' } });
  if (!r.ok) return false;
  const u = await r.json();
  return u.type === 'User' && Date.parse(u.created_at) <= now() - ppolicy.referral.min_account_age_days * 24 * 3600e3;
}
// Session evidence: a PR or commit by the person, made in the last day, that adds research output to the repository.
function judgeSession(facts, actor, at) {
  if (!facts || facts.error) return { ok: false, reason: facts?.error || 'could not read link' };
  if (!facts.authors.some((a) => String(a).toLowerCase() === actor.toLowerCase())) return { ok: false, reason: 'the linked work is not authored by you' };
  if (Math.abs(Date.parse(at) - Date.parse(facts.date)) > 24 * 3600e3) return { ok: false, reason: 'the linked work is not from the last 24 hours' };
  if (!facts.files.some((f) => /^(notebooks|submissions|proposals)\//.test(f))) return { ok: false, reason: 'the linked work adds no notebook entry, submission or proposal' };
  return { ok: true };
}

// Referral milestones are observed in merged repository data (never self-declared): a merged research-notebook entry
// is a first substantive investigation; a non-demonstration, unreversed ledger award is a first accepted contribution.
function observedMilestones(totals, plog) {
  const have = new Set(plog.filter((e) => e.kind === 'referral-milestone').map((e) => `${e.referred.toLowerCase()}|${e.milestone}`));
  const ledger = loadLedger();
  const reversed = new Set(ledger.filter((e) => e.action === 'reversal').map((e) => e.reverses));
  const entries = loadNotebooks().flatMap((n) => n.entries);
  const out = [];
  for (const u of Object.values(totals)) {
    if (!u.referred_by) continue;
    const k = u.login.toLowerCase();
    const nb = entries.find((e) => e.rec.submitter.toLowerCase() === k);
    if (nb && !have.has(`${k}|first-investigation`)) out.push({ kind: 'referral-milestone', at: iso(now()), actor: 'system', referred: u.login, milestone: 'first-investigation', evidence: nb.path });
    const aw = ledger.find((e) => e.action === 'award' && !e.demonstration && !reversed.has(e.seq) && e.recipients.some((r) => r.github.toLowerCase() === k));
    if (aw && !have.has(`${k}|first-accepted-contribution`)) out.push({ kind: 'referral-milestone', at: iso(now()), actor: 'system', referred: u.login, milestone: 'first-accepted-contribution', evidence: `ledger#${aw.seq}` });
  }
  return out;
}
const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');

// ---------- main ----------
async function main() {
  const event = env.OU_EVENT || 'comment';
  const actor = env.OU_ACTOR || '';
  if (event === 'comment' && (env.OU_ACTOR_TYPE && env.OU_ACTOR_TYPE !== 'User')) return { replies: [], pReplies: [] };
  const body = env.OU_COMMENT_BODY || '';
  const resBody = body.split(/\r?\n/).filter((l) => !isParticipationLine(l.trim())).join('\n');
  let cmds = event === 'sweep' ? [] : parseCommands(resBody, policy.max_commands_per_comment);
  let pcmds = event === 'sweep' ? [] : parseParticipation(body, ppolicy);
  // Once an issue is configured for a kind of command, that kind is ignored anywhere else.
  if (event === 'comment' && policy.issue && String(env.OU_ISSUE) !== String(policy.issue)) cmds = [];
  if (event === 'comment' && ppolicy.issue && String(env.OU_ISSUE) !== String(ppolicy.issue)) pcmds = [];
  if (event === 'comment' && !cmds.length && !pcmds.length) return { replies: [], pReplies: [] };

  const facts = new Map();
  for (const c of [...cmds, ...pcmds]) for (const u of [c.evidence, c.handoff].filter(Boolean)) if (!facts.has(u)) facts.set(u, await fetchFacts(u));
  const evidence = (url, need) => judge(facts.get(url), need);
  // GitHub's comment timestamp is the authoritative time of a participation command.
  const at = env.OU_COMMENT_AT || iso(now());
  const commentId = env.OU_COMMENT_ID ? Number(env.OU_COMMENT_ID) : null;
  const pEvents = [];
  for (const [idx, c] of pcmds.entries()) {
    if (c.error) continue;
    const ev = { kind: 'command', at, actor, comment_id: commentId, idx, issue: env.OU_ISSUE ? Number(env.OU_ISSUE) : null, cmd: c };
    if (c.verb === 'register' && c.ref) ev.facts = { account_age_ok: await accountAgeOk(actor) };
    if (c.evidence) { const j = judgeSession(facts.get(c.evidence), actor, at); ev.facts = { evidence_ok: j.ok, ...(j.ok ? {} : { evidence_reason: j.reason }) }; }
    pEvents.push(ev);
  }

  for (let attempt = 1; attempt <= 10; attempt++) {
    checkoutTip();
    const { state, events, replies } = applyAll(readState(), cmds, { now: now(), actor, policy, problems, maintainers, log: readLog(), evidence });
    // Participation: append this comment's events (unless already recorded), add observed referral milestones, replay.
    let plog = readPLog();
    const dupe = commentId != null && plog.some((e) => e.comment_id === commentId);
    let added = dupe ? [] : pEvents;
    const pre = fold(appendEvents(plog, added), { now: now(), policy: ppolicy, maintainers });
    added = [...added, ...observedMilestones(pre.users, plog)];
    const before = plog.length;
    plog = appendEvents(plog, added);
    const result = fold(plog, { now: now(), policy: ppolicy, maintainers });
    const pReplies = [];
    pcmds.forEach((c, i) => {
      if (c.error) { pReplies.push({ ok: false, msg: `not understood: ${c.error}` }); return; }
      const ev = plog.slice(before).find((e) => e.comment_id === commentId && e.idx === i) || plog.find((e) => e.comment_id === commentId && e.idx === i);
      pReplies.push(ev ? result.results.get(ev.id) : { ok: false, msg: 'not recorded' });
    });
    if (!events.length && plog.length === before) return { replies, pReplies };
    if (events.length) writeAll(state, events);
    if (plog.length > before) {
      fs.mkdirSync(path.join(COORD, ppolicy.state_dir), { recursive: true });
      fs.appendFileSync(path.join(COORD, P_LOG), plog.slice(before).map((e) => JSON.stringify(e) + '\n').join(''));
      fs.writeFileSync(path.join(COORD, P_TOTALS), JSON.stringify({ as_of: iso(now()), minutes_per_rp: ppolicy.minutes_per_rp, milestones: ppolicy.milestones, note: 'Research Points measure recorded participation, not scientific competence. Separate from Contribution Score.', users: result.users }, null, 1) + '\n');
      writeReadme();
    }
    must(git('add', '-A'), 'add');
    must(git('-c', 'user.name=open-unification-bot', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-q', '-m', `coordination: ${[...events.map((e) => `${e.event} ${e.id}`), ...plog.slice(before).map((e) => `${e.kind === 'command' ? `${e.cmd.verb}${e.cmd.sub ? ` ${e.cmd.sub}` : ''}` : e.kind} ${e.id}`)].join(', ')}`), 'commit');
    const p = git('push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`);
    if (p.status === 0) return { replies, pReplies };
    if (!/rejected|non-fast-forward|fetch first|stale info|failed to push/i.test(p.stderr)) throw new Error(`push: ${p.stderr}`);
    await new Promise((r) => setTimeout(r, 200 * attempt + Math.random() * 300)); // someone else won the race: re-read and re-apply
  }
  throw new Error('could not publish the coordination state after 10 attempts');
}

function writeReadme() {
  fs.writeFileSync(path.join(COORD, 'README.md'), '# Coordination branch\n\nMachine-written state for Open Unification: problem reservations (reservations/) and the Research Point participation ledger (participation/). Do not edit by hand.\nSee docs/RESERVATIONS.md and docs/PARTICIPATION.md on the main branch.\n');
}

const { replies, pReplies } = await main();
const failures = pReplies.filter((r) => !r?.ok);
const lines = [...replies, ...failures.map((r) => r?.msg || 'not recorded')];
// Successful participation commands get a quiet reaction instead of a comment (no notification noise).
if (pReplies.length && !failures.length && !offline && env.OU_COMMENT_ID) {
  spawnSync('gh', ['api', `repos/${REPO}/issues/comments/${env.OU_COMMENT_ID}/reactions`, '-f', 'content=+1'], { stdio: 'inherit' });
}
for (const r of pReplies) console.log(`${r?.ok ? 'ok' : 'refused'}: ${r?.msg}`);
if (lines.length) {
  const body = `@${env.OU_ACTOR}\n\n${lines.map((r) => `- ${r}`).join('\n')}\n\n<sub>Reservations coordinate effort and never block verification. Research Points record participation, not scientific merit. Policies: governance/reservations.json, governance/participation.json</sub>`;
  console.log(body);
  if (!offline && env.OU_ISSUE) spawnSync('gh', ['api', `repos/${REPO}/issues/${env.OU_ISSUE}/comments`, '-f', `body=${body}`], { stdio: 'inherit' });
}
