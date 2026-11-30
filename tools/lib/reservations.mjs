// Reservation engine: pure functions over (state, recent log, command, actor, time, policy).
// No I/O. The authoritative copy of the state lives on the `coordination` branch and is only written by
// tools/reserve-bot.mjs, which applies these functions and publishes the result with a compare-and-swap git push.
//
// Invariants enforced here (and tested in tests/js/reservations.test.mjs):
//  - a problem never has more active reservations than its class allows (slots); multi-slot problems need distinct approaches;
//  - nobody holds more than policy.max_active_per_user reservations, or starts more than max_new_per_user_per_7_days;
//  - renewals need fresh, verified evidence of progress and are capped in number and in total lifetime;
//  - an abandoned reservation (expired without a handoff) blocks the same user from re-reserving that problem for a cooldown;
//  - expiry is a pure function of time: a reservation whose expires_at has passed is void whether or not a sweep ran.
// Reservations coordinate work. They are never consulted by verification, review or submission checks.

export const ID_RE = /^OU-[A-Z]+-[0-9]{3}$/;
export const RID_RE = /^R-[0-9]{6}$/;
export const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
export const EVIDENCE_RE = /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/(pull\/[0-9]{1,7}|commit\/[0-9a-f]{7,40})$/;
const APPROACH_RE = /^[\p{L}\p{N} .,:;()'+\-–/]{3,120}$/u;
const HOUR = 3600e3;

export const emptyState = () => ({ version: 1, updated_at: null, next_id: 1, reservations: [] });
const lc = (s) => String(s).toLowerCase();
const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
const normApproach = (s) => lc(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const holders = (r) => [r.holder, ...r.collaborators];
const holds = (r, who) => holders(r).some((h) => lc(h) === lc(who));
export const isActive = (r, now) => Date.parse(r.expires_at) > now;

// ---------- parsing ----------
// Commands are single lines starting with "/". Arguments are key=value; values with spaces use double quotes.
// Anything that does not match the grammar exactly is reported as an error and ignored.
export function parseCommands(body, max = 5) {
  const out = [];
  for (const raw of String(body).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('/')) continue;
    if (out.length >= max) { out.push({ error: `at most ${max} commands per comment` }); break; }
    out.push(parseLine(line));
  }
  return out;
}

function parseLine(line) {
  const toks = [];
  const re = /\s*(?:([a-z]+)=(?:"([^"]{0,200})"|(\S+))|(\S+))/gy;
  let m;
  while (re.lastIndex < line.length && (m = re.exec(line))) {
    if (m[1]) toks.push({ k: m[1], v: m[2] ?? m[3] }); else toks.push({ w: m[4] });
  }
  const words = toks.filter((t) => t.w).map((t) => t.w);
  const kv = Object.fromEntries(toks.filter((t) => t.k).map((t) => [t.k, t.v]));
  const verb = words[0]?.slice(1);
  // The offending line is echoed inside a code span so that it cannot ping users or render links in the bot's reply.
  const bad = (e) => ({ error: `${e} (in: \`${line.slice(0, 80).replace(/`/g, "'")}\`)` });
  const allowed = (keys) => Object.keys(kv).every((k) => keys.includes(k)) || null;
  switch (verb) {
    case 'reserve': {
      if (words.length !== 2 || !ID_RE.test(words[1])) return bad('usage: /reserve OU-XX-NNN [hours=N] [approach="..."] [invite=login,login]');
      if (!allowed(['hours', 'approach', 'invite'])) return bad('unknown argument');
      const hours = kv.hours == null ? null : Number(kv.hours);
      if (hours != null && !(Number.isInteger(hours) && hours >= 1)) return bad('hours must be a positive integer');
      if (kv.approach != null && !APPROACH_RE.test(kv.approach)) return bad('approach must be 3-120 letters, digits and simple punctuation');
      const invite = kv.invite ? kv.invite.split(',').map((s) => s.replace(/^@/, '')) : [];
      if (!invite.every((l) => LOGIN_RE.test(l))) return bad('invite must be a comma-separated list of GitHub logins');
      return { verb, problem: words[1], hours, approach: kv.approach ?? null, invite };
    }
    case 'renew':
      if (words.length !== 2 || !RID_RE.test(words[1]) || !kv.evidence || !allowed(['evidence', 'hours'])) return bad('usage: /renew R-NNNNNN evidence=<link to a PR or commit adding research notes> [hours=N]');
      if (!EVIDENCE_RE.test(kv.evidence)) return bad('evidence must be a github.com pull request or commit link');
      if (kv.hours != null && !(Number.isInteger(Number(kv.hours)) && Number(kv.hours) >= 1)) return bad('hours must be a positive integer');
      return { verb, rid: words[1], evidence: kv.evidence, hours: kv.hours == null ? null : Number(kv.hours) };
    case 'release':
      if (words.length !== 2 || !RID_RE.test(words[1]) || !allowed(['handoff'])) return bad('usage: /release R-NNNNNN [handoff=<link to a PR or commit with your handoff notes>]');
      if (kv.handoff != null && !EVIDENCE_RE.test(kv.handoff)) return bad('handoff must be a github.com pull request or commit link');
      return { verb, rid: words[1], handoff: kv.handoff ?? null };
    case 'join': case 'leave':
      if (words.length !== 2 || !RID_RE.test(words[1]) || Object.keys(kv).length) return bad(`usage: /${verb} R-NNNNNN`);
      return { verb, rid: words[1] };
    case 'override': {
      const sub = words[1];
      if (!['release', 'extend'].includes(sub) || words.length !== 3 || !RID_RE.test(words[2]) || !kv.reason || !allowed(['reason', 'hours'])) return bad('usage: /override release|extend R-NNNNNN reason="..." [hours=N]');
      if (sub === 'extend' && !(Number.isInteger(Number(kv.hours)) && Number(kv.hours) >= 1)) return bad('/override extend needs hours=N');
      return { verb, sub, rid: words[2], reason: kv.reason, hours: kv.hours == null ? null : Number(kv.hours) };
    }
    case 'status':
      if (words.length > 2 || (words[1] && !ID_RE.test(words[1]))) return bad('usage: /status [OU-XX-NNN]');
      return { verb, problem: words[1] ?? null };
    default:
      return bad('unknown command; use /reserve, /renew, /release, /join, /leave, /status or /override');
  }
}

// ---------- expiry ----------
// Moves expired reservations out of the active state and returns the corresponding log events.
export function expire(state, now) {
  const events = [];
  const keep = [];
  for (const r of state.reservations) {
    if (isActive(r, now)) keep.push(r);
    else events.push({ at: r.expires_at, event: 'expire', id: r.id, problem: r.problem, actor: 'system', holders: holders(r), handoff: false });
  }
  return { state: { ...state, reservations: keep }, events };
}

// ---------- application ----------
// ctx: { now (ms), actor, policy, problems: Map(id -> {classification}), maintainers: Set(lowercase logins),
//        log: recent log events (any order), evidence: (url) -> {ok, reason} (already resolved, synchronous) }
// Returns { state, events, reply } where reply is a short human-readable result.
export function apply(state0, cmd, ctx) {
  const { now, actor, policy } = ctx;
  let { state, events } = expire(state0, now);
  const log = [...ctx.log, ...events]; // includes reservations that expired just now
  const done = (reply, newEvents = []) => ({ state: newEvents.length ? { ...state, updated_at: iso(now) } : state, events: [...events, ...newEvents], reply });
  if (cmd.error) return done(`not understood: ${cmd.error}`);
  const find = (rid) => state.reservations.find((r) => r.id === rid);
  const activeFor = (who) => state.reservations.filter((r) => holds(r, who));
  const isMaintainer = ctx.maintainers.has(lc(actor));
  const replace = (r) => { state = { ...state, reservations: state.reservations.map((x) => (x.id === r.id ? r : x)) }; };
  const ev = (event, r, extra = {}) => ({ at: iso(now), event, id: r.id, problem: r.problem, actor, ...extra });

  switch (cmd.verb) {
    case 'status': {
      const rs = state.reservations.filter((r) => !cmd.problem || r.problem === cmd.problem);
      return done(rs.length ? rs.map(describe).join('\n') : `no active reservations${cmd.problem ? ` on ${cmd.problem}` : ''}`);
    }
    case 'reserve': {
      const prob = ctx.problems.get(cmd.problem);
      if (!prob) return done(`${cmd.problem}: unknown problem`);
      const rule = policy.by_class[prob.classification];
      const onProblem = state.reservations.filter((r) => r.problem === cmd.problem);
      if (onProblem.some((r) => holds(r, actor))) return done(`${cmd.problem}: you already hold a reservation on this problem`);
      if (onProblem.length >= rule.slots) return done(`${cmd.problem} is reserved: ${onProblem.map(describe).join('; ')}. You may still work on it and submit; verification is never blocked by a reservation.`);
      if (rule.slots > 1) {
        if (!cmd.approach) return done(`${cmd.problem} allows ${rule.slots} concurrent investigations by distinct approaches; add approach="..."`);
        if (onProblem.some((r) => r.approach && normApproach(r.approach) === normApproach(cmd.approach))) return done(`${cmd.problem}: an investigation with that approach is already active; describe a distinct approach`);
      }
      if (activeFor(actor).length >= policy.max_active_per_user) return done(`you already hold ${policy.max_active_per_user} active reservations; release one first`);
      const weekAgo = now - 7 * 24 * HOUR;
      const recent = log.filter((e) => e.event === 'reserve' && lc(e.actor) === lc(actor) && Date.parse(e.at) > weekAgo).length;
      if (recent >= policy.max_new_per_user_per_7_days) return done(`you have started ${recent} reservations in the last 7 days (limit ${policy.max_new_per_user_per_7_days})`);
      const lastEnd = log.filter((e) => e.problem === cmd.problem && ['expire', 'release'].includes(e.event) && (e.holders || []).some((h) => lc(h) === lc(actor)))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
      if (lastEnd && !lastEnd.handoff && Date.parse(lastEnd.at) + policy.cooldown_hours_after_abandon * HOUR > now) {
        return done(`${cmd.problem}: your previous reservation ended without handoff notes; you can reserve it again after ${iso(Date.parse(lastEnd.at) + policy.cooldown_hours_after_abandon * HOUR)} (or submit notes and release with handoff=)`);
      }
      if (cmd.invite.length > policy.max_collaborators) return done(`at most ${policy.max_collaborators} invited collaborators`);
      const hours = Math.min(cmd.hours ?? rule.default_hours, rule.max_hours);
      const r = {
        id: `R-${String(state.next_id).padStart(6, '0')}`, problem: cmd.problem, classification: prob.classification, approach: cmd.approach,
        holder: actor, collaborators: [], invited: [...new Set(cmd.invite.map(lc))].filter((l) => l !== lc(actor)),
        started_at: iso(now), expires_at: iso(now + hours * HOUR), renewals: [],
      };
      state = { ...state, next_id: state.next_id + 1, reservations: [...state.reservations, r] };
      return done(`reserved ${r.problem} as ${r.id} until ${r.expires_at}${cmd.hours && cmd.hours > rule.max_hours ? ` (capped at the class ${prob.classification} maximum of ${rule.max_hours} h)` : ''}. Before starting, read the research notebook: node tools/ou.mjs notebook ${r.problem}`, [ev('reserve', r, { approach: r.approach, expires_at: r.expires_at })]);
    }
    case 'renew': {
      const r = find(cmd.rid);
      if (!r) return done(`${cmd.rid}: no active reservation with that id (it may have expired)`);
      if (!holds(r, actor)) return done(`${cmd.rid}: only its holder or collaborators can renew it`);
      if (r.renewals.length >= policy.max_renewals) return done(`${cmd.rid}: renewal limit (${policy.max_renewals}) reached; release it with a handoff so others can continue`);
      if ([...r.renewals.map((x) => x.evidence)].includes(cmd.evidence)) return done(`${cmd.rid}: that evidence was already used for a renewal`);
      const since = r.renewals.length ? r.renewals[r.renewals.length - 1].at : r.started_at;
      const check = ctx.evidence(cmd.evidence, { problem: r.problem, holders: holders(r), since });
      if (!check.ok) return done(`${cmd.rid}: renewal refused: ${check.reason}`);
      const rule = policy.by_class[r.classification];
      const cap = Date.parse(r.started_at) + rule.max_hours * (policy.max_renewals + 1) * HOUR;
      const until = Math.min(now + Math.min(cmd.hours ?? rule.default_hours, rule.max_hours) * HOUR, cap);
      if (until <= Date.parse(r.expires_at)) return done(`${cmd.rid}: already reserved until ${r.expires_at}; renewal would not extend it`);
      const nr = { ...r, expires_at: iso(until), renewals: [...r.renewals, { at: iso(now), evidence: cmd.evidence, by: actor }] };
      replace(nr);
      return done(`${cmd.rid} renewed until ${nr.expires_at} (renewal ${nr.renewals.length} of ${policy.max_renewals})`, [ev('renew', nr, { evidence: cmd.evidence, expires_at: nr.expires_at })]);
    }
    case 'release': {
      const r = find(cmd.rid);
      if (!r) return done(`${cmd.rid}: no active reservation with that id`);
      if (lc(r.holder) !== lc(actor)) return done(`${cmd.rid}: only the holder can release it (collaborators can /leave)`);
      let handoff = false;
      if (cmd.handoff) {
        const check = ctx.evidence(cmd.handoff, { problem: r.problem, holders: holders(r), since: r.started_at });
        if (!check.ok) return done(`${cmd.rid}: handoff link not accepted (${check.reason}); release again without handoff= or with a valid link`);
        handoff = true;
      }
      state = { ...state, reservations: state.reservations.filter((x) => x.id !== r.id) };
      return done(`released ${r.id} (${r.problem})${handoff ? ' with handoff notes' : '. No handoff notes were linked: please add a notebook entry so the next contributor can continue'}`, [ev('release', r, { holders: holders(r), handoff, handoff_link: cmd.handoff })]);
    }
    case 'join': {
      const r = find(cmd.rid);
      if (!r) return done(`${cmd.rid}: no active reservation with that id`);
      if (holds(r, actor)) return done(`${cmd.rid}: you are already on it`);
      if (!r.invited.includes(lc(actor))) return done(`${cmd.rid}: only invited collaborators can join (the holder invites with invite= when reserving)`);
      if (activeFor(actor).length >= policy.max_active_per_user) return done(`you already hold ${policy.max_active_per_user} active reservations`);
      const nr = { ...r, collaborators: [...r.collaborators, actor], invited: r.invited.filter((l) => l !== lc(actor)) };
      replace(nr);
      return done(`joined ${r.id} (${r.problem}) as a collaborator`, [ev('join', nr)]);
    }
    case 'leave': {
      const r = find(cmd.rid);
      if (!r || !r.collaborators.some((c) => lc(c) === lc(actor))) return done(`${cmd.rid}: you are not a collaborator on an active reservation with that id`);
      const nr = { ...r, collaborators: r.collaborators.filter((c) => lc(c) !== lc(actor)) };
      replace(nr);
      return done(`left ${r.id}`, [ev('leave', nr)]);
    }
    case 'override': {
      if (!isMaintainer) return done('only maintainers listed in governance/maintainers.json can override reservations');
      const r = find(cmd.rid);
      if (!r) return done(`${cmd.rid}: no active reservation with that id`);
      if (cmd.sub === 'release') {
        state = { ...state, reservations: state.reservations.filter((x) => x.id !== r.id) };
        // A maintainer release is not counted against the holder (handoff: true waives the cooldown).
        return done(`maintainer released ${r.id} (${r.problem}): ${cmd.reason}`, [ev('override-release', r, { holders: holders(r), handoff: true, reason: cmd.reason })]);
      }
      const rule = policy.by_class[r.classification];
      const nr = { ...r, expires_at: iso(Math.max(Date.parse(r.expires_at), now) + Math.min(cmd.hours, rule.max_hours) * HOUR) };
      replace(nr);
      return done(`maintainer extended ${r.id} until ${nr.expires_at}: ${cmd.reason}`, [ev('override-extend', nr, { reason: cmd.reason, expires_at: nr.expires_at })]);
    }
    default:
      return done('unknown command');
  }
}

export function describe(r) {
  const who = [`@${r.holder}`, ...r.collaborators.map((c) => `@${c}`)].join(', ');
  return `${r.id} ${r.problem} by ${who}${r.approach ? ` (approach: ${r.approach})` : ''} until ${r.expires_at}`;
}

// Applies every command of one comment in order. Returns the new state, the new log events and the reply lines.
export function applyAll(state, cmds, ctx) {
  const replies = [];
  let events = [];
  for (const cmd of cmds) {
    const r = apply(state, cmd, { ...ctx, log: [...ctx.log, ...events] });
    state = r.state; events = [...events, ...r.events]; replies.push(r.reply);
  }
  if (!cmds.length) { const r = expire(state, ctx.now); state = r.state; events = r.events; }
  return { state, events, replies };
}
