// "Propose a research problem" form. Builds a proposal JSON entirely in the browser, keeps drafts in localStorage,
// runs the advisory similarity check, and hands the file to GitHub's "create new file" page, which then opens a pull
// request from the proposer's own account. Nothing is sent anywhere by this script.
(function () {
  const form = document.getElementById('propose-form');
  if (!form) return;
  const KEY = 'ou-proposal-draft';
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const lines = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const pipes = (v) => lines(v).map((l) => l.split('|').map((x) => x.trim()));
  const val = (n) => form.elements[n].type === 'checkbox' ? form.elements[n].checked : form.elements[n].value.trim();
  const params = new URLSearchParams(location.search);
  if (params.get('parent')) { form.elements.parent.value = params.get('parent'); form.elements.kind.value = 'subproblem'; }

  // Restore a saved draft (only fields; never auto-submits).
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d) for (const [k, v] of Object.entries(d)) { const f = form.elements[k]; if (!f) continue; if (f.type === 'checkbox') f.checked = Boolean(v); else if (!f.value) f.value = v; }
  } catch (e) { /* ignore corrupt drafts */ }
  const save = () => { const o = {}; for (const f of form.elements) if (f.name) o[f.name] = f.type === 'checkbox' ? f.checked : f.value; localStorage.setItem(KEY, JSON.stringify(o)); };
  document.getElementById('prop-save').addEventListener('click', () => { save(); document.getElementById('prop-out').textContent = 'Draft saved in this browser only.'; });

  function ref([role, citation, id]) {
    const r = { citation, role };
    if (!id) return r;
    if (/^10\.\d{4,9}\//.test(id)) r.doi = id; else if (/^https:\/\//.test(id)) r.url = id; else r.arxiv = id;
    return r;
  }
  function build() {
    const login = val('proposer');
    const original = val('original_to_proposer');
    const kind = val('kind');
    const parent = val('parent') || null;
    return {
      id: `${login}-${val('slug')}`, status: 'submitted', proposer: login, kind, title: val('title'), category: val('category'), classification: val('classification'), parent,
      statement: { formal: val('formal') || null, accessible: val('accessible') }, significance: val('significance'),
      definitions: lines(val('definitions')), assumptions: lines(val('assumptions')), resolution_criteria: val('resolution_criteria'),
      prerequisite_knowledge: lines(val('prerequisite_knowledge')), references: pipes(val('references')).map(ref), prior_attempts: lines(val('prior_attempts')),
      related_problems: val('related_problems').split(',').map((x) => x.trim()).filter(Boolean),
      dependencies: pipes(val('dependencies')).map(([k, target, justification]) => ({ target, kind: k, justification })),
      verification: { tiers: val('tiers').split(',').map(Number).filter(Boolean), methodology: val('methodology') },
      estimates: { difficulty: Number(val('difficulty')), difficulty_uncertainty: val('difficulty_uncertainty'), effort: val('effort'), effort_uncertainty: val('effort_uncertainty') },
      attribution: { literature_origin: original ? null : val('literature_origin') || null, original_to_proposer: original,
        contributors: [{ name: login, github: login, role: 'added-to-open-unification', share: 1 }, ...pipes(val('contributors')).map(([name, github, role]) => ({ name, ...(github ? { github } : {}), role, share: 0.5 }))] },
      ai_models: pipes(val('ai_models')).map(([name, provider, role]) => ({ name, provider, role })),
      review: { history: [], checklist: { precise: null, unresolved: null, literature_supports_status: null, not_duplicate: null, meaningful: null, coherent_assumptions: null, adequate_resolution_criteria: null, classification_correct: null, dependencies_accurate: null }, scientific_approval: null, admitted_as: null },
      license_agreement: true,
    };
  }
  function problems(p) {
    const out = [];
    if (!p.attribution.original_to_proposer && !p.attribution.literature_origin) out.push('Say who first formulated the question (with a citation), or tick that it is first formulated here.');
    if (!p.attribution.original_to_proposer && !p.references.some((r) => r.role === 'original-formulation')) out.push('Add a reference with role original-formulation.');
    if (['open-problem', 'conjecture'].includes(p.kind) && !p.references.some((r) => r.role === 'open-status')) out.push('Open problems and conjectures need a reference supporting that the question is open (role open-status).');
    if (p.kind === 'subproblem' && !p.parent) out.push('A subproblem needs a parent problem.');
    if (p.kind !== 'speculative-question' && !p.statement.formal) out.push('Give a formal statement (only speculative questions may omit it).');
    for (const d of p.dependencies) if (!d.justification || d.justification.length < 40) out.push(`Dependency on ${d.target || '?'} needs a mathematical justification (at least 40 characters).`);
    return out;
  }

  let corpus = null;
  const loadCorpus = () => corpus || (corpus = fetch(`${form.dataset.api}similarity-corpus.json`).then((r) => r.json()).then((j) => window.OUSimilarity.buildIndex(j.docs)));
  document.getElementById('prop-similar').addEventListener('click', async () => {
    const out = document.getElementById('prop-similar-out');
    out.textContent = 'Checking…';
    try {
      const idx = await loadCorpus();
      const hits = idx.query(val('title'), `${val('accessible')} ${val('formal')}`, 6);
      out.textContent = '';
      out.appendChild(el('p', 'Automated similarity (wording only; it cannot decide equivalence, novelty or open status). Reviewers check this carefully.', 'muted small'));
      const ul = el('ul');
      for (const h of hits) { const li = el('li', `${h.score.toFixed(2)} · ${window.OUSimilarity.label(h.score)} · ${h.id} · ${h.title}`); ul.appendChild(li); }
      out.appendChild(ul);
    } catch (e) { out.textContent = 'Could not load the similarity data.'; }
  });

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    save();
    const out = document.getElementById('prop-out');
    out.textContent = '';
    const p = build();
    const issues = problems(p);
    if (issues.length) { out.appendChild(el('p', 'Please fix the following before submitting:', 'banner warn')); const ul = el('ul'); issues.forEach((i) => ul.appendChild(el('li', i))); out.appendChild(ul); return; }
    const json = JSON.stringify(p, null, 2) + '\n';
    const file = `proposals/${p.id}.json`;
    const gh = `${form.dataset.gh}/new/main?filename=${encodeURIComponent(file)}&value=${encodeURIComponent(json)}`;
    out.appendChild(el('p', `Your proposal is ready as ${file}. Continue on GitHub, which creates the file in your fork and opens a pull request. Repository checks then validate it and reviewers assess it.`));
    const a = el('a', 'Create the pull request on GitHub', 'btn'); a.href = gh; a.rel = 'noopener'; out.appendChild(a);
    out.appendChild(document.createTextNode(' '));
    const dl = el('a', 'Download the JSON instead', 'btn btn-ghost'); dl.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); dl.download = `${p.id}.json`; out.appendChild(dl);
    const pre = el('pre'); pre.textContent = json; out.appendChild(pre);
    if (gh.length > 7500) out.appendChild(el('p', 'This proposal is long. If GitHub does not open it, download the JSON and add it to proposals/ in a pull request.', 'muted small'));
  });
}());
