// Interactive research graph: dependency-free force layout rendered in SVG, with pan/zoom, filtering and focus.
(function () {
  const svg = document.getElementById('graph');
  const info = document.getElementById('g-info');
  const NS = 'http://www.w3.org/2000/svg';
  const base = document.querySelector('link[rel=stylesheet]').getAttribute('href').replace(/assets\/site\.css$/, '');
  const el = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = getComputedStyle(document.documentElement);
  const color = (n) => n.kind === 'mission' ? css.getPropertyValue('--ink') : n.kind === 'branch' ? css.getPropertyValue('--accent') : css.getPropertyValue('--' + n.classification);
  const radius = (n) => n.kind === 'mission' ? 16 : n.kind === 'branch' ? 11 : n.classification === 'A' ? 4 + n.difficulty : 4;

  fetch(base + 'api/graph.json').then((r) => r.json()).then(init).catch(() => { info.textContent = 'Could not load graph data.'; });

  function init(data) {
    const nodes = data.nodes.map((n, i) => ({ ...n, x: Math.cos(i) * (200 + (i % 7) * 30), y: Math.sin(i) * (200 + (i % 5) * 30), vx: 0, vy: 0 }));
    const idx = new Map(nodes.map((n) => [n.id, n]));
    const edges = data.edges.filter((e) => idx.has(e.source) && idx.has(e.target)).map((e) => ({ ...e, s: idx.get(e.source), t: idx.get(e.target) }));
    const mission = idx.get('MISSION'); if (mission) { mission.fx = 0; mission.fy = 0; }
    const branches = nodes.filter((n) => n.kind === 'branch');
    // Branches are pinned on a ring so the layout stays legible; problems settle around the branches they bear on.
    branches.forEach((b, i) => { const a = (2 * Math.PI * i) / branches.length - Math.PI / 2; b.x = b.fx = Math.cos(a) * 340; b.y = b.fy = Math.sin(a) * 340; });
    nodes.filter((n) => n.kind === 'problem').forEach((n) => { const bs = edges.filter((e) => e.s === n && e.type === 'contributes').map((e) => e.t); if (bs.length) { n.x = bs.reduce((s, b) => s + b.x, 0) / bs.length * 1.25 + (Math.random() - 0.5) * 40; n.y = bs.reduce((s, b) => s + b.y, 0) / bs.length * 1.25 + (Math.random() - 0.5) * 40; } });

    // simulation
    for (let it = 0; it < 450; it++) {
      const alpha = 1 - it / 450;
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j]; let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy || 0.01;
        if (d2 > 90000) continue; const f = (900 * alpha) / d2; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      for (const e of edges) {
        const L = e.type === 'motivates' ? 340 : e.type === 'contributes' ? 90 : 60; const k = e.type === 'contributes' ? 0.012 : 0.03;
        const dx = e.t.x - e.s.x, dy = e.t.y - e.s.y, d = Math.sqrt(dx * dx + dy * dy) || 1, f = ((d - L) * k * alpha) / d;
        e.s.vx += dx * f; e.s.vy += dy * f; e.t.vx -= dx * f; e.t.vy -= dy * f;
      }
      for (const n of nodes) { if (n.fx != null) { n.x = n.fx; n.y = n.fy; continue; } n.vx *= 0.6; n.vy *= 0.6; n.x += n.vx; n.y += n.vy; }
    }

    const view = el('g'); svg.appendChild(view);
    const defs = el('defs'); const m = el('marker', { id: 'arr', viewBox: '0 0 10 10', refX: '14', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
    m.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', fill: css.getPropertyValue('--A') })); defs.appendChild(m); svg.appendChild(defs);
    const gE = el('g'), gN = el('g'); view.append(gE, gN);
    for (const e of edges) { e.el = el('line', { class: `edge ${e.type}`, x1: e.s.x, y1: e.s.y, x2: e.t.x, y2: e.t.y }); if (e.type === 'prerequisite') e.el.setAttribute('marker-end', 'url(#arr)'); gE.appendChild(e.el); }
    for (const n of nodes) {
      const g = el('g', { class: `node ${n.kind}${n.progress ? ' progress' : ''}`, transform: `translate(${n.x},${n.y})`, tabindex: '0', role: 'button', 'aria-label': `${n.id}: ${n.title}` });
      const c = el('circle', { r: radius(n), fill: color(n) }); g.appendChild(c);
      if (n.kind !== 'problem') { const t = el('text', { x: radius(n) + 4, y: 4 }); t.textContent = n.kind === 'mission' ? 'Unification (mission)' : n.title; g.appendChild(t); }
      const title = el('title'); title.textContent = `${n.id}: ${n.title}`; g.appendChild(title);
      g.addEventListener('click', (ev) => { ev.stopPropagation(); select(n); });
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(n); } });
      n.el = g; gN.appendChild(g);
    }

    // pan & zoom
    let tx = 0, ty = 0, sc = 1, drag = null;
    const fit = () => { const r = svg.getBoundingClientRect(); tx = r.width / 2; ty = r.height / 2; sc = Math.min(r.width, r.height) / 1050; upd(); };
    const upd = () => view.setAttribute('transform', `translate(${tx},${ty}) scale(${sc})`);
    svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX - tx, y: e.clientY - ty }; svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', (e) => { if (drag) { tx = e.clientX - drag.x; ty = e.clientY - drag.y; upd(); } });
    svg.addEventListener('pointerup', () => { drag = null; });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; const k = Math.exp(-e.deltaY * 0.0015); tx = mx - (mx - tx) * k; ty = my - (my - ty) * k; sc *= k; upd(); }, { passive: false });
    document.getElementById('g-reset').addEventListener('click', () => { fit(); select(null); });
    window.addEventListener('resize', fit); fit();

    let selected = null;
    function select(n) {
      if (selected) selected.el.classList.remove('sel'); selected = n;
      if (!n) { info.innerHTML = '<p class="muted">Select a node to see details.</p>'; filter(); return; }
      n.el.classList.add('sel');
      const nb = edges.filter((e) => e.s === n || e.t === n);
      const pre = nb.filter((e) => e.type === 'prerequisite' && e.t === n).map((e) => e.s), req = nb.filter((e) => e.type === 'prerequisite' && e.s === n).map((e) => e.t);
      const rel = nb.filter((e) => e.type === 'related').map((e) => (e.s === n ? e.t : e.s));
      const link = (x) => x.kind === 'problem' ? `<a href="${base}problems/${esc(x.id)}/">${esc(x.id)}</a> ${esc(x.title)}` : esc(x.title);
      const ul = (a) => a.length ? `<ul>${a.map((x) => `<li>${link(x)}</li>`).join('')}</ul>` : '<p class="muted">none</p>';
      info.innerHTML = n.kind === 'problem'
        ? `<h3>${esc(n.id)}</h3><p>${esc(n.title)}</p><p><span class="badge cls-${esc(n.classification)}">${esc(n.classification)}</span> <span class="badge">${esc(n.status)}</span> <span class="badge">${esc(n.review)}</span>${n.progress ? ' <span class="badge">verified progress</span>' : ''}</p><p><a class="btn" href="${base}problems/${esc(n.id)}/">Open problem page</a></p><h4>Prerequisites</h4>${ul(pre)}<h4>Required by</h4>${ul(req)}<h4>Related</h4>${ul(rel)}`
        : `<h3>${esc(n.title)}</h3><p class="muted">${n.kind === 'branch' ? 'Research branch' : 'Overall mission (a guiding aim, not a posed problem)'}</p><p>${nodes.filter((x) => edges.some((e) => e.type === 'contributes' && e.s === x && e.t === n)).length} problems linked.</p>`;
      filter(n);
    }

    const fb = document.getElementById('g-branch'), fc = document.getElementById('g-cls'), fr = document.getElementById('g-related'), fu = document.getElementById('g-unresolved');
    function filter(focus) {
      const b = fb.value, c = fc.value, showRel = fr.checked, onlyA = fu.checked;
      const vis = new Set(nodes.filter((n) => {
        if (n.kind !== 'problem') return !b || n.id === b || n.kind === 'mission';
        if (c && n.classification !== c) return false; if (onlyA && n.classification !== 'A') return false;
        if (b && !edges.some((e) => e.type === 'contributes' && e.s === n && e.t.id === b)) return false; return true;
      }));
      const near = focus ? new Set([focus, ...edges.filter((e) => e.s === focus || e.t === focus).flatMap((e) => [e.s, e.t])]) : null;
      for (const n of nodes) { n.el.style.display = vis.has(n) ? '' : 'none'; n.el.classList.toggle('dim', !!near && !near.has(n)); }
      for (const e of edges) { const show = vis.has(e.s) && vis.has(e.t) && (showRel || e.type !== 'related'); e.el.style.display = show ? '' : 'none'; e.el.classList.toggle('dim', !!near && !(near.has(e.s) && near.has(e.t) && (e.s === focus || e.t === focus))); }
    }
    for (const x of [fb, fc, fr, fu]) x.addEventListener('change', () => filter(selected));
    svg.addEventListener('click', () => select(null));
    const focusId = new URLSearchParams(location.search).get('focus');
    if (focusId && idx.has(focusId)) { const n = idx.get(focusId); select(n); const r = svg.getBoundingClientRect(); sc = 1.6; tx = r.width / 2 - n.x * sc; ty = r.height / 2 - n.y * sc; upd(); }
    else filter();
  }
})();
