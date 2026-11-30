// Research progression pages: proposals and review, researcher profiles and dashboard, research sessions,
// recognition (three separate metrics), activity feed, research groups, referrals, and problem-page extensions.
// All static content comes from repository data; live participation data (Research Points, sessions, reservations)
// is read client-side from the public coordination branch and rendered with textContent.
import { loadProposals } from '../tools/lib/proposals.mjs';
import { buildIndex, problemDoc, proposalDoc, label as simLabel } from '../tools/lib/similarity.mjs';
import { allResearchers, bibtex, loadAll } from '../tools/lib/researchers.mjs';
import { buildActivity, atom, EVENT_TYPES } from '../tools/lib/activity.mjs';
import { loadGroups } from '../tools/lib/community.mjs';
import { readJSON } from '../tools/lib/data.mjs';

export function researchContext({ problems, byId }) {
  const proposals = loadProposals();
  const index = buildIndex([...problems.map(problemDoc), ...proposals.map((p) => proposalDoc(p.rec))]);
  return { proposals, index, groups: loadGroups().map((g) => g.rec), ppolicy: readJSON('governance/participation.json') };
}

// Sections added to every problem page: origin and attribution, resolution criteria, decomposition.
export function problemExtras(p, { byId, esc, text, url, pid, personLink, resolvedIds, problems }) {
  const parts = [];
  if (p.resolution_criteria) parts.push(`<section><h2>Resolution criteria</h2><p>${text(p.resolution_criteria)}</p></section>`);
  if (p.origin) {
    const o = p.origin;
    parts.push(`<section><h2>Origin and attribution</h2><dl class="kv">
<dt>Original formulation</dt><dd>${o.literature_origin ? text(o.literature_origin) : 'First formulated on Open Unification'}</dd>
<dt>Added to Open Unification by</dt><dd>${personLink(o.added_by)} (<a href="${url(`proposals/${esc(o.proposal.replace(/^proposals\/|\.json$/g, ''))}/`)}">proposal</a>, admitted ${esc(o.admitted)})</dd>
${o.contributors.filter((c) => c.role !== 'added-to-open-unification').length ? `<dt>Refinement and development</dt><dd>${o.contributors.filter((c) => c.role !== 'added-to-open-unification').map((c) => `${c.github ? personLink(c.github) : esc(c.name)} (${esc(c.role.replace(/-/g, ' '))})`).join(', ')}</dd>` : ''}
<dt>Scientific approval</dt><dd>${o.scientific_approval ? `${personLink(o.scientific_approval.by)}, ${esc(o.scientific_approval.date)}: ${text(o.scientific_approval.basis)}` : '<span class="muted">none recorded: not yet a verified open research problem</span>'}</dd>
${resolvedIds.has(p.id) ? `<dt>Resolved by</dt><dd>${resolvedIds.get(p.id).map(personLink).join(', ')}</dd>` : ''}
</dl></section>`);
  }
  const out = (p.relations || []).map((r) => ({ ...r, from: p.id, other: r.target, dir: 'out' }));
  const inc = problems.flatMap((q) => (q.relations || []).filter((r) => r.target === p.id).map((r) => ({ ...r, from: q.id, other: q.id, dir: 'in' })));
  if (out.length || inc.length) {
    const state = (id) => (resolvedIds.has(id) || ['resolved', 'established-result'].includes(byId.get(id)?.status.state) ? '<span class="badge outcome-succeeded">resolved</span>' : '<span class="badge">open</span>');
    const st = (r) => (r.status === 'validated' ? `<span class="badge outcome-succeeded" title="validated by ${esc(r.validated_by)}">validated</span>` : '<span class="badge outcome-partial" title="not yet validated by a reviewer">proposed</span>');
    const row = (r) => `<li>${st(r)} ${state(r.other)} ${pid(r.other)}<br><span class="muted small">${esc(r.kind.replace(/-/g, ' '))} · proposed by ${personLink(r.proposed_by)} · ${text(r.justification)}</span></li>`;
    const group = (title, xs) => (xs.length ? `<h3>${esc(title)}</h3><ul class="rel-list">${xs.map(row).join('')}</ul>` : '');
    const incOf = (k) => inc.filter((r) => r.kind === k);
    const subs = incOf('subproblem-of');
    const allSubsResolved = subs.length && subs.every((r) => resolvedIds.has(r.other));
    parts.push(`<section id="decomposition"><h2>Decomposition and related directions</h2>
<p class="muted small">Strict logical dependencies are listed under “Prerequisites”. The relations below are classified: necessary and sufficient conditions, lemmas and subproblems need a mathematical justification, and they count as established only once a reviewer has validated them. Heuristic and speculative connections are labelled as such.</p>
${group('Subproblems', subs)}${group('Necessary conditions', incOf('necessary-condition-for'))}${group('Sufficient conditions', incOf('sufficient-condition-for'))}${group('Lemmas', incOf('lemma-for'))}${group('Computational prerequisites', incOf('computational-prerequisite-for'))}${group('Alternative pathways', incOf('alternative-pathway-to'))}${group('Heuristic relations', incOf('heuristic-relation'))}${group('Speculative connections', incOf('speculative-connection'))}
${group('This problem relates to', out)}
${allSubsResolved ? '<p class="banner info">Every currently listed subproblem has an accepted resolution. That does <strong>not</strong> resolve this problem: its own resolution must be submitted and accepted.</p>' : ''}
<p class="small">Propose a subproblem: <code>node tools/ou.mjs decompose ${esc(p.id)} &lt;login&gt; &lt;slug&gt;</code> or <a href="${url(`propose/?parent=${esc(p.id)}`)}">use the form</a>.</p></section>`);
  } else {
    parts.push(`<section id="decomposition"><h2>Decomposition</h2><p class="muted">No subproblems or conditions recorded yet. <a href="${url(`propose/?parent=${esc(p.id)}`)}">Propose a subproblem</a>.</p></section>`);
  }
  return parts.join('\n');
}

export function buildResearchPages(ctx) {
  const { page, write, esc, url, text, list, refLink, pid, personLink, badge, catName, clsShort, GH, ORIGIN, REPO, tax, problems, byId, ledger, notebooks, profiles, maintainers, builtAt, resPolicy, board, rctx } = ctx;
  const { proposals, index, groups, ppolicy } = rctx;
  const COORD = `https://raw.githubusercontent.com/${REPO}/${resPolicy.branch}`;
  const SESSION_ISSUE = ppolicy.issue ? `${GH}/issues/${ppolicy.issue}` : `${GH}/issues?q=is%3Aissue+is%3Aopen+label%3Aresearch-sessions`;
  const data = loadAll();
  const researchers = allResearchers(data);
  const statusBadge = (s) => `<span class="badge prop-${esc(s)}">${esc({ draft: 'Draft', submitted: 'Submitted', 'under-review': 'Under review', 'revision-requested': 'Revision requested', accepted: 'Accepted', declined: 'Declined' }[s] || s)}</span>`;
  const unverified = (rec) => (rec.status === 'accepted' ? '' : ' <span class="badge">Unverified proposal</span>');

  // ---------------- proposals ----------------
  const propSummary = ({ file, rec }) => ({ id: rec.id, file, title: rec.title, status: rec.status, kind: rec.kind, category: rec.category, classification: rec.classification, proposer: rec.proposer, parent: rec.parent, admitted_as: rec.review.admitted_as,
    similar: index.query(rec.title, `${rec.statement.accessible} ${rec.statement.formal || ''}`, { k: 5, exclude: `proposal:${rec.id}` }).map((m) => ({ ...m, label: simLabel(m.score) })) });
  write('api/similarity-corpus.json', JSON.stringify({ note: 'Titles and statements used by the advisory similarity check on the proposal form.', docs: [...problems.map(problemDoc), ...proposals.map((p) => proposalDoc(p.rec))] }));
  write('api/proposals.json', JSON.stringify({ generated_at: builtAt, note: 'Community proposals. Only accepted proposals are admitted as problem records; the rest are unverified. Similarity scores compare wording only and are not assessments of equivalence, novelty or open status.', proposals: proposals.map(propSummary) }, null, 1));
  const order = ['under-review', 'revision-requested', 'submitted', 'draft', 'accepted', 'declined'];
  page('proposals/index.html', {
    title: 'Research problem proposals',
    description: 'Community-proposed research problems and their scientific review status.',
    body: `
<h1>Research problem proposals</h1>
<p class="lede">Anyone can propose an open research problem, a subproblem, a conjecture, a formalization task, a computational or reproducibility investigation, a benchmark, a request for independent verification, or a precisely formulated speculative question. Each proposal goes through the same steps: <strong>Draft → Submitted → Under review → Revision requested → Accepted or Declined</strong>. Maintainers and scientific reviewers assess it against an explicit checklist. An open problem is accepted only with explicit scientific approval. A proposal that has not been accepted is shown as an <em>unverified proposal</em>.</p>
<p class="cta"><a class="btn" href="${url('propose/')}">Propose a research problem</a></p>
${proposals.length ? order.filter((s) => proposals.some((p) => p.rec.status === s)).map((s) => `<h2>${statusBadge(s)}</h2><table class="ptable"><thead><tr><th scope="col">Proposal</th><th scope="col">Kind</th><th scope="col">Discipline</th><th scope="col">Proposed by</th><th scope="col">Admitted as</th></tr></thead><tbody>${proposals.filter((p) => p.rec.status === s).map(({ rec }) => `<tr><td><a href="${url(`proposals/${esc(rec.id)}/`)}">${text(rec.title)}</a>${unverified(rec)}</td><td>${esc(rec.kind.replace(/-/g, ' '))}</td><td>${esc(catName(rec.category))}</td><td>${personLink(rec.proposer)}</td><td>${rec.review.admitted_as ? pid(rec.review.admitted_as) : '—'}</td></tr>`).join('')}</tbody></table>`).join('') : '<p class="muted">No proposals yet.</p>'}`,
  });
  for (const pr of proposals) {
    const { file, rec } = pr;
    const s = propSummary(pr);
    const ck = rec.review.checklist;
    const CK = { precise: 'Statement is mathematically precise', unresolved: 'Problem is genuinely unresolved', literature_supports_status: 'Cited literature supports its status', not_duplicate: 'Not a duplicate of an existing record', meaningful: 'Scientifically meaningful', coherent_assumptions: 'Assumptions are coherent', adequate_resolution_criteria: 'Resolution criteria are adequate', classification_correct: 'Classification is correct', dependencies_accurate: 'Proposed dependencies are accurate' };
    page(`proposals/${rec.id}/index.html`, {
      title: `Proposal: ${rec.title}`, description: rec.statement.accessible.slice(0, 200), math: true,
      body: `
<nav class="crumbs" aria-label="Breadcrumb"><a href="${url('proposals/')}">Proposals</a> › ${esc(rec.id)}</nav>
${rec.status !== 'accepted' ? '<div class="banner warn" role="note"><strong>Unverified proposal.</strong> This question has not completed scientific review. Its novelty, open status and formulation have not been confirmed.</div>' : `<div class="banner info" role="note"><strong>Accepted.</strong> Admitted as ${pid(rec.review.admitted_as)}.</div>`}
<h1>${text(rec.title)}</h1>
<p class="meta">${statusBadge(rec.status)} <span class="badge">${esc(rec.kind.replace(/-/g, ' '))}</span> <span class="badge">${esc(catName(rec.category))}</span> <span class="badge">${esc(clsShort(rec.classification))}</span> <span class="badge">Difficulty estimate ${rec.estimates.difficulty}/10 (uncertainty ${esc(rec.estimates.difficulty_uncertainty)})</span> <span class="badge">Effort: ${esc(rec.estimates.effort)} (uncertainty ${esc(rec.estimates.effort_uncertainty)})</span></p>
<section><h2>Statement</h2>${rec.statement.formal ? `<div class="formal"><p>${text(rec.statement.formal)}</p></div>` : '<p class="muted">No formal statement (speculative question).</p>'}<h3>Accessible explanation</h3><p>${text(rec.statement.accessible)}</p></section>
<section><h2>Scientific significance</h2><p>${text(rec.significance)}</p></section>
<section><h2>Definitions</h2>${list(rec.definitions)}<h2>Assumptions</h2>${list(rec.assumptions)}<h2>Resolution criteria</h2><p>${text(rec.resolution_criteria)}</p><h2>Prerequisite knowledge</h2>${list(rec.prerequisite_knowledge)}</section>
<section><h2>Literature</h2><ol class="refs">${rec.references.map((r) => `<li>${text(r.citation)} <span class="muted small">[${esc(r.role)}]</span><br>${refLink(r)}</li>`).join('') || '<li class="muted">None.</li>'}</ol><h3>Known prior attempts</h3>${list(rec.prior_attempts)}</section>
<section><h2>Relations</h2>${rec.parent ? `<p>Parent problem: ${pid(rec.parent)}</p>` : ''}<h3>Related problems</h3>${rec.related_problems.length ? `<ul>${rec.related_problems.map((x) => `<li>${pid(x)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}<h3>Proposed dependencies</h3>${rec.dependencies.length ? `<ul>${rec.dependencies.map((d) => `<li>${esc(d.kind.replace(/-/g, ' '))} ${pid(d.target)}<br><span class="muted small">${text(d.justification)}</span></li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</section>
<section><h2>Verification methodology</h2><p>Tiers ${rec.verification.tiers.join(', ')}. ${text(rec.verification.methodology)}</p></section>
<section><h2>Attribution</h2><dl class="kv"><dt>Original formulation</dt><dd>${rec.attribution.original_to_proposer ? 'Formulated here for the first time (as stated by the proposer)' : text(rec.attribution.literature_origin)}</dd>
<dt>Contributors</dt><dd>${rec.attribution.contributors.map((c) => `${c.github ? personLink(c.github) : esc(c.name)} (${esc(c.role.replace(/-/g, ' '))})`).join(', ')}</dd>
<dt>AI assistance</dt><dd>${rec.ai_models.length ? rec.ai_models.map((a) => `${esc(a.name)} (${esc(a.role)})`).join('; ') : 'none declared'}</dd></dl></section>
<section><h2>Automated similarity check</h2><p class="muted small">Compares wording with existing problems and proposals. It helps reviewers spot duplicates. It cannot decide mathematical equivalence, novelty or open status.</p><ul>${s.similar.map((m) => `<li>${m.score.toFixed(2)} · ${esc(m.label)} · ${m.id.startsWith('proposal:') ? `<a href="${url(`proposals/${esc(m.id.slice(9))}/`)}">${esc(m.title)}</a>` : pid(m.id)}</li>`).join('')}</ul></section>
<section><h2>Scientific review</h2>
<table class="ptable"><thead><tr><th scope="col">Check</th><th scope="col">Assessment</th></tr></thead><tbody>${Object.entries(CK).map(([k, v]) => `<tr><td>${esc(v)}</td><td>${ck[k] === true ? 'confirmed' : ck[k] === false ? '<strong>not met</strong>' : '<span class="muted">not yet assessed</span>'}</td></tr>`).join('')}</tbody></table>
<p>Scientific approval: ${rec.review.scientific_approval ? `${personLink(rec.review.scientific_approval.by)}, ${esc(rec.review.scientific_approval.date)}: ${text(rec.review.scientific_approval.basis)}` : '<span class="muted">none</span>'}</p>
<h3>Review history</h3>${rec.review.history.length ? `<ol>${rec.review.history.map((h) => `<li>${esc(h.date)} · ${personLink(h.by)} · <strong>${esc(h.action.replace(/-/g, ' '))}</strong>: ${text(h.note)}</li>`).join('')}</ol>` : '<p class="muted">No review actions yet.</p>'}
<p class="muted small">Discussion and earlier revisions: <a href="${GH}/commits/main/${esc(file)}">history of ${esc(file)}</a> and its pull requests.</p></section>`,
    });
  }

  // Propose form (client-side; produces the JSON and a link to create the file on GitHub, which opens a pull request).
  page('propose/index.html', {
    title: 'Propose a research problem',
    description: 'Submit an open research problem, subproblem, conjecture, formalization task, computational investigation or other research question for scientific review.',
    scripts: ['similarity-client.js', 'propose.js'],
    body: `
<h1>Propose a research problem</h1>
<p class="lede">Help shape the research agenda. Fill in this form to produce a proposal file. GitHub then opens a pull request from your own account. Reviewers check each proposal for precision, open status, duplication and scientific significance before it can be accepted. Submitting a proposal earns no points by itself. If it is accepted after review, it earns a Contribution Score (50 for a typical proposal, more for exceptional ones).</p>
<div class="banner info" role="note"><strong>Attribution matters.</strong> If the question was first posed in the literature, say who posed it and cite them. Never present an existing conjecture as your own. Your contribution is adding it, refining it, and developing its dependencies and resolution criteria. Each of these is credited separately.</div>
<form id="propose-form" class="propose" autocomplete="off" data-gh="${esc(GH)}" data-api="${esc(url('api/'))}">
<fieldset><legend>Basics</legend>
<label>Your GitHub login <input name="proposer" required pattern="[A-Za-z0-9][A-Za-z0-9-]{0,38}"></label>
<label>Short identifier (slug) <input name="slug" required pattern="[a-z0-9-]+" placeholder="e.g. spectral-gap-2d-lattice"></label>
<label>Kind <select name="kind">${['open-problem', 'subproblem', 'conjecture', 'formalization-task', 'computational-investigation', 'reproducibility-investigation', 'benchmark', 'verification-request', 'speculative-question'].map((k) => `<option value="${k}">${k.replace(/-/g, ' ')}</option>`).join('')}</select></label>
<label>Parent problem (for subproblems) <input name="parent" pattern="OU-[A-Z]+-[0-9]{3}" placeholder="OU-QFT-001"></label>
<label>Title <input name="title" required minlength="8" maxlength="160"></label>
<label>Discipline <select name="category">${Object.entries(tax.categories).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join('')}</select></label>
<label>Classification <select name="classification">${Object.entries(tax.classifications).map(([k, v]) => `<option value="${esc(k)}">${esc(v.short)}</option>`).join('')}</select></label>
</fieldset>
<fieldset><legend>Statement</legend>
<label>Formal mathematical statement (LaTeX in $…$) <textarea name="formal" rows="5"></textarea></label>
<label>Accessible explanation <textarea name="accessible" rows="4" required minlength="40"></textarea></label>
<label>Scientific significance <textarea name="significance" rows="3" required minlength="30"></textarea></label>
<label>Definitions (one per line) <textarea name="definitions" rows="3"></textarea></label>
<label>Assumptions (one per line) <textarea name="assumptions" rows="3"></textarea></label>
<label>Resolution criteria <textarea name="resolution_criteria" rows="3" required minlength="30"></textarea></label>
<label>Known mathematical prerequisites (one per line) <textarea name="prerequisite_knowledge" rows="2"></textarea></label>
</fieldset>
<fieldset><legend>Literature and prior work</legend>
<label>References, one per line: <code>role | citation | arXiv id or DOI or https URL</code>. Roles: original-formulation, open-status, background, prior-attempt, partial-result <textarea name="references" rows="5"></textarea></label>
<label>Known prior attempts (one per line) <textarea name="prior_attempts" rows="3"></textarea></label>
<label>Related existing problems (IDs, comma-separated) <input name="related_problems"></label>
<label>Potential dependencies, one per line: <code>kind | OU-ID | justification</code> <textarea name="dependencies" rows="3"></textarea></label>
</fieldset>
<fieldset><legend>Verification and estimates</legend>
<label>Suggested verification tiers <input name="tiers" value="4" placeholder="e.g. 1,4"></label>
<label>Verification methodology <textarea name="methodology" rows="3" required minlength="20"></textarea></label>
<label>Difficulty estimate (1–10) <input name="difficulty" type="number" min="1" max="10" value="5"></label>
<label>Difficulty uncertainty <select name="difficulty_uncertainty"><option>low</option><option>medium</option><option selected>high</option></select></label>
<label>Effort estimate <select name="effort"><option>hours</option><option>days</option><option>weeks</option><option>months</option><option>years</option><option selected>unknown</option></select></label>
<label>Effort uncertainty <select name="effort_uncertainty"><option>low</option><option>medium</option><option selected>high</option></select></label>
</fieldset>
<fieldset><legend>Attribution and AI disclosure</legend>
<label><input type="checkbox" name="original_to_proposer"> To my knowledge this question is first formulated here</label>
<label>Original formulation in the literature (who first posed it, with citation) <input name="literature_origin"></label>
<label>Other contributors, one per line: <code>name | github | role</code> (roles: refined-formulation, identified-dependencies, developed-resolution-criteria, literature-search) <textarea name="contributors" rows="2"></textarea></label>
<label>AI systems used, one per line: <code>name | provider | role</code> <textarea name="ai_models" rows="2"></textarea></label>
<label><input type="checkbox" name="license" required> I license this proposal under CC BY 4.0 and have the right to do so</label>
</fieldset>
<p><button type="button" class="btn btn-ghost" id="prop-similar">Check for similar problems</button> <button type="button" class="btn btn-ghost" id="prop-save">Save draft in this browser</button> <button type="submit" class="btn">Generate proposal</button></p>
<div id="prop-similar-out" aria-live="polite"></div>
<div id="prop-out" aria-live="polite"></div>
</form>
<p class="muted small">You can also run <code>node tools/ou.mjs propose &lt;login&gt; &lt;slug&gt;</code>. To refine a proposal with others before submitting it, open it as a draft pull request.</p>`,
  });

  // ---------------- activity ----------------
  const events = buildActivity({ ledger, byId, proposals, notebooks, tax });
  write('api/activity.json', JSON.stringify({ generated_at: builtAt, note: 'Every event comes from a repository record. Live coordination events (investigations started or handed off) are read from the coordination log.', types: EVENT_TYPES, events }, null, 1));
  const linkFor = (e) => `${ORIGIN}${url(e.problem ? `problems/${e.problem}/` : 'activity/')}`;
  write('feeds/activity.atom', atom({ title: 'Open Unification research activity', id: `${ORIGIN}${url('feeds/activity.atom')}`, link: `${ORIGIN}${url('activity/')}`, events, updated: builtAt, linkFor }));
  for (const c of Object.keys(tax.categories)) write(`feeds/category/${c}.atom`, atom({ title: `Open Unification: ${catName(c)}`, id: `${ORIGIN}${url(`feeds/category/${c}.atom`)}`, link: `${ORIGIN}${url('activity/')}`, events: events.filter((e) => e.category === c), updated: builtAt, linkFor }));
  page('activity/index.html', {
    title: 'Research activity',
    description: 'Public feed of actual research events: accepted problems and results, reproductions, reviews, dependencies and handoffs.',
    scripts: ['activity.js'],
    body: `
<h1>Research activity</h1>
<p class="lede">This feed lists actual events from the repository and the coordination log: accepted problems, partial results, reproductions, reviews, new dependencies, published research notes and handoffs. Nothing in it is generated for effect, and private notes are never published.</p>
<form class="filters" id="act-filters" aria-label="Filter activity">
<label>Section <select name="section"><option value="">All</option>${Object.entries(tax.sections).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join('')}</select></label>
<label>Discipline <select name="category"><option value="">All</option>${Object.entries(tax.categories).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join('')}</select></label>
<label>Event <select name="type"><option value="">All</option>${Object.entries(EVENT_TYPES).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}<option value="investigation-started">Investigation started</option></select></label>
<label>Research group <select name="group"><option value="">All</option>${groups.map((g) => `<option value="${esc(g.slug)}">${esc(g.name)}</option>`).join('')}</select></label>
<label>Problem <input name="problem" placeholder="OU-QG-001"></label>
</form>
<ol id="act-list" class="activity" data-api="${esc(url('api/activity.json'))}" data-groups="${esc(url('api/groups.json'))}" data-log="${esc(`${COORD}/${resPolicy.log_path}`)}" data-base="${esc(url(''))}"><li class="muted">Loading…</li></ol>
<p class="small">Subscribe without an account: <a href="${url('feeds/activity.atom')}">Atom feed of all activity</a>, or a feed per discipline (for example <a href="${url('feeds/category/QG.atom')}">quantum gravity</a>). Your <a href="${url('dashboard/')}">researcher dashboard</a> highlights activity related to your interests and your previous work.</p>`,
  });

  // ---------------- research groups ----------------
  write('api/groups.json', JSON.stringify({ generated_at: builtAt, groups: groups.map((g) => ({ ...g, members: [...profiles.values()].filter((p) => (p.groups || []).includes(g.slug)).map((p) => p.github) })) }, null, 1));
  page('groups/index.html', {
    title: 'Research groups', description: 'Research groups working together on Open Unification problems.',
    body: `<h1>Research groups</h1><p class="lede">Research groups are self-organized teams that share a focus. To found one, add <code>groups/&lt;slug&gt;.json</code> with yourself as coordinator. To join one, list it under <code>groups</code> in your profile.</p>
${groups.length ? `<ul>${groups.map((g) => `<li><a href="${url(`groups/${esc(g.slug)}/`)}">${esc(g.name)}</a>: ${text(g.description)}</li>`).join('')}</ul>` : '<p class="muted">No research groups yet.</p>'}`,
  });
  for (const g of groups) {
    const members = [...profiles.values()].filter((p) => (p.groups || []).includes(g.slug));
    page(`groups/${g.slug}/index.html`, {
      title: g.name, description: g.description.slice(0, 200),
      body: `<nav class="crumbs"><a href="${url('groups/')}">Research groups</a> › ${esc(g.slug)}</nav><h1>${esc(g.name)}</h1><p>${text(g.description)}</p>
<dl class="kv"><dt>Coordinators</dt><dd>${g.coordinators.map(personLink).join(', ')}</dd><dt>Members</dt><dd>${members.length ? members.map((m) => personLink(m.github)).join(', ') : '—'}</dd><dt>Focus</dt><dd>${g.focus_categories.map((c) => esc(catName(c))).join(', ') || '—'}</dd>${g.website ? `<dt>Website</dt><dd><a href="${esc(g.website)}" rel="noopener nofollow ugc">${esc(g.website)}</a></dd>` : ''}</dl>
${g.problems?.length ? `<h2>Problems</h2><ul>${g.problems.map((x) => `<li>${pid(x)}</li>`).join('')}</ul>` : ''}`,
    });
  }

  // ---------------- researchers ----------------
  const live = [...researchers.values()];
  const sorted = live.sort((a, b) => b.contribution_score - a.contribution_score || b.impact.internal_total - a.impact.internal_total || a.login.localeCompare(b.login));
  const dn = (r) => { const p = profiles.get(r.login.toLowerCase()); return p?.display_name ? `${esc(p.display_name)}${p.pseudonymous ? ' <span class="badge">pseudonym</span>' : ''} <span class="muted">@${esc(r.login)}</span>` : `@${esc(r.login)}`; };
  for (const r of sorted) {
    const k = r.login.toLowerCase();
    const { awards_all, ...pub } = r;
    write(`api/researchers/${k}.json`, JSON.stringify({ generated_at: builtAt, note: 'Contribution record computed from repository data. Contribution Score and Research Impact come from reviewed records; Research Points are separate (participation/totals.json on the coordination branch).', profile: profiles.get(k) || null, ...pub }, null, 1));
    write(`contributors/${k}/contributions.bib`, bibtex(r));
  }
  write('api/contributors.json', JSON.stringify({ generated_at: builtAt, note: 'Public repository records and self-published profiles only.', contributors: sorted.map((r) => ({ github: r.login, profile: profiles.get(r.login.toLowerCase()) || null, contribution_score: r.contribution_score, accepted: r.awards.length, impact: r.impact.internal_total, roles: r.roles, url: `${ORIGIN}${url(`contributors/${r.login.toLowerCase()}/`)}` })) }, null, 1));
  page('contributors/index.html', {
    title: 'Researchers',
    description: 'Researchers contributing to Open Unification: accepted contributions, research impact, research problems formulated and roles.',
    body: `
<h1>Researchers</h1>
<p class="lede">Everyone who appears in the public research record. Profiles are optional, and pseudonyms are welcome. To add yours, run <code>node tools/ou.mjs profile &lt;your-login&gt;</code>. Each profile has a permanent URL and an exportable contribution record.</p>
<p class="muted small">Three measures are kept separate. <strong>Contribution Score</strong> measures reviewed and accepted scientific contributions. <strong>Research Impact</strong> counts recorded scientific relationships, such as later results that rely on yours. <strong>Research Points</strong> record participation. None of them is an academic qualification. <a href="${url('leaderboard/')}">How recognition works</a>.</p>
<table class="ptable"><thead><tr><th scope="col">Researcher</th><th scope="col">Contribution Score</th><th scope="col">Accepted contributions</th><th scope="col">Research Impact</th><th scope="col">Problems formulated</th><th scope="col">Notebook entries</th><th scope="col">Roles</th></tr></thead><tbody>
${sorted.map((r) => `<tr><td><a href="${url(`contributors/${r.login.toLowerCase()}/`)}">${dn(r)}</a></td><td>${r.contribution_score}</td><td>${r.awards.length}</td><td>${r.impact.internal_total}</td><td>${r.proposals.filter((p) => p.status === 'accepted' && p.role === 'added-to-open-unification').length}</td><td>${r.notebook_entries.length}</td><td>${r.roles.map(esc).join('; ') || '—'}</td></tr>`).join('')}
</tbody></table>`,
  });
  for (const r of sorted) {
    const k = r.login.toLowerCase();
    const prof = profiles.get(k) || { github: r.login };
    const awardRow = (a) => `<li><a href="${url(`problems/${a.problem}/`)}">${esc(a.problem)}</a> · ${esc(a.type.replace(/-/g, ' '))}${a.title ? ` · ${esc(a.title)}` : ''} · CS ${esc(a.contribution_score)} · ${esc(a.date)} · <a href="${esc(a.artifact)}">artifact</a> · ledger #${esc(a.seq)}${a.tier ? ` · tier ${a.tier}` : ''}</li>`;
    const solutions = r.awards.filter((a) => !tax.partial_credit.types.includes(a.type));
    const i = r.impact;
    page(`contributors/${k}/index.html`, {
      title: prof.display_name ? `${prof.display_name} (@${r.login})` : `@${r.login}`,
      description: `Research record of @${r.login} on Open Unification.`,
      math: true, scripts: ['research.js'],
      body: `
<nav class="crumbs" aria-label="Breadcrumb"><a href="${url('contributors/')}">Researchers</a> › @${esc(r.login)}</nav>
<h1>${dn(r)}</h1>
<dl class="kv">
<dt>GitHub</dt><dd><a href="https://github.com/${esc(r.login)}" rel="noopener">@${esc(r.login)}</a></dd>
${prof.affiliation ? `<dt>Affiliation</dt><dd>${esc(prof.affiliation)} <span class="muted small">(self-reported; does not imply endorsement by the institution)</span></dd>` : ''}
${prof.orcid ? `<dt>ORCID</dt><dd><a href="https://orcid.org/${esc(prof.orcid)}" rel="noopener">${esc(prof.orcid)}</a> <span class="muted small">(self-reported)</span></dd>` : ''}
${prof.website ? `<dt>Website</dt><dd><a href="${esc(prof.website)}" rel="noopener nofollow ugc">${esc(prof.website)}</a></dd>` : ''}
${prof.research_interests?.length ? `<dt>Research interests</dt><dd>${prof.research_interests.map(esc).join(', ')}</dd>` : ''}
${prof.groups?.length ? `<dt>Research groups</dt><dd>${prof.groups.map((g) => `<a href="${url(`groups/${esc(g)}/`)}">${esc(groups.find((x) => x.slug === g)?.name || g)}</a>`).join(', ')}</dd>` : ''}
${prof.bio ? `<dt>About</dt><dd>${text(prof.bio)}</dd>` : ''}
${r.roles.length ? `<dt>Organizational roles</dt><dd>${r.roles.map(esc).join('; ')}</dd>` : ''}
</dl>
<div class="metrics">
  <div class="metric"><span class="metric-n">${r.contribution_score}</span><span class="metric-l">Contribution Score</span><span class="metric-d">reviewed, accepted scientific work</span></div>
  <div class="metric"><span class="metric-n">${i.internal_total}</span><span class="metric-l">Research Impact</span><span class="metric-d">recorded uses of this work</span></div>
  <div class="metric" data-rp-panel="${esc(k)}" data-totals="${esc(`${COORD}/participation/totals.json`)}"><span class="metric-n">…</span><span class="metric-l">Research Points</span><span class="metric-d">recorded participation</span></div>
</div>
<p class="small"><a href="${url(`dashboard/?u=${esc(k)}`)}">Open the full dashboard</a> · Export: <a href="${url(`api/researchers/${esc(k)}.json`)}">contribution record (JSON)</a>, <a href="${url(`contributors/${esc(k)}/contributions.bib`)}">BibTeX</a></p>
${r.distinctions.length ? `<section><h2>Research distinctions</h2><ul class="distinctions">${r.distinctions.map((d) => `<li>${esc(d.name)}</li>`).join('')}</ul></section>` : ''}
<section><h2>Accepted contributions</h2><h3>Results and solutions</h3>${solutions.length ? `<ul>${solutions.map(awardRow).join('')}</ul>` : '<p class="muted">None yet.</p>'}
<h3>Partial results</h3>${r.partial_results.length ? `<ul>${r.partial_results.map(awardRow).join('')}</ul>` : '<p class="muted">None yet.</p>'}</section>
<section><h2>Research problems formulated and proposed</h2>${r.proposals.length ? `<ul>${r.proposals.map((p) => `<li>${statusBadge(p.status)} <a href="${url(`proposals/${esc(p.file.replace(/^proposals\/|\.json$/g, ''))}/`)}">${esc(p.title)}</a> · ${esc(p.role.replace(/-/g, ' '))}${p.admitted_as ? ` · ${pid(p.admitted_as)}` : ''}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</section>
<section><h2>Research Impact</h2><p class="muted small">Internal references within Open Unification, kept separate from conventional academic citations. Each count is a recorded relationship that can be inspected. Popularity is not counted.</p>
<table class="ptable"><tbody>
<tr><td>Accepted results relying on this work</td><td>${i.results_built_upon}</td></tr>
<tr><td>Downstream results (transitive)</td><td>${i.downstream_results}</td></tr>
<tr><td>Internal research citations (notes and submissions by others)</td><td>${i.internal_citations}</td></tr>
<tr><td>Independent replications of this work</td><td>${i.replications}</td></tr>
<tr><td>Research problems enabled</td><td>${i.problems_enabled}</td></tr>
<tr><td>External academic citations (maintainer-verified)</td><td>${i.external_citations}</td></tr>
<tr><td>Publications from collaborative work (maintainer-verified)</td><td>${i.publications}</td></tr>
</tbody></table></section>
${prof.publications?.length ? `<section><h2>Publications <span class="muted small">(self-reported)</span></h2><ul>${prof.publications.map((p) => `<li>${text(p.citation)} ${refLink(p)}</li>`).join('')}</ul></section>` : ''}
<section><h2>Collaborations</h2>${r.collaborators.length ? `<p>${r.collaborators.map(personLink).join(', ')}</p>` : '<p class="muted">None recorded.</p>'}</section>
<section><h2>Research notebook entries</h2>${r.notebook_entries.length ? `<ul>${r.notebook_entries.map((e) => `<li>${esc(e.date)} · <a href="${url(`problems/${esc(e.problem)}/#notebook`)}">${esc(e.problem)}</a> · ${text(e.summary.slice(0, 160))}${e.summary.length > 160 ? '…' : ''}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</section>
<section><h2>Reviews</h2>${r.reviews.length ? `<ul>${r.reviews.map((v) => `<li>${esc(v.date)} · ${esc(v.action.replace(/-/g, ' '))} · <a href="${url(`proposals/${esc(v.file.replace(/^proposals\/|\.json$/g, ''))}/`)}">${esc(v.file)}</a></li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</section>
<p class="muted small">Platform measures are not academic qualifications. Reservation and participation history: <a href="${GH}/tree/${esc(resPolicy.branch)}">coordination branch</a>.</p>`,
    });
  }

  // ---------------- recognition (three separate metrics) ----------------
  const csRows = sorted.filter((r) => r.contribution_score > 0);
  const impRows = [...sorted].filter((r) => r.impact.internal_total > 0).sort((a, b) => b.impact.internal_total - a.impact.internal_total);
  const cats = tax.contribution_categories;
  page('leaderboard/index.html', {
    title: 'Recognition',
    description: 'How Open Unification recognizes research: Contribution Score, Research Impact and Research Points, kept separate.',
    body: `
<h1>Recognition</h1>
<p class="lede">Open Unification keeps three separate measures. None of them is an academic qualification, none has monetary value, and none can be transferred.</p>
<div class="metrics">
<div class="metric"><span class="metric-l">Contribution Score</span><span class="metric-d">Validated scientific contributions, recorded in the <a href="${url('api/ledger.json')}">reviewed, append-only ledger</a>. It never grows just because time passes.</span></div>
<div class="metric"><span class="metric-l">Research Impact</span><span class="metric-d">Recorded relationships: later results that rely on a contribution, internal citations, replications, problems enabled, and verified external citations.</span></div>
<div class="metric"><span class="metric-l">Research Points</span><span class="metric-d">Recorded participation: 1 point per ${ppolicy.minutes_per_rp} minutes of confirmed research time. They measure effort, not competence, and confer no authority to approve results.</span></div>
</div>
<h2>Contribution Score</h2>
${csRows.length ? `<table class="ptable"><thead><tr><th scope="col">Researcher</th><th scope="col">Contribution Score</th><th scope="col">Accepted contributions</th></tr></thead><tbody>${csRows.map((r) => `<tr><td>${personLink(r.login)}</td><td>${r.contribution_score}</td><td>${r.awards.length}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No accepted contributions yet. Demonstration entries are excluded.</p>'}
<h3>Contribution categories</h3><dl class="kv">${Object.entries(cats).filter(([k]) => k !== '$comment').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v.map((t) => `${esc(t.replace(/-/g, ' '))} (${tax.contribution_types[t][0] === tax.contribution_types[t][1] ? 'set by review' : `${tax.contribution_types[t][0]}–${tax.contribution_types[t][1]}`})`).join(', ')}</dd>`).join('')}</dl>
<p class="small">The full policy is in <a href="${GH}/blob/main/docs/policies/POINTS.md">POINTS.md</a>. Accepted problem proposals start at ${tax.contribution_defaults['problem-proposal']}. Submitting a proposal, writing notes, or spending computer time earns no Contribution Score.</p>
<h2>Research Impact</h2>
${impRows.length ? `<table class="ptable"><thead><tr><th scope="col">Researcher</th><th scope="col">Results relying on their work</th><th scope="col">Internal citations</th><th scope="col">Replications</th><th scope="col">Problems enabled</th></tr></thead><tbody>${impRows.map((r) => `<tr><td>${personLink(r.login)}</td><td>${r.impact.results_built_upon}</td><td>${r.impact.internal_citations}</td><td>${r.impact.replications}</td><td>${r.impact.problems_enabled}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No recorded research relationships yet.</p>'}
<h2>Research Points and participation milestones</h2>
<p>Research Points are shown on each researcher's profile and dashboard. They are not ranked, so that the platform rewards doing research rather than time spent. Participation milestones are at ${ppolicy.milestones.join(', ')} points. See <a href="${url('session/')}">research sessions</a>.</p>
<h2>Demonstration entries</h2><p class="muted">${board.length ? '' : ''}Infrastructure demonstrations are recorded in the ledger for auditability and excluded from every measure.</p>`,
  });

  // ---------------- dashboard, sessions, referrals (live, client-side) ----------------
  const liveAttrs = `data-totals="${esc(`${COORD}/participation/totals.json`)}" data-reservations="${esc(`${COORD}/${resPolicy.state_path}`)}" data-api="${esc(url('api/'))}" data-base="${esc(url(''))}" data-issue="${esc(SESSION_ISSUE)}"`;
  page('dashboard/index.html', {
    title: 'Researcher dashboard',
    description: 'Your research progress: Contribution Score, Research Impact, Research Points, investigations and recent activity.',
    scripts: ['research.js'],
    body: `
<h1>Researcher dashboard</h1>
<form class="filters" id="dash-form"><label>GitHub login <input name="u" required pattern="[A-Za-z0-9][A-Za-z0-9-]{0,38}"></label><button class="btn" type="submit">Show</button></form>
<div id="dashboard" ${liveAttrs}><p class="muted">Enter a GitHub login to see that researcher's dashboard. All of this data is public. Research Points come from the coordination branch, and everything else comes from the reviewed repository record.</p></div>
<p class="muted small">There are no streaks, no penalties for inactivity, and no reminders. Progress you have recorded stays recorded permanently.</p>`,
  });
  page('session/index.html', {
    title: 'Research sessions',
    description: 'Record research time, including work done away from this website, and earn Research Points for participation.',
    scripts: ['copy.js', 'research.js'],
    body: `
<h1>Research sessions</h1>
<p class="lede">Record the time you spend on research. That includes reading papers, working through derivations, programming, formal verification, designing computations and AI-assisted investigations. You do not need to keep this page open while you work. Each command is a comment posted from your own GitHub account on <a href="${esc(SESSION_ISSUE)}">the research-sessions issue</a>, and GitHub's timestamp is the official time.</p>
<div id="session-ui" ${liveAttrs} data-types="${esc(ppolicy.session_types.join(','))}" data-interval="${ppolicy.checkpoint_interval_minutes}" data-rate="${ppolicy.minutes_per_rp}">
<form class="filters" id="session-form">
<label>GitHub login <input name="login" pattern="[A-Za-z0-9][A-Za-z0-9-]{0,38}"></label>
<label>Problem (optional) <input name="problem" placeholder="OU-QG-001" pattern="OU-[A-Z]+-[0-9]{3}"></label>
<label>Type of research <select name="type">${ppolicy.session_types.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
<label>Note (public, optional) <input name="note" maxlength="300"></label>
<label>Evidence (PR or commit URL, optional) <input name="evidence"></label>
</form>
<p class="session-buttons">${['start', 'pause', 'resume', 'checkpoint', 'end'].map((a) => `<button type="button" class="btn btn-ghost" data-session="${a}">${a[0].toUpperCase() + a.slice(1)}</button>`).join(' ')}</p>
<p><code id="session-cmd">/session start type=reading</code> <button type="button" class="btn btn-ghost btn-sm" data-copy="session-cmd">Copy</button> then paste it on <a href="${esc(SESSION_ISSUE)}">the issue</a>. Or use the CLI: <code>node tools/ou.mjs session start --type reading</code>.</p>
<div id="session-live" aria-live="polite"></div>
<details><summary>Record research done earlier (self-reported)</summary>
<form class="filters" id="selflog-form"><label>Minutes <input name="minutes" type="number" min="1" max="${ppolicy.self_reported.max_minutes_per_entry}"></label><label>Date <input name="date" type="date"></label></form>
<p><code id="selflog-cmd">/session log minutes=60 type=reading</code> <button type="button" class="btn btn-ghost btn-sm" data-copy="selflog-cmd">Copy</button></p>
<p class="muted small">Self-reported time is labelled as self-reported and is capped at ${ppolicy.self_reported.max_minutes_per_day} minutes a day and ${ppolicy.self_reported.max_minutes_per_7_days} minutes a week. You can report up to ${ppolicy.self_reported.max_days_back} days back.</p></details>
<details><summary>Private notes (stored only in this browser)</summary><label for="private-notes" class="small">Private notes</label><textarea id="private-notes" rows="6" style="width:100%"></textarea><p class="muted small">These notes never leave your device. Notes you include in commands are public.</p></details>
</div>
<section><h2>How Research Points work</h2><ul>
<li>You earn 1 Research Point for every ${ppolicy.minutes_per_rp} minutes of confirmed research time.</li>
<li>Each stretch of a session counts for up to ${ppolicy.checkpoint_interval_minutes} minutes after the last start, resume or checkpoint, so for long sessions post a checkpoint now and then. A session counts for at most ${ppolicy.max_session_hours} hours, and a day for at most ${Math.round(ppolicy.max_credited_minutes_per_day / 60)} hours.</li>
<li>You can run one session at a time. Refreshing the page or opening it in several tabs earns nothing extra, because the record is kept on GitHub, not in your browser.</li>
<li>A session is marked <em>substantiated</em> when you link evidence: a pull request or commit of yours that adds a notebook entry, a submission or a proposal. Time is labelled recorded, self-reported or substantiated.</li>
<li>To record unattended computation, such as an agent or a long calculation running alone, use <code>/compute start</code> and <code>/compute end</code>. That time is recorded separately and earns no Research Points, because machine run time is not human effort.</li>
<li>Research Points measure participation. They are not a measure of scientific competence or correctness, they are never converted into Contribution Score, and they give no authority to approve results.</li>
<li>Nothing is monitored: there is no keystroke or activity tracking. The record is just the commands you post.</li></ul></section>`,
  });
  page('referrals/index.html', {
    title: 'Inviting researchers',
    description: 'Invite colleagues to Open Unification and see the scientific activity of the researchers you introduced.',
    scripts: ['copy.js', 'research.js'],
    body: `
<h1>Inviting researchers</h1>
<p class="lede">Open Unification grows when researchers bring in colleagues. Invite people you know personally, such as members of your lab, seminar or university group, with your own invitation link.</p>
<div id="referrals-ui" ${liveAttrs} data-origin="${esc(ORIGIN)}">
<form class="filters" id="ref-form"><label>Your GitHub login <input name="u" pattern="[A-Za-z0-9][A-Za-z0-9-]{0,38}"></label><button class="btn" type="submit">Show</button></form>
<div id="ref-out" aria-live="polite"></div></div>
<section><h2>Recognition for outreach</h2><ul>
${Object.entries(ppolicy.referral.awards).map(([k, v]) => `<li>${esc({ registration: 'A referred researcher registers', 'first-investigation': 'They complete their first substantive investigation (a merged research-notebook entry)', 'first-accepted-contribution': 'Their first accepted scientific contribution', 'onboarding-assistance': 'Verified help onboarding a new researcher (recorded by a maintainer)', 'research-group': 'Establishing an active research community or university group (after review)' }[k])}: ${v} Research Points</li>`).join('')}
</ul>
<p>Community distinctions: ${ppolicy.community_distinctions.map((d) => `${esc(d.name)} (${d.active_referrals} active referrals)`).join(', ')}. An active referral is a referred researcher who has completed a substantive investigation. These distinctions recognize outreach, not scientific expertise.</p>
<h2>Safeguards</h2><ul>
<li>Participation is free. Points have no monetary value, cannot be redeemed or transferred, and never count toward Contribution Score. There is no cryptocurrency, no commission and no multi-level structure. You are credited only for people you invite directly.</li>
<li>Each milestone is credited once per referred person. Self-referrals and mutual referrals are not credited, and neither are accounts younger than ${ppolicy.referral.min_account_age_days} days. Referral points are capped at ${ppolicy.referral.max_referral_rp_per_30_days} per 30 days, and at most ${ppolicy.referral.max_credited_registrations_per_30_days} registrations are credited in any 30 days.</li>
<li>Referral is consent-based: the person you invite chooses to name you when they register (<code>/register ref=&lt;your-login&gt;</code>). Open Unification never uploads contact lists and never sends invitations on your behalf. Do not send bulk or unsolicited invitations.</li>
<li>You can see aggregate scientific activity by the researchers you introduced, but their work remains theirs. A referral grants no ownership or authorship.</li>
<li>Maintainers can revoke any award. All awards are recorded in the auditable participation ledger.</li>
<li>Referral records are public on the coordination branch, because this site has no private backend. Only the invited person's choice to name you is recorded.</li></ul></section>`,
  });
}
