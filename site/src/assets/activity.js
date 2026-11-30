// Research activity feed with filters. Repository events come from api/activity.json; investigations started are
// read from the public coordination log. Rendered with textContent only.
(function () {
  const list = document.getElementById('act-list');
  if (!list) return;
  const form = document.getElementById('act-filters');
  const base = list.dataset.base;
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const q = new URLSearchParams(location.search);
  for (const k of ['section', 'category', 'type', 'group', 'problem']) if (q.get(k) && form.elements[k]) form.elements[k].value = q.get(k);
  Promise.all([
    fetch(list.dataset.api).then((r) => r.json()),
    fetch(list.dataset.groups).then((r) => r.json()).catch(() => ({ groups: [] })),
    fetch(list.dataset.log, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).catch(() => ''),
  ]).then(([act, groups, log]) => {
    const types = act.types;
    const events = act.events.slice();
    for (const line of log.split('\n')) {
      if (!line.trim()) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.event === 'reserve') events.push({ date: String(e.at).slice(0, 10), type: 'investigation-started', title: `Investigation started on ${e.problem}`, problem: e.problem, category: e.problem ? e.problem.split('-')[1] : null, section: null, people: [e.actor], ref: e.id || '' });
    }
    events.sort((a, b) => b.date.localeCompare(a.date));
    types['investigation-started'] = 'Investigation started';
    const groupProblems = new Map(groups.groups.map((g) => [g.slug, { problems: new Set(g.problems || []), cats: new Set(g.focus_categories || []), people: new Set([...(g.coordinators || []), ...(g.members || [])].map((x) => x.toLowerCase())) }]));
    function render() {
      const f = Object.fromEntries(new FormData(form));
      const g = f.group ? groupProblems.get(f.group) : null;
      const shown = events.filter((e) => (!f.section || e.section === f.section) && (!f.category || e.category === f.category) && (!f.type || e.type === f.type)
        && (!f.problem || e.problem === f.problem.trim().toUpperCase())
        && (!g || g.problems.has(e.problem) || g.cats.has(e.category) || e.people.some((p) => g.people.has(String(p).toLowerCase()))));
      list.textContent = '';
      if (!shown.length) { list.appendChild(el('li', 'No events match these filters yet.', 'muted')); return; }
      for (const e of shown.slice(0, 200)) {
        const li = el('li');
        li.appendChild(el('span', e.date, 'act-date'));
        li.appendChild(el('span', types[e.type] || e.type, 'badge'));
        if (e.problem) { const a = el('a', e.title); a.href = `${base}problems/${e.problem}/`; li.appendChild(a); } else li.appendChild(el('span', e.title));
        if (e.people.length) li.appendChild(el('span', ` · ${e.people.map((p) => '@' + p).join(', ')}`, 'muted'));
        list.appendChild(li);
      }
    }
    form.addEventListener('change', render);
    form.addEventListener('input', render);
    render();
  }).catch(() => { list.textContent = ''; list.appendChild(el('li', 'Could not load the activity feed.', 'muted')); });
}());
