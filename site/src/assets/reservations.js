// Live reservation status for a problem page. Reads the public state file on the coordination branch and renders it
// with textContent only (no HTML from data). Reservations are advisory; this script never blocks anything.
(function () {
  const sec = document.getElementById('reservation');
  if (!sec) return;
  const box = sec.querySelector('.res-status');
  const id = sec.dataset.problem;
  const slots = Number(sec.dataset.slots) || 1;
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const left = (t) => {
    const ms = Date.parse(t) - Date.now();
    if (ms <= 0) return 'expired';
    const h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3);
    return h >= 48 ? `${Math.round(h / 24)} days left` : `${h} h ${m} min left`;
  };
  fetch(sec.dataset.stateUrl, { cache: 'no-store' })
    .then((r) => (r.status === 404 ? { reservations: [] } : r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((st) => {
      const rs = (st.reservations || []).filter((r) => r.problem === id && Date.parse(r.expires_at) > Date.now());
      box.textContent = '';
      if (!rs.length) { box.appendChild(el('p', `Not reserved. ${slots > 1 ? `${slots} investigation slots are free.` : 'Available.'}`, 'res-free')); return; }
      box.appendChild(el('p', `${rs.length} of ${slots} slot(s) in use:`, 'res-taken'));
      const ul = el('ul');
      for (const r of rs) {
        const li = el('li');
        li.appendChild(el('strong', r.id));
        li.appendChild(document.createTextNode(` · ${[r.holder, ...(r.collaborators || [])].map((x) => '@' + x).join(', ')}`));
        if (r.approach) li.appendChild(document.createTextNode(` · approach: ${r.approach}`));
        const exp = new Date(r.expires_at);
        li.appendChild(document.createTextNode(` · expires ${exp.toLocaleString()} (${left(r.expires_at)})`));
        if (r.renewals && r.renewals.length) li.appendChild(document.createTextNode(` · renewed ${r.renewals.length}×`));
        ul.appendChild(li);
      }
      box.appendChild(ul);
    })
    .catch(() => { box.textContent = ''; box.appendChild(el('p', 'Could not load the live reservation status. Check the reservations issue instead.', 'muted')); });
}());
