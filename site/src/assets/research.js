// Live research views: researcher dashboard, research-session panel, referral page, the Research Points tile on
// profiles, and the referral banner on the join page. Data: the static API on this site (reviewed repository record)
// and the public coordination branch (participation totals, reservations). All text is set with textContent.
(function () {
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; };
  const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
  const getJSON = (u, fallback) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : fallback)).catch(() => fallback);
  const hours = (m) => `${Math.round(m / 6) / 10} h`;
  const rpOf = (min, rate) => Math.floor(min / rate);
  const dayKey = (d) => d.toISOString().slice(0, 10);
  const section = (parent, title) => { const s = el('section'); s.appendChild(el('h2', title)); parent.appendChild(s); return s; };
  const ulOf = (items, empty) => { if (!items.length) return el('p', empty, 'muted'); const ul = el('ul'); for (const i of items) ul.appendChild(i instanceof Node ? i : el('li', i)); return ul; };
  const link = (txt, href) => { const a = el('a', txt); a.href = href; return a; };
  const li = (...kids) => { const l = el('li'); for (const k of kids) l.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); return l; };

  function metric(n, label, desc) {
    const d = el('div', null, 'metric');
    d.appendChild(el('span', String(n), 'metric-n'));
    d.appendChild(el('span', label, 'metric-l'));
    if (desc) d.appendChild(el('span', desc, 'metric-d'));
    return d;
  }

  // Progress bar toward the next participation milestone. Numeric label alongside, so it never depends on colour.
  function milestoneBar(m, total) {
    const wrap = el('div', null, 'milestone');
    if (!m || !m.next) { wrap.appendChild(el('p', `${total} Research Points: every participation milestone reached.`)); return wrap; }
    const prev = m.reached.length ? m.reached[m.reached.length - 1] : 0;
    wrap.appendChild(el('p', `${total} Research Points · next participation milestone ${m.next} (${m.next - total} to go)`));
    const bar = el('div', null, 'progress'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', String(prev)); bar.setAttribute('aria-valuemax', String(m.next)); bar.setAttribute('aria-valuenow', String(total));
    const fill = el('span'); fill.style.width = `${Math.max(2, Math.round(m.progress * 100))}%`; bar.appendChild(fill); wrap.appendChild(bar);
    if (m.reached.length) wrap.appendChild(el('p', `Milestones reached: ${m.reached.join(', ')}`, 'muted small'));
    return wrap;
  }

  // Daily research time, last 60 days: single series, one hue (accent), thin bars, 2px gaps, hover tooltip, table view.
  function historyChart(byDay, rate) {
    const days = [];
    const today = new Date();
    for (let i = 59; i >= 0; i--) { const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)); const k = dayKey(d); days.push({ k, m: byDay[k] || 0 }); }
    const box = el('div', null, 'chart');
    const W = 600, H = 140, pad = { l: 34, r: 6, t: 8, b: 20 };
    const max = Math.max(60, ...days.map((d) => d.m));
    const top = Math.ceil(max / 60) * 60;
    const bw = (W - pad.l - pad.r) / days.length;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Recorded research time per day over the last 60 days', class: 'chart-svg' });
    const y = (m) => pad.t + (H - pad.t - pad.b) * (1 - m / top);
    for (const g of [0, top / 2, top]) {
      s.appendChild(svg('line', { x1: pad.l, x2: W - pad.r, y1: y(g), y2: y(g), class: 'chart-grid' }));
      const t = svg('text', { x: pad.l - 4, y: y(g) + 3, 'text-anchor': 'end', class: 'chart-axis' }); t.textContent = `${g / 60}h`; s.appendChild(t);
    }
    const tip = el('div', null, 'chart-tip'); tip.hidden = true;
    days.forEach((d, i) => {
      const x = pad.l + i * bw;
      if (d.m > 0) {
        const h = Math.max(1, y(0) - y(d.m));
        const r = Math.min(2, (bw - 2) / 2);
        s.appendChild(svg('path', { class: 'chart-bar', d: `M${x + 1},${y(0)} v${-(h - r)} q0,${-r} ${r},${-r} h${bw - 2 - 2 * r} q${r},0 ${r},${r} v${h - r} z` }));
      }
      const hit = svg('rect', { x, y: pad.t, width: bw, height: H - pad.t - pad.b, class: 'chart-hit', tabindex: d.m ? '0' : '-1' });
      const show = () => { tip.hidden = false; tip.textContent = `${d.k}: ${hours(d.m)} · ${rpOf(d.m, rate)} RP`; tip.style.left = `${((x + bw / 2) / W) * 100}%`; };
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', () => { tip.hidden = true; }); hit.addEventListener('blur', () => { tip.hidden = true; });
      s.appendChild(hit);
      if (i % 15 === 0 || i === days.length - 1) { const t = svg('text', { x: x + bw / 2, y: H - 5, 'text-anchor': 'middle', class: 'chart-axis' }); t.textContent = d.k.slice(5); s.appendChild(t); }
    });
    box.appendChild(s); box.appendChild(tip);
    const det = el('details'); det.appendChild(el('summary', 'Show as a table'));
    const tbl = el('table', null, 'ptable'); const tb = el('tbody');
    for (const d of days.filter((x) => x.m > 0).reverse()) { const tr = el('tr'); tr.appendChild(el('td', d.k)); tr.appendChild(el('td', hours(d.m))); tr.appendChild(el('td', `${rpOf(d.m, rate)} RP`)); tb.appendChild(tr); }
    if (!tb.children.length) { const tr = el('tr'); tr.appendChild(el('td', 'No recorded research time in this period.')); tb.appendChild(tr); }
    tbl.appendChild(tb); det.appendChild(tbl); box.appendChild(det);
    return box;
  }

  function periodSummary(u, rec, rate) {
    const now = Date.now();
    const within = (date, days) => now - Date.parse(`${date}T00:00:00Z`) < days * 86400e3;
    const mins = (days) => Object.entries((u && u.by_day) || {}).filter(([d]) => days == null || within(d, days)).reduce((s, [, m]) => s + m, 0);
    const acc = (days) => (rec ? rec.awards.filter((a) => days == null || within(a.date, days)).length : 0);
    const tbl = el('table', null, 'ptable');
    const head = el('tr'); for (const h of ['Period', 'Research time', 'Research Points from time', 'Accepted contributions']) { const th = el('th', h); th.scope = 'col'; head.appendChild(th); }
    const thead = el('thead'); thead.appendChild(head); tbl.appendChild(thead);
    const tb = el('tbody');
    for (const [label, days] of [['Today', 1], ['Last 7 days', 7], ['Last 30 days', 30], ['All time', null]]) {
      const tr = el('tr'); const m = mins(days);
      for (const v of [label, hours(m), String(rpOf(m, rate)), String(acc(days))]) tr.appendChild(el('td', v));
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    return tbl;
  }

  function activeSession(u, asOf, rate, interval) {
    if (!u || !u.active) return el('p', 'No research session in progress.', 'muted');
    const a = u.active;
    const box = el('div', null, 'session-live');
    const dot = el('span', null, a.paused ? 'live-dot paused' : 'live-dot'); dot.setAttribute('aria-hidden', 'true');
    const p = el('p'); p.appendChild(dot);
    p.appendChild(document.createTextNode(`${a.paused ? 'Paused' : 'In progress'}: ${a.type}${a.problem ? ` on ${a.problem}` : ''}, started ${new Date(a.started_at).toLocaleString()}.`));
    box.appendChild(p);
    const line = el('p'); box.appendChild(line);
    const tick = () => {
      // Provisional view: credited minutes as of the last bot run, plus elapsed time up to the checkpoint limit.
      // The authoritative value is computed on GitHub from comment timestamps.
      let m = a.credited_minutes;
      if (!a.paused && a.confirm_by) {
        const until = Math.min(Date.now(), Date.parse(a.confirm_by), Date.parse(a.ends_by));
        m += Math.max(0, (until - Date.parse(asOf)) / 60e3);
      }
      const toNext = rate - (m % rate);
      line.textContent = `${Math.floor(m)} min credited so far (${rpOf(m, rate)} RP, provisional) · ${Math.ceil(toNext)} min to the next Research Point${!a.paused && a.confirm_by ? ` · post a checkpoint before ${new Date(a.confirm_by).toLocaleTimeString()} to keep time counting` : ''}`;
    };
    tick();
    if (!a.paused) setInterval(tick, 30e3);
    box.appendChild(el('p', `Time beyond ${interval} minutes without a checkpoint is not credited.`, 'muted small'));
    return box;
  }

  // ---------------- dashboard ----------------
  const dash = document.getElementById('dashboard');
  if (dash) {
    const form = document.getElementById('dash-form');
    const q = new URLSearchParams(location.search).get('u');
    if (q) form.elements.u.value = q;
    form.addEventListener('submit', (e) => { e.preventDefault(); const u = form.elements.u.value.trim(); if (LOGIN.test(u)) location.search = `?u=${encodeURIComponent(u)}`; });
    if (q && LOGIN.test(q)) renderDashboard(q.toLowerCase());
  }
  async function renderDashboard(login) {
    const d = dash.dataset;
    const [rec, totals, res, act] = await Promise.all([
      getJSON(`${d.api}researchers/${login}.json`, null), getJSON(d.totals, { users: {}, milestones: [], minutes_per_rp: 10 }),
      getJSON(d.reservations, { reservations: [] }), getJSON(`${d.api}activity.json`, { events: [], types: {} }),
    ]);
    const u = totals.users ? totals.users[login] : null;
    const rate = totals.minutes_per_rp || 10;
    dash.textContent = '';
    dash.appendChild(el('h2', `@${(rec && rec.login) || (u && u.login) || login}`));
    if (!rec && !u) { dash.appendChild(el('p', 'No public record for this login yet. Register with /register on the research-sessions issue, or propose a problem to get started.', 'muted')); return; }
    const mt = el('div', null, 'metrics');
    mt.appendChild(metric(rec ? rec.contribution_score : 0, 'Contribution Score', 'reviewed, accepted scientific work'));
    mt.appendChild(metric(rec ? rec.impact.internal_total : 0, 'Research Impact', 'recorded uses of this work'));
    mt.appendChild(metric(u ? u.rp.total : 0, 'Research Points', 'recorded participation'));
    mt.appendChild(metric(u ? hours(u.minutes.recorded + u.minutes.substantiated + u.minutes.self_reported) : '0 h', 'Research time', u ? `${hours(u.minutes.substantiated)} substantiated · ${hours(u.minutes.self_reported)} self-reported` : ''));
    dash.appendChild(mt);
    const p = el('p', null, 'small'); p.appendChild(link('Public profile', `${d.base}contributors/${login}/`)); p.appendChild(document.createTextNode(' · ')); p.appendChild(link('Record a session', `${d.base}session/?login=${login}`)); p.appendChild(document.createTextNode(' · ')); p.appendChild(link('Inviting researchers', `${d.base}referrals/?u=${login}`)); dash.appendChild(p);

    const s1 = section(dash, 'Participation');
    s1.appendChild(milestoneBar(u && u.milestone, u ? u.rp.total : 0));
    s1.appendChild(activeSession(u, totals.as_of, rate, 60));
    if (u && u.computing) s1.appendChild(el('p', `Unattended computation running since ${new Date(u.computing.started_at).toLocaleString()} (recorded; earns no Research Points).`, 'muted'));
    s1.appendChild(el('h3', 'Research time per day'));
    s1.appendChild(historyChart((u && u.by_day) || {}, rate));
    s1.appendChild(el('h3', 'Summary'));
    s1.appendChild(periodSummary(u, rec, rate));
    if (u) s1.appendChild(el('p', `Research Points by kind: recorded ${u.rp.recorded}, substantiated ${u.rp.substantiated}, self-reported ${u.rp.self_reported}, community ${u.rp.referral}, recognition ${u.rp.recognition}. Research Points measure participation, not scientific competence.`, 'muted small'));

    const s2 = section(dash, 'Active investigations');
    const mine = (res.reservations || []).filter((r) => [r.holder, ...(r.collaborators || [])].some((x) => String(x).toLowerCase() === login) && Date.parse(r.expires_at) > Date.now());
    s2.appendChild(ulOf(mine.map((r) => li(link(r.problem, `${d.base}problems/${r.problem}/`), ` · ${r.id} · expires ${new Date(r.expires_at).toLocaleString()}`)), 'No active reservations.'));

    if (rec) {
      const s3 = section(dash, 'Scientific record');
      const counts = el('ul');
      counts.appendChild(el('li', `Accepted contributions: ${rec.awards.length}`));
      counts.appendChild(el('li', `Problems resolved: ${rec.problems_resolved.length}`));
      counts.appendChild(el('li', `Partial results: ${rec.partial_results.length}`));
      counts.appendChild(el('li', `Problems proposed: ${rec.proposals.filter((x) => x.role === 'added-to-open-unification').length} (${rec.proposals.filter((x) => x.status === 'accepted' && x.role === 'added-to-open-unification').length} accepted)`));
      counts.appendChild(el('li', `Reviews: ${rec.reviews.length}`));
      counts.appendChild(el('li', `Research notebook entries: ${rec.notebook_entries.length}`));
      counts.appendChild(el('li', `Collaborators: ${rec.collaborators.length ? rec.collaborators.map((c) => '@' + c).join(', ') : 'none yet'}`));
      s3.appendChild(counts);
      s3.appendChild(el('h3', 'Research distinctions'));
      s3.appendChild(ulOf(rec.distinctions.map((x) => x.name), 'None yet. Distinctions mark scientific milestones, such as a first accepted contribution or a replication.'));
      if (u && u.community_distinctions.length) { s3.appendChild(el('h3', 'Community distinctions')); s3.appendChild(ulOf(u.community_distinctions, '')); }
      s3.appendChild(el('h3', 'Recent accepted contributions'));
      s3.appendChild(ulOf(rec.awards.slice(-8).reverse().map((a) => li(`${a.date} · `, link(a.problem, `${d.base}problems/${a.problem}/`), ` · ${a.type.replace(/-/g, ' ')} · CS ${a.contribution_score}`)), 'None yet.'));
      const prof = rec.profile;
      if (prof && prof.objectives && prof.objectives.length) {
        s3.appendChild(el('h3', 'Personal objectives (optional, self-set)'));
        s3.appendChild(ulOf(prof.objectives.map((o) => `${o.text}${o.target_date ? ` (by ${o.target_date})` : ''}${o.done ? ' (done)' : ''}`), ''));
      }
      // Recent activity related to this researcher's problems and disciplines.
      const probs = new Set([...rec.awards.map((a) => a.problem), ...rec.notebook_entries.map((e) => e.problem), ...mine.map((r) => r.problem)]);
      const cats = new Set([...probs].map((x) => x.split('-')[1]));
      const rel = act.events.filter((e) => probs.has(e.problem) || cats.has(e.category)).slice(0, 12);
      const s4 = section(dash, 'Activity related to your research');
      s4.appendChild(ulOf(rel.map((e) => li(`${e.date} · ${act.types[e.type] || e.type} · `, e.problem ? link(e.title, `${d.base}problems/${e.problem}/`) : el('span', e.title))), 'No related activity yet.'));
    }
  }

  // ---------------- research sessions ----------------
  const sess = document.getElementById('session-ui');
  if (sess) {
    const form = document.getElementById('session-form');
    const cmd = document.getElementById('session-cmd');
    const selfForm = document.getElementById('selflog-form');
    const selfCmd = document.getElementById('selflog-cmd');
    const q = new URLSearchParams(location.search);
    if (q.get('login')) form.elements.login.value = q.get('login');
    if (q.get('problem')) form.elements.problem.value = q.get('problem');
    const quote = (v) => `"${v.replace(/["<>`@\[\]\r\n]/g, "'")}"`;
    let action = 'start';
    function build() {
      const f = Object.fromEntries(new FormData(form));
      const prob = /^OU-[A-Z]+-\d{3}$/.test(f.problem) ? ` ${f.problem}` : '';
      const note = f.note ? ` note=${quote(f.note)}` : '';
      const ev = /^https:\/\/github\.com\//.test(f.evidence) ? ` evidence=${f.evidence}` : '';
      cmd.textContent = action === 'start' ? `/session start${prob} type=${f.type}${note}` : ['pause', 'resume'].includes(action) ? `/session ${action}` : `/session ${action}${note}${ev}`;
      const sf = Object.fromEntries(new FormData(selfForm));
      selfCmd.textContent = `/session log minutes=${Number(sf.minutes) || 60} type=${f.type}${prob}${sf.date ? ` date=${sf.date}` : ''}${note}`;
    }
    sess.querySelectorAll('[data-session]').forEach((b) => b.addEventListener('click', () => { action = b.dataset.session; build(); }));
    form.addEventListener('input', build); selfForm.addEventListener('input', build);
    build();
    const notes = document.getElementById('private-notes');
    notes.value = localStorage.getItem('ou-private-notes') || '';
    notes.addEventListener('input', () => localStorage.setItem('ou-private-notes', notes.value));
    const live = document.getElementById('session-live');
    const show = async () => {
      const login = form.elements.login.value.trim().toLowerCase();
      if (!LOGIN.test(login)) return;
      const t = await getJSON(sess.dataset.totals, { users: {} });
      const u = t.users ? t.users[login] : null;
      live.textContent = '';
      live.appendChild(activeSession(u, t.as_of, Number(sess.dataset.rate), Number(sess.dataset.interval)));
      live.appendChild(milestoneBar(u && u.milestone, u ? u.rp.total : 0));
      live.appendChild(el('p', `Status as of ${t.as_of ? new Date(t.as_of).toLocaleString() : 'unknown'}. Updates take a minute or two after you post a command.`, 'muted small'));
    };
    form.elements.login.addEventListener('change', show);
    show();
  }

  // ---------------- referrals ----------------
  const refs = document.getElementById('referrals-ui');
  if (refs) {
    const form = document.getElementById('ref-form');
    const out = document.getElementById('ref-out');
    const q = new URLSearchParams(location.search).get('u');
    if (q) form.elements.u.value = q;
    form.addEventListener('submit', (e) => { e.preventDefault(); const u = form.elements.u.value.trim(); if (LOGIN.test(u)) location.search = `?u=${encodeURIComponent(u)}`; });
    if (q && LOGIN.test(q)) (async () => {
      const login = q.toLowerCase();
      const t = await getJSON(refs.dataset.totals, { users: {} });
      const u = t.users ? t.users[login] : null;
      const href = `${refs.dataset.origin}${refs.dataset.base}join/?ref=${encodeURIComponent(q)}`;
      out.textContent = '';
      const p = el('p'); p.appendChild(el('strong', 'Your invitation link: ')); const code = el('code', href); code.id = 'ref-link'; p.appendChild(code);
      const b = el('button', 'Copy', 'btn btn-ghost btn-sm'); b.type = 'button'; b.dataset.copy = 'ref-link'; p.appendChild(document.createTextNode(' ')); p.appendChild(b); out.appendChild(p);
      const mail = link('Share by email', `mailto:?subject=${encodeURIComponent('Open Unification: open research in mathematical physics')}&body=${encodeURIComponent(`I contribute to Open Unification, an open research collaboration on precisely stated problems in mathematical and theoretical physics. You might find it interesting:\n\n${href}`)}`);
      mail.className = 'btn btn-ghost'; out.appendChild(mail);
      out.appendChild(el('p', 'The person you invite chooses whether to name you when they register. Please send invitations personally, not in bulk.', 'muted small'));
      if (!u) { out.appendChild(el('p', 'No referral activity recorded yet.', 'muted')); return; }
      out.appendChild(el('h2', 'Your outreach'));
      const mt = el('div', null, 'metrics');
      mt.appendChild(metric(u.referrals.registered, 'Researchers introduced', 'registered with your link'));
      mt.appendChild(metric(u.referrals.active, 'Active researchers', 'completed a substantive investigation'));
      mt.appendChild(metric(u.rp.referral, 'Community Research Points', 'separate from Contribution Score'));
      out.appendChild(mt);
      out.appendChild(el('h3', 'Community distinctions'));
      out.appendChild(ulOf(u.community_distinctions, 'None yet.'));
      // Aggregate scientific activity of the people introduced (their work remains entirely their own).
      const recs = await Promise.all(u.referrals.people.map((x) => getJSON(`${refs.dataset.api}researchers/${x.login.toLowerCase()}.json`, null)));
      const sum = (f) => recs.reduce((s, r) => s + (r ? f(r) : 0), 0);
      out.appendChild(el('h3', 'Scientific activity of researchers you introduced'));
      out.appendChild(ulOf([`Accepted contributions: ${sum((r) => r.awards.length)}`, `Research notebook entries: ${sum((r) => r.notebook_entries.length)}`, `Problems proposed: ${sum((r) => r.proposals.length)}`], ''));
      out.appendChild(el('p', 'Shown in aggregate. A referral grants no ownership of or credit for anyone else\'s work.', 'muted small'));
      const det = el('details'); det.appendChild(el('summary', 'Referral record'));
      det.appendChild(ulOf(u.referrals.people.map((x) => `@${x.login} · registered ${String(x.at).slice(0, 10)} · ${x.credited ? 'credited' : 'not credited (safeguard)'} · milestones: ${x.milestones.join(', ') || 'none yet'}`), ''));
      out.appendChild(det);
    })();
  }

  // ---------------- Research Points tile on profiles ----------------
  document.querySelectorAll('[data-rp-panel]').forEach(async (tile) => {
    const t = await getJSON(tile.dataset.totals, { users: {} });
    const u = t.users ? t.users[tile.dataset.rpPanel] : null;
    tile.querySelector('.metric-n').textContent = String(u ? u.rp.total : 0);
    if (u && u.milestone && u.milestone.next) tile.querySelector('.metric-d').textContent = `recorded participation · next milestone ${u.milestone.next}`;
  });

  // ---------------- join page: invitation banner ----------------
  const join = document.getElementById('join-ref');
  if (join) {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref && LOGIN.test(ref)) {
      join.hidden = false;
      join.querySelector('[data-ref-login]').textContent = `@${ref}`;
      join.querySelector('[data-ref-cmd]').textContent = `/register ref=${ref}`;
    }
  }
}());
