// Interactive research graph. Deterministic clustered layout rendered in SVG, with no dependencies.
// The mission sits at the centre. Each research branch is a cluster on a ring around it, and each problem sits in the
// cluster of its first (main) branch, arranged in rings by classification (A innermost). A problem's other branches
// and its soft relations are drawn when it is selected, so the default view stays readable. Strict prerequisites
// are always drawn.
(function () {
  const svg = document.getElementById('graph');
  const info = document.getElementById('g-info');
  const NS = 'http://www.w3.org/2000/svg';
  const base = document.querySelector('link[rel=stylesheet]').getAttribute('href').replace(/assets\/site\.css$/, '');
  const el = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = getComputedStyle(document.documentElement);
  const color = (n) => n.kind === 'mission' ? css.getPropertyValue('--ink') : n.kind === 'branch' ? css.getPropertyValue('--accent') : css.getPropertyValue('--' + n.classification);
  const SIZE = { A: 7, B: 5.5, C: 4.5, D: 4.5, E: 4, F: 4 };
  const radius = (n) => n.kind === 'mission' ? 14 : n.kind === 'branch' ? 9 : SIZE[n.classification] || 4;
  const ORDER = 'ABCDEF';
  let CLS = {};

  fetch(base + 'api/graph.json').then((r) => r.json()).then(init).catch(() => { info.textContent = 'Could not load graph data.'; });

  function init(data) {
    CLS = data.classifications || {};
    const nodes = data.nodes.map((n) => ({ ...n, x: 0, y: 0 }));
    const idx = new Map(nodes.map((n) => [n.id, n]));
    const edges = data.edges.filter((e) => idx.has(e.source) && idx.has(e.target)).map((e) => ({ ...e, s: idx.get(e.source), t: idx.get(e.target) }));
    const branches = nodes.filter((n) => n.kind === 'branch');
    const problems = nodes.filter((n) => n.kind === 'problem');
    for (const p of problems) p.branchIds = edges.filter((e) => e.type === 'contributes' && e.s === p).map((e) => e.t.id);

    // ---- layout ----
    const SPACING = 10.5; // Vogel-spiral constant; neighbouring nodes end up about 15 units apart
    const GOLDEN = Math.PI * (3 - Math.sqrt(5));
    const members = new Map(branches.map((b) => [b.id, []]));
    const orphans = [];
    for (const p of problems) (members.get(p.branchIds[0]) || orphans).push(p);
    const clusterR = (k) => SPACING * Math.sqrt(k + 3) + 10;
    const gap = 46;
    const span = branches.map((b) => 2 * clusterR(members.get(b.id).length) + gap);
    const ringR = Math.max(230, span.reduce((s, x) => s + x, 0) / (2 * Math.PI));
    let acc = 0;
    branches.forEach((b, i) => {
      const a = -Math.PI / 2 + ((acc + span[i] / 2) / ringR);
      acc += span[i];
      b.angle = a; b.x = Math.cos(a) * ringR; b.y = Math.sin(a) * ringR;
      const list = members.get(b.id).sort((p, q) => ORDER.indexOf(p.classification) - ORDER.indexOf(q.classification) || p.id.localeCompare(q.id));
      list.forEach((p, k) => { const r = SPACING * Math.sqrt(k + 3), t = k * GOLDEN + a; p.x = b.x + Math.cos(t) * r; p.y = b.y + Math.sin(t) * r; });
      b.clusterR = clusterR(list.length);
    });
    orphans.forEach((p, k) => { const r = SPACING * Math.sqrt(k + 3), t = k * GOLDEN; p.x = Math.cos(t) * r * 0.6; p.y = Math.sin(t) * r * 0.6; });

    // ---- draw ----
    const view = el('g'); svg.appendChild(view);
    // Arrowhead sized in user units, with its tip exactly at the end of the path.
    const defs = el('defs'); const m = el('marker', { id: 'arr', viewBox: '0 0 10 10', refX: '10', refY: '5', markerWidth: '9', markerHeight: '9', markerUnits: 'userSpaceOnUse', orient: 'auto' });
    m.appendChild(el('path', { d: 'M0,0.5 L10,5 L0,9.5 z', fill: css.getPropertyValue('--A') })); defs.appendChild(m); svg.appendChild(defs);
    const gHalo = el('g'), gE = el('g'), gN = el('g'), gP = el('g'), gL = el('g');
    view.append(gHalo, gE, gN, gP, gL); // prerequisite arrows (gP) are drawn above the nodes so they are never hidden
    for (const b of branches) gHalo.appendChild(el('circle', { class: 'cluster', cx: b.x, cy: b.y, r: b.clusterR + 6 }));
    const home = (n) => (n.kind === 'problem' ? idx.get(n.branchIds[0]) : null);
    const curve = (e) => {
      const mx = (e.s.x + e.t.x) / 2, my = (e.s.y + e.t.y) / 2, dx = e.t.x - e.s.x, dy = e.t.y - e.s.y;
      if (e.type !== 'prerequisite') {
        const bend = e.type === 'motivates' ? 0 : 0.18;
        return `M${e.s.x},${e.s.y} Q${mx - dy * bend},${my + dx * bend} ${e.t.x},${e.t.y}`;
      }
      // Prerequisites bow AWAY from what they would otherwise cross: the branch hub when both ends share a cluster,
      // the centre of the ring when they are in different clusters.
      const len = Math.hypot(dx, dy) || 1;
      const hs = home(e.s), ht = home(e.t);
      const c = hs && hs === ht ? hs : { x: 0, y: 0 };
      let ux = mx - c.x, uy = my - c.y, ul = Math.hypot(ux, uy);
      if (ul < 1e-6) { ux = -dy; uy = dx; ul = len; } // midpoint on the centre: bow sideways
      const push = hs && hs === ht ? Math.max(18, 0.45 * len) : 0.3 * len;
      const cx = mx + (ux / ul) * push, cy = my + (uy / ul) * push;
      // Trim both ends to the node circles: the line leaves the source's edge, and the arrow tip touches the target's edge.
      const trim = (n, toX, toY, extra) => { const vx = toX - n.x, vy = toY - n.y, d = Math.hypot(vx, vy) || 1, r = radius(n) + extra; return [n.x + (vx / d) * r, n.y + (vy / d) * r]; };
      const [sx, sy] = trim(e.s, cx, cy, 1), [tx2, ty2] = trim(e.t, cx, cy, 1.5);
      return `M${sx},${sy} Q${cx},${cy} ${tx2},${ty2}`;
    };
    for (const e of edges) {
      if (e.type === 'prerequisite') {
        const d = curve(e);
        e.el = el('g', { class: 'edge prerequisite' });
        e.el.append(el('path', { class: 'halo', d, fill: 'none' }), el('path', { class: 'line', d, fill: 'none', 'marker-end': 'url(#arr)' }));
        const t = el('title'); t.textContent = `${e.s.id} must be resolved before ${e.t.id}`; e.el.appendChild(t);
        gP.appendChild(e.el);
      } else {
        e.el = el('path', { class: `edge ${e.type}`, d: curve(e), fill: 'none' });
        gE.appendChild(e.el);
      }
    }
    for (const n of nodes) {
      const g = el('g', { class: `node ${n.kind}${n.progress ? ' progress' : ''}`, transform: `translate(${n.x},${n.y})`, tabindex: '0', role: 'button', 'aria-label': `${n.id}: ${n.title}` });
      g.appendChild(el('circle', { r: radius(n), fill: color(n) }));
      const title = el('title'); title.textContent = n.kind === 'problem' ? `${n.id} (${n.class_name}): ${n.title}` : n.title; g.appendChild(title);
      g.addEventListener('click', (ev) => { ev.stopPropagation(); select(n); });
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(n); } });
      n.el = g; gN.appendChild(g);
    }
    // Branch labels sit outside their cluster, on the side facing away from the centre.
    for (const b of branches) {
      const d = ringR + b.clusterR + 16, c = Math.cos(b.angle), s = Math.sin(b.angle);
      const anchor = c > 0.35 ? 'start' : c < -0.35 ? 'end' : 'middle';
      // Two balanced lines keep labels compact, so the whole graph can be drawn larger.
      const words = b.title.split(' ');
      let cut = 1, best = Infinity;
      for (let k = 1; k < words.length; k++) { const diff = Math.abs(words.slice(0, k).join(' ').length - words.slice(k).join(' ').length); if (diff < best) { best = diff; cut = k; } }
      const lines = words.length > 2 ? [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : [b.title];
      const y = s * d + (s > 0.35 ? 14 : s < -0.35 ? -4 - (lines.length - 1) * 17 : 4 - (lines.length - 1) * 8);
      const t = el('text', { class: 'blabel', x: c * d, y, 'text-anchor': anchor });
      lines.forEach((ln, k) => { const sp = el('tspan', { x: c * d, dy: k ? 17 : 0 }); sp.textContent = ln; t.appendChild(sp); });
      t.addEventListener('click', (ev) => { ev.stopPropagation(); select(b); });
      b.label = t; gL.appendChild(t);
    }
    const ml = el('text', { class: 'mlabel', x: 0, y: 30, 'text-anchor': 'middle' }); ml.textContent = 'Unification (mission)'; gL.appendChild(ml);
    const mission = idx.get('MISSION'); if (mission) mission.label = ml;

    // ---- pan & zoom ----
    let tx = 0, ty = 0, sc = 1, drag = null, moved = false;
    const upd = () => view.setAttribute('transform', `translate(${tx},${ty}) scale(${sc})`);
    let lastFit = null;
    function fitTo(list, zoomCap = 3) {
      lastFit = [list, zoomCap];
      const r = svg.getBoundingClientRect(); if (!r.width) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const n of list) { const p = n.kind === 'branch' ? n.clusterR + 10 : 10; x0 = Math.min(x0, n.x - p); x1 = Math.max(x1, n.x + p); y0 = Math.min(y0, n.y - p); y1 = Math.max(y1, n.y + p); }
      // room for the outward branch labels
      for (const n of list) if (n.label && n.kind === 'branch') { const bb = n.label.getBBox(); x0 = Math.min(x0, bb.x); x1 = Math.max(x1, bb.x + bb.width); y0 = Math.min(y0, bb.y); y1 = Math.max(y1, bb.y + bb.height); }
      const pad = 16;
      sc = Math.min((r.width - 2 * pad) / (x1 - x0), (r.height - 2 * pad) / (y1 - y0), zoomCap);
      tx = r.width / 2 - ((x0 + x1) / 2) * sc; ty = r.height / 2 - ((y0 + y1) / 2) * sc; upd();
    }
    const fitAll = () => fitTo(nodes.filter((n) => n.el.style.display !== 'none'));
    // One pointer pans; two pointers (touch) pinch-zoom around their midpoint.
    const pts = new Map(); let pinch = null;
    const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    svg.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { const m = mid(), r = svg.getBoundingClientRect(); pinch = { d: m.d, sc, tx, ty, mx: m.x - r.left, my: m.y - r.top }; drag = null; moved = true; return; }
      drag = { x: e.clientX - tx, y: e.clientY - ty, sx: e.clientX, sy: e.clientY }; moved = false;
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) { const m = mid(), r = svg.getBoundingClientRect(), k = m.d / pinch.d; sc = pinch.sc * k; tx = (m.x - r.left) - (pinch.mx - pinch.tx) * k; ty = (m.y - r.top) - (pinch.my - pinch.ty) * k; upd(); return; }
      if (!drag) return;
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 4) { moved = true; svg.setPointerCapture(e.pointerId); }
      if (moved) { tx = e.clientX - drag.x; ty = e.clientY - drag.y; upd(); }
    });
    const end = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; const k = Math.exp(-e.deltaY * 0.0015); tx = mx - (mx - tx) * k; ty = my - (my - ty) * k; sc *= k; upd(); }, { passive: false });
    document.getElementById('g-reset').addEventListener('click', () => { fb.value = ''; fc.value = ''; fu.checked = false; select(null); fitAll(); });
    // Refit whenever the canvas itself changes size (window resize, late CSS/font layout, mobile rotation).
    let lastW = 0, lastH = 0;
    new ResizeObserver(() => { const r = svg.getBoundingClientRect(); if (Math.abs(r.width - lastW) < 2 && Math.abs(r.height - lastH) < 2) return; lastW = r.width; lastH = r.height; lastFit ? fitTo(...lastFit) : fitAll(); }).observe(svg);

    // ---- selection & filtering ----
    let selected = null;
    function select(n) {
      if (selected) selected.el.classList.remove('sel'); selected = n;
      if (!n) { info.innerHTML = '<p class="muted">Select a problem or branch to see details. Drag to pan, scroll or pinch to zoom.</p>'; filter(); return; }
      n.el.classList.add('sel');
      const nb = edges.filter((e) => e.s === n || e.t === n);
      const pre = nb.filter((e) => e.type === 'prerequisite' && e.t === n).map((e) => e.s), req = nb.filter((e) => e.type === 'prerequisite' && e.s === n).map((e) => e.t);
      const rel = nb.filter((e) => e.type === 'related').map((e) => (e.s === n ? e.t : e.s));
      const link = (x) => x.kind === 'problem' ? `<a href="${base}problems/${esc(x.id)}/">${esc(x.id)}</a> ${esc(x.title)}` : esc(x.title);
      const ul = (a) => a.length ? `<ul>${a.map((x) => `<li>${link(x)}</li>`).join('')}</ul>` : '<p class="muted">none</p>';
      if (n.kind === 'problem') {
        info.innerHTML = `<h3>${esc(n.id)}</h3><p>${esc(n.title)}</p><p><span class="badge cls-${esc(n.classification)}">${esc(n.class_name)}</span> <span class="badge" title="${esc(n.difficulty_label)}">Difficulty ${n.difficulty}/10</span> <span class="badge">${esc(n.status)}</span> <span class="badge">${esc(n.review)}</span>${n.progress ? ' <span class="badge">verified progress</span>' : ''}</p>${n.description ? `<p>${esc(n.description)}</p>` : ''}${n.status_summary ? `<h4>Current status</h4><p class="small">${esc(n.status_summary)}</p>` : ''}<p><a class="btn" href="${base}problems/${esc(n.id)}/">Open problem page</a></p><h4>Branches</h4>${ul(n.branchIds.map((id) => idx.get(id)))}<h4>Prerequisites</h4>${ul(pre)}<h4>Required by</h4>${ul(req)}<h4>Related</h4>${ul(rel)}`;
      } else if (n.kind === 'branch') {
        const all = problems.filter((p) => p.branchIds.includes(n.id));
        const counts = ORDER.split('').map((c) => [c, all.filter((p) => p.classification === c).length]).filter(([, k]) => k);
        info.innerHTML = `<h3>${esc(n.title)}</h3><p class="muted">Research branch</p>${n.description ? `<p>${esc(n.description)}</p>` : ''}<p>${all.length} problems bear on this branch (${members.get(n.id).length} have it as their main branch and are shown in its cluster).</p><p>${counts.map(([c, k]) => `<span class="badge cls-${c}">${esc(CLS[c] || c)}: ${k}</span>`).join(' ')}</p><p><button type="button" class="btn btn-ghost" id="g-zoom">Zoom to this branch</button></p>`;
        document.getElementById('g-zoom').addEventListener('click', () => fitTo([n, ...members.get(n.id)]));
      } else {
        info.innerHTML = `<h3>${esc(n.title)}</h3><p class="muted">Overall mission: a guiding aim, not a posed problem. Every branch is motivated by it.</p>`;
      }
      filter(n);
      typeset();
    }
    function typeset() {
      if (typeof renderMathInElement === 'function') renderMathInElement(info, { delimiters: [{ left: '$', right: '$', display: false }], throwOnError: false, trust: false, strict: 'ignore', maxExpand: 500, maxSize: 20 });
    }

    const fb = document.getElementById('g-branch'), fc = document.getElementById('g-cls'), fr = document.getElementById('g-related'), fu = document.getElementById('g-unresolved');
    function filter(focus) {
      const b = fb.value, c = fc.value, showRel = fr.checked, onlyA = fu.checked;
      const vis = new Set(nodes.filter((n) => {
        if (n.kind !== 'problem') return !b || n.id === b || n.kind === 'mission';
        if (c && n.classification !== c) return false; if (onlyA && n.classification !== 'A') return false;
        return !b || n.branchIds.includes(b);
      }));
      const near = focus ? new Set([focus, ...edges.filter((e) => e.s === focus || e.t === focus).flatMap((e) => [e.s, e.t])]) : null;
      for (const n of nodes) {
        n.el.style.display = vis.has(n) ? '' : 'none';
        n.el.classList.toggle('dim', !!near && !near.has(n));
        if (n.label) { n.label.style.display = vis.has(n) ? '' : 'none'; n.label.classList.toggle('dim', !!near && !near.has(n)); }
      }
      for (const e of edges) {
        const touches = !!focus && (e.s === focus || e.t === focus);
        let show = vis.has(e.s) && vis.has(e.t);
        if (e.type === 'related') show = show && (showRel || touches);
        if (e.type === 'contributes') show = show && touches;      // cluster membership already shows the main branch
        e.el.style.display = show ? '' : 'none';
        e.el.classList.toggle('hl', touches);
        e.el.classList.toggle('dim', !!near && !touches);
      }
      for (const h of gHalo.children) h.style.display = b ? 'none' : '';
    }
    for (const x of [fc, fr, fu]) x.addEventListener('change', () => filter(selected));
    fb.addEventListener('change', () => { select(fb.value ? idx.get(fb.value) : null); fitAll(); });
    svg.addEventListener('click', () => { if (!moved) select(null); });

    const focusId = new URLSearchParams(location.search).get('focus');
    filter(); fitAll();
    if (focusId && idx.has(focusId)) {
      const n = idx.get(focusId); select(n);
      const home = n.kind === 'problem' ? idx.get(n.branchIds[0]) : n;
      fitTo(home && home.kind === 'branch' ? [home, ...members.get(home.id)] : [n], 1.8);
    }
  }
})();
