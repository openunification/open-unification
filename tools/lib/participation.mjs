// Research Points (RP): participation accounting. Pure functions, no I/O.
//
// Model: an append-only event log (on the coordination branch) of commands that contributors posted as GitHub comments,
// each stamped with GitHub's own comment time (server-authoritative), plus system events (referral milestones observed
// in repository data). The state is a deterministic replay (fold) of the log sorted by time, so commands that reach the
// bot out of order are still applied in the order they were made, and re-delivered comments are ignored (comment id).
//
// RP measure recorded participation. They are not a measure of competence or correctness, they never feed the
// scientific Contribution Score (ledger/ledger.jsonl), and they confer no review or approval authority.
//
// Safeguards (all configurable in governance/participation.json):
//  - one active research session per person (no overlapping credit); a separate track for unattended computation,
//    which is recorded in hours but earns no RP (machine runtime is not human effort);
//  - each stretch of a session is credited for at most checkpoint_interval_minutes after the last start, resume or
//    checkpoint, so long sessions need periodic confirmation; sessions are capped at max_session_hours;
//  - daily cap on credited minutes; self-reported time is labelled, capped per entry/day/week and limited to recent days;
//  - sessions linked to verified evidence (a PR or commit by the person) are labelled "substantiated";
//  - referral RP: direct (single-level) only, once per milestone per referred person, account-age check, no
//    self-referral or mutual referral, rolling 30-day caps; maintainers can revoke any award; nothing is deleted.
import crypto from 'node:crypto';
import { LOGIN_RE, ID_RE, EVIDENCE_RE } from './reservations.mjs';

const MIN = 60e3;
const DAY = 24 * 3600e3;
const NOTE_RE = /^[^<>`@\r\n[\]]{1,300}$/u;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const lc = (s) => String(s).toLowerCase();
const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

export const PARTICIPATION_VERBS = new Set(['session', 'compute', 'register', 'recognize', 'revoke-rp']);
export const isParticipationLine = (line) => PARTICIPATION_VERBS.has(String(line).trim().slice(1).split(/\s+/)[0]);

// ---------- parsing ----------
export function parseParticipation(body, policy) {
  const out = [];
  for (const raw of String(body).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('/') || !isParticipationLine(line)) continue;
    if (out.length >= (policy.max_commands_per_comment || 5)) { out.push({ error: 'too many commands in one comment' }); break; }
    out.push(parseLine(line, policy));
  }
  return out;
}

function tokens(line) {
  const toks = [];
  const re = /\s*(?:([a-z]+)=(?:"([^"]{0,300})"|(\S+))|(\S+))/gy;
  let m;
  while (re.lastIndex < line.length && (m = re.exec(line))) { if (m[1]) toks.push({ k: m[1], v: m[2] ?? m[3] }); else toks.push({ w: m[4] }); }
  return { words: toks.filter((t) => t.w).map((t) => t.w), kv: Object.fromEntries(toks.filter((t) => t.k).map((t) => [t.k, t.v])) };
}

function parseLine(line, policy) {
  const { words, kv } = tokens(line);
  const bad = (e) => ({ error: `${e} (in: \`${line.slice(0, 80).replace(/`/g, "'")}\`)` });
  const only = (keys) => Object.keys(kv).every((k) => keys.includes(k));
  const verb = words[0].slice(1);
  if (kv.note != null && !NOTE_RE.test(kv.note)) return bad('note must be 1-300 characters without < > ` @ [ ] (notes are public)');
  if (kv.evidence != null && !EVIDENCE_RE.test(kv.evidence)) return bad('evidence must be a github.com pull request or commit link');
  const problem = words.find((w) => ID_RE.test(w)) || null;
  if (verb === 'session' || verb === 'compute') {
    const sub = words[1];
    const rest = words.slice(2).filter((w) => w !== problem);
    if (verb === 'compute') {
      if (!['start', 'end'].includes(sub) || rest.length || !only(['note'])) return bad('usage: /compute start [OU-XX-NNN] [note="..."] | /compute end');
      return { verb, sub, problem, note: kv.note ?? null };
    }
    switch (sub) {
      case 'start':
        if (rest.length || !only(['type', 'note'])) return bad('usage: /session start [OU-XX-NNN] type=<type> [note="..."]');
        if (!policy.session_types.includes(kv.type)) return bad(`type must be one of: ${policy.session_types.join(', ')}`);
        return { verb, sub, problem, type: kv.type, note: kv.note ?? null };
      case 'pause': case 'resume':
        if (words.length !== 2 || Object.keys(kv).length) return bad(`usage: /session ${sub}`);
        return { verb, sub };
      case 'checkpoint': case 'end':
        if (rest.length || problem || !only(['note', 'evidence'])) return bad(`usage: /session ${sub} [note="..."] [evidence=<PR or commit URL>]`);
        return { verb, sub, note: kv.note ?? null, evidence: kv.evidence ?? null };
      case 'log': {
        if (rest.length || !only(['minutes', 'type', 'date', 'note'])) return bad('usage: /session log minutes=N type=<type> [OU-XX-NNN] [date=YYYY-MM-DD] [note="..."]');
        const minutes = Number(kv.minutes);
        if (!(Number.isInteger(minutes) && minutes >= 1 && minutes <= policy.self_reported.max_minutes_per_entry)) return bad(`minutes must be 1-${policy.self_reported.max_minutes_per_entry}`);
        if (!policy.session_types.includes(kv.type)) return bad(`type must be one of: ${policy.session_types.join(', ')}`);
        if (kv.date != null && !DATE_RE.test(kv.date)) return bad('date must be YYYY-MM-DD');
        return { verb, sub, problem, minutes, type: kv.type, date: kv.date ?? null, note: kv.note ?? null };
      }
      default: return bad('usage: /session start|pause|resume|checkpoint|end|log');
    }
  }
  if (verb === 'register') {
    if (words.length !== 1 || !only(['ref'])) return bad('usage: /register [ref=<login of the person who invited you>]');
    const ref = kv.ref ? kv.ref.replace(/^@/, '') : null;
    if (ref && !LOGIN_RE.test(ref)) return bad('ref must be a GitHub login');
    return { verb, ref };
  }
  if (verb === 'recognize') {
    const who = (words[1] || '').replace(/^@/, '');
    const kind = words[2];
    if (words.length !== 3 || !LOGIN_RE.test(who) || !['onboarding-assistance', 'research-group'].includes(kind) || !kv.reason || !NOTE_RE.test(kv.reason)) return bad('usage: /recognize @login onboarding-assistance newcomer=@login reason="..." | /recognize @login research-group group=<slug> reason="..."');
    if (kind === 'onboarding-assistance' && !(kv.newcomer && LOGIN_RE.test(kv.newcomer.replace(/^@/, '')) && only(['newcomer', 'reason']))) return bad('onboarding-assistance needs newcomer=@login');
    if (kind === 'research-group' && !(kv.group && SLUG_RE.test(kv.group) && only(['group', 'reason']))) return bad('research-group needs group=<slug>');
    return { verb, who, kind, newcomer: kv.newcomer?.replace(/^@/, '') ?? null, group: kv.group ?? null, reason: kv.reason };
  }
  if (verb === 'revoke-rp') {
    if (words.length !== 2 || !/^E-[0-9]{6}$/.test(words[1]) || !kv.reason || !NOTE_RE.test(kv.reason) || !only(['reason'])) return bad('usage: /revoke-rp E-NNNNNN reason="..."');
    return { verb, target: words[1], reason: kv.reason };
  }
  return bad('unknown command');
}

// ---------- event log ----------
export const eventHash = (e) => crypto.createHash('sha256').update(JSON.stringify(e)).digest('hex');
export function appendEvents(log, newEvents) {
  const out = [...log];
  for (const e of newEvents) {
    const prev = out.length ? eventHash(out[out.length - 1]) : 'GENESIS';
    out.push({ id: `E-${String(out.length + 1).padStart(6, '0')}`, ...e, prev_hash: prev });
  }
  return out;
}
export function verifyChain(log) {
  let prev = 'GENESIS';
  for (const [i, e] of log.entries()) {
    if (e.prev_hash !== prev) return `event ${i + 1} (${e.id}): chain broken`;
    if (e.id !== `E-${String(i + 1).padStart(6, '0')}`) return `event ${i + 1}: id must be E-${String(i + 1).padStart(6, '0')}`;
    prev = eventHash(e);
  }
  return null;
}
const order = (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.comment_id ?? 0) - (b.comment_id ?? 0) || (a.idx ?? 0) - (b.idx ?? 0) || a.id.localeCompare(b.id);

// ---------- replay ----------
export function fold(log, { now, policy, maintainers }) {
  const users = new Map();
  const results = new Map();
  const revoked = new Map();
  const seenComments = new Set();
  const awards = [];
  const I = policy.checkpoint_interval_minutes * MIN;
  const maxSession = policy.max_session_hours * 3600e3;
  const user = (login) => {
    const k = lc(login);
    if (!users.has(k)) users.set(k, { login, registered_at: null, referred_by: null, referral_valid: false, active: null, compute: null, sessions: 0, minutes: { recorded: 0, substantiated: 0, self_reported: 0, unattended: 0 }, day: {}, selfDay: {}, referrals: [], rp_awards: [] });
    return users.get(k);
  };
  const res = (e, ok, msg) => results.set(e.id, { ok, msg });

  // Revocations first: they are absolute, whatever their position in time.
  for (const e of log) {
    if (e.kind === 'command' && e.cmd?.verb === 'revoke-rp') {
      if (!maintainers.has(lc(e.actor))) continue;
      if (!revoked.has(e.cmd.target)) revoked.set(e.cmd.target, { by: e.actor, reason: e.cmd.reason, at: e.at });
    }
  }

  const credit = (u, intervals, kind, sessionEventId) => {
    if (revoked.has(sessionEventId)) return 0;
    let total = 0;
    for (const [a, b] of intervals) {
      let t = a;
      while (t < b) {
        const dayEnd = Date.parse(`${dayOf(t)}T00:00:00Z`) + DAY;
        const end = Math.min(b, dayEnd);
        const d = dayOf(t);
        const used = u.day[d] || 0;
        const add = Math.max(0, Math.min((end - t) / MIN, policy.max_credited_minutes_per_day - used));
        u.day[d] = used + add;
        total += add;
        t = end;
      }
    }
    u.minutes[kind] += total;
    return total;
  };
  // Credited intervals of a session: each stretch counts for at most I after the last confirmation.
  const intervalsOf = (s, endAt) => {
    const hardEnd = Math.min(endAt, Date.parse(s.started_at) + maxSession);
    const out = [];
    for (const seg of s.segments) {
      const segEnd = Math.min(seg.to ?? hardEnd, hardEnd);
      const confirms = [seg.from, ...s.checkpoints.filter((c) => c > seg.from && c < segEnd)];
      confirms.forEach((c, i) => { const stop = i + 1 < confirms.length ? confirms[i + 1] : segEnd; if (stop > c) out.push([c, Math.min(stop, c + I)]); });
    }
    return out;
  };
  const closeSession = (u, at) => {
    const s = u.active;
    if (s.segments.length && s.segments[s.segments.length - 1].to == null) s.segments[s.segments.length - 1].to = at;
    const mins = credit(u, intervalsOf(s, at), s.substantiated ? 'substantiated' : 'recorded', s.event);
    u.sessions += 1;
    u.active = null;
    return mins;
  };
  const autoCloseIfStale = (u, t) => {
    if (u.active && t > Date.parse(u.active.started_at) + maxSession) closeSession(u, Date.parse(u.active.started_at) + maxSession);
    if (u.compute && t > Date.parse(u.compute.started_at) + policy.unattended.max_hours * 3600e3) { u.minutes.unattended += policy.unattended.max_hours * 60; u.compute = null; }
  };
  const awardRp = (u, e, kind, rp, reason, key) => {
    if (revoked.has(e.id) || revoked.has(key)) { awards.push({ id: key, to: u.login, kind, rp: 0, at: e.at, reason, revoked: true }); return 0; }
    let granted = rp;
    if (kind === 'referral') {
      const since = Date.parse(e.at) - 30 * DAY;
      const recent = u.rp_awards.filter((a) => a.kind === 'referral' && Date.parse(a.at) > since).reduce((s, a) => s + a.rp, 0);
      granted = Math.max(0, Math.min(rp, policy.referral.max_referral_rp_per_30_days - recent));
    }
    const a = { id: key, to: u.login, kind, rp: granted, requested: rp, at: e.at, reason };
    u.rp_awards.push(a); awards.push(a);
    return granted;
  };

  for (const e of [...log].sort(order)) {
    const t = Date.parse(e.at);
    if (e.kind === 'command') {
      if (e.comment_id != null) {
        const key = `${e.comment_id}:${e.idx ?? 0}`;
        if (seenComments.has(key)) { res(e, false, 'duplicate delivery ignored'); continue; }
        seenComments.add(key);
      }
      const c = e.cmd;
      const u = user(e.actor);
      autoCloseIfStale(u, t);
      if (c.verb === 'session' && c.sub === 'log') {
        const date = c.date || dayOf(t);
        const age = (Date.parse(`${dayOf(t)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY;
        if (age < 0 || age > policy.self_reported.max_days_back) { res(e, false, `date must be within the last ${policy.self_reported.max_days_back} days`); continue; }
        const sr = policy.self_reported;
        const week = Object.entries(u.selfDay).filter(([d]) => Math.abs(Date.parse(d) - Date.parse(date)) < 7 * DAY).reduce((s, [, m]) => s + m, 0);
        const allowed = Math.max(0, Math.min(c.minutes, sr.max_minutes_per_day - (u.selfDay[date] || 0), sr.max_minutes_per_7_days - week, policy.max_credited_minutes_per_day - (u.day[date] || 0)));
        if (revoked.has(e.id) || allowed <= 0) { res(e, false, revoked.has(e.id) ? 'revoked' : 'self-reported time limit reached for that period'); continue; }
        u.selfDay[date] = (u.selfDay[date] || 0) + allowed;
        u.day[date] = (u.day[date] || 0) + allowed;
        u.minutes.self_reported += allowed;
        res(e, true, `self-reported ${allowed} minutes on ${date}${allowed < c.minutes ? ` (capped from ${c.minutes})` : ''}`);
        continue;
      }
      if (c.verb === 'session') {
        const s = u.active;
        if (c.sub === 'start') {
          if (s) { res(e, false, `a session is already active (started ${s.started_at}); end it first`); continue; }
          u.active = { event: e.id, problem: c.problem, type: c.type, started_at: e.at, segments: [{ from: t, to: null }], checkpoints: [], substantiated: false };
          res(e, true, `session started${c.problem ? ` on ${c.problem}` : ''} (${c.type})`);
        } else if (!s) res(e, false, 'no active session');
        else if (c.sub === 'pause') {
          const seg = s.segments[s.segments.length - 1];
          if (seg.to != null) res(e, false, 'session is already paused');
          else { seg.to = t; res(e, true, 'session paused'); }
        } else if (c.sub === 'resume') {
          if (s.segments[s.segments.length - 1].to == null) res(e, false, 'session is not paused');
          else { s.segments.push({ from: t, to: null }); res(e, true, 'session resumed'); }
        } else if (c.sub === 'checkpoint' || c.sub === 'end') {
          if (s.segments[s.segments.length - 1].to == null) s.checkpoints.push(t);
          if (c.evidence && e.facts?.evidence_ok) s.substantiated = true;
          const evMsg = c.evidence ? (e.facts?.evidence_ok ? '; evidence verified (substantiated)' : `; evidence not accepted: ${e.facts?.evidence_reason || 'unverified'}`) : '';
          if (c.sub === 'end') { const m = closeSession(u, t); res(e, true, `session ended: ${Math.round(m)} credited minutes${evMsg}`); }
          else res(e, true, `checkpoint recorded${evMsg}`);
        }
      } else if (c.verb === 'compute') {
        if (c.sub === 'start') {
          if (u.compute) res(e, false, 'an unattended computation is already recorded as running');
          else { u.compute = { started_at: e.at, problem: c.problem }; res(e, true, 'unattended computation started (recorded as machine time, earns no RP)'); }
        } else if (!u.compute) res(e, false, 'no unattended computation running');
        else { u.minutes.unattended += (t - Date.parse(u.compute.started_at)) / MIN; u.compute = null; res(e, true, 'unattended computation ended'); }
      } else if (c.verb === 'register') {
        if (u.registered_at) { res(e, false, 'already registered'); continue; }
        u.registered_at = e.at;
        let msg = 'registered';
        if (c.ref) {
          const r = users.get(lc(c.ref));
          const why = lc(c.ref) === lc(e.actor) ? 'self-referral is not allowed'
            : !r?.registered_at ? `@${c.ref} is not a registered contributor`
              : r.referred_by && lc(r.referred_by) === lc(e.actor) ? 'mutual referrals are not credited'
                : !e.facts?.account_age_ok ? `accounts younger than ${policy.referral.min_account_age_days} days are not credited as referrals`
                  : null;
          u.referred_by = c.ref;
          if (why) msg += `; referral not credited: ${why}`;
          else {
            u.referral_valid = true;
            const since = t - 30 * DAY;
            const recentRegs = r.referrals.filter((x) => x.credited && Date.parse(x.at) > since).length;
            const credited = recentRegs < policy.referral.max_credited_registrations_per_30_days;
            r.referrals.push({ login: e.actor, at: e.at, credited, milestones: [] });
            if (credited) awardRp(r, e, 'referral', policy.referral.awards.registration, `referred registration of @${e.actor}`, `${e.id}:registration`);
            msg += `; referral by @${r.login} recorded${credited ? '' : ' (referral cap reached; not credited)'}`;
          }
        }
        res(e, true, msg);
      } else if (c.verb === 'recognize') {
        if (!maintainers.has(lc(e.actor))) { res(e, false, 'only maintainers can record recognition'); continue; }
        if (lc(c.who) === lc(e.actor)) { res(e, false, 'maintainers cannot recognize themselves'); continue; }
        const key = c.kind === 'onboarding-assistance' ? `onboarding:${lc(c.newcomer)}` : `group:${c.group}`;
        if (awards.some((a) => a.key === key && !a.revoked)) { res(e, false, `already recognized (${key})`); continue; }
        const target = user(c.who);
        const a = awardRp(target, e, 'recognition', policy.referral.awards[c.kind], `${c.kind}: ${c.reason}`, e.id);
        awards[awards.length - 1].key = key;
        res(e, true, `recognized @${c.who}: ${c.kind} (${a} RP)`);
      } else if (c.verb === 'revoke-rp') {
        res(e, maintainers.has(lc(e.actor)), maintainers.has(lc(e.actor)) ? `revoked ${c.target}` : 'only maintainers can revoke');
      }
    } else if (e.kind === 'referral-milestone') {
      const referred = users.get(lc(e.referred));
      if (!referred?.referral_valid) { res(e, false, 'no credited referral'); continue; }
      const r = users.get(lc(referred.referred_by));
      const entry = r?.referrals.find((x) => lc(x.login) === lc(e.referred));
      if (!entry) { res(e, false, 'no referral entry'); continue; }
      if (entry.milestones.includes(e.milestone)) { res(e, false, 'milestone already recorded'); continue; }
      entry.milestones.push(e.milestone);
      const rp = awardRp(r, e, 'referral', policy.referral.awards[e.milestone], `@${e.referred}: ${e.milestone}`, e.id);
      res(e, true, `${e.milestone} of @${e.referred}: ${rp} RP to @${r.login}`);
    }
  }

  // Open sessions are valued as of `now` (provisionally) without being closed in the log.
  const out = {};
  for (const [k, u] of users) {
    autoCloseIfStale(u, now);
    let active = null;
    if (u.active) {
      const snap = JSON.parse(JSON.stringify({ day: u.day, minutes: u.minutes }));
      const s = u.active;
      const mins = credit(u, intervalsOf(s, now), s.substantiated ? 'substantiated' : 'recorded', s.event);
      const running = s.segments[s.segments.length - 1].to == null;
      const lastConfirm = Math.max(s.segments[s.segments.length - 1].from, ...s.checkpoints);
      active = { problem: s.problem, type: s.type, started_at: s.started_at, paused: !running, credited_minutes: Math.round(mins * 10) / 10, confirm_by: running ? iso(lastConfirm + I) : null, ends_by: iso(Date.parse(s.started_at) + maxSession) };
      Object.assign(u, snap); // provisional minutes are reported in `active`, not added to the permanent totals
    }
    const rpOf = (m) => Math.floor(m / policy.minutes_per_rp + 1e-9);
    const rp = {
      recorded: rpOf(u.minutes.recorded), substantiated: rpOf(u.minutes.substantiated), self_reported: rpOf(u.minutes.self_reported),
      referral: u.rp_awards.filter((a) => a.kind === 'referral').reduce((s, a) => s + a.rp, 0),
      recognition: u.rp_awards.filter((a) => a.kind === 'recognition').reduce((s, a) => s + a.rp, 0),
    };
    rp.total = rp.recorded + rp.substantiated + rp.self_reported + rp.referral + rp.recognition;
    const activeRefs = u.referrals.filter((x) => x.milestones.includes('first-investigation')).length;
    out[k] = {
      login: u.login, registered_at: u.registered_at, referred_by: u.referral_valid ? u.referred_by : null,
      rp, minutes: Object.fromEntries(Object.entries(u.minutes).map(([a, b]) => [a, Math.round(b)])), sessions: u.sessions,
      by_day: Object.fromEntries(Object.entries(u.day).sort().map(([d, m]) => [d, Math.round(m)])),
      active, computing: u.compute ? { started_at: u.compute.started_at, problem: u.compute.problem } : null,
      milestone: nextMilestone(rp.total, policy.milestones),
      referrals: { registered: u.referrals.length, active: activeRefs, people: u.referrals.map((x) => ({ login: x.login, at: x.at, credited: x.credited, milestones: x.milestones })) },
      community_distinctions: policy.community_distinctions.filter((d) => activeRefs >= d.active_referrals).map((d) => d.name),
      rp_awards: u.rp_awards.map(({ id, kind, rp: r, requested, at, reason }) => ({ id, kind, rp: r, requested, at, reason })),
    };
  }
  return { users: out, results, awards, revoked: Object.fromEntries(revoked) };
}

export function nextMilestone(total, milestones) {
  const reached = milestones.filter((m) => total >= m);
  const next = milestones.find((m) => total < m) ?? null;
  const prev = reached.length ? reached[reached.length - 1] : 0;
  return { reached, next, progress: next ? (total - prev) / (next - prev) : 1 };
}
