// Client-side filtering of the server-rendered problem table. Works from data-* attributes; no network.
(function () {
  const form = document.getElementById('filters');
  const rows = Array.from(document.querySelectorAll('#ptable tbody tr'));
  const count = document.getElementById('count');
  const params = new URLSearchParams(location.search);
  for (const el of form.elements) if (el.name && params.has(el.name)) el.value = params.get(el.name);
  function apply() {
    const f = Object.fromEntries(new FormData(form));
    const q = (f.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    for (const r of rows) {
      const d = r.dataset;
      const ok = (!f.section || d.section === f.section) && (!f.category || d.category === f.category) && (!f.classification || d.classification === f.classification) &&
        (!f.difficulty || d.difficulty === f.difficulty) && (!f.review || d.review === f.review) && (!f.formal || d.formal === f.formal) &&
        (!f.progress || d.progress === f.progress) && q.every((w) => d.text.includes(w));
      r.hidden = !ok; if (ok) n++;
    }
    count.textContent = `${n} of ${rows.length} problems shown`;
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }
  form.addEventListener('input', apply);
  form.addEventListener('submit', (e) => e.preventDefault());
  apply();
})();
